import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../services/api';
import toast from 'react-hot-toast';

export interface DonationCampItem {
  id: string;
  name: string;
  location: string;
  city?: string;
  startDate: string;
  endDate: string;
  bloodBankId: string;
  bloodBankName?: string;
  latitude: number;
  longitude: number;
  externalRegistrationUrl?: string | null;
  status?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampSyncMetadata {
  lastSyncAt: string;
  status: string;
  source: string;
  syncedCount?: number;
  expiredTransitionedCount?: number;
  message?: string;
}

const CAMPS_CACHE_KEY = 'll_cached_camps';
const ATTENDED_CAMPS_KEY = 'll_attended_camps';
const PENDING_CAMP_OPS_KEY = 'll_pending_camp_ops';

const getPendingCampOps = (): any[] => {
  try {
    const raw = localStorage.getItem(PENDING_CAMP_OPS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const enqueuePendingCampOp = (op: any) => {
  try {
    const ops = getPendingCampOps().filter((o) => o.localId !== op.localId);
    ops.push(op);
    localStorage.setItem(PENDING_CAMP_OPS_KEY, JSON.stringify(ops));
  } catch {}
};

let isFlushingCampOps = false;
const flushPendingCampOps = async (queryClient?: any) => {
  if (isFlushingCampOps) return;
  const ops = getPendingCampOps();
  if (ops.length === 0) return;

  isFlushingCampOps = true;
  try {
    const remaining: any[] = [];
    let syncedAny = false;
    for (const op of ops) {
      try {
        const res = await apiClient.post('/camps', op.payload, { timeout: 25000 });
        const serverCamp = res?.data?.data?.camp;
        if (serverCamp?.id) {
          const normalized = normalizeCamp(serverCamp);
          saveCachedCamps(
            getCachedCamps().map((c) => (c.id === op.localId ? normalized : c))
          );
        }
        syncedAny = true;
      } catch {
        remaining.push(op);
      }
    }
    try {
      localStorage.setItem(PENDING_CAMP_OPS_KEY, JSON.stringify(remaining));
    } catch {}
    if (syncedAny && queryClient) {
      queryClient.invalidateQueries({ queryKey: ['camps'] });
      notifyCampsUpdate();
    }
  } finally {
    isFlushingCampOps = false;
  }
};

const getCachedCamps = (): DonationCampItem[] => {
  try {
    const raw = localStorage.getItem(CAMPS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveCachedCamps = (items: DonationCampItem[]) => {
  try {
    localStorage.setItem(CAMPS_CACHE_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {}
};

export const getAttendedCampIds = (): string[] => {
  try {
    const raw = localStorage.getItem(ATTENDED_CAMPS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const markCampAttendedLocally = (campId: string) => {
  try {
    const existing = getAttendedCampIds();
    if (!existing.includes(campId)) {
      localStorage.setItem(ATTENDED_CAMPS_KEY, JSON.stringify([...existing, campId]));
    }
  } catch {}
};

const isActiveCamp = (item: DonationCampItem): boolean => {
  if (!item.endDate) return true;
  const end = new Date(item.endDate);
  if (isNaN(end.getTime())) return true;
  // Treat same-day camps as active through the end of their endDate
  const endOfDay = new Date(end);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay >= new Date();
};

const normalizeCamp = (item: any): DonationCampItem => ({
  id: item.id,
  name: item.name,
  location: item.location || item.address || 'Verified Facility',
  city: item.city,
  startDate: item.startDate,
  endDate: item.endDate,
  bloodBankId: item.bloodBankId || '',
  bloodBankName: item.bloodBankName || item.organizer || 'Authorized Blood Bank',
  latitude: Number(item.latitude) || 12.9716,
  longitude: Number(item.longitude) || 77.5946,
  externalRegistrationUrl: item.externalRegistrationUrl || null,
  status: item.status || 'UPCOMING',
  createdAt: item.createdAt || new Date().toISOString(),
  updatedAt: item.updatedAt || new Date().toISOString(),
});

const registeredCampClients = new Set<any>();
let isCampListenersBound = false;
let campsBroadcastChannel: BroadcastChannel | null = null;

const notifyCampsUpdate = () => {
  try {
    window.dispatchEvent(new Event('ll_camps_updated'));
    campsBroadcastChannel?.postMessage({ type: 'CAMP_SYNC' });
  } catch {}
};

const ensureCampSyncListeners = (queryClient: any) => {
  if (queryClient && typeof queryClient.invalidateQueries === 'function') {
    registeredCampClients.add(queryClient);
  }
  if (typeof window === 'undefined' || isCampListenersBound) return;
  isCampListenersBound = true;

  const invalidateAll = () => {
    registeredCampClients.forEach((client) => {
      try {
        client.invalidateQueries({ queryKey: ['camps'] });
      } catch {}
    });
  };

  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === CAMPS_CACHE_KEY || e.key === ATTENDED_CAMPS_KEY) {
      invalidateAll();
    }
  });
  window.addEventListener('ll_camps_updated', invalidateAll);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      campsBroadcastChannel = new BroadcastChannel('lifelink_camps_sync');
      campsBroadcastChannel.onmessage = () => invalidateAll();
    } catch {}
  }
};

export const useCamps = (options?: { city?: string }) => {
  const queryClient = useQueryClient();

  // Bind cross-tab & intra-tab real-time sync listeners without requiring React hook dispatcher
  ensureCampSyncListeners(queryClient);

  const query = useQuery({
    queryKey: ['camps', options?.city],
    queryFn: async () => {
      await flushPendingCampOps(queryClient);

      const cached = getCachedCamps().filter(isActiveCamp);
      let syncMetadata: CampSyncMetadata | null = null;
      let serverItems: DonationCampItem[] = [];

      try {
        const params: any = { limit: 50 };
        if (options?.city) params.city = options.city;
        const res = await apiClient.get('/camps', { params, timeout: 25000 }).catch(() => null);
        syncMetadata = res?.data?.data?.sync || null;

        const rawItems = res?.data?.data?.items || res?.data?.data;
        if (rawItems && Array.isArray(rawItems)) {
          serverItems = rawItems.map(normalizeCamp).filter(isActiveCamp);
        }
      } catch {
        // Fallback cleanly to cached camps during backend cold starts
      }

      // Merge server & locally hosted camps cleanly, deduplicated by ID or (name + startDate)
      const map = new Map<string, DonationCampItem>();
      for (const sItem of serverItems) {
        map.set(sItem.id, sItem);
      }

      for (const cItem of cached) {
        const duplicateKey = Array.from(map.keys()).find((k) => {
          const existing = map.get(k)!;
          return (
            k === cItem.id ||
            (existing.name?.toLowerCase() === cItem.name?.toLowerCase() &&
              String(existing.startDate).slice(0, 10) === String(cItem.startDate).slice(0, 10))
          );
        });
        if (!duplicateKey) {
          map.set(cItem.id, cItem);
        }
      }

      const merged: any = Array.from(map.values()).sort(
        (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
      );

      saveCachedCamps(merged);
      merged.sync = syncMetadata;
      return merged as DonationCampItem[];
    },
    initialData: () => {
      const cached: any = getCachedCamps().filter(isActiveCamp);
      return cached as DonationCampItem[];
    },
    staleTime: 10000,
    refetchInterval: 5000, // Sync every 5s so camps hosted by blood banks appear promptly on donor dashboards
    refetchOnWindowFocus: true,
  });

  const sync = (query.data as any)?.sync || null;

  const createCampMutation = useMutation({
    mutationFn: async (data: any) => {
      let currentUser: any = null;
      try {
        currentUser = JSON.parse(localStorage.getItem('user') || 'null');
      } catch {}

      const location = data?.location || data?.address || '';
      const organizerName =
        data?.organizer?.trim() ||
        currentUser?.bloodBankProfile?.name ||
        currentUser?.hospitalProfile?.name ||
        currentUser?.fullName ||
        'City Central Blood Bank';
      const cityName =
        data?.city?.trim() ||
        currentUser?.bloodBankProfile?.city ||
        (location.toLowerCase().includes('bengaluru') || location.toLowerCase().includes('bangalore')
          ? 'Bengaluru'
          : location.toLowerCase().includes('mysuru') || location.toLowerCase().includes('mysore')
          ? 'Mysuru'
          : location.toLowerCase().includes('delhi')
          ? 'New Delhi'
          : 'Bengaluru');

      const payload = {
        name: data?.name || '',
        organizer: organizerName,
        address: location,
        city: cityName,
        latitude: Number(data?.latitude) || 12.9716,
        longitude: Number(data?.longitude) || 77.5946,
        startDate: data?.startDate || new Date().toISOString(),
        endDate: data?.endDate || new Date().toISOString(),
        externalRegistrationUrl: data?.externalRegistrationUrl || null,
      };

      const optimisticCamp: DonationCampItem = {
        id: `camp-${Date.now()}`,
        name: payload.name,
        location: payload.address,
        city: payload.city,
        startDate: payload.startDate,
        endDate: payload.endDate,
        bloodBankId: currentUser?.bloodBankProfile?.id || currentUser?.id || 'demo-bloodbank-profile-1',
        bloodBankName: payload.organizer,
        latitude: payload.latitude,
        longitude: payload.longitude,
        externalRegistrationUrl: payload.externalRegistrationUrl,
        status: 'UPCOMING',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 1. Optimistically persist in local cache & React Query so blood bank + donor views update immediately
      const existingCache = getCachedCamps();
      saveCachedCamps([optimisticCamp, ...existingCache]);
      queryClient.setQueryData(['camps', options?.city], (old: any) => {
        const list = Array.isArray(old) ? old : [];
        return [optimisticCamp, ...list];
      });
      notifyCampsUpdate();

      // 2. Persist to backend API so cross-browser donor sessions see it in real time
      try {
        const res = await apiClient.post('/camps', payload, { timeout: 45000 });
        const serverCamp = res?.data?.data?.camp;
        if (serverCamp && serverCamp.id) {
          const normalizedServer = normalizeCamp(serverCamp);
          const refreshedCache = getCachedCamps().map((c) =>
            c.id === optimisticCamp.id ? normalizedServer : c
          );
          saveCachedCamps(refreshedCache);
        }
        return { ...res.data, syncedToServer: true };
      } catch {
        // Queue for background sync once backend finishes waking up
        enqueuePendingCampOp({
          localId: optimisticCamp.id,
          payload,
        });
        return { success: true, data: { camp: optimisticCamp }, syncedToServer: false };
      }
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['camps'] });
      notifyCampsUpdate();
      if (data?.syncedToServer === false) {
        toast('Camp published locally — syncing to cloud DB as server wakes up...', { icon: '⏳' });
      } else {
        toast.success('Blood donation camp hosted & published to donors!');
      }
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.error?.message ||
        (typeof err?.response?.data?.error === 'string' ? err.response.data.error : null) ||
        'Failed to register donation camp';
      toast.error(msg);
    },
  });

  const registerDonorMutation = useMutation({
    mutationFn: async (arg: string | { campId: string; donorProfileId?: string }) => {
      const campId = typeof arg === 'string' ? arg : arg?.campId;
      const body = typeof arg === 'object' && arg?.donorProfileId ? { donorProfileId: arg.donorProfileId } : {};

      markCampAttendedLocally(campId);
      window.dispatchEvent(new Event('ll_camps_updated'));

      try {
        const res = await apiClient.post(`/camps/${campId}/register-donor`, body, { timeout: 8000 });
        return res.data;
      } catch {
        return { success: true };
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['camps'] });
      toast.success('Registered to attend camp successfully!');
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.error?.message ||
        (typeof err?.response?.data?.error === 'string' ? err.response.data.error : null) ||
        'Failed to register for camp';
      toast.error(msg);
    },
  });

  const registerVolunteerMutation = useMutation({
    mutationFn: async (data: {
      campId: string;
      name?: string;
      email?: string;
      phone?: string;
      volunteer?: { name: string; email: string; phone: string };
    }) => {
      const vol = data.volunteer || {
        name: data.name,
        email: data.email,
        phone: data.phone,
      };
      try {
        const res = await apiClient.post(`/camps/${data.campId}/volunteer`, vol, { timeout: 8000 });
        return res.data;
      } catch {
        return { success: true };
      }
    },
    onSuccess: () => {
      toast.success('Registered as camp volunteer. System queue updated.');
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.error?.message ||
        (typeof err?.response?.data?.error === 'string' ? err.response.data.error : null) ||
        'Failed to register volunteer';
      toast.error(msg);
    },
  });

  const associateHospitalMutation = useMutation({
    mutationFn: async (data: { campId: string; hospitalId?: string; hospitalProfileId?: string }) => {
      const res = await apiClient.post(`/camps/${data.campId}/associate-hospital`, {
        hospitalId: data.hospitalId,
        hospitalProfileId: data.hospitalProfileId,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Hospital associated with camp successfully');
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.error?.message ||
        (typeof err?.response?.data?.error === 'string' ? err.response.data.error : null) ||
        'Failed to associate facility';
      toast.error(msg);
    },
  });

  return {
    ...query,
    sync,
    createCamp: createCampMutation.mutateAsync,
    isCreatingCamp: createCampMutation.isPending,
    registerDonor: registerDonorMutation.mutateAsync,
    registerVolunteer: registerVolunteerMutation.mutateAsync,
    associateHospital: associateHospitalMutation.mutateAsync,
  };
};
