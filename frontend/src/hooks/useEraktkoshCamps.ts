import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../services/api';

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

export interface EraktkoshLiveCampsData {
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

export const useEraktkoshStates = () => {
  return useQuery<EraktkoshState[]>({
    queryKey: ['eraktkosh-states'],
    queryFn: async () => {
      const res = await apiClient.get('/camps/eraktkosh/states', { timeout: 15000 });
      return (res.data?.data?.states || []) as EraktkoshState[];
    },
    staleTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
};

export const useEraktkoshDistricts = (stateCode: string) => {
  return useQuery<EraktkoshDistrict[]>({
    queryKey: ['eraktkosh-districts', stateCode],
    queryFn: async () => {
      if (!stateCode || stateCode === '-1') return [];
      const res = await apiClient.get('/camps/eraktkosh/districts', {
        params: { stateCode },
        timeout: 15000,
      });
      return (res.data?.data?.districts || []) as EraktkoshDistrict[];
    },
    enabled: !!stateCode && stateCode !== '-1',
    staleTime: 12 * 60 * 60 * 1000,
    retry: 1,
  });
};

export const useEraktkoshLiveCamps = (
  stateCode: string,
  districtCode: string,
  campDate: string,
  refreshNonce: number
) => {
  return useQuery<EraktkoshLiveCampsData>({
    queryKey: ['eraktkosh-live-camps', stateCode, districtCode, campDate, refreshNonce],
    queryFn: async () => {
      const res = await apiClient.get('/camps/eraktkosh/live', {
        params: {
          stateCode,
          districtCode,
          campDate,
          ...(refreshNonce > 0 ? { refresh: 'true' } : {}),
        },
        timeout: 20000,
      });
      return res.data.data as EraktkoshLiveCampsData;
    },
    placeholderData: (prev) => prev,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
};

