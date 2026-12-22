import logger from '../config/logger';

export interface EraktkoshState {
  code: string;
  name: string;
}

export interface EraktkoshDistrict {
  code: string;
  name: string;
}

export interface EraktkoshCamp {
  id: string;
  serialNo: number;
  campId: string | null;
  date: string;
  campName: string;
  address: string;
  state: string;
  district: string;
  contact: string;
  conductedBy: string;
  organizedBy: string;
  time: string;
  registerUrl: string;
  source: string;
}

export interface EraktkoshLiveCampsResponse {
  camps: EraktkoshCamp[];
  total: number;
  stateCode: string;
  districtCode: string;
  campDate: string;
  fetchedAt: string;
  cached: boolean;
  unavailable?: boolean;
  message?: string;
  source: string;
  portalUrl: string;
}

const ERAKTKOSH_ORIGIN = 'https://eraktkosh.mohfw.gov.in';
const CAMP_SCHEDULE_PAGE = `${ERAKTKOSH_ORIGIN}/BLDAHIMS/bloodbank/campSchedule.cnt`;
const NEARBY_BB_BASE = `${ERAKTKOSH_ORIGIN}/BLDAHIMS/bloodbank/nearbyBB.cnt`;

const FALLBACK_STATES: EraktkoshState[] = [
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '28', name: 'Andhra Pradesh' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '18', name: 'Assam' },
  { code: '10', name: 'Bihar' },
  { code: '94', name: 'Chandigarh' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '25', name: 'Dadra And Nagar Haveli And Daman And Diu' },
  { code: '97', name: 'Delhi' },
  { code: '30', name: 'Goa' },
  { code: '24', name: 'Gujarat' },
  { code: '96', name: 'Haryana' },
  { code: '92', name: 'Himachal Pradesh' },
  { code: '91', name: 'Jammu and Kashmir' },
  { code: '20', name: 'Jharkhand' },
  { code: '29', name: 'Karnataka' },
  { code: '32', name: 'Kerala' },
  { code: '37', name: 'Ladakh' },
  { code: '31', name: 'Lakshadweep' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '27', name: 'Maharashtra' },
  { code: '14', name: 'Manipur' },
  { code: '17', name: 'Meghalaya' },
  { code: '15', name: 'Mizoram' },
  { code: '13', name: 'Nagaland' },
  { code: '21', name: 'Odisha' },
  { code: '34', name: 'Puducherry' },
  { code: '93', name: 'Punjab' },
  { code: '98', name: 'Rajasthan' },
  { code: '11', name: 'Sikkim' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '16', name: 'Tripura' },
  { code: '95', name: 'Uttarakhand' },
  { code: '99', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
];

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  fetchedAt: string;
}

