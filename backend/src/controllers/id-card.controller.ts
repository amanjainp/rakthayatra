import { Request, Response } from 'express';
import { PrismaClient, BloodGroup } from '@prisma/client';
import crypto from 'crypto';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import logger from '../config/logger';

const prisma = new PrismaClient();

export interface EmergencyHelpline {
  label: string;
  number: string;
  category: 'EMERGENCY' | 'AMBULANCE' | 'POLICE' | 'FIRE' | 'HEALTH';
  description: string;
}

export const INDIA_EMERGENCY_HELPLINES: EmergencyHelpline[] = [
  {
    label: 'National Emergency',
    number: '112',
    category: 'EMERGENCY',
    description: 'All-in-One Police, Fire & Ambulance',
  },
  {
    label: 'Emergency Ambulance',
    number: '108',
    category: 'AMBULANCE',
    description: '24/7 Emergency Medical Response',
  },
  {
    label: 'Medical Ambulance',
    number: '102',
    category: 'AMBULANCE',
    description: 'Maternity & Patient Transport',
  },
  {
    label: 'Police Control Room',
    number: '100',
    category: 'POLICE',
    description: 'Immediate Police Assistance',
  },
  {
    label: 'Fire & Rescue',
    number: '101',
    category: 'FIRE',
    description: 'Fire Brigade & Disaster Rescue',
  },
  {
    label: 'Health Helpline',
    number: '104',
    category: 'HEALTH',
    description: '24/7 Medical Advice & Support',
  },
  {
    label: 'Blood Bank Helpline',
    number: '1910',
    category: 'HEALTH',
    description: 'National e-RaktKosh Blood Support',
  },
];

// Fallback demo card store in memory when running offline/demo without DB record
let demoDonorCardState = {
  cardId: 'demo-donor-card-aman',
  fullName: 'Aman Jain P',
  email: 'aman.jain@donor.org',
  phone: '+919876543210',
  bloodGroup: 'O_NEG',
  address: 'Yeshwanthpur, Bengaluru, Karnataka',
  isAvailable: true,
  isCardPublic: true,
  emergencyContactName: 'Rajesh Jain',
  emergencyContactRelation: 'Father',
  emergencyContactPhone: '+919845012345',
  issuedAt: new Date().toISOString(),
};

const updateCardSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters.').optional(),
  phone: z.string().min(10, 'Phone number must be at least 10 digits.').optional(),
  address: z.string().min(2, 'Address must be at least 2 characters.').optional(),
  bloodGroup: z.enum(['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG']).optional(),
  emergencyContactName: z.string().max(100).optional().nullable(),
  emergencyContactRelation: z.string().max(50).optional().nullable(),
  emergencyContactPhone: z.string().max(25).optional().nullable(),
  isCardPublic: z.boolean().optional(),
});

function formatCardNumber(cardId: string): string {
  const clean = cardId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(0, 8).padEnd(8, '0');
  return `RY-${suffix.slice(0, 4)}-${suffix.slice(4, 8)}`;
}

function buildCardPayload(donor: any, email: string) {
  const cardId = donor.publicCardId || donor.cardId || donor.id;
  return {
    cardId,
    cardNumber: formatCardNumber(cardId),
    fullName: donor.fullName,
    email,
    phone: donor.phone,
    bloodGroup: donor.bloodGroup,
    address: donor.address,
    isAvailable: donor.isAvailable ?? true,
    isCardPublic: donor.isCardPublic ?? true,
    emergencyContact: {
      name: donor.emergencyContactName || '',
      relation: donor.emergencyContactRelation || '',
      phone: donor.emergencyContactPhone || '',
    },
    issuedAt: donor.createdAt ? new Date(donor.createdAt).toISOString() : donor.issuedAt || new Date().toISOString(),
    emergencyHelplines: INDIA_EMERGENCY_HELPLINES,
  };
}

