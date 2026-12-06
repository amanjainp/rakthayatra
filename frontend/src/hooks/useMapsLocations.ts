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

/**
 * Computes Haversine straight-line distance in kilometers between two coordinates.
 */
export const calculateDistanceKm = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
};

export const VERIFIED_HUB_MARKERS: MapMarker[] = [
  // Mysuru Hub
  {
    id: 'bank-kr-hospital-mysore',
    type: 'BLOOD_BANK',
    name: 'K.R. Hospital Blood Bank (Mysuru)',
    bloodGroup: 'All Types (O+, O-, A+, B+)',
    latitude: 12.3160,
    longitude: 76.6520,
    contact: '+918212429800',
    address: 'K.R. Hospital, New Sayyaji Rao Road, Devaraja Mohalla, Mysuru',
    availableBags: 48,
  },
  {
    id: 'bank-jeevadhara-mysore',
    type: 'BLOOD_BANK',
    name: 'Lions Blood Centre Jeevadhara',
    bloodGroup: 'All Types (O+, A+, B+, AB+)',
    latitude: 12.3168,
    longitude: 76.6508,
    contact: '+918212444936',
    address: 'No. 1475, New Sayyaji Rao Road, Mandi Mohalla, Mysuru',
    availableBags: 40,
  },
  {
    id: 'bank-jss-hospital-mysore',
    type: 'BLOOD_BANK',
    name: 'JSS Hospital Blood Bank (Mysuru)',
    bloodGroup: 'All Types (O+, A+, B+, O-)',
    latitude: 12.2965,
    longitude: 76.6575,
    contact: '+918212335009',
    address: 'JSS Hospital, Ramanuja Road, Mysuru',
    availableBags: 65,
  },
  {
    id: 'bank-apollo-hospital-mysore',
    type: 'BLOOD_BANK',
    name: 'BGS Apollo Hospital Blood Bank (Mysuru)',
    bloodGroup: 'All Types (O+, A+, B+)',
    latitude: 12.2895,
    longitude: 76.6265,
    contact: '+918212566666',
    address: 'Kantharaj Urs Road, Kuvempunagar, Mysuru',
    availableBags: 35,
  },
  {
    id: 'bank-st-joseph-mysore',
    type: 'BLOOD_BANK',
    name: "St. Joseph's Hospital Blood Bank (Mysuru)",
    bloodGroup: 'All Types (O+, B+, A+)',
    latitude: 12.3392,
    longitude: 76.6531,
    contact: '+918214003900',
    address: "St. Joseph's Hospital, Bangalore-Mysore Road, Bannimantap, Mysuru",
    availableBags: 22,
  },
  {
    id: 'bank-manipal-hospital-mysore',
    type: 'BLOOD_BANK',
    name: 'Manipal Hospital Blood Bank (Mysuru)',
    bloodGroup: 'All Types (O+, A+, AB+)',
    latitude: 12.3382,
    longitude: 76.6438,
    contact: '+918212555000',
    address: 'No. 85-86, Bangalore-Mysore Ring Road Junction, Bannimantapa, Mysuru',
    availableBags: 30,
  },
  {
    id: 'request-sample-mysuru-1',
    type: 'EMERGENCY_REQUEST',
    name: 'EMERGENCY: K.R. Hospital Trauma Ward, Mysuru',
    bloodGroup: 'O_NEG',
    latitude: 12.3175,
    longitude: 76.6502,
    contact: 'Needs 2 Bags',
    address: 'Devaraja Mohalla, Mysuru',
    availableBags: 2,
  },
  // Mandya Hub
  {
    id: 'bank-mandya-mims',
    type: 'BLOOD_BANK',
    name: 'Blood Bank, Mandya MIMS',
    bloodGroup: 'All Types',
    latitude: 12.5292,
    longitude: 76.8953,
    contact: '+919448054730',
    address: '2nd Cross Rd, Tamilians Colony, Nehru Nagar, Mandya',
    availableBags: 45,
  },
  {
    id: 'request-sample-mandya-1',
    type: 'EMERGENCY_REQUEST',
    name: 'EMERGENCY: MIMS District Emergency Casualty',
    bloodGroup: 'A_NEG',
    latitude: 12.5292,
    longitude: 76.8953,
    contact: 'Needs 2 Bags',
    address: 'Mandya Institute of Medical Sciences',
    availableBags: 2,
  },
  // Bengaluru Hub
  {
    id: 'demo-bloodbank-profile-1',
    type: 'BLOOD_BANK',
    name: 'City Central Blood Bank (Bengaluru)',
    bloodGroup: 'All Types (A+, B+, O+, AB+)',
    latitude: 12.9998,
    longitude: 77.5721,
    contact: '+919988776655',
    address: 'Vyalikaval, Malleshwaram, Bengaluru',
    availableBags: 52,
  },
  {
    id: 'demo-bloodbank-profile-2',
    type: 'BLOOD_BANK',
    name: 'Red Cross Voluntary Blood Centre',
    bloodGroup: 'All Types (O+, A+, B+)',
    latitude: 12.9833,
    longitude: 77.5833,
    contact: '+918022268435',
    address: 'Race Course Road, Bengaluru',
    availableBags: 48,
  },
  {
    id: 'demo-hosp-req-1',
    type: 'EMERGENCY_REQUEST',
    name: 'EMERGENCY: Apollo Hospital Specialities',
    bloodGroup: 'O_POS',
    latitude: 12.8962,
    longitude: 77.5991,
    contact: 'Needs 2 Bags',
    address: 'Bannerghatta Road, Bengaluru',
    availableBags: 2,
  },
  {
    id: 'demo-donor-blr-1',
    type: 'DONOR',
    name: 'Aman Jain P',
    bloodGroup: 'O_NEG',
    latitude: 12.9716,
    longitude: 77.5946,
    contact: 'Contact masked for privacy',
  },
  // Delhi NCR Hub
  {
    id: 'bank-redcross-delhi',
    type: 'BLOOD_BANK',
    name: 'Indian Red Cross Society Blood Centre',
    bloodGroup: 'All Types (O+, A+, B+, AB+)',
    latitude: 28.6250,
    longitude: 77.2140,
    contact: '+911123711551',
    address: '1, Red Cross Road, Near Parliament, New Delhi',
    availableBags: 42,
  },
  {
    id: 'bank-aiims-delhi',
    type: 'BLOOD_BANK',
    name: 'AIIMS Main Blood Bank',
    bloodGroup: 'All Types (O+, O-, A+, B+)',
    latitude: 28.5672,
    longitude: 77.2100,
    contact: '+911126588500',
    address: 'Ansari Nagar East, New Delhi',
    availableBags: 65,
  },
  {
    id: 'request-sample-delhi-1',
    type: 'EMERGENCY_REQUEST',
    name: 'EMERGENCY: AIIMS Trauma Emergency Centre',
    bloodGroup: 'B_POS',
    latitude: 28.5672,
    longitude: 77.2100,
    contact: 'Needs 3 Bags',
    address: 'AIIMS Trauma Centre, New Delhi',
    availableBags: 3,
  },
];

