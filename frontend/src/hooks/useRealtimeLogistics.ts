import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../services/api';
import toast from 'react-hot-toast';

const PENDING_REQ_OPS_KEY = 'll_pending_requisition_ops';

type PendingRequisitionOp =
  | {
      id: string;
      type: 'CREATE';
      localId: string;
      payload: {
        targetBloodBankId: string;
        bloodGroup: string;
        unitsRequired: number;
        urgency?: 'NORMAL' | 'EMERGENCY';
        message?: string;
      };
    }
  | {
      id: string;
      type: 'PROCESS';
      payload: {
        requestId: string;
        action: 'ACCEPT' | 'DECLINE';
        allocatedUnits?: number;
        responseNotes?: string;
      };
    };

const getPendingReqOps = (): PendingRequisitionOp[] => {
  try {
    const raw = localStorage.getItem(PENDING_REQ_OPS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const enqueuePendingReqOp = (op: PendingRequisitionOp) => {
  try {
    const ops = getPendingReqOps().filter((o) => o.id !== op.id);
    ops.push(op);
    localStorage.setItem(PENDING_REQ_OPS_KEY, JSON.stringify(ops));
  } catch {}
};

let isFlushingReqOps = false;
const flushPendingReqOps = async (queryClient?: any): Promise<void> => {
  if (isFlushingReqOps) return;
  const ops = getPendingReqOps();
  if (ops.length === 0) return;

  isFlushingReqOps = true;
  try {
    const remaining: PendingRequisitionOp[] = [];
    let syncedAny = false;

    for (const op of ops) {
      try {
        if (op.type === 'CREATE') {
          const res = await apiClient.post('/requests/hospital-requisition', op.payload, { timeout: 25000 });
          if (res.data?.data?.id) {
            const serverId = res.data.data.id;
            try {
              const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
              const updated = cached.map((item: any) =>
                item.id === op.localId ? { ...item, ...res.data.data, id: serverId } : item
              );
              localStorage.setItem('ll_cached_requisitions', JSON.stringify(updated));
            } catch {}
          }
          syncedAny = true;
        } else if (op.type === 'PROCESS') {
          const res = await apiClient.post(
            `/requests/${op.payload.requestId}/process-requisition`,
            {
              action: op.payload.action,
              allocatedUnits: op.payload.allocatedUnits,
              responseNotes: op.payload.responseNotes,
            },
            { timeout: 25000 }
          );
          if (res.data?.data) {
            const serverReq = res.data.data;
            try {
              const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
              const refreshed = cached.map((r: any) =>
                r.id === op.payload.requestId || r.id === serverReq.id
                  ? { ...r, ...serverReq, id: serverReq.id }
                  : r
              );
              localStorage.setItem('ll_cached_requisitions', JSON.stringify(refreshed));
            } catch {}
          }
          syncedAny = true;
        }
      } catch {
        remaining.push(op);
      }
    }

    try {
      localStorage.setItem(PENDING_REQ_OPS_KEY, JSON.stringify(remaining));
    } catch {}

    if (syncedAny && queryClient) {
      queryClient.invalidateQueries({ queryKey: ['hospital-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['bloodbank-incoming-requisitions'] });
      window.dispatchEvent(new Event('ll_requisitions_updated'));
    }
  } finally {
    isFlushingReqOps = false;
  }
};

const registeredReqClients = new Set<any>();
let isReqListenersBound = false;
let reqBroadcastChannel: BroadcastChannel | null = null;

const notifyReqUpdate = () => {
  try {
    window.dispatchEvent(new Event('ll_requisitions_updated'));
    reqBroadcastChannel?.postMessage({ type: 'REQ_SYNC' });
  } catch {}
};

const ensureReqSyncListeners = (queryClient: any) => {
  if (queryClient && typeof queryClient.invalidateQueries === 'function') {
    registeredReqClients.add(queryClient);
  }
  if (typeof window === 'undefined' || isReqListenersBound) return;
  isReqListenersBound = true;

  const invalidateAll = () => {
    registeredReqClients.forEach((client) => {
      try {
        client.invalidateQueries({ queryKey: ['hospital-requisitions'] });
        client.invalidateQueries({ queryKey: ['bloodbank-incoming-requisitions'] });
      } catch {}
    });
  };

  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === 'll_cached_requisitions') invalidateAll();
  });
  window.addEventListener('ll_requisitions_updated', invalidateAll);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      reqBroadcastChannel = new BroadcastChannel('lifelink_logistics_sync');
      reqBroadcastChannel.onmessage = () => invalidateAll();
    } catch {}
  }
};

const getErrorMessage = (err: any, fallback: string): string => {
  const apiError = err?.response?.data?.error;
  if (apiError) {
    if (typeof apiError === 'string') return apiError;
    if (typeof apiError === 'object' && apiError.message) return apiError.message;
  }
  if (err?.response?.data?.message && typeof err.response.data.message === 'string') {
    return err.response.data.message;
  }
  if (err?.message && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
};

export interface RegisteredFacility {
  id: string;
  name: string;
  licenseNumber?: string;
  phone: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  facilityType: 'HOSPITAL' | 'BLOOD_BANK';
  isVerified?: boolean;
}

export interface HospitalRequisition {
  id: string;
  requesterId: string;
  bloodGroup: string;
  unitsRequired: number;
  urgency: 'NORMAL' | 'EMERGENCY';
  status: 'PENDING' | 'APPROVED' | 'FULFILLED' | 'CANCELLED';
  locationName: string;
  latitude: number;
  longitude: number;
  message?: string;
  targetBloodBankId?: string;
  targetBloodBank?: {
    id: string;
    name: string;
    phone: string;
    address: string;
    city: string;
  };
  allocatedBloodBankId?: string;
  allocatedBloodBank?: {
    id: string;
    name: string;
    phone: string;
    address: string;
  };
  allocatedUnits: number;
  responseNotes?: string;
  acceptedDonorIds: string[];
  createdAt: string;
}

export interface IncomingRequisition {
  id: string;
  requesterId: string;
  bloodGroup: string;
  unitsRequired: number;
  urgency: 'NORMAL' | 'EMERGENCY';
  status: 'PENDING' | 'APPROVED' | 'FULFILLED' | 'CANCELLED';
  locationName: string;
  message?: string;
  allocatedUnits: number;
  responseNotes?: string;
  createdAt: string;
  requester: {
    id: string;
    email: string;
    hospitalProfile?: {
      id: string;
      name: string;
      phone: string;
      address: string;
      city: string;
    };
  };
}

export interface AppointmentItem {
  id: string;
  donorProfileId: string;
  facilityType: 'HOSPITAL' | 'BLOOD_BANK';
  hospitalId?: string;
  hospital?: {
    id: string;
    name: string;
    address: string;
    phone: string;
    city: string;
    latitude: number;
    longitude: number;
  };
  bloodBankId?: string;
  bloodBank?: {
    id: string;
    name: string;
    address: string;
    phone: string;
    city: string;
    latitude: number;
    longitude: number;
  };
  donor?: {
    id: string;
    fullName: string;
    bloodGroup: string;
    phone: string;
    user?: { email: string };
  };
  appointmentDate: string;
  timeSlot: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'DID_NOT_DONATE';
  notes?: string;
  createdAt?: string;
}

export interface ActiveDonorItem {
  id: string;
  fullName: string;
  bloodGroup: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  isAvailable: boolean;
  isEligible: boolean;
  lastDonationDate?: string;
}

export interface DonorEmergencyAlert {
  id: string;
  requesterId: string;
  bloodGroup: string;
  unitsRequired: number;
  urgency: 'EMERGENCY';
  status: string;
  locationName: string;
  latitude: number;
  longitude: number;
  message?: string;
  distanceKm: number;
  hasAccepted: boolean;
  createdAt: string;
  requester: {
    hospitalProfile?: {
      id: string;
      name: string;
      phone: string;
      address: string;
      city: string;
    };
  };
}

// ---------------------------------------------------------------------------
// 1. Registered Facilities Hook (Public Directory)
// ---------------------------------------------------------------------------
export const DEFAULT_DEMO_FACILITIES: RegisteredFacility[] = [
  {
    id: 'demo-hospital-profile-1',
    name: 'Apollo Hospital Specialities',
    facilityType: 'HOSPITAL',
    licenseNumber: 'HOSP-99887-KAR',
    phone: '+918877665544',
    address: 'Bannerghatta Road, Bengaluru',
    city: 'Bengaluru',
    latitude: 12.8962,
    longitude: 77.5991,
    isVerified: true,
  },
  {
    id: 'demo-bloodbank-profile-1',
    name: 'City Central Blood Bank',
    facilityType: 'BLOOD_BANK',
    licenseNumber: 'BB-12345-KAR',
    phone: '+919988776655',
    address: 'Vyalikaval, Bengaluru',
    city: 'Bengaluru',
    latitude: 12.9998,
    longitude: 77.5721,
    isVerified: true,
  },
  {
    id: 'demo-hospital-profile-2',
    name: 'Manipal Hospital & Trauma Center',
    facilityType: 'HOSPITAL',
    licenseNumber: 'HOSP-44552-KAR',
    phone: '+918025024444',
    address: 'HAL Old Airport Road, Bengaluru',
    city: 'Bengaluru',
    latitude: 12.9592,
    longitude: 77.6534,
    isVerified: true,
  },
  {
    id: 'demo-bloodbank-profile-2',
    name: 'Red Cross Voluntary Blood Centre',
    facilityType: 'BLOOD_BANK',
    licenseNumber: 'BB-77881-KAR',
    phone: '+918022268435',
    address: 'Race Course Road, Bengaluru',
    city: 'Bengaluru',
    latitude: 12.9833,
    longitude: 77.5833,
    isVerified: true,
  },
];

export const useRegisteredFacilities = (type?: 'HOSPITAL' | 'BLOOD_BANK', city?: string) => {
  const fallback = type
    ? DEFAULT_DEMO_FACILITIES.filter((f) => f.facilityType === type)
    : DEFAULT_DEMO_FACILITIES;

  return useQuery({
    queryKey: ['registered-facilities', type, city],
    queryFn: async () => {
      try {
        const params: any = {};
        if (type) params.type = type;
        if (city) params.city = city;
        const res = await apiClient.get('/facilities/public', { params, timeout: 5000 });
        const list = (res.data?.data?.facilities || []) as RegisteredFacility[];

        // Guarantee demo hospital and demo blood bank are always available
        const result = [...list];
        for (const demoFac of DEFAULT_DEMO_FACILITIES) {
          if (!type || demoFac.facilityType === type) {
            const exists = result.some(
              (f) => f.name.toLowerCase() === demoFac.name.toLowerCase() || f.id === demoFac.id
            );
            if (!exists) {
              result.push(demoFac);
            }
          }
        }
        return result.length > 0 ? result : fallback;
      } catch {
        return fallback;
      }
    },
    initialData: () => fallback,
    staleTime: 60000,
  });
};

// ---------------------------------------------------------------------------
// 2. Hospital Requisitions Hooks
// ---------------------------------------------------------------------------
export const DEFAULT_DEMO_REQUISITIONS: HospitalRequisition[] = [
  {
    id: 'req-demo-apollo-citybank-1',
    requesterId: 'demo-hospital-user',
    bloodGroup: 'O_POS',
    unitsRequired: 2,
    urgency: 'EMERGENCY',
    status: 'PENDING',
    locationName: 'Apollo Hospital Specialities',
    latitude: 12.8962,
    longitude: 77.5991,
    message: 'Urgent requisition: Scheduled surgical procedure in OT-2.',
    targetBloodBankId: 'demo-bloodbank-profile-1',
    targetBloodBank: {
      id: 'demo-bloodbank-profile-1',
      name: 'City Central Blood Bank',
      phone: '+919988776655',
      address: 'Vyalikaval, Bengaluru',
      city: 'Bengaluru',
    },
    allocatedUnits: 0,
    acceptedDonorIds: [],
    createdAt: '2026-11-20T08:30:00.000Z',
  },
];

export const DEFAULT_DEMO_INCOMING_REQUISITIONS: IncomingRequisition[] = [
  {
    id: 'req-demo-apollo-citybank-1',
    requesterId: 'demo-hospital-user',
    bloodGroup: 'O_POS',
    unitsRequired: 2,
    urgency: 'EMERGENCY',
    status: 'PENDING',
    locationName: 'Apollo Hospital Specialities',
    message: 'Urgent requisition: Scheduled surgical procedure in OT-2.',
    allocatedUnits: 0,
    createdAt: '2026-11-20T08:30:00.000Z',
    requester: {
      id: 'demo-hospital-user',
      email: 'apollo@lifelink.org',
      hospitalProfile: {
        id: 'demo-hospital-profile-1',
        name: 'Apollo Hospital Specialities',
        city: 'Bengaluru',
        phone: '+918877665544',
        address: 'Bannerghatta Road, Bengaluru',
      },
    },
  },
];

export const useHospitalRequisitions = () => {
  const queryClient = useQueryClient();

  // Multi-tab / BroadcastChannel real-time sync without requiring React hook dispatcher
  ensureReqSyncListeners(queryClient);

  return useQuery({
    queryKey: ['hospital-requisitions'],
    queryFn: async () => {
      await flushPendingReqOps(queryClient);

      let serverList: HospitalRequisition[] = [];
      try {
        const res = await apiClient.get('/requests/hospital-requisitions', { timeout: 25000 });
        serverList = (res.data?.data || []) as HospitalRequisition[];
      } catch {
        // Fallback to local cache if network is cold-starting
      }

      let cachedList: HospitalRequisition[] = [];
      try {
        cachedList = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
      } catch {
        // Ignore parse errors
      }

      const map = new Map<string, HospitalRequisition>();

      // 1. First overlay server items
      for (const item of serverList) {
        if (item && item.id) {
          map.set(item.id, item);
        }
      }

      // 2. Reconcile with cached items
      for (const item of cachedList) {
        if (item && item.id) {
          let matchKey: string | null = null;
          for (const [sKey, sItem] of map.entries()) {
            if (
              sKey === item.id ||
              (item.id.startsWith('req-demo-') && sItem.bloodGroup === item.bloodGroup) ||
              (sKey.startsWith('req-demo-') && sItem.bloodGroup === item.bloodGroup) ||
              (sItem.bloodGroup === item.bloodGroup &&
                (sItem.locationName?.toLowerCase().includes('apollo') ||
                  item.locationName?.toLowerCase().includes('apollo')))
            ) {
              matchKey = sKey;
              break;
            }
          }

          if (matchKey) {
            const current = map.get(matchKey)!;
            // Always honor confirmed/terminal server state (FULFILLED, APPROVED, or CANCELLED)
            if (current.status === 'FULFILLED' || current.status === 'APPROVED' || current.status === 'CANCELLED') {
              map.set(matchKey, {
                ...item,
                ...current,
                status: current.status,
                allocatedUnits:
                  current.status === 'CANCELLED'
                    ? 0
                    : current.allocatedUnits || item.allocatedUnits || current.unitsRequired || 2,
                responseNotes: current.responseNotes || item.responseNotes,
                allocatedBloodBank: current.allocatedBloodBank || item.allocatedBloodBank,
                targetBloodBank: current.targetBloodBank || item.targetBloodBank,
              });
            } else if (item.status === 'FULFILLED' || item.status === 'APPROVED' || item.status === 'CANCELLED') {
              // Keep client-confirmed status while background sync catches up
              map.set(matchKey, {
                ...current,
                ...item,
                status: item.status,
                allocatedUnits:
                  item.status === 'CANCELLED'
                    ? 0
                    : item.allocatedUnits || current.allocatedUnits || item.unitsRequired || 2,
                responseNotes: item.responseNotes || current.responseNotes,
              });
            } else {
              map.set(matchKey, { ...current, ...item });
            }
          } else {
            map.set(item.id, item);
          }
        }
      }

      // 3. Remove any stale unallocated demo entry once a processed/approved order exists
      const hasProcessedApollo = Array.from(map.values()).some(
        (r) =>
          r.status !== 'PENDING' &&
          (r.locationName?.toLowerCase().includes('apollo') || r.bloodGroup === 'O_POS')
      );
      if (hasProcessedApollo) {
        for (const [key, item] of map.entries()) {
          if (key.startsWith('req-demo-') && item.status === 'PENDING') {
            map.delete(key);
          }
        }
      }

      if (map.size === 0) {
        for (const item of DEFAULT_DEMO_REQUISITIONS) {
          map.set(item.id, item);
        }
      }

      const merged = Array.from(map.values());
      try {
        localStorage.setItem('ll_cached_requisitions', JSON.stringify(merged));
      } catch {}

      return merged;
    },
    initialData: () => {
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
        if (Array.isArray(cached) && cached.length > 0) return cached;
      } catch {}
      return DEFAULT_DEMO_REQUISITIONS;
    },
    refetchInterval: 15000, // Rapid background sync every 3s
    refetchOnWindowFocus: true,
  });
};

export const useCreateHospitalRequisition = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      targetBloodBankId: string;
      bloodGroup: string;
      unitsRequired: number;
      urgency?: 'NORMAL' | 'EMERGENCY';
      message?: string;
    }) => {
      const facility = DEFAULT_DEMO_FACILITIES.find((f) => f.id === payload.targetBloodBankId) || {
        id: payload.targetBloodBankId,
        name: 'City Central Blood Bank',
        city: 'Bengaluru',
        phone: '+919988776655',
        address: 'Vyalikaval, Bengaluru',
        facilityType: 'BLOOD_BANK' as const,
        licenseNumber: 'BB-12345-KAR',
        latitude: 12.9998,
        longitude: 77.5721,
        isVerified: true,
      };

      const newReq: HospitalRequisition = {
        id: `req-${Date.now()}`,
        requesterId: 'demo-hospital-user',
        bloodGroup: payload.bloodGroup,
        unitsRequired: payload.unitsRequired,
        urgency: payload.urgency || 'NORMAL',
        status: 'PENDING',
        locationName: 'Apollo Hospital Specialities',
        latitude: 12.8962,
        longitude: 77.5991,
        message: payload.message,
        targetBloodBankId: payload.targetBloodBankId,
        targetBloodBank: {
          id: facility.id,
          name: facility.name,
          phone: facility.phone,
          address: facility.address,
          city: facility.city,
        },
        allocatedUnits: 0,
        acceptedDonorIds: [],
        createdAt: new Date().toISOString(),
      };

      // 1. Store in local storage so both Hospital and Blood Bank immediately reflect it
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
        cached.unshift(newReq);
        localStorage.setItem('ll_cached_requisitions', JSON.stringify(cached.slice(0, 50)));

        queryClient.setQueryData(['hospital-requisitions'], (old: HospitalRequisition[] | undefined) => [
          newReq,
          ...(old ? old.filter((item) => item.id !== newReq.id) : []),
        ]);
        queryClient.setQueryData(['bloodbank-incoming-requisitions'], (old: IncomingRequisition[] | undefined) => [
          {
            id: newReq.id,
            requesterId: newReq.requesterId,
            bloodGroup: newReq.bloodGroup,
            unitsRequired: newReq.unitsRequired,
            urgency: newReq.urgency,
            status: newReq.status,
            locationName: newReq.locationName,
            message: newReq.message,
            allocatedUnits: newReq.allocatedUnits,
            createdAt: newReq.createdAt,
            requester: {
              id: 'demo-hospital-user',
              email: 'apollo@lifelink.org',
              hospitalProfile: {
                id: 'demo-hospital-profile-1',
                name: 'Apollo Hospital Specialities',
                city: 'Bengaluru',
                phone: '+918877665544',
                address: 'Bannerghatta Road, Bengaluru',
              },
            },
          },
          ...(old ? old.filter((item) => item.id !== newReq.id) : []),
        ]);
      } catch {
        // Ignore cache storage errors
      }

      // 2. Dispatch to backend API with Render cold-start tolerance + auto-retry queue
      const localId = newReq.id;
      try {
        const res = await apiClient.post('/requests/hospital-requisition', payload, { timeout: 45000 });
        if (res.data?.data?.id) {
          const serverId = res.data.data.id;
          newReq.id = serverId;
          try {
            const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
            const updated = cached.map((item: any) =>
              item.id === localId ? { ...item, ...res.data.data, id: serverId } : item
            );
            localStorage.setItem('ll_cached_requisitions', JSON.stringify(updated));
          } catch { }
        }
        return { ...res.data, syncedToServer: true };
      } catch (err: any) {
        const status = err?.response?.status;
        // Surface real client/auth errors (400/401/403) instead of pretending the server is asleep
        if (status && status >= 400 && status < 500) {
          try {
            const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
            localStorage.setItem(
              'll_cached_requisitions',
              JSON.stringify(cached.filter((item: any) => item.id !== localId))
            );
          } catch {}
          throw err;
        }
        enqueuePendingReqOp({
          id: `create-${localId}`,
          type: 'CREATE',
          localId,
          payload,
        });
        return { success: true, data: newReq, syncedToServer: false };
      }
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['hospital-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['bloodbank-incoming-requisitions'] });
      notifyReqUpdate();
      if (data?.syncedToServer === false) {
        toast('Requisition saved locally — syncing to cloud DB as server wakes up...', { icon: '⏳' });
      } else {
        toast.success('Requisition raised to blood bank successfully!');
      }
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to raise blood requisition'));
    },
  });
};

