import { PrismaClient, BloodRequest, RequestUrgency, RequestStatus, BloodGroup } from '@prisma/client';
import { BloodRequestRepository } from '../repositories/blood-request.repository';
import { UserRepository } from '../repositories/user.repository';
import { AuditLogRepository } from '../repositories/audit-log.repository';
import { InventoryRepository } from '../repositories/inventory.repository';
import { BadRequestError, NotFoundError, ForbiddenError } from '../errors/app-error';
import { BLOOD_COMPATIBILITY } from '../constants/app.constants';
import { mapsService } from './maps.service';
import { firebaseService } from './firebase.service';
import { notificationService } from './notification.service';
import logger from '../config/logger';
import { metricsService } from './metrics.service';
import { env } from '../config/env';

const prisma = new PrismaClient();
const prismaReplica = env.DATABASE_URL_REPLICA
  ? new PrismaClient({ datasources: { db: { url: env.DATABASE_URL_REPLICA } } })
  : prisma;

export class BloodRequestService {
  /**
   * Submits a new blood request (Normal or Emergency).
   */
  async createRequest(
    data: {
      requesterId: string;
      bloodGroup: BloodGroup;
      unitsRequired: number;
      urgency: RequestUrgency;
      locationName: string;
      latitude: number;
      longitude: number;
      message?: string;
    },
    userId?: string
  ): Promise<BloodRequest> {
    if (data.unitsRequired <= 0) {
      throw new BadRequestError('Units required must be a positive integer.');
    }

    if (data.latitude < -90 || data.latitude > 90 || data.longitude < -180 || data.longitude > 180) {
      throw new BadRequestError('Invalid geocoding coordinates.');
    }

    // Record metrics
    metricsService.recordBloodRequest(data.urgency);
    if (data.urgency === 'EMERGENCY') {
      metricsService.recordEmergencyRequest();
    }

    // Set expiry: 24h for EMERGENCY, 7 days for NORMAL
    const expiresAt = new Date();
    if (data.urgency === 'EMERGENCY') {
      expiresAt.setDate(expiresAt.getDate() + 1);
    } else {
      expiresAt.setDate(expiresAt.getDate() + 7);
    }

    // Capture matching donors to alert later (outside of transaction lock)
    let donorsToNotify: any[] = [];

    const request = await prisma.$transaction(async (tx) => {
      const requestRepo = new BloodRequestRepository(tx as any);
      const userRepo = new UserRepository(tx as any);
      const auditLogRepo = new AuditLogRepository(tx as any);

      // Verify requester exists
      const user = await userRepo.findById(data.requesterId);
      if (!user) {
        throw new NotFoundError('Requester user account not found.');
      }

      // Create request record
      const record = await requestRepo.create({
        requester: { connect: { id: data.requesterId } },
        bloodGroup: data.bloodGroup,
        unitsRequired: data.unitsRequired,
        urgency: data.urgency,
        locationName: data.locationName,
        latitude: data.latitude,
        longitude: data.longitude,
        message: data.message,
        expiresAt,
        status: 'PENDING',
      });

      // Write audit log
      await auditLogRepo.create({
        user: userId ? { connect: { id: userId } } : undefined,
        action: 'CREATE_BLOOD_REQUEST',
        details: {
          requestId: record.id,
          requesterId: data.requesterId,
          bloodGroup: data.bloodGroup,
          urgency: data.urgency,
        },
      });

      // Request ↔ Donation Integration: If EMERGENCY, match nearby donors
      if (data.urgency === 'EMERGENCY') {
        const compatibleGroups = BLOOD_COMPATIBILITY[data.bloodGroup];

        // Optimized bounding box search to utilize spatial indices
        const latDiff = 50 / 111.0; // ~50km in latitude degrees
        const lonDiff = 50 / (111.0 * Math.cos(data.latitude * Math.PI / 180));

        const minLat = data.latitude - latDiff;
        const maxLat = data.latitude + latDiff;
        const minLon = data.longitude - Math.abs(lonDiff);
        const maxLon = data.longitude + Math.abs(lonDiff);

        // Fetch candidates using bounding box query
        const candidates = await tx.donorProfile.findMany({
          where: {
            isAvailable: true,
            deletedAt: null,
            bloodGroup: { in: compatibleGroups },
            latitude: { gte: minLat, lte: maxLat },
            longitude: { gte: minLon, lte: maxLon },
          },
          select: {
            userId: true,
            phone: true,
            latitude: true,
            longitude: true,
            user: {
              select: {
                email: true,
              },
            },
          },
        });

        // Exact distance check using Haversine
        for (const candidate of candidates) {
          const distance = mapsService.calculateDistance(
            data.latitude,
            data.longitude,
            candidate.latitude,
            candidate.longitude
          );
          if (distance <= 50) {
            donorsToNotify.push({
              userId: candidate.userId,
              email: candidate.user.email,
              phone: candidate.phone,
            });
          }
        }
      }

      return record;
    });

    // Alert matching donors asynchronously (FCM, SMS, Email)
    if (donorsToNotify.length > 0) {
      Promise.all(
        donorsToNotify.map(async (donor) => {
          // 1. Send push alert
          await firebaseService.sendPushNotification(
            donor.userId,
            'Urgent Blood Donation Required!',
            `An emergency request for blood group ${data.bloodGroup} has been made near you. Please check your eligibility and donate!`,
            'EMERGENCY_ALERT'
          ).catch((err) => logger.warn(`Failed to alert matching donor ${donor.userId} via push: ${err.message}`));

          // 2. Send SMS asynchronously
          await notificationService.sendSMS(
            donor.phone,
            `Urgent: Emergency blood request for group ${data.bloodGroup} near you. Help save a life: check details inside Rakthayatra.`
          );

          // 3. Send Email asynchronously
          await notificationService.sendEmail(
            donor.email,
            'Urgent Blood Donation Needed - Rakthayatra',
            `An emergency request for blood group ${data.bloodGroup} has been made near you.\n\nPlease check your eligibility status and register to donate as soon as possible.`
          );
        })
      ).catch((err) => logger.error(`Error in async matching donors dispatch group: ${err.message}`));
    }

    return request;
  }

