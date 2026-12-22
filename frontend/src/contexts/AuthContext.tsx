import React, { createContext, useState, useEffect, ReactNode } from 'react';
import { User, AuthResponse, Role } from '../types';
import {
  apiClient,
  getStoredToken,
  setStoredToken,
  getStoredUserRaw,
  setStoredUserRaw,
  clearStoredAuth,
} from '../services/api';
import { ACCESS_TOKEN_KEY, USER_KEY } from '../constants';

export const DEMO_PROFILES: Record<Role, { user: User; token: string }> = {
  DONOR: {
    user: {
      id: 'demo-donor-user',
      email: 'aman.jain@donor.org',
      fullName: 'Aman Jain P',
      phoneNumber: '+919876543210',
      role: 'DONOR',
      donorProfile: {
        id: 'demo-donor-profile-1',
        userId: 'demo-donor-user',
        fullName: 'Aman Jain P',
        phone: '+919876543210',
        address: 'Yeshwanthpur, Bengaluru, Karnataka',
        bloodGroup: 'O_NEG',
        latitude: 13.0235,
        longitude: 77.5468,
        isAvailable: true,
        lastDonationDate: new Date(Date.now() - 100 * 86400000).toISOString(),
        consentDpdp: true,
        publicCardId: 'demo-donor-card-aman',
        isCardPublic: true,
        emergencyContactName: 'Rajesh Jain',
        emergencyContactRelation: 'Father',
        emergencyContactPhone: '+919845012345',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    token: 'demo-token-donor',
  },
  HOSPITAL: {
    user: {
      id: 'demo-hospital-user',
      email: 'apollo@lifelink.org',
      fullName: 'Apollo Hospital Specialities',
      phoneNumber: '+918877665544',
      role: 'HOSPITAL',
      hospitalProfile: {
        id: 'demo-hospital-profile-1',
        userId: 'demo-hospital-user',
        name: 'Apollo Hospital Specialities',
        licenseNumber: 'HOSP-99887-KAR',
        phone: '+918877665544',
        address: 'Bannerghatta Road, Bengaluru',
        city: 'Bengaluru',
        latitude: 12.8962,
        longitude: 77.5991,
        isVerified: true,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    token: 'demo-token-hospital',
  },
  BLOOD_BANK: {
    user: {
      id: 'demo-bloodbank-user',
      email: 'citybank@lifelink.org',
      fullName: 'City Central Blood Bank',
      phoneNumber: '+919988776655',
      role: 'BLOOD_BANK',
      bloodBankProfile: {
        id: 'demo-bloodbank-profile-1',
        userId: 'demo-bloodbank-user',
        name: 'City Central Blood Bank',
        licenseNumber: 'BB-12345-KAR',
        phone: '+919988776655',
        address: 'Vyalikaval, Bengaluru',
        city: 'Bengaluru',
        latitude: 12.9998,
        longitude: 77.5721,
        isVerified: true,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    token: 'demo-token-blood_bank',
  },
  ADMIN: {
    user: {
      id: 'demo-admin-user',
      email: 'admin@lifelink.org',
      fullName: 'System Administrator',
      phoneNumber: '+919000000001',
      role: 'ADMIN',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    token: 'demo-token-admin',
  },
  PATIENT: {
    user: {
      id: 'demo-patient-user',
      email: 'patient@lifelink.org',
      fullName: 'Emergency Patient',
      phoneNumber: '+919000000002',
      role: 'PATIENT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    token: 'demo-token-patient',
  },
};

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthResponse>;
  loginAsDemo: (role: Role) => void;
  register: (data: any) => Promise<any>;
  verifyOtp: (email: string, code: string) => Promise<any>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

const formatUserObject = (rawUser: any): User | null => {
  if (!rawUser) return null;
  const user = { ...rawUser };
  if (user.role && typeof user.role === 'object') {
    user.role = user.role.name;
  }
  return user;
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const setUserAndStore = (u: any) => {
    const formatted = formatUserObject(u);
    setUser(formatted);
    if (formatted) {
      setStoredUserRaw(JSON.stringify(formatted));
    } else {
      clearStoredAuth();
    }
  };

  const refreshUser = async () => {
    try {
      const storedToken = getStoredToken();
      if (storedToken && storedToken.startsWith('demo-token-')) {
        // Do not force logout for demo users while backend is waking up
        return;
      }
      const response = await apiClient.get('/auth/me', { timeout: 6000 });
      if (response.data?.success && response.data?.data?.user) {
        const userData = response.data.data.user;
        setUserAndStore(userData);
      }
    } catch (err: any) {
      // Only logout if token is explicitly revoked/invalidated with 401
      if (err.response?.status === 401) {
        const storedToken = getStoredToken();
        if (!storedToken || !storedToken.startsWith('demo-token-')) {
          handleLogoutLocal();
        }
      }
    }
  };

  const handleLogoutLocal = () => {
    setUser(null);
    setToken(null);
    clearStoredAuth();
  };

  // Instant 1-click Demo Login (0 ms latency)
  const loginAsDemo = (role: Role) => {
    const demo = DEMO_PROFILES[role];
    if (!demo) return;

    setUser(demo.user);
    setToken(demo.token);
    setIsLoading(false);
    setStoredToken(demo.token);
    setStoredUserRaw(JSON.stringify(demo.user));

    // Asynchronously authenticate against backend without blocking user
    const demoPasswords: Record<string, string> = {
      DONOR: 'Donor@1234',
      HOSPITAL: 'Hosp@1234',
      BLOOD_BANK: 'Bank@1234',
      ADMIN: 'Admin@1234',
    };
    const password = demoPasswords[role];
    if (password) {
      apiClient.post('/auth/login', { email: demo.user.email, password })
        .then((res) => {
          // Only apply if this tab is still logged into the same demo session
          if (sessionStorage.getItem(ACCESS_TOKEN_KEY) !== demo.token) return;
          if (res.data?.data?.accessToken && res.data?.data?.user) {
            setStoredToken(res.data.data.accessToken);
            setToken(res.data.data.accessToken);
            setUserAndStore(res.data.data.user);
          }
        })
        .catch(() => {
          // If backend is waking up, active demo session continues smoothly
        });
    }
  };

  // Restore session per-tab from sessionStorage (falling back to localStorage for new tabs)
  useEffect(() => {
    const initializeAuth = async () => {
      const storedToken = getStoredToken();
      const storedUser = getStoredUserRaw();

      if (storedToken && storedUser) {
        // Pin into this tab's sessionStorage so other tabs logging into other roles cannot overwrite it
        try {
          if (!sessionStorage.getItem(ACCESS_TOKEN_KEY)) {
            sessionStorage.setItem(ACCESS_TOKEN_KEY, storedToken);
          }
          if (!sessionStorage.getItem(USER_KEY)) {
            sessionStorage.setItem(USER_KEY, storedUser);
          }
        } catch {}

        setToken(storedToken);
        setUser(formatUserObject(JSON.parse(storedUser)));
        // Instantly unblock page rendering without waiting on network roundtrip
        setIsLoading(false);
        
        // Asynchronously check/update user state in background with safe timeout
        refreshUser().catch(() => {});
      } else {
        setIsLoading(false);
      }
    };

    initializeAuth();

    // Listen for axios token refresh failures triggering logout
    const handleLogoutEvent = () => {
      handleLogoutLocal();
    };

    window.addEventListener('auth_logout', handleLogoutEvent);
    return () => {
      window.removeEventListener('auth_logout', handleLogoutEvent);
    };
  }, []);

  const login = async (email: string, password: string): Promise<AuthResponse> => {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const matchedRole = (Object.keys(DEMO_PROFILES) as Role[]).find((r) => {
        const p = DEMO_PROFILES[r];
        return p?.user?.email?.toLowerCase() === normalizedEmail;
      });

      let response: any;
      try {
        // Fast 7-second cutoff so the login UI never hangs indefinitely
        response = await apiClient.post('/auth/login', { email, password }, { timeout: 7000 });
      } catch (networkOrTimeoutErr: any) {
        // If network times out, connection is refused, or cold-starting on Render, and email matches demo profile:
        const isAuthFailure = networkOrTimeoutErr?.response?.status === 401 || networkOrTimeoutErr?.response?.status === 400;
        if (matchedRole && !isAuthFailure) {
          const demo = DEMO_PROFILES[matchedRole];
          setStoredToken(demo.token);
          setToken(demo.token);
          setUserAndStore(demo.user);
          return {
            success: true,
            message: 'Signed in successfully (demo session activated).',
            data: {
              accessToken: demo.token,
              user: demo.user,
            },
          } as any;
        }
        throw networkOrTimeoutErr;
      }

      const authData = response.data?.data;
      if (!authData?.accessToken) {
        throw new Error('Authentication response is missing access token.');
      }

      setStoredToken(authData.accessToken);
      setToken(authData.accessToken);
      setUserAndStore(authData.user);

      // Hydrate full profile (donor/hospital/bloodBank) asynchronously in the background
      refreshUser().catch(() => {});

      return response.data;
    } catch (err: any) {
      handleLogoutLocal();
      throw err;
    }
  };

  const register = async (data: any): Promise<any> => {
    const response = await apiClient.post('/auth/register', data, { timeout: 12000 });
    return response.data;
  };

  const verifyOtp = async (email: string, code: string): Promise<any> => {
    setIsLoading(true);
    try {
      const response = await apiClient.post('/auth/verify-otp', { email, code });
      
      if (response.data?.success && response.data?.data) {
        const authData = response.data.data;
        if (authData.accessToken && authData.user) {
          setStoredToken(authData.accessToken);
          setToken(authData.accessToken);
          setUserAndStore(authData.user);
        }
      }
      return response.data;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    // 1. Immediately wipe local auth credentials (0 ms latency, instant UI transition)
    handleLogoutLocal();
    setIsLoading(false);

    // 2. Dispatch server token revocation asynchronously in the background (non-blocking)
    apiClient.post('/auth/logout').catch(() => {
      // Ignore background revocation failure
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user,
        isLoading,
        login,
        loginAsDemo,
        register,
        verifyOtp,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