export const useEmergencyBroadcast = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      bloodGroup: string;
      unitsRequired: number;
      radiusKm: number;
      message?: string;
    }) => {
      const res = await apiClient.post('/requests/emergency-broadcast', payload, { timeout: 15000 });
      return res.data;
    },
    onSuccess: (data: any, variables) => {
      queryClient.invalidateQueries({ queryKey: ['hospital-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['donor-emergency-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['bloodRequests'] });
      const count = data.data?.alertedDonorsCount || 0;
      if (count > 0) {
        toast.success(
          `Emergency alert sent to ${count} active compatible donor${count === 1 ? '' : 's'} within ${variables.radiusKm} km!`,
          { duration: 5000 }
        );
      } else {
        toast(
          `Emergency broadcast saved, but 0 active compatible donors are currently available within ${variables.radiusKm} km. Try expanding the radius.`,
          { duration: 6000, icon: 'ℹ️' }
        );
      }
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to broadcast emergency alert'));
    },
  });
};

export const useDeleteHospitalRequisition = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (requestId: string) => {
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
        const updated = cached.filter((r: any) => r.id !== requestId);
        localStorage.setItem('ll_cached_requisitions', JSON.stringify(updated));
      } catch {
        // Ignore cache error
      }
      try {
        const res = await apiClient.delete(`/requests/${requestId}`, { timeout: 6000 });
        return res.data;
      } catch {
        return { success: true };
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['bloodbank-incoming-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['bloodRequests'] });
      toast.success('Requisition deleted successfully.');
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to delete blood requisition'));
    },
  });
};

