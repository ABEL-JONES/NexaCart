import axios from 'axios';
import {
  ACCESS_TOKEN_STORAGE_KEY,
  clearAuthStorage,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '../utils/tokenStorage';
import { ENDPOINTS } from './endpoints';

export { ACCESS_TOKEN_STORAGE_KEY };

const RAW_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';

export const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '');

export function getStoredAccessToken() {
  return getAccessToken();
}

const SKIP_REFRESH_PATHS = [
  ENDPOINTS.AUTH.TOKEN_REFRESH,
  ENDPOINTS.AUTH.LOGIN,
  ENDPOINTS.AUTH.REGISTER,
];

let isRefreshing = false;
let failedQueue = [];
let authFailureHandler = null;

export function registerAuthFailureHandler(handler) {
  authFailureHandler = typeof handler === 'function' ? handler : null;
  return () => {
    if (authFailureHandler === handler) {
      authFailureHandler = null;
    }
  };
}

function processQueue(error, newAccessToken = null) {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(newAccessToken);
    }
  });
  failedQueue = [];
}

function shouldSkipRefresh(requestConfig) {
  if (!requestConfig) return true;
  if (requestConfig._retry) return true;

  const url = String(requestConfig.url || '');
  return SKIP_REFRESH_PATHS.some((path) => url.includes(path));
}

export function extractApiErrorMessage(data, fallback = 'Request failed.') {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (typeof data.detail === 'string') return data.detail;
  if (typeof data.message === 'string') return data.message;

  if (Array.isArray(data.non_field_errors) && data.non_field_errors.length > 0) {
    return String(data.non_field_errors[0]);
  }

  for (const [field, value] of Object.entries(data)) {
    if (Array.isArray(value) && value.length > 0) {
      return field === 'non_field_errors'
        ? String(value[0])
        : `${field}: ${value[0]}`;
    }
    if (typeof value === 'string' && value.trim()) {
      return `${field}: ${value}`;
    }
  }

  return fallback;
}

export function normalizeApiError(error) {
  if (error && error.isNormalizedApiError) {
    return error;
  }

  const status = error?.response?.status ?? null;
  const data = error?.response?.data ?? null;
  const fallback =
    error?.message || 'An unexpected network error occurred. Please try again.';

  return {
    isNormalizedApiError: true,
    status,
    message: extractApiErrorMessage(data, fallback),
    data,
    originalError: error,
  };
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Attach current JWT access token to outgoing requests when available.
api.interceptors.request.use(
  (config) => {
    const token = getAccessToken();
    config.headers = config.headers || {};
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    } else if (config.headers.Authorization) {
      delete config.headers.Authorization;
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      if (typeof config.headers.delete === 'function') {
        config.headers.delete('Content-Type');
      } else {
        delete config.headers['Content-Type'];
      }
    }
    return config;
  },
  (error) => Promise.reject(normalizeApiError(error))
);

// Automatically refresh expired access tokens once on HTTP 401 and queue concurrent requests.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const status = error?.response?.status;

    if (status !== 401 || shouldSkipRefresh(originalRequest)) {
      return Promise.reject(normalizeApiError(error));
    }

    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      clearAuthStorage();
      authFailureHandler?.();
      return Promise.reject(normalizeApiError(error));
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      })
        .then((newAccessToken) => {
          originalRequest._retry = true;
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          return api(originalRequest);
        })
        .catch((queueError) => Promise.reject(normalizeApiError(queueError)));
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      // Use bare axios so the refresh call itself never re-enters this interceptor.
      const refreshResponse = await axios.post(
        `${API_BASE_URL}${ENDPOINTS.AUTH.TOKEN_REFRESH}`,
        { refresh: refreshToken },
        {
          timeout: 15000,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );

      const newAccessToken = refreshResponse?.data?.access;
      const rotatedRefreshToken = refreshResponse?.data?.refresh;

      if (!newAccessToken) {
        throw new Error('Token refresh response did not contain an access token.');
      }

      setTokens({
        access: newAccessToken,
        refresh: rotatedRefreshToken !== undefined ? rotatedRefreshToken : undefined,
      });

      processQueue(null, newAccessToken);

      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      const normalized = normalizeApiError(refreshError);
      processQueue(normalized, null);
      clearAuthStorage();
      authFailureHandler?.();
      return Promise.reject(normalized);
    } finally {
      isRefreshing = false;
    }
  }
);

export default api;
