import request from 'supertest';
import app from '../src/app';
import { generateAccessToken } from '../src/utils/crypto';

const mockDonorFindMany = jest.fn();
const mockHospitalFindUnique = jest.fn();
const mockBloodBankFindUnique = jest.fn();
const mockBloodBankFindMany = jest.fn();
const mockBloodRequestFindMany = jest.fn();

jest.mock('@prisma/client', () => {
  const actualPrisma = jest.requireActual('@prisma/client');
  const mockPrisma: any = {
    donorProfile: {
      findMany: (...args: any) => mockDonorFindMany(...args),
    },
    hospitalProfile: {
      findUnique: (...args: any) => mockHospitalFindUnique(...args),
    },
    bloodBankProfile: {
      findUnique: (...args: any) => mockBloodBankFindUnique(...args),
      findMany: (...args: any) => mockBloodBankFindMany(...args),
    },
    bloodRequest: {
      findMany: (...args: any) => mockBloodRequestFindMany(...args),
    },
  };

  return {
    ...actualPrisma,
    PrismaClient: jest.fn().mockImplementation(() => mockPrisma),
  };
});

describe('AI Donor Matching & Live Blood Confidence API Tests', () => {
  const hospitalToken = generateAccessToken({ userId: 'hosp-usr-1', role: 'HOSPITAL' });

  beforeEach(() => {
    jest.clearAllMocks();
    mockHospitalFindUnique.mockResolvedValue({
      id: 'hosp-prof-1',
      userId: 'hosp-usr-1',
      name: 'Apollo Hospital Specialities',
      latitude: 12.8962,
      longitude: 77.5991,
    });
  });

  describe('GET /api/requests/ai-donor-matches', () => {
    it('should rank compatible eligible donors by AI match score descending and exclude deferred donors', async () => {
      const recentDonationDate = new Date(Date.now() - 20 * 86400000); // 20 days ago -> must be excluded (90d rule)
      const restedDonationDate = new Date(Date.now() - 150 * 86400000); // 150 days ago -> eligible + bonus

      mockDonorFindMany.mockResolvedValue([
        {
          id: 'd-exact-close',
          fullName: 'Exact Close Donor',
          bloodGroup: 'O_POS',
          latitude: 12.905,
          longitude: 77.601,
          address: 'BTM Layout, Bengaluru',
          isAvailable: true,
          lastDonationDate: restedDonationDate,
          requestsNotifiedCount: 10,
          requestsAcceptedCount: 9,
          eligibility: { isEligible: true, nextEligibleDate: null },
        },
        {
          id: 'd-compat-far',
          fullName: 'Universal Far Donor',
          bloodGroup: 'O_NEG',
          latitude: 13.05,
          longitude: 77.55,
          address: 'Yelahanka, Bengaluru',
          isAvailable: true,
          lastDonationDate: restedDonationDate,
          requestsNotifiedCount: 10,
          requestsAcceptedCount: 6,
          eligibility: { isEligible: true, nextEligibleDate: null },
        },
        {
          id: 'd-deferred',
          fullName: 'Recently Donated Donor',
          bloodGroup: 'O_POS',
          latitude: 12.897,
          longitude: 77.6,
          address: 'Bannerghatta, Bengaluru',
          isAvailable: true,
          lastDonationDate: recentDonationDate,
          requestsNotifiedCount: 5,
          requestsAcceptedCount: 5,
          eligibility: { isEligible: true, nextEligibleDate: null },
        },
      ]);

      const res = await request(app)
        .get('/api/requests/ai-donor-matches?bloodGroup=O_POS&radiusKm=50&urgency=EMERGENCY')
        .set('Authorization', `Bearer ${hospitalToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.donors.length).toBe(2);
      expect(res.body.data.donors[0].id).toBe('d-exact-close');
      expect(res.body.data.donors[0].matchScore).toBeGreaterThan(res.body.data.donors[1].matchScore);
      expect(res.body.data.donors[0].aiReasons.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('GET /api/inventory/live-availability', () => {
    it('should aggregate real-time units and rank blood banks by confidence score', async () => {
      mockBloodBankFindMany.mockResolvedValue([
        {
          id: 'bb-high',
          name: 'City Central Blood Bank',
          city: 'Bengaluru',
          phone: '+919988776655',
          address: 'Vyalikaval, Bengaluru',
          inventory: [
            {
              bloodGroup: 'O_POS',
              unitsCount: 15,
              status: 'AVAILABLE',
              expiryDate: new Date(Date.now() + 25 * 86400000),
              updatedAt: new Date(),
            },
          ],
        },
        {
          id: 'bb-low',
          name: 'Outer Clinic Bank',
          city: 'Bengaluru',
          phone: '+918000000000',
          address: 'Outskirts',
          inventory: [
            {
              bloodGroup: 'O_POS',
              unitsCount: 1,
              status: 'AVAILABLE',
              expiryDate: new Date(Date.now() + 2 * 86400000), // <3d FEFO
              updatedAt: new Date(Date.now() - 10 * 86400000),
            },
          ],
        },
      ]);

      mockBloodRequestFindMany.mockResolvedValue([
        { allocatedBloodBankId: 'bb-high', status: 'FULFILLED' },
        { allocatedBloodBankId: 'bb-low', status: 'CANCELLED' },
      ]);

      const res = await request(app)
        .get('/api/inventory/live-availability?bloodGroup=O%2B')
        .set('Authorization', `Bearer ${hospitalToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.banks.length).toBe(2);
      expect(res.body.data.banks[0].bloodBankId).toBe('bb-high');
      expect(res.body.data.banks[0].confidenceScore).toBeGreaterThan(res.body.data.banks[1].confidenceScore);
      expect(res.body.data.banks[0].confidenceTier).toBe('HIGH');
      expect(res.body.data.banks[1].freshnessStatus).toBe('FEFO_PRIORITY');
    });
  });
});