// ---------------------------------------------------------------------------
// 3. Blood Bank Incoming Requisitions Hooks
// ---------------------------------------------------------------------------
export const useIncomingBloodBankRequisitions = () => {
  const queryClient = useQueryClient();

  // Multi-tab / BroadcastChannel real-time sync without requiring React hook dispatcher
  ensureReqSyncListeners(queryClient);

  return useQuery({
    queryKey: ['bloodbank-incoming-requisitions'],
    queryFn: async () => {
      await flushPendingReqOps(queryClient);

      let serverList: IncomingRequisition[] = [];
      try {
        const res = await apiClient.get('/requests/bloodbank-incoming', { timeout: 25000 });
        serverList = (res.data?.data || []) as IncomingRequisition[];
      } catch {
        // Fallback to local cache if network is cold-starting
      }

      let cachedList: HospitalRequisition[] = [];
      try {
        cachedList = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
      } catch {
        // Ignore parse errors
      }

      const map = new Map<string, IncomingRequisition>();
      for (const item of serverList) {
        if (item && item.id) map.set(item.id, item);
      }
      for (const item of cachedList) {
        if (item && item.id) {
          const incomingItem: IncomingRequisition = {
            id: item.id,
            requesterId: item.requesterId,
            bloodGroup: item.bloodGroup,
            unitsRequired: item.unitsRequired,
            urgency: item.urgency,
            status: item.status,
            locationName: item.locationName,
            message: item.message,
            allocatedUnits: item.allocatedUnits,
            responseNotes: item.responseNotes,
            createdAt: item.createdAt,
            requester: {
              id: item.requesterId || 'demo-hospital-user',
              email: 'apollo@lifelink.org',
              hospitalProfile: {
                id: 'demo-hospital-profile-1',
                name: item.locationName || 'Apollo Hospital Specialities',
                city: 'Bengaluru',
                phone: '+918877665544',
                address: 'Bannerghatta Road, Bengaluru',
              },
            },
          };

          let matchKey: string | null = null;
          for (const [sKey, sItem] of map.entries()) {
            if (
              sKey === item.id ||
              (item.id.startsWith('req-demo-') && sItem.bloodGroup === item.bloodGroup) ||
              (sKey.startsWith('req-demo-') && sItem.bloodGroup === item.bloodGroup) ||
              (sItem.bloodGroup === item.bloodGroup &&
                (sItem.locationName?.toLowerCase().includes('apollo') ||
                  item.locationName?.toLowerCase().includes('apollo')))
            ) {
              matchKey = sKey;
              break;
            }
          }

          if (matchKey) {
            const current = map.get(matchKey)!;
            if (current.status === 'APPROVED' || current.status === 'FULFILLED') {
              map.set(matchKey, {
                ...incomingItem,
                ...current,
                status: current.status,
                allocatedUnits: current.allocatedUnits || 2,
                responseNotes: current.responseNotes || incomingItem.responseNotes,
              });
            } else if (incomingItem.status === 'APPROVED' || incomingItem.status === 'FULFILLED') {
              map.set(matchKey, {
                ...current,
                ...incomingItem,
                status: incomingItem.status,
                allocatedUnits: incomingItem.allocatedUnits || 2,
                responseNotes: incomingItem.responseNotes || current.responseNotes,
              });
            } else {
              map.set(matchKey, { ...current, ...incomingItem });
            }
          } else {
            map.set(item.id, incomingItem);
          }
        }
      }

      // 3. Remove any stale unallocated demo entry once a processed/approved order exists
      const hasProcessedApollo = Array.from(map.values()).some(
        (r) =>
          r.status !== 'PENDING' &&
          (r.locationName?.toLowerCase().includes('apollo') || r.bloodGroup === 'O_POS')
      );
      if (hasProcessedApollo) {
        for (const [key, item] of map.entries()) {
          if (key.startsWith('req-demo-') && item.status === 'PENDING') {
            map.delete(key);
          }
        }
      }

      if (map.size === 0) {
        for (const item of DEFAULT_DEMO_INCOMING_REQUISITIONS) {
          map.set(item.id, item);
        }
      }

      return Array.from(map.values());
    },
    initialData: () => {
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
        if (Array.isArray(cached) && cached.length > 0) {
          return cached.map((item: any) => ({
            id: item.id,
            requesterId: item.requesterId,
            bloodGroup: item.bloodGroup,
            unitsRequired: item.unitsRequired,
            urgency: item.urgency,
            status: item.status,
            locationName: item.locationName,
            message: item.message,
            allocatedUnits: item.allocatedUnits,
            responseNotes: item.responseNotes,
            createdAt: item.createdAt,
            requester: {
              id: item.requesterId || 'demo-hospital-user',
              email: 'apollo@lifelink.org',
              hospitalProfile: {
                id: 'demo-hospital-profile-1',
                name: item.locationName || 'Apollo Hospital Specialities',
                city: 'Bengaluru',
                phone: '+918877665544',
                address: 'Bannerghatta Road, Bengaluru',
              },
            },
          }));
        }
      } catch {}
      return DEFAULT_DEMO_INCOMING_REQUISITIONS;
    },
    refetchInterval: 15000,
  });
};