function stripHtml(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<label[\s\S]*?<\/label>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractRegisterLink(rawHtml: unknown): { url: string; campId: string | null } {
  const html = String(rawHtml || '');
  const hrefMatch = html.match(/href\s*=\s*['"]([^'"]+)['"]/i);
  if (!hrefMatch) {
    return { url: CAMP_SCHEDULE_PAGE, campId: null };
  }
  const rawHref = hrefMatch[1].replace(/&amp;/gi, '&').trim();
  const fullUrl = rawHref.startsWith('http')
    ? rawHref
    : `${ERAKTKOSH_ORIGIN}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;
  const campIdMatch = rawHref.match(/campid=([0-9]+)/i);
  return {
    url: fullUrl,
    campId: campIdMatch ? campIdMatch[1] : null,
  };
}

function getTodayIsoDate(): string {
  // Format in IST (Asia/Kolkata, UTC+5:30) so Indian camp schedules align with local date
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffsetMs);
  return istDate.toISOString().split('T')[0];
}

export class EraktkoshService {
  private sessionCookie: string | null = null;
  private sessionExpiresAt = 0;

  private statesCache: CacheEntry<EraktkoshState[]> | null = null;
  private districtsCache = new Map<string, CacheEntry<EraktkoshDistrict[]>>();
  private campsCache = new Map<string, CacheEntry<EraktkoshCamp[]>>();

  private readonly SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
  private readonly STATES_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
  private readonly DISTRICTS_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
  private readonly CAMPS_TTL_MS = 10 * 60 * 1000; // 10 minutes

  private async fetchWithTimeout(url: string, headers: Record<string, string> = {}, timeoutMs = 12000): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'application/json, text/javascript, */*; q=0.01',
          Referer: CAMP_SCHEDULE_PAGE,
          'X-Requested-With': 'XMLHttpRequest',
          ...headers,
        },
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSessionCookie(): Promise<string> {
    const now = Date.now();
    if (this.sessionCookie && now < this.sessionExpiresAt) {
      return this.sessionCookie;
    }

    try {
      const resp = await this.fetchWithTimeout(
        CAMP_SCHEDULE_PAGE,
        {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        10000
      );

      // Extract Set-Cookie headers cleanly (Node 20 supports getSetCookie())
      const anyHeaders = resp.headers as any;
      const rawCookies: string[] =
        typeof anyHeaders.getSetCookie === 'function'
          ? anyHeaders.getSetCookie()
          : resp.headers.get('set-cookie')
          ? [resp.headers.get('set-cookie') as string]
          : [];

      const cookiePairs = rawCookies
        .map((c) => c.split(';')[0].trim())
        .filter(Boolean);

      if (cookiePairs.length > 0) {
        this.sessionCookie = cookiePairs.join('; ');
        this.sessionExpiresAt = now + this.SESSION_TTL_MS;
        return this.sessionCookie;
      }
    } catch (err: any) {
      logger.warn(`[EraktkoshService] Could not bootstrap session cookie: ${err.message}`);
    }

    return this.sessionCookie || '';
  }

  /**
   * Fetches all Indian States/UTs from e-RaktKosh (cached 24h, with static fallback).
   */
  async getStates(): Promise<EraktkoshState[]> {
    const now = Date.now();
    if (this.statesCache && now < this.statesCache.expiresAt) {
      return this.statesCache.data;
    }

    try {
      const cookie = await this.ensureSessionCookie();
      const resp = await this.fetchWithTimeout(
        `${NEARBY_BB_BASE}?hmode=GETSTATELIST`,
        cookie ? { Cookie: cookie } : {}
      );

      if (!resp.ok) {
        throw new Error(`e-RaktKosh GETSTATELIST returned HTTP ${resp.status}`);
      }

      const rawText = await resp.text();
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const states: EraktkoshState[] = parsed
          .map((item: any) => ({
            code: String(item.value ?? '').trim(),
            name: String(item.label ?? '').trim(),
          }))
          .filter((s) => s.code && s.name)
          .sort((a, b) => a.name.localeCompare(b.name));

        this.statesCache = {
          data: states,
          expiresAt: now + this.STATES_TTL_MS,
          fetchedAt: new Date().toISOString(),
        };
        return states;
      }
    } catch (err: any) {
      logger.warn(`[EraktkoshService] Failed to fetch states from e-RaktKosh, using fallback: ${err.message}`);
    }

    return FALLBACK_STATES;
  }

  /**
   * Fetches all Districts for a given State code from e-RaktKosh (cached 12h).
   */
  async getDistricts(stateCode: string): Promise<EraktkoshDistrict[]> {
    const cleanState = String(stateCode || '').trim();
    if (!cleanState || cleanState === '-1' || !/^[0-9]+$/.test(cleanState)) {
      return [];
    }

    const now = Date.now();
    const cached = this.districtsCache.get(cleanState);
    if (cached && now < cached.expiresAt) {
      return cached.data;
    }

    try {
      const cookie = await this.ensureSessionCookie();
      const url = `${NEARBY_BB_BASE}?hmode=GETDISTRICTLIST&selectedStateCode=${encodeURIComponent(cleanState)}`;
      const resp = await this.fetchWithTimeout(url, cookie ? { Cookie: cookie } : {});

      if (!resp.ok) {
        throw new Error(`e-RaktKosh GETDISTRICTLIST returned HTTP ${resp.status}`);
      }

      const rawText = await resp.text();
      const parsed = JSON.parse(rawText);
      const records = Array.isArray(parsed?.records) ? parsed.records : [];

      const districts: EraktkoshDistrict[] = records
        .map((r: any) => ({
          code: String(r.value ?? '').trim(),
          name: String(r.id ?? r.label ?? '').trim(),
        }))
        .filter((d: EraktkoshDistrict) => d.code && d.name)
        .sort((a: EraktkoshDistrict, b: EraktkoshDistrict) => a.name.localeCompare(b.name));

      this.districtsCache.set(cleanState, {
        data: districts,
        expiresAt: now + this.DISTRICTS_TTL_MS,
        fetchedAt: new Date().toISOString(),
      });
      return districts;
    } catch (err: any) {
      logger.warn(`[EraktkoshService] Failed to fetch districts for state ${cleanState}: ${err.message}`);
      return cached?.data || [];
    }
  }

  /**
   * Fetches live upcoming blood donation camps directly from e-RaktKosh's public Camp Schedule endpoint.
   */
  async getLiveCamps(params: {
    stateCode?: string;
    districtCode?: string;
    campDate?: string;
    forceRefresh?: boolean;
  }): Promise<EraktkoshLiveCampsResponse> {
    const stateCode =
      params.stateCode && /^-?[0-9]+$/.test(params.stateCode.trim())
        ? params.stateCode.trim()
        : '29'; // Default Karnataka
    const districtCode =
      params.districtCode && /^-?[0-9]+$/.test(params.districtCode.trim())
        ? params.districtCode.trim()
        : '-1'; // Default All Districts
    const campDate =
      params.campDate && /^\d{4}-\d{2}-\d{2}$/.test(params.campDate.trim())
        ? params.campDate.trim()
        : getTodayIsoDate();

    const cacheKey = `${stateCode}:${districtCode}:${campDate}`;
    const now = Date.now();
    const cached = this.campsCache.get(cacheKey);

    if (!params.forceRefresh && cached && now < cached.expiresAt) {
      return {
        camps: cached.data,
        total: cached.data.length,
        stateCode,
        districtCode,
        campDate,
        fetchedAt: cached.fetchedAt,
        cached: true,
        source: 'e-RaktKosh (MoHFW, Govt. of India)',
        portalUrl: CAMP_SCHEDULE_PAGE,
      };
    }

    try {
      const cookie = await this.ensureSessionCookie();
      const queryUrl = `${NEARBY_BB_BASE}?hmode=GETNEARBYCAMPS&stateCode=${encodeURIComponent(
        stateCode
      )}&districtCode=${encodeURIComponent(districtCode)}&campDate=${encodeURIComponent(campDate)}`;

      const resp = await this.fetchWithTimeout(queryUrl, cookie ? { Cookie: cookie } : {}, 15000);

      if (!resp.ok) {
        throw new Error(`e-RaktKosh GETNEARBYCAMPS returned HTTP ${resp.status}`);
      }

      const rawText = await resp.text();
      const parsed = JSON.parse(rawText);
      const rows: unknown[][] = Array.isArray(parsed?.data) ? parsed.data : [];

      const camps: EraktkoshCamp[] = rows.map((row, idx) => {
        const serialNo = parseInt(stripHtml(row[0]), 10) || idx + 1;
        const date = stripHtml(row[1]) || campDate;
        const campName = stripHtml(row[2]) || 'Voluntary Blood Donation Camp';
        const address = stripHtml(row[3]) || 'Venue as listed on e-RaktKosh';
        const state = stripHtml(row[4]);
        const district = stripHtml(row[5]);
        const contactRaw = stripHtml(row[6]);
        const contact = contactRaw && contactRaw !== '-' ? contactRaw : '';
        const conductedByRaw = stripHtml(row[7]);
        const conductedBy = conductedByRaw && conductedByRaw !== '-' ? conductedByRaw : '';
        const organizedByRaw = stripHtml(row[8]);
        const organizedBy = organizedByRaw && organizedByRaw !== '-' ? organizedByRaw : '';
        const { url: registerUrl, campId } = extractRegisterLink(row[9]);
        const timeRaw = stripHtml(row[10]);
        const time = timeRaw && timeRaw !== '-' ? timeRaw : 'Full Day';

        return {
          id: campId ? `eraktkosh-${campId}` : `eraktkosh-${stateCode}-${campDate}-${serialNo}`,
          serialNo,
          campId,
          date,
          campName,
          address,
          state,
          district,
          contact,
          conductedBy,
          organizedBy,
          time,
          registerUrl,
          source: 'e-RaktKosh',
        };
      });

      const fetchedAt = new Date().toISOString();
      this.campsCache.set(cacheKey, {
        data: camps,
        expiresAt: now + this.CAMPS_TTL_MS,
        fetchedAt,
      });

      logger.info(
        `[EraktkoshService] Fetched ${camps.length} live camps (state=${stateCode}, district=${districtCode}, date=${campDate})`
      );

      return {
        camps,
        total: camps.length,
        stateCode,
        districtCode,
        campDate,
        fetchedAt,
        cached: false,
        source: 'e-RaktKosh (MoHFW, Govt. of India)',
        portalUrl: CAMP_SCHEDULE_PAGE,
      };
    } catch (err: any) {
      logger.warn(`[EraktkoshService] Live camp fetch failed (${cacheKey}): ${err.message}`);

      // Serve stale cache if available so UI remains functional even during upstream hiccups
      if (cached) {
        return {
          camps: cached.data,
          total: cached.data.length,
          stateCode,
          districtCode,
          campDate,
          fetchedAt: cached.fetchedAt,
          cached: true,
          message: 'Showing recently cached e-RaktKosh schedule while official portal is slow.',
          source: 'e-RaktKosh (Cached)',
          portalUrl: CAMP_SCHEDULE_PAGE,
        };
      }

      return {
        camps: [],
        total: 0,
        stateCode,
        districtCode,
        campDate,
        fetchedAt: new Date().toISOString(),
        cached: false,
        unavailable: true,
        message: 'e-RaktKosh portal is currently slow or unreachable. Please retry or open the official portal directly.',
        source: 'e-RaktKosh (MoHFW, Govt. of India)',
        portalUrl: CAMP_SCHEDULE_PAGE,
      };
    }
  }
}

export const eraktkoshService = new EraktkoshService();

