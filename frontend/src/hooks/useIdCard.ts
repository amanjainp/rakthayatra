import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { apiClient } from '../services/api';
import { API_BASE_URL } from '../constants';
import { DigitalIdCardData, EmergencyHelpline } from '../types';
import toast from 'react-hot-toast';

export const DEFAULT_INDIA_HELPLINES: EmergencyHelpline[] = [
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

export interface UpdateIdCardInput {
  fullName?: string;
  phone?: string;
  address?: string;
  bloodGroup?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  isCardPublic?: boolean;
}

export const useMyIdCard = (enabled = true) => {
  return useQuery<DigitalIdCardData>({
    queryKey: ['myIdCard'],
    queryFn: async () => {
      const res = await apiClient.get('/id-card/me');
      return res.data.data.card as DigitalIdCardData;
    },
    enabled,
    retry: 1,
    staleTime: 15000,
  });
};

export const useUpdateIdCard = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateIdCardInput) => {
      const res = await apiClient.patch('/id-card/me', payload);
      return res.data.data.card as DigitalIdCardData;
    },
    onSuccess: (updatedCard) => {
      queryClient.setQueryData(['myIdCard'], updatedCard);
      queryClient.invalidateQueries({ queryKey: ['publicIdCard', updatedCard.cardId] });
      toast.success('Digital ID Card updated successfully');
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to update Digital ID Card.';
      toast.error(msg);
    },
  });
};

// Uses a standalone unauthenticated axios request so no login or auth token is ever required
export const usePublicIdCard = (cardId?: string) => {
  return useQuery<DigitalIdCardData, any>({
    queryKey: ['publicIdCard', cardId],
    queryFn: async () => {
      const res = await axios.get(`${API_BASE_URL}/id-card/public/${encodeURIComponent(cardId || '')}`, {
        timeout: 12000,
      });
      return res.data.data.card as DigitalIdCardData;
    },
    enabled: !!cardId,
    retry: false,
    staleTime: 30000,
  });
};
