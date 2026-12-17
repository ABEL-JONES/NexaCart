import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { registerAuthFailureHandler } from '../services/api';
import { fetchUserProfile, loginUser, registerUser } from '../services/authService';
import {
  clearAuthStorage,
  getAccessToken,
  getRefreshToken,
  setStoredUser,
  setTokens,
} from '../utils/tokenStorage';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();

  const hasInitialSession = Boolean(getAccessToken() || getRefreshToken());
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(hasInitialSession);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const handleSessionExpired = useCallback(() => {
    clearAuthStorage();
    setUser(null);
    setAuthError('Your session has expired. Please log in again.');
    if (location.pathname !== '/login' && location.pathname !== '/register') {
      navigate('/login', { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    return registerAuthFailureHandler(handleSessionExpired);
  }, [handleSessionExpired]);

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      const access = getAccessToken();
      const refresh = getRefreshToken();

      if (!access && !refresh) {
        clearAuthStorage();
        if (isMounted) {
          setUser(null);
          setIsInitializing(false);
        }
        return;
      }

      try {
        const profile = await fetchUserProfile();
        setStoredUser(profile);
        if (isMounted) {
          setUser(profile);
          setAuthError(null);
        }
      } catch {
        clearAuthStorage();
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsInitializing(false);
        }
      }
    }

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    setIsSubmitting(true);
    setAuthError(null);
    try {
      const data = await loginUser({
        username: String(credentials?.username || '').trim(),
        password: credentials?.password || '',
      });

      if (!data?.access || !data?.refresh || !data?.user) {
        throw {
          isNormalizedApiError: true,
          status: 500,
          message: 'Unexpected authentication response from server.',
          data: null,
        };
      }

      setTokens({ access: data.access, refresh: data.refresh });
      setStoredUser(data.user);
      setUser(data.user);
      return data.user;
    } catch (err) {
      const message = err?.message || 'Unable to log in. Please try again.';
      setAuthError(message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const register = useCallback(async (payload) => {
    setIsSubmitting(true);
    setAuthError(null);
    try {
      const data = await registerUser({
        username: String(payload?.username || '').trim(),
        email: String(payload?.email || '').trim(),
        first_name: String(payload?.first_name || '').trim(),
        last_name: String(payload?.last_name || '').trim(),
        password: payload?.password || '',
        confirm_password: payload?.confirm_password || '',
      });
      return data;
    } catch (err) {
      const message = err?.message || 'Unable to register. Please try again.';
      setAuthError(message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const logout = useCallback(() => {
    // Backend does not expose a logout/token-blacklisting endpoint; clear client session cleanly.
    clearAuthStorage();
    setUser(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await fetchUserProfile();
    setStoredUser(profile);
    setUser(profile);
    return profile;
  }, []);

  const isAuthenticated = Boolean(user);
  const isAdmin = Boolean(user && (user.is_staff || user.is_superuser));
  const isLoading = isInitializing || isSubmitting;

  const value = useMemo(
    () => ({
      user,
      isAuthenticated,
      isAdmin,
      isLoading,
      isInitializing,
      isSubmitting,
      authError,
      clearAuthError,
      login,
      register,
      logout,
      refreshProfile,
    }),
    [
      user,
      isAuthenticated,
      isAdmin,
      isLoading,
      isInitializing,
      isSubmitting,
      authError,
      clearAuthError,
      login,
      register,
      logout,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
