import axios from 'axios';
import { API_BASE_URL, ACCESS_TOKEN_KEY, USER_KEY } from '../constants';

// Per-tab session storage helpers prevent cross-tab role token collisions
// (e.g., running Hospital, Blood Bank, and Donor simultaneously in separate tabs)
export const getStoredToken = (): string | null => {
  try {
    return sessionStorage.getItem(ACCESS_TOKEN_KEY) || localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setStoredToken = (token: string): void => {
  try {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
  } catch {}
};

export const getStoredUserRaw = (): string | null => {
  try {
    return sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
};

export const setStoredUserRaw = (userJson: string): void => {
  try {
    sessionStorage.setItem(USER_KEY, userJson);
    localStorage.setItem(USER_KEY, userJson);
  } catch {}
};

export const clearStoredAuth = (): void => {
  try {
    const tabToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    // Only clear shared localStorage if it still belongs to this tab's session
    if (!tabToken || localStorage.getItem(ACCESS_TOKEN_KEY) === tabToken) {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {}
};

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 45000, // 45-second network timeout to handle Render free-tier cold-start spin-ups
  headers: {
    'Content-Type': 'application/json',
  },
});

let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Avoid infinite loop if refreshing fails, and do not attempt token refresh on login/register endpoints
    if (
      originalRequest.url?.includes('/auth/refresh') ||
      originalRequest.url?.includes('/auth/login') ||
      originalRequest.url?.includes('/auth/register') ||
      originalRequest._retry
    ) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401) {
      const currentToken = getStoredToken();
      if (currentToken && currentToken.startsWith('demo-token-')) {
        // Do not force logout for demo users while backend is cold-starting
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return apiClient(originalRequest);
          })
          .catch((err) => {
            return Promise.reject(err);
          });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const response = await apiClient.post('/auth/refresh');
        const { accessToken } = response.data.data;
        setStoredToken(accessToken);

        apiClient.defaults.headers.common.Authorization = `Bearer ${accessToken}`;
        processQueue(null, accessToken);

        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);

        // Clean session and notify context
        clearStoredAuth();
        window.dispatchEvent(new Event('auth_logout'));

        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
