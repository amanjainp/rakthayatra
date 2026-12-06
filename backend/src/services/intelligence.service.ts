import { PrismaClient, BloodGroup, RequestUrgency } from '@prisma/client';
import { BLOOD_COMPATIBILITY } from '../constants/app.constants';
import { mapsService } from './maps.service';

const prisma = new PrismaClient();

export interface AiMatchedDonor {
  id: string;
  fullName: string;
  bloodGroup: string;
  distanceKm: number;
  estimatedEtaMinutes: number;
  matchScore: number;
  confidenceTier: 'HIGH' | 'MEDIUM' | 'MODERATE';
  compatibilityType: 'EXACT' | 'COMPATIBLE';
  acceptanceRate: number;
  isEligible: boolean;
  aiReasons: string[];
  address: string;
}

export interface LiveBankAvailability {
  bloodBankId: string;
  bloodBankName: string;
  city: string;
  phone: string;
  address: string;
  bloodGroup: string;
  availableUnits: number;
  reservedUnits: number;
  confidenceScore: number;
  confidenceTier: 'HIGH' | 'MODERATE' | 'LOW';
  freshnessStatus: 'OPTIMAL' | 'FEFO_PRIORITY' | 'LOW_BUFFER';
  earliestExpiryDays: number;
  lastUpdatedAt: string;
  confidenceFactors: string[];
}

export class IntelligenceService {
  /**
   * Scores and ranks compatible donors using multi-factor AI matching:
   * - ABO/Rh compatibility (30%)
   * - Proximity & transit ETA (25%)
   * - Historical response reliability (25%)
   * - Medical eligibility & recovery window (20%)
   */
  async getAiDonorMatches(params: {
    userId?: string;
    bloodGroup?: BloodGroup;
    radiusKm?: number;
    urgency?: RequestUrgency;
    latitude?: number;
    longitude?: number;
  }): Promise<{
    targetBloodGroup: string;
    radiusKm: number;
    totalMatches: number;
    donors: AiMatchedDonor[];
  }> {
    const targetGroup: BloodGroup = params.bloodGroup || BloodGroup.O_POS;
    const radiusKm = Math.min(Math.max(params.radiusKm || 50, 5), 200);
    const isEmergency = params.urgency === RequestUrgency.EMERGENCY;
    const compatibleGroups = BLOOD_COMPATIBILITY[targetGroup] || [targetGroup];

    let originLat = params.latitude ?? 12.9716;
    let originLng = params.longitude ?? 77.5946;

    if (params.userId && params.latitude === undefined) {
      try {
        const hosp = await prisma.hospitalProfile.findUnique({ where: { userId: params.userId } });
        if (hosp) {
          originLat = hosp.latitude;
          originLng = hosp.longitude;
        } else {
          const bank = await prisma.bloodBankProfile.findUnique({ where: { userId: params.userId } });
          if (bank) {
            originLat = bank.latitude;
            originLng = bank.longitude;
          }
        }
      } catch {
        // Use default hub coordinates
      }
    }

    let dbDonors: any[] = [];
    try {
      dbDonors = await prisma.donorProfile.findMany({
        where: {
          isAvailable: true,
          deletedAt: null,
          bloodGroup: { in: compatibleGroups },
        },
        include: {
          eligibility: true,
        },
      });
    } catch {
      dbDonors = [];
    }

    const candidates: AiMatchedDonor[] = [];
    const now = Date.now();

    for (const donor of dbDonors) {
      if (donor.eligibility) {
        if (
          !donor.eligibility.isEligible ||
          (donor.eligibility.nextEligibleDate && new Date(donor.eligibility.nextEligibleDate).getTime() > now)
        ) {
          continue;
        }
      }

      let daysSinceLast = 180;
      if (donor.lastDonationDate) {
        daysSinceLast = (now - new Date(donor.lastDonationDate).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceLast < 90) continue; // 90-day clinical deferral rule
      }

      const distanceKm = parseFloat(
        mapsService.calculateDistance(originLat, originLng, donor.latitude, donor.longitude).toFixed(1)
      );
      if (distanceKm > radiusKm) continue;

      const isExact = donor.bloodGroup === targetGroup;
      const compatibilityPts = isExact ? 30 : 22;

      const proximityRatio = Math.max(0, 1 - distanceKm / radiusKm);
      const proximityPts = proximityRatio * 25;
      const estimatedEtaMinutes = Math.max(5, Math.round(distanceKm * 2.4 + 6));

      const notified = donor.requestsNotifiedCount || 0;
      const accepted = donor.requestsAcceptedCount || 0;
      const acceptanceRate = notified > 0 ? accepted / notified : 0.72;
      const reliabilityPts = acceptanceRate * 25 + (isEmergency && acceptanceRate >= 0.7 ? 3 : 0);

      const recoveryPts = daysSinceLast >= 120 ? 20 : 15;

      const rawScore = Math.min(99, Math.round(compatibilityPts + proximityPts + reliabilityPts + recoveryPts));
      const confidenceTier: AiMatchedDonor['confidenceTier'] =
        rawScore >= 82 ? 'HIGH' : rawScore >= 65 ? 'MEDIUM' : 'MODERATE';

      const aiReasons: string[] = [
        isExact
          ? `Exact ${donor.bloodGroup.replace('_', '+')} match`
          : `${donor.bloodGroup.replace('_', '+')} compatible donor`,
        `${distanceKm} km away (~${estimatedEtaMinutes} min ETA)`,
        `${Math.round(acceptanceRate * 100)}% response reliability`,
        daysSinceLast >= 120 ? 'Fully rested (>120d)' : 'Clinically eligible',
      ];

      candidates.push({
        id: donor.id,
        fullName: donor.fullName,
        bloodGroup: donor.bloodGroup,
        distanceKm,
        estimatedEtaMinutes,
        matchScore: rawScore,
        confidenceTier,
        compatibilityType: isExact ? 'EXACT' : 'COMPATIBLE',
        acceptanceRate: Math.round(acceptanceRate * 100),
        isEligible: true,
        aiReasons,
        address: donor.address || 'Bengaluru',
      });
    }

    candidates.sort((a, b) => b.matchScore - a.matchScore);

    return {
      targetBloodGroup: targetGroup,
      radiusKm,
      totalMatches: candidates.length,
      donors: candidates,
    };
  }