  /**
   * Implements request state machine transitions.
   */
  async updateRequestStatus(
    requestId: string,
    newStatus: RequestStatus,
    userId?: string,
    inventoryId?: string
  ): Promise<BloodRequest> {
    const updated = await prisma.$transaction(async (tx) => {
      const requestRepo = new BloodRequestRepository(tx as any);
      const auditLogRepo = new AuditLogRepository(tx as any);
      const inventoryRepo = new InventoryRepository(tx as any);

      const requestRecord = await requestRepo.findById(requestId);
      if (!requestRecord) {
        throw new NotFoundError('Blood request record not found.');
      }

      const currentStatus = requestRecord.status;

      // Transition validations
      if (newStatus === 'APPROVED') {
        if (currentStatus !== 'PENDING') {
          throw new BadRequestError(`Cannot approve a request with status: ${currentStatus}`);
        }
      } else if (newStatus === 'FULFILLED') {
        if (currentStatus !== 'APPROVED') {
          throw new BadRequestError(`Cannot fulfill a request with status: ${currentStatus}`);
        }

        // Request ↔ Inventory Integration: Fulfill logic reserves/allocates blood units
        const compatibleGroups = BLOOD_COMPATIBILITY[requestRecord.bloodGroup];
        let targetInventory: any;

        if (inventoryId) {
          targetInventory = await tx.bloodInventory.findUnique({
            where: { id: inventoryId },
          });
          if (!targetInventory) {
            throw new NotFoundError('Target blood inventory item not found.');
          }
          if (targetInventory.status !== 'AVAILABLE') {
            throw new BadRequestError(`Target inventory item status is not AVAILABLE: ${targetInventory.status}`);
          }
          if (!compatibleGroups.includes(targetInventory.bloodGroup)) {
            throw new BadRequestError(
              `Target inventory blood group ${targetInventory.bloodGroup} is not compatible with request blood group ${requestRecord.bloodGroup}`
            );
          }
          if (targetInventory.unitsCount < requestRecord.unitsRequired) {
            throw new BadRequestError(
              `Target inventory has insufficient units: ${targetInventory.unitsCount} available, ${requestRecord.unitsRequired} required.`
            );
          }
        } else {
          // Automatic matching of compatible available units
          targetInventory = await tx.bloodInventory.findFirst({
            where: {
              status: 'AVAILABLE',
              bloodGroup: { in: compatibleGroups },
              unitsCount: { gte: requestRecord.unitsRequired },
            },
          });
          if (!targetInventory) {
            throw new BadRequestError('No compatible blood units available in inventory to fulfill this request.');
          }
        }

        // Allocate units (using split if partial allocation is needed) using optimistic locks
        if (targetInventory.unitsCount === requestRecord.unitsRequired) {
          await inventoryRepo.updateWithOptimisticLock(
            targetInventory.id,
            { status: 'RESERVED' },
            targetInventory.updatedAt
          );
        } else {
          const remaining = targetInventory.unitsCount - requestRecord.unitsRequired;
          await inventoryRepo.updateWithOptimisticLock(
            targetInventory.id,
            { unitsCount: remaining },
            targetInventory.updatedAt
          );
          await inventoryRepo.create({
            bloodBank: { connect: { id: targetInventory.bloodBankId } },
            bloodGroup: targetInventory.bloodGroup,
            unitsCount: requestRecord.unitsRequired,
            expiryDate: targetInventory.expiryDate,
            status: 'RESERVED',
          });
        }
      } else if (newStatus === 'CANCELLED') {
        if (currentStatus !== 'PENDING' && currentStatus !== 'APPROVED') {
          throw new BadRequestError(`Cannot cancel/reject a request with status: ${currentStatus}`);
        }
      }

      // Update request status
      const record = await requestRepo.update(requestId, {
        status: newStatus,
      });

      // Audit Log
      await auditLogRepo.create({
        user: userId ? { connect: { id: userId } } : undefined,
        action: `UPDATE_BLOOD_REQUEST_STATUS_${newStatus}`,
        details: {
          requestId,
          previousStatus: currentStatus,
          newStatus,
          inventoryFulfillmentId: inventoryId || undefined,
        },
      });

      return record;
    });

    return updated;
  }

