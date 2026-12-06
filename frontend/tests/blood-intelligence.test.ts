import {
  scoreDonorCandidatesLocally,
  computeStockConfidence,
  buildLocalLiveAvailability,
  formatBloodGroupDisplay,
  normalizeBloodGroupEnum,
  useAiDonorMatches,
  useLiveBloodAvailability,
} from '../src/hooks/useBloodIntelligence';

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn().mockImplementation((opts: any) => ({
    data: typeof opts.initialData === 'function' ? opts.initialData() : opts.initialData,
    isLoading: false,
  })),
}));

describe('Blood Intelligence Hooks & AI Scoring Tests', () => {
  it('should normalize and format blood groups consistently', () => {
    expect(normalizeBloodGroupEnum('O+')).toBe('O_POS');
    expect(normalizeBloodGroupEnum('AB-')).toBe('AB_NEG');
    expect(formatBloodGroupDisplay('O_NEG')).toBe('O-');
    expect(formatBloodGroupDisplay('O+NEG')).toBe('O-');
    expect(formatBloodGroupDisplay('AB_POS')).toBe('AB+');
  });

  it('should score and rank compatible donors using AI multi-factor weights', () => {
    const matches = scoreDonorCandidatesLocally('O_POS', 50, 'EMERGENCY');
    expect(matches.length).toBeGreaterThan(0);
    // Verify descending sort order
    for (let i = 1; i < matches.length; i++) {
      expect(matches[i - 1].matchScore).toBeGreaterThanOrEqual(matches[i].matchScore);
    }
    expect(matches[0].aiReasons.length).toBeGreaterThanOrEqual(3);
    expect(matches[0].estimatedEtaMinutes).toBeGreaterThan(0);
  });

  it('should compute accurate stock confidence scores based on freshness and buffer depth', () => {
    const highConf = computeStockConfidence({
      units: 12,
      expiryDate: new Date(Date.now() + 25 * 86400000).toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'AVAILABLE',
      fulfillmentRatio: 0.96,
    });
    expect(highConf.tier).toBe('HIGH');
    expect(highConf.score).toBeGreaterThanOrEqual(85);

    const expiredConf = computeStockConfidence({
      units: 5,
      expiryDate: new Date(Date.now() - 2 * 86400000).toISOString(),
      status: 'AVAILABLE',
    });
    expect(expiredConf.score).toBe(0);
    expect(expiredConf.tier).toBe('LOW');
  });

  it('should build local real-time availability summary across all 8 blood groups', () => {
    const { banks, summaryByGroup } = buildLocalLiveAvailability();
    expect(banks.length).toBeGreaterThan(0);
    expect(summaryByGroup.length).toBe(8);
    expect(summaryByGroup.every((g) => g.bestConfidence > 0)).toBe(true);
  });

  it('should export working React Query hooks for AI matches and live availability', () => {
    const ai = useAiDonorMatches('O_POS', 50, 'EMERGENCY');
    const live = useLiveBloodAvailability('O_POS');
    expect(Array.isArray(ai.data)).toBe(true);
    expect(live.data).toHaveProperty('banks');
  });
});
