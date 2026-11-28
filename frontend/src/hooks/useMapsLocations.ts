import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../services/api';

export interface MapMarker {
  id: string;
  type: 'DONOR' | 'BLOOD_BANK' | 'EMERGENCY_REQUEST';
  name: string;
  bloodGroup?: string;
  latitude: number;
  longitude: number;
  contact?: string;
  address?: string;
  availableBags?: number;
  distanceKm?: number;
}

export interface MapsConfig {
  googleMapsApiKey: string;
  isMockMode: boolean;
}

export const DEFAULT_MAP_MARKERS: MapMarker[] = [
  {
    id: 'demo-bb-1',
    type: 'BLOOD_BANK',
    name: 'City Central Blood Bank',
    bloodGroup: 'All Types (A+, B+, O+, AB+)',
    latitude: 12.9998,
    longitude: 77.5721,
    contact: '+919988776655',
    address: 'Vyalikaval, Bengaluru',
    availableBags: 34,
    distanceKm: 3.2,
  },
  {
    id: 'demo-bb-2',
    type: 'BLOOD_BANK',
    name: 'Red Cross Voluntary Blood Centre',
    bloodGroup: 'All Types (O+, A+, B+)',
    latitude: 12.9833,
    longitude: 77.5833,
    contact: '+918022268435',
    address: 'Race Course Road, Bengaluru',
    availableBags: 48,
    distanceKm: 5.1,
  },
  {
    id: 'demo-hosp-req-1',
    type: 'EMERGENCY_REQUEST',
    name: 'Apollo Hospital Specialities',
    bloodGroup: 'O+ Urgent',
    latitude: 12.8962,
    longitude: 77.5991,
    contact: '+918877665544',
    address: 'Bannerghatta Road, Bengaluru',
    availableBags: 2,
    distanceKm: 4.8,
  },
  {
    id: 'demo-donor-1',
    type: 'DONOR',
    name: 'Aman Jain P',
    bloodGroup: 'O-',
    latitude: 12.9716,
    longitude: 77.5946,
    contact: '+919876543210',
    distanceKm: 2.1,
  },
];

export const useMapsLocations = (center: { latitude: number; longitude: number }, radiusKm: number) => {
  return useQuery({
    queryKey: ['mapsLocations', Number(center.latitude.toFixed(4)), Number(center.longitude.toFixed(4)), radiusKm],
    queryFn: async () => {
      try {
        const res = await apiClient.get('/requests/map', {
          params: {
            latitude: center.latitude,
            longitude: center.longitude,
            radius: radiusKm,
          },
          timeout: 6000,
        });
        const markers = (res.data?.data || []) as MapMarker[];
        return markers.length > 0 ? markers : DEFAULT_MAP_MARKERS;
      } catch {
        return DEFAULT_MAP_MARKERS;
      }
    },
    placeholderData: (previousData) => previousData || DEFAULT_MAP_MARKERS,
    initialData: () => DEFAULT_MAP_MARKERS,
    refetchInterval: 30000, // Background refresh every 30 seconds to sync map markers
    retry: 1,
    staleTime: 15000,
  });
};

export const useMapsConfig = () => {
  return useQuery<MapsConfig>({
    queryKey: ['mapsConfig'],
    queryFn: async () => {
      try {
        const res = await apiClient.get('/requests/maps-config');
        return res.data?.data || { googleMapsApiKey: '', isMockMode: true };
      } catch {
        return { googleMapsApiKey: '', isMockMode: true };
      }
    },
    staleTime: 1000 * 60 * 30, // 30 minutes
  });
};