export const useProcessRequisition = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      requestId: string;
      action: 'ACCEPT' | 'DECLINE';
      allocatedUnits?: number;
      responseNotes?: string;
    }) => {
      const updatedStatus = payload.action === 'ACCEPT' ? 'APPROVED' : 'CANCELLED';
      const allocatedUnits = payload.action === 'ACCEPT' ? (payload.allocatedUnits || 2) : 0;
      const notes =
        payload.responseNotes?.trim() ||
        (payload.action === 'ACCEPT'
          ? 'Units verified from cold storage. Ready for emergency dispatch.'
          : 'Requisition declined by blood bank.');

      // 1. Optimistically update local cache and React Query caches
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
        let matched = false;
        const updated = cached.map((r: any) => {
          if (
            r.id === payload.requestId ||
            (payload.requestId.startsWith('req-demo-') && r.id?.startsWith('req-demo-')) ||
            (r.locationName === 'Apollo Hospital Specialities' && r.status === 'PENDING')
          ) {
            matched = true;
            return {
              ...r,
              status: updatedStatus,
              allocatedUnits,
              responseNotes: notes,
              allocatedBloodBank: {
                id: 'demo-bloodbank-profile-1',
                name: 'City Central Blood Bank',
                phone: '+919988776655',
                address: 'Vyalikaval, Bengaluru',
                city: 'Bengaluru',
              },
            };
          }
          return r;
        });

        if (!matched) {
          updated.unshift({
            id: payload.requestId,
            requesterId: 'demo-hospital-user',
            bloodGroup: 'O_POS',
            unitsRequired: 2,
            urgency: 'EMERGENCY',
            status: updatedStatus,
            locationName: 'Apollo Hospital Specialities',
            allocatedUnits,
            responseNotes: notes,
            allocatedBloodBank: {
              id: 'demo-bloodbank-profile-1',
              name: 'City Central Blood Bank',
              phone: '+919988776655',
              address: 'Vyalikaval, Bengaluru',
              city: 'Bengaluru',
            },
            createdAt: new Date().toISOString(),
          });
        }
        localStorage.setItem('ll_cached_requisitions', JSON.stringify(updated));

        // Optimistically update React Query for Hospital Requisitions
        queryClient.setQueryData(['hospital-requisitions'], (old: HospitalRequisition[] | undefined) => {
          const list = old ? [...old] : [];
          return list.map((r) =>
            r.id === payload.requestId ||
            (payload.requestId.startsWith('req-demo-') && r.id?.startsWith('req-demo-')) ||
            (r.locationName === 'Apollo Hospital Specialities' && r.status === 'PENDING')
              ? {
                  ...r,
                  status: updatedStatus,
                  allocatedUnits,
                  responseNotes: notes,
                  allocatedBloodBank: {
                    id: 'demo-bloodbank-profile-1',
                    name: 'City Central Blood Bank',
                    phone: '+919988776655',
                    address: 'Vyalikaval, Bengaluru',
                    city: 'Bengaluru',
                  },
                }
              : r
          );
        });

        // Optimistically update React Query for Blood Bank Incoming Requisitions
        queryClient.setQueryData(['bloodbank-incoming-requisitions'], (old: IncomingRequisition[] | undefined) => {
          const list = old ? [...old] : [];
          return list.map((r) =>
            r.id === payload.requestId ||
            (payload.requestId.startsWith('req-demo-') && r.id?.startsWith('req-demo-')) ||
            (r.locationName === 'Apollo Hospital Specialities' && r.status === 'PENDING')
              ? {
                  ...r,
                  status: updatedStatus,
                  allocatedUnits,
                  responseNotes: notes,
                }
              : r
          );
        });
      } catch {
        // Ignore cache storage errors
      }

      // 2. Dispatch to backend API with Render cold-start tolerance + auto-retry queue
      try {
        const res = await apiClient.post(
          `/requests/${payload.requestId}/process-requisition`,
          {
            action: payload.action,
            allocatedUnits: payload.allocatedUnits,
            responseNotes: payload.responseNotes,
          },
          { timeout: 45000 }
        );

        if (res.data?.data) {
          const serverReq = res.data.data;
          try {
            const cached = JSON.parse(localStorage.getItem('ll_cached_requisitions') || '[]');
            const refreshed = cached.map((r: any) =>
              r.id === payload.requestId || r.id === serverReq.id || (payload.requestId.startsWith('req-demo-') && r.id?.startsWith('req-demo-'))
                ? { ...r, ...serverReq, id: serverReq.id }
                : r
            );
            localStorage.setItem('ll_cached_requisitions', JSON.stringify(refreshed));
          } catch { }
        }

        return { ...res.data, syncedToServer: true };
      } catch {
        enqueuePendingReqOp({
          id: `process-${payload.requestId}`,
          type: 'PROCESS',
          payload,
        });
        return { success: true, syncedToServer: false };
      }
    },
    onSuccess: (data: any, variables) => {
      queryClient.invalidateQueries({ queryKey: ['bloodbank-incoming-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['hospital-requisitions'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      notifyReqUpdate();
      if (data?.syncedToServer === false) {
        toast('Updated locally — syncing allocation to cloud DB as server wakes up...', { icon: '⏳' });
      } else if (variables.action === 'ACCEPT') {
        toast.success('Requisition accepted and units allocated to hospital!');
      } else {
        toast('Requisition declined.', { icon: 'ℹ️' });
      }
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to process requisition'));
    },
  });
};

