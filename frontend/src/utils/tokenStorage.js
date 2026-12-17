export const ACCESS_TOKEN_STORAGE_KEY = 'nexacart_access_token';
export const REFRESH_TOKEN_STORAGE_KEY = 'nexacart_refresh_token';
export const USER_STORAGE_KEY = 'nexacart_user';

function getStorage() {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getAccessToken() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(ACCESS_TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function setAccessToken(token) {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (token) {
      storage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    } else {
      storage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode failures cleanly.
  }
}

export function getRefreshToken() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(REFRESH_TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function setRefreshToken(token) {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (token) {
      storage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    } else {
      storage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode failures cleanly.
  }
}

export function getTokens() {
  return {
    access: getAccessToken(),
    refresh: getRefreshToken(),
  };
}

export function setTokens({ access, refresh } = {}) {
  if (access !== undefined) {
    setAccessToken(access);
  }
  if (refresh !== undefined) {
    setRefreshToken(refresh);
  }
}

export function getStoredUser() {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (user && typeof user === 'object') {
      // Only persist non-sensitive public profile attributes.
      const safeUser = {
        id: user.id ?? null,
        username: user.username ?? '',
        email: user.email ?? '',
        first_name: user.first_name ?? '',
        last_name: user.last_name ?? '',
        is_staff: Boolean(user.is_staff),
        is_superuser: Boolean(user.is_superuser),
        date_joined: user.date_joined ?? null,
      };
      storage.setItem(USER_STORAGE_KEY, JSON.stringify(safeUser));
    } else {
      storage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function clearAuthStorage() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    storage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    storage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
}
