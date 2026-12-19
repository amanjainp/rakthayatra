export type Role = 'ADMIN' | 'DONOR' | 'PATIENT' | 'HOSPITAL' | 'BLOOD_BANK';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phoneNumber?: string;
  role: Role;
  donorProfile?: DonorProfile;
  hospitalProfile?: any;
  bloodBankProfile?: any;
  createdAt: string;
  updatedAt: string;
}

export interface DonorProfile {
  id: string;
  userId: string;
  fullName?: string;
  phone?: string;
  address?: string;
  bloodGroup: string;
  latitude: number;
  longitude: number;
  isAvailable: boolean;
  lastDonationDate?: string;
  consentDpdp: boolean;
  publicCardId?: string;
  isCardPublic?: boolean;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactPhone?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencyHelpline {
  label: string;
  number: string;
  category: 'EMERGENCY' | 'AMBULANCE' | 'POLICE' | 'FIRE' | 'HEALTH';
  description: string;
}

export interface DigitalIdCardData {
  cardId: string;
  cardNumber: string;
  fullName: string;
  email: string;
  phone: string;
  bloodGroup: string;
  address: string;
  isAvailable: boolean;
  isCardPublic: boolean;
  emergencyContact: {
    name: string;
    relation: string;
    phone: string;
  };
  issuedAt: string;
  emergencyHelplines: EmergencyHelpline[];
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  data: {
    user: User;
    accessToken: string;
    refreshToken: string;
  };
}

export interface ApiError {
  code: string;
  message: string;
  details?: any;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  error?: ApiError;
}