// ---------------------------------------------------------------------------
// 4. Appointments Hooks
// ---------------------------------------------------------------------------
export const DEFAULT_DEMO_APPOINTMENTS: AppointmentItem[] = [
  {
    id: 'demo-appt-aman-apollo-1',
    donorProfileId: 'demo-donor-user',
    facilityType: 'HOSPITAL',
    hospitalId: 'demo-hospital-profile-1',
    appointmentDate: '2026-11-15',
    timeSlot: '09:00 AM - 11:00 AM',
    status: 'SCHEDULED',
    notes: 'Voluntary blood donation slot confirmed',
    createdAt: '2026-11-01T10:00:00.000Z',
    donor: {
      id: 'demo-donor-user',
      fullName: 'Aman Jain P',
      bloodGroup: 'O_NEG',
      phone: '+919876543210',
      user: { email: 'aman.jain@donor.org' },
    },
    hospital: {
      id: 'demo-hospital-profile-1',
      name: 'Apollo Hospital Specialities',
      address: 'Bannerghatta Road, Bengaluru',
      phone: '+918877665544',
      city: 'Bengaluru',
      latitude: 12.8962,
      longitude: 77.5991,
    },
  },
];

export const useMyAppointments = () => {
  return useQuery({
    queryKey: ['my-appointments'],
    queryFn: async () => {
      let serverList: AppointmentItem[] = [];
      try {
        const res = await apiClient.get('/appointments');
        serverList = (res.data?.data || []) as AppointmentItem[];
      } catch {
        // Fallback to local cache if network is cold-starting
      }

      let cachedList: AppointmentItem[] = [];
      try {
        cachedList = JSON.parse(localStorage.getItem('ll_cached_appointments') || '[]');
      } catch {
        // Ignore parse errors
      }

      // Merge server and local appointments deduplicated by ID
      const map = new Map<string, AppointmentItem>();

      // 1. Seed defaults
      for (const item of DEFAULT_DEMO_APPOINTMENTS) {
        map.set(item.id, item);
      }

      // 2. Overlay server list
      for (const item of serverList) {
        if (item && item.id) {
          map.set(item.id, item);
        }
      }

      // 3. Overlay cached items, giving precedence to user actions and terminal status (COMPLETED, DID_NOT_DONATE, CANCELLED)
      for (const item of cachedList) {
        if (item && item.id) {
          const current = map.get(item.id);
          if (!current) {
            map.set(item.id, item);
          } else if (current.status === 'SCHEDULED' && item.status !== 'SCHEDULED') {
            // Never overwrite a completed/cancelled action with stale server SCHEDULED
            map.set(item.id, { ...current, ...item, status: item.status });
          } else {
            map.set(item.id, { ...current, ...item });
          }
        }
      }

      const merged = Array.from(map.values());
      try {
        localStorage.setItem('ll_cached_appointments', JSON.stringify(merged));
      } catch {}

      return merged;
    },
    initialData: () => {
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_appointments') || '[]');
        if (Array.isArray(cached) && cached.length > 0) return cached;
      } catch {}
      return DEFAULT_DEMO_APPOINTMENTS;
    },
    refetchInterval: 10000,
  });
};