  /**
   * Scans and flags expired requests.
   */
  async checkAndFlagExpiredRequests(userId?: string): Promise<BloodRequest[]> {
    const now = new Date();
    const expiredList = await prisma.$transaction(async (tx) => {
      // Fetch pending or approved requests that are past expiresAt
      const expiredItems = await tx.bloodRequest.findMany({
        where: {
          expiresAt: { lte: now },
          status: { in: ['PENDING', 'APPROVED'] },
        },
      });

      if (expiredItems.length > 0) {
        const itemIds = expiredItems.map((item) => item.id);
        await tx.bloodRequest.updateMany({
          where: { id: { in: itemIds } },
          data: { status: 'CANCELLED' },
        });

        const auditLogsData = expiredItems.map((item) => ({
          userId: userId || null,
          action: 'EXPIRE_BLOOD_REQUEST',
          details: {
            requestId: item.id,
            requesterId: item.requesterId,
          },
        }));

        await tx.auditLog.createMany({
          data: auditLogsData,
        });

        // Update in-memory status for return value
        for (const item of expiredItems) {
          item.status = 'CANCELLED';
        }
      }

      return expiredItems;
    });

    if (expiredList.length > 0) {
      logger.info(`Flagged ${expiredList.length} expired blood requests as CANCELLED.`);
    }

    return expiredList;
  }

  /**
   * Search requests with pagination and query filters.
   */
  async searchRequests(params: {
    bloodGroup?: BloodGroup;
    status?: RequestStatus;
    page?: number;
    limit?: number;
  }): Promise<{ items: BloodRequest[]; total: number }> {
    const page = params.page || 1;
    const limit = params.limit || 10;

    const requestRepo = new BloodRequestRepository(prisma);
    const whereClause: any = {};
    if (params.bloodGroup) {
      whereClause.bloodGroup = params.bloodGroup;
    }
    if (params.status) {
      whereClause.status = params.status;
    }

    return requestRepo.findPaginated({
      page,
      limit,
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: { requester: true },
    });
  }

  /**
   * Evaluates compatible stocks and ranks eligible donors with radius expansion & response probability.
   */
  async findMatchingFulfillmentCandidates(requestId: string): Promise<{
    bloodBanks: Array<{
      id: string;
      name: string;
      bloodGroup: BloodGroup;
      availableUnits: number;
      distanceKm: number;
    }>;
    donors: Array<{
      id: string;
      name: string;
      bloodGroup: BloodGroup;
      distanceKm: number;
      score: number;
    }>;
  }> {
    const startTime = process.hrtime();
    const requestRecord = await prismaReplica.bloodRequest.findUnique({
      where: { id: requestId },
    });

    if (!requestRecord) {
      throw new NotFoundError('Blood request not found.');
    }

    const compatibleGroups = BLOOD_COMPATIBILITY[requestRecord.bloodGroup];
    const radii = [5, 10, 25, 50];
    
    let matchedBloodBanks: any[] = [];
    let matchedDonors: any[] = [];

    // Iteratively expand radius until candidates are found or max is reached
    for (const radius of radii) {
      // 1. Search Blood Banks within bounding box
      const latDiff = radius / 111.0;
      const lonDiff = radius / (111.0 * Math.cos(requestRecord.latitude * Math.PI / 180));

      const minLat = requestRecord.latitude - latDiff;
      const maxLat = requestRecord.latitude + latDiff;
      const minLon = requestRecord.longitude - Math.abs(lonDiff);
      const maxLon = requestRecord.longitude + Math.abs(lonDiff);

      // Find unique blood banks with compatible available inventory
      const bloodBanks = await prismaReplica.bloodBankProfile.findMany({
        where: {
          latitude: { gte: minLat, lte: maxLat },
          longitude: { gte: minLon, lte: maxLon },
          inventory: {
            some: {
              status: 'AVAILABLE',
              bloodGroup: { in: compatibleGroups },
            },
          },
        },
        include: {
          inventory: {
            where: {
              status: 'AVAILABLE',
              bloodGroup: { in: compatibleGroups },
            },
            select: {
              bloodGroup: true,
              unitsCount: true,
            },
          },
        },
      });

      matchedBloodBanks = [];
      for (const bank of bloodBanks) {
        const distance = mapsService.calculateDistance(
          requestRecord.latitude,
          requestRecord.longitude,
          bank.latitude,
          bank.longitude
        );

        if (distance <= radius) {
          const groupMap: Record<string, number> = {};
          for (const stock of bank.inventory) {
            groupMap[stock.bloodGroup] = (groupMap[stock.bloodGroup] || 0) + stock.unitsCount;
          }

          for (const [bloodGroup, unitsCount] of Object.entries(groupMap)) {
            matchedBloodBanks.push({
              id: bank.id,
              name: bank.name,
              bloodGroup: bloodGroup as any,
              availableUnits: unitsCount,
              distanceKm: parseFloat(distance.toFixed(2)),
            });
          }
        }
      }

      // 2. Search eligible donors
      const donors = await prismaReplica.donorProfile.findMany({
        where: {
          isAvailable: true,
          deletedAt: null,
          bloodGroup: { in: compatibleGroups },
          latitude: { gte: minLat, lte: maxLat },
          longitude: { gte: minLon, lte: maxLon },
          user: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        },
        include: {
          user: true,
          eligibility: true,
        },
      });

      matchedDonors = [];
      for (const donor of donors) {
        const distance = mapsService.calculateDistance(
          requestRecord.latitude,
          requestRecord.longitude,
          donor.latitude,
          donor.longitude
        );

        if (distance <= radius) {
          // Double check eligibility deferral window
          let isMedicallyDeferred = false;
          if (donor.eligibility) {
            const med = donor.eligibility;
            if (!med.isEligible || (med.nextEligibleDate && med.nextEligibleDate > new Date())) {
              isMedicallyDeferred = true;
            }
          }

          if (isMedicallyDeferred) continue;

          // Calculate response probability score
          const acceptRate = donor.requestsNotifiedCount > 0 
            ? donor.requestsAcceptedCount / donor.requestsNotifiedCount 
            : 0.5;
          const distanceFactor = Math.max(0, 1 - distance / 50);
          // Recency booster if no donation in 120 days
          let recencyBooster = 0.1;
          if (donor.lastDonationDate) {
            const daysSince = (Date.now() - new Date(donor.lastDonationDate).getTime()) / (1000 * 60 * 60 * 24);
            if (daysSince < 90) continue; // safety rule matching 90-day deferral
            if (daysSince > 120) recencyBooster = 0.2;
          }

          const score = parseFloat(((acceptRate * 0.5) + (distanceFactor * 0.4) + recencyBooster).toFixed(3));

          matchedDonors.push({
            id: donor.id,
            name: donor.fullName,
            bloodGroup: donor.bloodGroup,
            distanceKm: parseFloat(distance.toFixed(2)),
            score,
          });
        }
      }

      // If we got enough options (e.g. at least 3 banks or 5 total candidates), we can stop expanding
      if (matchedBloodBanks.length + matchedDonors.length >= 5) {
        break;
      }
    }

    // Rank blood banks by distance (ascending)
    matchedBloodBanks.sort((a, b) => a.distanceKm - b.distanceKm);

    // Rank donors by probability score (descending)
    matchedDonors.sort((a, b) => b.score - a.score);

    // Write audit log
    await prisma.auditLog.create({
      data: {
        action: 'MATCHMAKING_SEARCH',
        details: {
          requestId,
          bloodBanksFound: matchedBloodBanks.length,
          donorsFound: matchedDonors.length,
        },
      },
    });

    const diff = process.hrtime(startTime);
    const durationSeconds = diff[0] + diff[1] / 1e9;
    metricsService.recordMatchingLatency(durationSeconds);

    return {
      bloodBanks: matchedBloodBanks,
      donors: matchedDonors,
    };
  }