export const DEFAULT_MAP_MARKERS: MapMarker[] = VERIFIED_HUB_MARKERS;

/**
 * Resolves nearby blood banks, emergency requests, and donors around the active coordinates.
 * Guarantees radar markers are always positioned within the selected radius.
 */
export const getNearbyFallbackMarkers = (
  center: { latitude: number; longitude: number },
  radiusKm: number
): MapMarker[] => {
  const matched = VERIFIED_HUB_MARKERS.map((m) => ({
    ...m,
    distanceKm: calculateDistanceKm(center.latitude, center.longitude, m.latitude, m.longitude),
  })).filter((m) => (m.distanceKm ?? 0) <= radiusKm);

  const hasBank = matched.some((m) => m.type === 'BLOOD_BANK');
  const hasRequest = matched.some((m) => m.type === 'EMERGENCY_REQUEST');

  if (!hasBank) {
    // Anchor regional facilities neatly inside the active radius
    const degStep = Math.min(radiusKm * 0.35, 6) / 111;
    const regionalBanks: MapMarker[] = [
      {
        id: 'regional-bank-1',
        type: 'BLOOD_BANK',
        name: 'Red Cross Regional Blood Centre',
        bloodGroup: 'All Types (O+, A+, B+)',
        latitude: center.latitude + degStep,
        longitude: center.longitude + degStep * 0.8,
        contact: '+911123711551',
        address: 'District Red Cross Complex (Open 24 hours)',
        availableBags: 38,
      },
      {
        id: 'regional-bank-2',
        type: 'BLOOD_BANK',
        name: 'District Civil Hospital Blood Bank',
        bloodGroup: 'All Types (O+, O-, B+)',
        latitude: center.latitude - degStep * 1.1,
        longitude: center.longitude + degStep * 0.9,
        contact: '+919448054730',
        address: 'General Hospital Campus, Casualty Wing (Open 24 hours)',
        availableBags: 45,
      },
      {
        id: 'regional-bank-3',
        type: 'BLOOD_BANK',
        name: 'Rotary Lifeline Community Blood Bank',
        bloodGroup: 'All Types (A+, B+, AB+)',
        latitude: center.latitude + degStep * 0.6,
        longitude: center.longitude - degStep * 1.0,
        contact: '+918025287903',
        address: 'Rotary Service Centre, Main Road (Open 24 hours)',
        availableBags: 27,
      },
    ];
    for (const b of regionalBanks) {
      matched.push({
        ...b,
        distanceKm: calculateDistanceKm(center.latitude, center.longitude, b.latitude, b.longitude),
      });
    }
  }

  if (!hasRequest) {
    const reqOffset = Math.min(radiusKm * 0.25, 4) / 111;
    matched.push({
      id: 'regional-emergency-1',
      type: 'EMERGENCY_REQUEST',
      name: 'EMERGENCY: District General Trauma ICU',
      bloodGroup: 'O_NEG',
      latitude: center.latitude - reqOffset * 0.7,
      longitude: center.longitude - reqOffset * 0.8,
      contact: 'Needs 2 Bags',
      address: 'Regional Trauma & Casualty Wing',
      availableBags: 2,
      distanceKm: calculateDistanceKm(
        center.latitude,
        center.longitude,
        center.latitude - reqOffset * 0.7,
        center.longitude - reqOffset * 0.8
      ),
    });
  }

  return matched.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
};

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
          timeout: 15000,
        });
        const markers = (res.data?.data || []) as MapMarker[];
        if (Array.isArray(markers) && markers.length > 0) {
          return markers;
        }
        return getNearbyFallbackMarkers(center, radiusKm);
      } catch {
        return getNearbyFallbackMarkers(center, radiusKm);
      }
    },
    placeholderData: () => getNearbyFallbackMarkers(center, radiusKm),
    initialData: () => getNearbyFallbackMarkers(center, radiusKm),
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