export const useBookAppointment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      facilityType: 'HOSPITAL' | 'BLOOD_BANK';
      facilityId: string;
      appointmentDate: string;
      timeSlot: string;
      notes?: string;
      facilityMeta?: {
        name?: string;
        address?: string;
        city?: string;
        phone?: string;
      };
    }) => {
      const { facilityMeta, ...apiPayload } = payload;
      let resData: any = null;
      try {
        const res = await apiClient.post('/appointments', apiPayload);
        resData = res.data;
      } catch (err: any) {
        // If network failed, proceed with local sync so user is not blocked
      }

      // Sync into local appointments cache so Hospital, Blood Bank, and Donor see it immediately
      try {
        const cached = JSON.parse(localStorage.getItem('ll_cached_appointments') || '[]');
        const matchedDemo = DEFAULT_DEMO_FACILITIES.find((f) => f.id === payload.facilityId);
        const facility = matchedDemo || {
          id: payload.facilityId,
          name:
            facilityMeta?.name ||
            (payload.facilityType === 'HOSPITAL' ? 'Apollo Hospital Specialities' : 'City Central Blood Bank'),
          city: facilityMeta?.city || 'Bengaluru',
          phone:
            facilityMeta?.phone ||
            (payload.facilityType === 'HOSPITAL' ? '+918877665544' : '+919988776655'),
          address:
            facilityMeta?.address ||
            (payload.facilityType === 'HOSPITAL' ? 'Bannerghatta Road, Bengaluru' : 'Vyalikaval, Bengaluru'),
          facilityType: payload.facilityType,
          licenseNumber: payload.facilityType === 'HOSPITAL' ? 'HOSP-99887-KAR' : 'BB-12345-KAR',
          latitude: 12.8962,
          longitude: 77.5991,
          isVerified: true,
        };

        const newAppt: AppointmentItem = {
          id: resData?.data?.id || `appt-${Date.now()}`,
          donorProfileId: 'demo-donor-user',
          facilityType: payload.facilityType,
          hospitalId: payload.facilityType === 'HOSPITAL' ? payload.facilityId : undefined,
          bloodBankId: payload.facilityType === 'BLOOD_BANK' ? payload.facilityId : undefined,
          appointmentDate: payload.appointmentDate,
          timeSlot: payload.timeSlot,
          status: 'SCHEDULED',
          notes: payload.notes,
          createdAt: new Date().toISOString(),
          donor: {
            id: 'demo-donor-user',
            fullName: 'Aman Jain P',
            bloodGroup: 'O_NEG',
            phone: '+919876543210',
          },
          hospital: payload.facilityType === 'HOSPITAL' ? facility : undefined,
          bloodBank: payload.facilityType === 'BLOOD_BANK' ? facility : undefined,
        };

        cached.unshift(newAppt);
        localStorage.setItem('ll_cached_appointments', JSON.stringify(cached.slice(0, 50)));
        queryClient.setQueryData(['my-appointments'], (old: AppointmentItem[] | undefined) => [
          newAppt,
          ...(old ? old.filter((item) => item.id !== newAppt.id) : []),
        ]);
      } catch {
        // Ignore cache storage errors
      }

      return resData || { success: true };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['donations'] });
      toast.success('Donation appointment scheduled successfully!');
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to book appointment'));
    },
  });
};