  /**
   * Computes real-time blood availability across partner blood banks with an explainable Confidence Score (0-100%).
   */
  async getLiveBloodAvailability(filterBloodGroup?: string): Promise<{
    banks: LiveBankAvailability[];
    summaryByGroup: Record<string, { totalUnits: number; bestConfidence: number; bankCount: number }>;
    generatedAt: string;
  }> {
    let dbBanks: any[] = [];
    let recentRequests: any[] = [];

    try {
      [dbBanks, recentRequests] = await Promise.all([
        prisma.bloodBankProfile.findMany({
          where: { deletedAt: null },
          include: {
            inventory: {
              where: {
                status: { in: ['AVAILABLE', 'RESERVED'] },
              },
            },
          },
        }),
        prisma.bloodRequest.findMany({
          where: {
            allocatedBloodBankId: { not: null },
          },
          select: {
            allocatedBloodBankId: true,
            status: true,
          },
          take: 200,
        }),
      ]);
    } catch {
      dbBanks = [];
    }

    const bankReliabilityMap = new Map<string, { approved: number; total: number }>();
    for (const r of recentRequests) {
      if (!r.allocatedBloodBankId) continue;
      const entry = bankReliabilityMap.get(r.allocatedBloodBankId) || { approved: 0, total: 0 };
      entry.total += 1;
      if (r.status === 'APPROVED' || r.status === 'FULFILLED') {
        entry.approved += 1;
      }
      bankReliabilityMap.set(r.allocatedBloodBankId, entry);
    }

    const now = Date.now();
    const banks: LiveBankAvailability[] = [];
    const summaryByGroup: Record<string, { totalUnits: number; bestConfidence: number; bankCount: number }> = {};

    for (const bank of dbBanks) {
      const grouped = new Map<
        string,
        {
          availableUnits: number;
          reservedUnits: number;
          minExpiryMs: number;
          latestUpdateMs: number;
        }
      >();

      for (const item of bank.inventory || []) {
        if (filterBloodGroup && item.bloodGroup !== filterBloodGroup) continue;
        const expiryMs = new Date(item.expiryDate).getTime();
        if (expiryMs <= now) continue;

        const current = grouped.get(item.bloodGroup) || {
          availableUnits: 0,
          reservedUnits: 0,
          minExpiryMs: expiryMs,
          latestUpdateMs: 0,
        };

        if (item.status === 'AVAILABLE') {
          current.availableUnits += item.unitsCount;
        } else if (item.status === 'RESERVED') {
          current.reservedUnits += item.unitsCount;
        }

        current.minExpiryMs = Math.min(current.minExpiryMs, expiryMs);
        current.latestUpdateMs = Math.max(
          current.latestUpdateMs,
          new Date(item.updatedAt || item.createdAt || now).getTime()
        );
        grouped.set(item.bloodGroup, current);
      }

      const rel = bankReliabilityMap.get(bank.id);
      const fulfillmentRatio = rel && rel.total > 0 ? rel.approved / rel.total : 0.92;

      for (const [bg, stats] of grouped.entries()) {
        if (stats.availableUnits <= 0 && stats.reservedUnits <= 0) continue;

        const earliestExpiryDays = Math.max(
          0,
          Math.round((stats.minExpiryMs - now) / (1000 * 60 * 60 * 24))
        );
        const hoursSinceUpdate = Math.max(
          0,
          (now - (stats.latestUpdateMs || now)) / (1000 * 60 * 60)
        );

        // 1. Shelf-life freshness (30 pts)
        const freshnessPts =
          earliestExpiryDays >= 14 ? 30 : earliestExpiryDays >= 7 ? 23 : earliestExpiryDays >= 3 ? 15 : 8;

        // 2. Update recency heartbeat (30 pts)
        const recencyPts =
          hoursSinceUpdate <= 24 ? 30 : hoursSinceUpdate <= 72 ? 24 : hoursSinceUpdate <= 168 ? 18 : 10;

        // 3. Buffer depth (20 pts)
        const bufferPts =
          stats.availableUnits >= 10 ? 20 : stats.availableUnits >= 5 ? 16 : stats.availableUnits >= 2 ? 12 : 8;

        // 4. Bank fulfillment reliability (20 pts)
        const reliabilityPts = Math.round(fulfillmentRatio * 20);

        const confidenceScore = Math.min(
          99,
          Math.max(35, freshnessPts + recencyPts + bufferPts + reliabilityPts)
        );
        const confidenceTier: LiveBankAvailability['confidenceTier'] =
          confidenceScore >= 80 ? 'HIGH' : confidenceScore >= 55 ? 'MODERATE' : 'LOW';
        const freshnessStatus: LiveBankAvailability['freshnessStatus'] =
          earliestExpiryDays < 3 ? 'FEFO_PRIORITY' : stats.availableUnits <= 2 ? 'LOW_BUFFER' : 'OPTIMAL';

        const confidenceFactors: string[] = [
          earliestExpiryDays >= 14
            ? `Fresh stock (${earliestExpiryDays}d shelf-life)`
            : `FEFO priority (${earliestExpiryDays}d left)`,
          hoursSinceUpdate <= 24
            ? 'Verified within 24h'
            : `Updated ${Math.round(hoursSinceUpdate / 24)}d ago`,
          `${Math.round(fulfillmentRatio * 100)}% fulfillment track record`,
        ];

        banks.push({
          bloodBankId: bank.id,
          bloodBankName: bank.name,
          city: bank.city,
          phone: bank.phone,
          address: bank.address,
          bloodGroup: bg,
          availableUnits: stats.availableUnits,
          reservedUnits: stats.reservedUnits,
          confidenceScore,
          confidenceTier,
          freshnessStatus,
          earliestExpiryDays,
          lastUpdatedAt: new Date(stats.latestUpdateMs || now).toISOString(),
          confidenceFactors,
        });

        const existingGroup = summaryByGroup[bg] || { totalUnits: 0, bestConfidence: 0, bankCount: 0 };
        existingGroup.totalUnits += stats.availableUnits;
        existingGroup.bestConfidence = Math.max(existingGroup.bestConfidence, confidenceScore);
        existingGroup.bankCount += 1;
        summaryByGroup[bg] = existingGroup;
      }
    }

    banks.sort((a, b) => b.confidenceScore - a.confidenceScore || b.availableUnits - a.availableUnits);

    return {
      banks,
      summaryByGroup,
      generatedAt: new Date().toISOString(),
    };
  }
}

export const intelligenceService = new IntelligenceService();