export class IdCardController {
  /**
   * GET /api/id-card/public/:cardId
   * Publicly accessible (NO authentication required) endpoint to view a shared Digital Donor ID Card.
   */
  async getPublicCard(req: Request, res: Response) {
    try {
      const { cardId } = req.params;
      if (!cardId || cardId.trim().length < 4) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CARD_ID',
            message: 'A valid Digital ID Card identifier is required.',
          },
        });
      }

      // Check demo fallback ID
      if (cardId === demoDonorCardState.cardId) {
        if (!demoDonorCardState.isCardPublic) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'CARD_PRIVATE',
              message: 'This donor has turned off public sharing for their Digital ID Card.',
            },
          });
        }
        return res.status(200).json({
          success: true,
          data: {
            card: buildCardPayload(demoDonorCardState, demoDonorCardState.email),
          },
        });
      }

      let donor: any = null;
      try {
        donor = await prisma.donorProfile.findFirst({
          where: {
            OR: [{ publicCardId: cardId }, { id: cardId }],
            deletedAt: null,
          },
          include: {
            user: {
              select: {
                email: true,
                status: true,
              },
            },
          },
        });
      } catch (dbErr: any) {
        logger.warn(`DB lookup failed in getPublicCard: ${dbErr.message}`);
      }

      if (!donor || donor.user?.status === 'SUSPENDED') {
        return res.status(404).json({
          success: false,
          error: {
            code: 'CARD_NOT_FOUND',
            message: 'Digital ID Card not found or no longer active.',
          },
        });
      }

      if (donor.isCardPublic === false) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'CARD_PRIVATE',
            message: 'This donor has disabled public sharing for their Digital ID Card.',
          },
        });
      }

      return res.status(200).json({
        success: true,
        data: {
          card: buildCardPayload(donor, donor.user?.email || ''),
        },
      });
    } catch (error: any) {
      logger.error(`Error fetching public Digital ID Card: ${error.message}`);
      return res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Unable to load Digital ID Card at this time.',
        },
      });
    }
  }

  /**
   * GET /api/id-card/me
   * Authenticated endpoint for a logged-in donor to view and manage their own Digital ID Card.
   */
  async getMyCard(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
        });
      }

      if (userId.startsWith('demo-')) {
        return res.status(200).json({
          success: true,
          data: {
            card: buildCardPayload(demoDonorCardState, demoDonorCardState.email),
          },
        });
      }

      let donor: any = null;
      try {
        donor = await prisma.donorProfile.findUnique({
          where: { userId },
          include: {
            user: {
              select: { email: true },
            },
          },
        });
      } catch (dbErr: any) {
        logger.warn(`DB lookup failed in getMyCard: ${dbErr.message}`);
      }

      if (!donor) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'DONOR_PROFILE_NOT_FOUND',
            message: 'Digital ID Cards are available for registered Blood Donors.',
          },
        });
      }

      // Backfill publicCardId automatically for legacy donor rows if missing
      if (!donor.publicCardId) {
        const generatedId = crypto.randomUUID();
        donor = await prisma.donorProfile.update({
          where: { id: donor.id },
          data: { publicCardId: generatedId },
          include: { user: { select: { email: true } } },
        });
      }

      return res.status(200).json({
        success: true,
        data: {
          card: buildCardPayload(donor, donor.user?.email || ''),
        },
      });
    } catch (error: any) {
      logger.error(`Error fetching donor Digital ID Card: ${error.message}`);
      return res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to retrieve your Digital ID Card.',
        },
      });
    }
  }

  /**
   * PATCH /api/id-card/me
   * Authenticated endpoint for a donor to update their emergency contact, profile details, or public sharing toggle.
   */
  async updateMyCard(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
        });
      }

      const parsed = updateCardSchema.parse(req.body);

      if (userId.startsWith('demo-')) {
        demoDonorCardState = {
          ...demoDonorCardState,
          ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address } : {}),
          ...(parsed.bloodGroup !== undefined ? { bloodGroup: parsed.bloodGroup } : {}),
          ...(parsed.emergencyContactName !== undefined ? { emergencyContactName: parsed.emergencyContactName || '' } : {}),
          ...(parsed.emergencyContactRelation !== undefined ? { emergencyContactRelation: parsed.emergencyContactRelation || '' } : {}),
          ...(parsed.emergencyContactPhone !== undefined ? { emergencyContactPhone: parsed.emergencyContactPhone || '' } : {}),
          ...(parsed.isCardPublic !== undefined ? { isCardPublic: parsed.isCardPublic } : {}),
        };

        return res.status(200).json({
          success: true,
          message: 'Digital ID Card updated successfully.',
          data: {
            card: buildCardPayload(demoDonorCardState, demoDonorCardState.email),
          },
        });
      }

      const existing = await prisma.donorProfile.findUnique({
        where: { userId },
      });

      if (!existing) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'DONOR_PROFILE_NOT_FOUND',
            message: 'Donor profile not found.',
          },
        });
      }

      const updated = await prisma.donorProfile.update({
        where: { userId },
        data: {
          ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address } : {}),
          ...(parsed.bloodGroup !== undefined ? { bloodGroup: parsed.bloodGroup as BloodGroup } : {}),
          ...(parsed.emergencyContactName !== undefined ? { emergencyContactName: parsed.emergencyContactName } : {}),
          ...(parsed.emergencyContactRelation !== undefined ? { emergencyContactRelation: parsed.emergencyContactRelation } : {}),
          ...(parsed.emergencyContactPhone !== undefined ? { emergencyContactPhone: parsed.emergencyContactPhone } : {}),
          ...(parsed.isCardPublic !== undefined ? { isCardPublic: parsed.isCardPublic } : {}),
        },
        include: {
          user: {
            select: { email: true },
          },
        },
      });

      // Audit log (best effort)
      try {
        await prisma.auditLog.create({
          data: {
            userId,
            action: 'UPDATE_DIGITAL_ID_CARD',
            details: {
              publicCardId: updated.publicCardId,
              isCardPublic: updated.isCardPublic,
            },
            ipAddress: req.ip || null,
          },
        });
      } catch (auditErr: any) {
        logger.warn(`Audit log failed in updateMyCard: ${auditErr.message}`);
      }

      return res.status(200).json({
        success: true,
        message: 'Digital ID Card updated successfully.',
        data: {
          card: buildCardPayload(updated, updated.user?.email || ''),
        },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid Digital ID Card details provided.',
            details: error.issues.map((e: any) => ({ field: e.path.join('.'), message: e.message })),
          },
        });
      }

      if (error.code === 'P2002') {
        return res.status(409).json({
          success: false,
          error: {
            code: 'CONFLICT',
            message: 'That phone number is already associated with another donor account.',
          },
        });
      }

      logger.error(`Error updating Digital ID Card: ${error.message}`);
      return res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update Digital ID Card.',
        },
      });
    }
  }
}

export const idCardController = new IdCardController();