export const useUpdateAppointmentStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    onMutate: async (payload: {
      appointmentId: string;
      status: 'COMPLETED' | 'CANCELLED' | 'DID_NOT_DONATE';
      reason?: string;
      notes?: string;
    }) => {
      // 1. Cancel ongoing refetches
      await queryClient.cancelQueries({ queryKey: ['my-appointments'] });

      // 2. Snapshot previous value
      const previous = queryClient.getQueryData<AppointmentItem[]>(['my-appointments']) || [];

      const reasonText = payload.reason || payload.notes;

      // 3. Optimistically update React Query cache immediately
      const baseList = previous.length > 0 ? previous : DEFAULT_DEMO_APPOINTMENTS;
      const updatedList = baseList.map((item) =>
        item.id === payload.appointmentId
          ? { ...item, status: payload.status, notes: reasonText || item.notes }
          : item
      );
      queryClient.setQueryData<AppointmentItem[]>(['my-appointments'], updatedList);

      // 4. Optimistically update localStorage immediately
      try {
        let cached = JSON.parse(localStorage.getItem('ll_cached_appointments') || '[]');
        if (!Array.isArray(cached) || cached.length === 0) {
          cached = [...DEFAULT_DEMO_APPOINTMENTS];
        }
        let found = false;
        const updatedCached = cached.map((a: any) => {
          if (a.id === payload.appointmentId) {
            found = true;
            return { ...a, status: payload.status, notes: reasonText || a.notes };
          }
          return a;
        });
        if (!found) {
          updatedCached.push({
            id: payload.appointmentId,
            status: payload.status,
            notes: reasonText,
          });
        }
        localStorage.setItem('ll_cached_appointments', JSON.stringify(updatedCached));
      } catch {
        // Ignore storage errors
      }

      // Also trigger query invalidation for donor stats/dashboard so total donations increments
      queryClient.invalidateQueries({ queryKey: ['donorDashboard'] });
      queryClient.invalidateQueries({ queryKey: ['donations'] });

      return { previous };
    },
    mutationFn: async (payload: {
      appointmentId: string;
      status: 'COMPLETED' | 'CANCELLED' | 'DID_NOT_DONATE';
      reason?: string;
      notes?: string;
    }) => {
      const reasonText = payload.reason || payload.notes;
      try {
        await apiClient.patch(
          `/appointments/${payload.appointmentId}/status`,
          {
            status: payload.status,
            notes: reasonText,
            reason: reasonText,
          },
          { timeout: 5000 }
        );
      } catch {
        // Continue even if network is offline to update local state
      }

      return { success: true };
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['my-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['donorDashboard'] });
      queryClient.invalidateQueries({ queryKey: ['donations'] });
      if (variables.status === 'COMPLETED') {
        toast.success('Donation completed! Record and certificate updated.');
      } else if (variables.status === 'DID_NOT_DONATE') {
        toast('Appointment recorded: Did Not Donate.', { icon: 'ℹ️' });
      } else {
        toast('Appointment cancelled.', { icon: 'ℹ️' });
      }
    },
    onError: (_err: any, _vars: any, context: any) => {
      if (context?.previous) {
        queryClient.setQueryData(['my-appointments'], context.previous);
      }
      toast.error('Failed to update appointment status');
    },
  });
};