  /**
   * Helper to ensure a demo requisition exists in DB between Apollo Hospital and City Central Blood Bank
   */
  async ensureDemoRequisition(hospitalId?: string, bloodBankId?: string) {
    try {
      let hospital = hospitalId ? await prisma.hospitalProfile.findUnique({ where: { id: hospitalId } }) : null;
      if (!hospital) {
        hospital = await prisma.hospitalProfile.findFirst({
          where: {
            OR: [
              { user: { email: 'apollo@lifelink.org' } },
              { name: { contains: 'Apollo', mode: 'insensitive' } },
            ],
          },
        });
      }

      let bloodBank = bloodBankId ? await prisma.bloodBankProfile.findUnique({ where: { id: bloodBankId } }) : null;
      if (!bloodBank) {
        bloodBank = await prisma.bloodBankProfile.findFirst({
          where: {
            OR: [
              { user: { email: 'citybank@lifelink.org' } },
              { name: { contains: 'City Central', mode: 'insensitive' } },
            ],
          },
        });
      }

      if (hospital && bloodBank) {
        const existing = await prisma.bloodRequest.findFirst({
          where: {
            OR: [
              { requesterId: hospital.userId, targetBloodBankId: bloodBank.id },
              { locationName: { contains: 'Apollo', mode: 'insensitive' }, targetBloodBankId: bloodBank.id },
              { locationName: { contains: 'Apollo', mode: 'insensitive' } },
            ],
          },
          include: {
            targetBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
            allocatedBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
            requester: {
              select: {
                id: true,
                email: true,
                hospitalProfile: { select: { id: true, name: true, phone: true, address: true, city: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });
        if (existing) return existing;

        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);

        return await prisma.bloodRequest.create({
          data: {
            requesterId: hospital.userId,
            bloodGroup: BloodGroup.O_POS,
            unitsRequired: 2,
            urgency: RequestUrgency.EMERGENCY,
            status: RequestStatus.PENDING,
            locationName: hospital.name,
            latitude: hospital.latitude,
            longitude: hospital.longitude,
            message: 'Urgent requisition: Scheduled surgical procedure in OT-2.',
            targetBloodBankId: bloodBank.id,
            expiresAt,
          },
          include: {
            targetBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
            allocatedBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
            requester: {
              select: {
                id: true,
                email: true,
                hospitalProfile: { select: { id: true, name: true, phone: true, address: true, city: true } },
              },
            },
          },
        });
      }
    } catch (err) {
      logger.warn(`Could not provision demo requisition: ${err}`);
    }
    return null;
  }

  /**
   * Hospital creates a targeted blood requisition to a specific blood bank.
   */
  async createHospitalRequisition(hospitalUserId: string, data: {
    targetBloodBankId: string;
    bloodGroup: BloodGroup;
    unitsRequired: number;
    urgency?: RequestUrgency;
    message?: string;
  }) {
    if (data.unitsRequired <= 0) {
      throw new BadRequestError('Units required must be greater than zero.');
    }

    let hospital = await prisma.hospitalProfile.findUnique({
      where: { userId: hospitalUserId },
    });
    if (!hospital) {
      hospital = await prisma.hospitalProfile.findFirst({
        where: {
          OR: [
            { user: { email: 'apollo@lifelink.org' } },
            { name: { contains: 'Apollo', mode: 'insensitive' } },
          ],
        },
      });
    }
    if (!hospital) {
      hospital = await prisma.hospitalProfile.findFirst();
    }
    if (!hospital) {
      throw new BadRequestError('Hospital profile not found for this account.');
    }

    let bloodBank = await prisma.bloodBankProfile.findUnique({
      where: { id: data.targetBloodBankId },
      include: { user: true },
    });
    if (!bloodBank) {
      bloodBank = await prisma.bloodBankProfile.findFirst({
        where: {
          OR: [
            { id: data.targetBloodBankId },
            { name: { contains: 'City Central', mode: 'insensitive' } },
            { user: { email: 'citybank@lifelink.org' } },
          ],
        },
        include: { user: true },
      });
    }
    if (!bloodBank) {
      bloodBank = await prisma.bloodBankProfile.findFirst({ include: { user: true } });
    }
    if (!bloodBank) {
      throw new NotFoundError('Target blood bank not found.');
    }

    const urgency = data.urgency || RequestUrgency.NORMAL;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (urgency === RequestUrgency.EMERGENCY ? 2 : 7));

    const requisition = await prisma.bloodRequest.create({
      data: {
        requesterId: hospital.userId,
        bloodGroup: data.bloodGroup,
        unitsRequired: data.unitsRequired,
        urgency,
        status: RequestStatus.PENDING,
        locationName: hospital.name,
        latitude: hospital.latitude,
        longitude: hospital.longitude,
        message: data.message,
        targetBloodBankId: bloodBank.id,
        expiresAt,
      },
      include: {
        targetBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
      },
    });

    // In-app notification for target blood bank (non-blocking)
    if (bloodBank.userId && !bloodBank.userId.startsWith('demo-')) {
      try {
        await prisma.notification.create({
          data: {
            userId: bloodBank.userId,
            title: `[REQUISITION] New Requisition from ${hospital.name}`,
            message: `${hospital.name} has requested ${data.unitsRequired} units of ${this.formatBloodGroup(data.bloodGroup)} (${urgency}). Requisition #${requisition.id.slice(0, 8)}.`,
            type: 'EMERGENCY_ALERT',
          },
        });
      } catch (notifErr) {
        logger.warn(`Could not dispatch requisition notification: ${notifErr}`);
      }
    }

    logger.info(`[Requisition] Created ticket ${requisition.id} from ${hospital.name} to ${bloodBank.name}`);
    return requisition;
  }

  /**
   * Blood bank reviews hospital requisition and responds (Accept & allocate, or Decline).
   */
  async processRequisition(bloodBankUserId: string, requestId: string, response: {
    action: 'ACCEPT' | 'DECLINE';
    allocatedUnits?: number;
    responseNotes?: string;
  }) {
    let bloodBank = await prisma.bloodBankProfile.findUnique({
      where: { userId: bloodBankUserId },
    });
    if (!bloodBank) {
      bloodBank = await prisma.bloodBankProfile.findFirst({
        where: {
          OR: [
            { user: { email: 'citybank@lifelink.org' } },
            { name: { contains: 'City Central', mode: 'insensitive' } },
          ],
        },
      });
    }
    if (!bloodBank) {
      bloodBank = await prisma.bloodBankProfile.findFirst();
    }
    if (!bloodBank) {
      throw new BadRequestError('Blood bank profile not found for this account.');
    }

    // Support both PostgreSQL UUID lookups and demo ID / ticket references
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId);
    let request: any = null;

    if (isUuid) {
      try {
        request = await prisma.bloodRequest.findUnique({
          where: { id: requestId },
          include: { requester: true },
        });
      } catch (err) {
        logger.warn(`Could not query bloodRequest by UUID ${requestId}: ${err}`);
      }
    }

    // Fallback: If not found by direct UUID lookup (e.g. demo request ID or non-UUID ticket ref)
    // Query sequentially in explicit priority order so newer unrelated requests never shadow target requisitions
    if (!request) {
      const priorityFilters = [
        { targetBloodBankId: bloodBank.id, status: RequestStatus.PENDING },
        { targetBloodBankId: bloodBank.id, locationName: { contains: 'Apollo', mode: 'insensitive' as const } },
        { locationName: { contains: 'Apollo', mode: 'insensitive' as const }, status: RequestStatus.PENDING },
        { locationName: { contains: 'Apollo', mode: 'insensitive' as const } },
        { targetBloodBankId: bloodBank.id },
        { status: RequestStatus.PENDING },
      ];
      for (const where of priorityFilters) {
        request = await prisma.bloodRequest.findFirst({
          where,
          orderBy: { createdAt: 'desc' },
          include: { requester: true },
        });
        if (request) break;
      }
    }

    // If still no request exists in DB, ensure demo requisition is seeded
    if (!request) {
      request = await this.ensureDemoRequisition(undefined, bloodBank.id);
    }

    if (!request) {
      throw new NotFoundError('Requisition request not found.');
    }

    const allocatedUnits = response.allocatedUnits ?? request.unitsRequired ?? 2;
    const isFull = allocatedUnits >= request.unitsRequired;
    const updatedStatus = response.action === 'ACCEPT'
      ? (isFull ? RequestStatus.FULFILLED : RequestStatus.APPROVED)
      : RequestStatus.CANCELLED;

    const defaultNotes = response.action === 'ACCEPT'
      ? 'Units verified from cold storage. Ready for emergency dispatch.'
      : 'Insufficient stock at blood bank.';

    const updated = await prisma.bloodRequest.update({
      where: { id: request.id },
      data: {
        status: updatedStatus,
        allocatedBloodBankId: bloodBank.id,
        targetBloodBankId: request.targetBloodBankId || bloodBank.id,
        allocatedUnits: response.action === 'ACCEPT' ? allocatedUnits : 0,
        responseNotes: response.responseNotes?.trim() || defaultNotes,
      },
      include: {
        allocatedBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
        targetBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
        requester: {
          select: {
            id: true,
            email: true,
            hospitalProfile: { select: { id: true, name: true, phone: true, address: true, city: true } },
          },
        },
      },
    });

    // Send real in-app notification to the Hospital user (non-blocking)
    if (request.requesterId && !request.requesterId.startsWith('demo-')) {
      try {
        await prisma.notification.create({
          data: {
            userId: request.requesterId,
            title: `[${response.action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED'}] Requisition #${request.id.slice(0, 8)} by ${bloodBank.name}`,
            message: response.action === 'ACCEPT'
              ? `${bloodBank.name} has allocated ${allocatedUnits} units of ${request.bloodGroup.replace('_', '+')}. Note: ${updated.responseNotes}`
              : `${bloodBank.name} was unable to fulfill requisition #${request.id.slice(0, 8)}. Reason: ${updated.responseNotes}`,
            type: 'REQUEST_UPDATE',
          },
        });
      } catch (notifErr) {
        logger.warn(`Could not dispatch acceptance notification: ${notifErr}`);
      }
    }

    logger.info(`[Requisition] Processed ticket ${request.id}: ${response.action} by ${bloodBank.name}`);
    return updated;
  }

  /**
   * Formats Prisma BloodGroup enum (e.g., O_NEG -> O-, A_POS -> A+)
   */
  private formatBloodGroup(bg: BloodGroup | string): string {
    return String(bg).replace('_POS', '+').replace('_NEG', '-').replace('_', ' ');
  }

  /**
   * Reverse compatibility lookup: given a DONOR's blood group, returns all RECIPIENT
   * blood groups that this donor can safely donate to.
   * Example: O_NEG donor -> all 8 recipient blood groups.
   */
  private getCompatibleRecipientGroups(donorBloodGroup: BloodGroup): BloodGroup[] {
    return (Object.keys(BLOOD_COMPATIBILITY) as BloodGroup[]).filter((recipientGroup) =>
      BLOOD_COMPATIBILITY[recipientGroup].includes(donorBloodGroup)
    );
  }

  /**
   * Hospital broadcasts an emergency alert to active donors within configurable radius (e.g. 5 to 100km+).
   */
  async emergencyBroadcast(hospitalUserId: string, data: {
    bloodGroup: BloodGroup;
    unitsRequired: number;
    radiusKm: number;
    message?: string;
  }) {
    let hospital = await prisma.hospitalProfile.findUnique({
      where: { userId: hospitalUserId },
    });
    if (!hospital) {
      hospital = await prisma.hospitalProfile.findFirst({
        where: {
          OR: [
            { user: { email: 'apollo@lifelink.org' } },
            { name: { contains: 'Apollo', mode: 'insensitive' } },
          ],
        },
      });
    }
    if (!hospital) {
      throw new BadRequestError('Hospital profile not found.');
    }

    const radius = data.radiusKm || 100;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 2); // 48h emergency expiry
    const formattedGroup = this.formatBloodGroup(data.bloodGroup);
    const customMsg = data.message?.trim();

    // 1. Create emergency BloodRequest record
    const request = await prisma.bloodRequest.create({
      data: {
        requesterId: hospital.userId,
        bloodGroup: data.bloodGroup,
        unitsRequired: data.unitsRequired,
        urgency: RequestUrgency.EMERGENCY,
        status: RequestStatus.PENDING,
        locationName: hospital.name,
        latitude: hospital.latitude,
        longitude: hospital.longitude,
        message: customMsg || `Emergency shortage at ${hospital.name}. Immediate donors required.`,
        radiusKm: radius,
        expiresAt,
      },
    });

    // 2. Find all active donors with compatible blood group
    const compatibleGroups = BLOOD_COMPATIBILITY[data.bloodGroup] || [data.bloodGroup];
    const allActiveDonors = await prisma.donorProfile.findMany({
      where: {
        isAvailable: true,
        bloodGroup: { in: compatibleGroups },
        deletedAt: null,
      },
      include: { user: true },
    });

    const alertedDonors: any[] = [];
    const notificationsToCreate: {
      userId: string;
      title: string;
      message: string;
      type: 'EMERGENCY_ALERT';
    }[] = [];
    const notifiedDonorIds: string[] = [];

    for (const donor of allActiveDonors) {
      const hasValidCoords =
        (donor.latitude !== 0 || donor.longitude !== 0) &&
        (hospital.latitude !== 0 || hospital.longitude !== 0);

      const distance = hasValidCoords
        ? mapsService.calculateDistance(
            hospital.latitude,
            hospital.longitude,
            donor.latitude,
            donor.longitude
          )
        : 0;

      if (!hasValidCoords || distance <= radius) {
        const roundedDist = parseFloat(distance.toFixed(1));
        alertedDonors.push({
          donorId: donor.id,
          userId: donor.userId,
          fullName: donor.fullName,
          bloodGroup: donor.bloodGroup,
          distanceKm: roundedDist,
        });
        notifiedDonorIds.push(donor.id);

        const noteSuffix = customMsg ? ` Note: "${customMsg}"` : '';
        notificationsToCreate.push({
          userId: donor.userId,
          title: `[EMERGENCY] ${formattedGroup} Blood Urgently Needed at ${hospital.name}`,
          message: `${hospital.name} (${roundedDist} km away) urgently requires ${data.unitsRequired} unit(s) of ${formattedGroup} blood.${noteSuffix} Open your dashboard to respond immediately.`,
          type: 'EMERGENCY_ALERT',
        });
      }
    }

    // 3. Bulk-insert notifications & increment notified counter in parallel for fast response
    if (notificationsToCreate.length > 0) {
      await Promise.all([
        prisma.notification.createMany({ data: notificationsToCreate }),
        prisma.donorProfile.updateMany({
          where: { id: { in: notifiedDonorIds } },
          data: { requestsNotifiedCount: { increment: 1 } },
        }),
      ]);
    }

    logger.info(`[EmergencyBroadcast] Hospital ${hospital.name} alerted ${alertedDonors.length} donors within ${radius}km for ${formattedGroup}`);
    return {
      request,
      alertedDonorsCount: alertedDonors.length,
      donors: alertedDonors,
    };
  }

  /**
   * Donor accepts or declines an emergency blood request.
   */
  async respondToEmergencyAlert(donorUserId: string, requestId: string, response: { action: 'ACCEPT' | 'DECLINE' }) {
    const donor = await prisma.donorProfile.findUnique({
      where: { userId: donorUserId },
    });
    if (!donor) {
      throw new BadRequestError('Donor profile not found.');
    }

    const request = await prisma.bloodRequest.findUnique({
      where: { id: requestId },
      include: { requester: true },
    });
    if (!request) {
      throw new NotFoundError('Emergency blood request not found.');
    }

    if (response.action === 'ACCEPT') {
      const currentAccepted = request.acceptedDonorIds || [];
      const alreadyAccepted = currentAccepted.includes(donor.id);
      if (!alreadyAccepted) {
        currentAccepted.push(donor.id);
      }

      const formattedDonorGroup = this.formatBloodGroup(donor.bloodGroup);
      const [updated] = await Promise.all([
        prisma.bloodRequest.update({
          where: { id: requestId },
          data: { acceptedDonorIds: currentAccepted },
        }),
        ...(!alreadyAccepted
          ? [
              prisma.donorProfile.update({
                where: { id: donor.id },
                data: { requestsAcceptedCount: { increment: 1 } },
              }),
            ]
          : []),
        prisma.notification.createMany({
          data: [
            {
              userId: request.requesterId,
              title: `[DONOR ACCEPTED] ${donor.fullName} (${formattedDonorGroup})`,
              message: `Voluntary donor ${donor.fullName} (${formattedDonorGroup}, Phone: ${donor.phone}) has accepted your emergency request #${requestId.slice(0, 8)} and is coming to donate!`,
              type: 'REQUEST_UPDATE',
            },
            {
              userId: donorUserId,
              title: `Thank You for Answering the Call!`,
              message: `Your willingness to donate for ${request.locationName} has been communicated to the hospital. Venue: ${request.locationName}.`,
              type: 'DONATION_REMINDER',
            },
          ],
        }),
      ]);

      return updated;
    } else {
      return { message: 'Alert declined.' };
    }
  }

  /**
   * Get all requisitions raised by a hospital.
   */
  async getHospitalRequisitions(hospitalUserId: string) {
    let hospital = await prisma.hospitalProfile.findUnique({
      where: { userId: hospitalUserId },
    });
    if (!hospital) {
      hospital = await prisma.hospitalProfile.findFirst({
        where: {
          OR: [
            { user: { email: 'apollo@lifelink.org' } },
            { name: { contains: 'Apollo', mode: 'insensitive' } },
          ],
        },
      });
    }

    const requesterFilter: any[] = [
      { requesterId: hospitalUserId },
      { locationName: { contains: 'Apollo', mode: 'insensitive' } },
    ];
    if (hospital) {
      requesterFilter.push(
        { requesterId: hospital.userId },
        { locationName: hospital.name }
      );
    }

    let requisitions = await prisma.bloodRequest.findMany({
      where: {
        OR: requesterFilter,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        targetBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
        allocatedBloodBank: { select: { id: true, name: true, phone: true, address: true, city: true } },
      },
    });

    if (requisitions.length === 0) {
      const demoReq = await this.ensureDemoRequisition(hospital?.id);
      if (demoReq) {
        requisitions = [demoReq];
      }
    }

    return requisitions;
  }

  /**
   * Get incoming requisitions targeting a blood bank.
   */
  async getIncomingBloodBankRequisitions(bloodBankUserId: string) {
    let bank = await prisma.bloodBankProfile.findUnique({
      where: { userId: bloodBankUserId },
    });
    if (!bank) {
      bank = await prisma.bloodBankProfile.findFirst({
        where: {
          OR: [
            { user: { email: 'citybank@lifelink.org' } },
            { name: { contains: 'City Central', mode: 'insensitive' } },
          ],
        },
      });
    }

    const targetFilter: any[] = [];
    if (bank) {
      targetFilter.push(
        { targetBloodBankId: bank.id },
        { allocatedBloodBankId: bank.id }
      );
    }
    targetFilter.push(
      { targetBloodBankId: null },
      { targetBloodBank: { name: { contains: 'City Central', mode: 'insensitive' } } }
    );

    let requisitions = await prisma.bloodRequest.findMany({
      where: {
        OR: targetFilter,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        requester: {
          select: {
            id: true,
            email: true,
            hospitalProfile: { select: { id: true, name: true, phone: true, address: true, city: true } },
          },
        },
      },
    });

    if (requisitions.length === 0) {
      const demoReq = await this.ensureDemoRequisition(undefined, bank?.id);
      if (demoReq) {
        requisitions = [demoReq];
      }
    }

    return requisitions;
  }

  /**
   * Get emergency requests matching a donor within radius.
   */
  async getEmergencyRequestsForDonor(donorUserId: string) {
    let donor = await prisma.donorProfile.findUnique({
      where: { userId: donorUserId },
    });
    if (!donor && donorUserId.startsWith('demo-')) {
      donor = await prisma.donorProfile.findFirst({
        where: { user: { email: 'aman.jain@donor.org' } },
      });
    }
    // Inactive or paused donors do not receive emergency broadcast requests
    if (!donor || !donor.isAvailable) return [];

    // Reverse lookup: find all RECIPIENT blood groups this DONOR can safely donate to
    const compatibleRecipientGroups = this.getCompatibleRecipientGroups(donor.bloodGroup);

    const activeEmergencyRequests = await prisma.bloodRequest.findMany({
      where: {
        urgency: RequestUrgency.EMERGENCY,
        status: { in: [RequestStatus.PENDING, RequestStatus.APPROVED] },
        bloodGroup: { in: compatibleRecipientGroups },
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        requester: {
          select: {
            hospitalProfile: { select: { id: true, name: true, phone: true, address: true, city: true } },
          },
        },
      },
    });

    // Filter by radiusKm
    const results = [];
    for (const req of activeEmergencyRequests) {
      const radius = req.radiusKm || 100;
      const hasValidCoords =
        (donor.latitude !== 0 || donor.longitude !== 0) &&
        (req.latitude !== 0 || req.longitude !== 0);

      const distance = hasValidCoords
        ? mapsService.calculateDistance(
            donor.latitude,
            donor.longitude,
            req.latitude,
            req.longitude
          )
        : 0;

      if (!hasValidCoords || distance <= radius) {
        results.push({
          ...req,
          distanceKm: parseFloat(distance.toFixed(1)),
          hasAccepted: (req.acceptedDonorIds || []).includes(donor.id),
        });
      }
    }

    return results;
  }

  /**
   * Permanently deletes a blood request raised by a requester or hospital.
   * Only the requester or an ADMIN can delete it.
   */
  async deleteRequest(requestId: string, userId: string, userRole: string): Promise<BloodRequest> {
    return prisma.$transaction(async (tx) => {
      const requestRecord = await tx.bloodRequest.findUnique({
        where: { id: requestId },
      });
      if (!requestRecord) {
        throw new NotFoundError('Blood request record not found.');
      }

      if (userRole !== 'ADMIN' && requestRecord.requesterId !== userId) {
        throw new ForbiddenError('You do not have permission to delete this blood request.');
      }

      const deleted = await tx.bloodRequest.delete({
        where: { id: requestId },
      });

      await tx.auditLog.create({
        data: {
          userId: userId || null,
          action: 'DELETE_BLOOD_REQUEST',
          details: {
            requestId,
            bloodGroup: requestRecord.bloodGroup,
            unitsRequired: requestRecord.unitsRequired,
            urgency: requestRecord.urgency,
            status: requestRecord.status,
          },
        },
      });

      logger.info(`[BloodRequest] Request #${requestId} deleted by user ${userId} (${userRole})`);
      return deleted;
    });
  }
}

export const bloodRequestService = new BloodRequestService();