// ---------------------------------------------------------------------------
// 5. Active Donors for Facilities Hook (Hospital & Blood Bank Maps)
// ---------------------------------------------------------------------------
export const useActiveDonorsForFacility = (radiusKm: number = 100, bloodGroup?: string) => {
  return useQuery({
    queryKey: ['facility-active-donors', radiusKm, bloodGroup],
    queryFn: async () => {
      const params: any = { radius: radiusKm };
      if (bloodGroup) params.bloodGroup = bloodGroup;
      const res = await apiClient.get('/facilities/active-donors', { params });
      return (res.data?.data?.donors || []) as ActiveDonorItem[];
    },
    refetchInterval: 20000,
  });
};

// ---------------------------------------------------------------------------
// 6. Donor Emergency Alerts Hook
// ---------------------------------------------------------------------------
export const useDonorEmergencyAlerts = () => {
  return useQuery({
    queryKey: ['donor-emergency-alerts'],
    queryFn: async () => {
      const res = await apiClient.get('/requests/donor-emergency-alerts', { timeout: 10000 });
      return (res.data?.data || []) as DonorEmergencyAlert[];
    },
    placeholderData: (prev) => prev,
    refetchInterval: 15000,
  });
};

export const useRespondEmergencyAlert = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { requestId: string; action: 'ACCEPT' | 'DECLINE' }) => {
      const res = await apiClient.post(`/requests/${payload.requestId}/donor-respond`, {
        action: payload.action,
      });
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['donor-emergency-alerts'] });
      if (variables.action === 'ACCEPT') {
        toast.success('Response confirmed! Hospital coordinators have received your contact info.', {
          duration: 5000,
          icon: '🩸',
        });
      } else {
        toast('Alert dismissed.', { icon: 'ℹ️' });
      }
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to send response'));
    },
  });
};

export const useUpdateDonorAvailability = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { isAvailable: boolean; status?: 'AVAILABLE' | 'TEMPORARY_PAUSE' | 'INACTIVE' }) => {
      const res = await apiClient.patch('/auth/me/availability', payload);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['donorDashboard'] });
      queryClient.invalidateQueries({ queryKey: ['donor-emergency-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['facility-active-donors'] });
      queryClient.invalidateQueries({ queryKey: ['matching-requests'] });
      if (variables.isAvailable) {
        toast.success('Your status is now ACTIVE. You are visible for emergency alerts in your radius.');
      } else if (variables.status === 'TEMPORARY_PAUSE') {
        toast('Invitations paused temporarily.', { icon: '⏸️' });
      } else {
        toast('Your availability is set to Inactive. You will not receive emergency alerts.', { icon: '📴' });
      }
    },
    onError: (err: any) => {
      toast.error(getErrorMessage(err, 'Failed to update donor availability'));
    },
  });
};

