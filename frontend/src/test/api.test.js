import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api, {
  API_BASE_URL,
  registerAuthFailureHandler,
} from '../services/api';
import { ENDPOINTS } from '../services/endpoints';
import {
  clearAuthStorage,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '../utils/tokenStorage';

function makeAxiosError(config, status, data = { detail: 'Unauthorized' }) {
  const err = new Error(`Request failed with status code ${status}`);
  err.config = config;
  err.response = { status, data };
  err.isAxiosError = true;
  return err;
}

describe('Axios JWT interceptors and token refresh queue', () => {
  const originalAdapter = api.defaults.adapter;
  let unsubscribeFailure = null;

  beforeEach(() => {
    clearAuthStorage();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    unsubscribeFailure?.();
    unsubscribeFailure = null;
    clearAuthStorage();
  });

  it('attaches Bearer access token when stored and omits it when absent', async () => {
    const seenHeaders = [];
    api.defaults.adapter = vi.fn(async (config) => {
      seenHeaders.push(config.headers?.Authorization);
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
    });

    await api.get('/products/');
    expect(seenHeaders[0]).toBeUndefined();

    setTokens({ access: 'access-123', refresh: 'refresh-123' });
    await api.get('/accounts/profile/');
    expect(seenHeaders[1]).toBe('Bearer access-123');
  });

  it('refreshes expired access token on 401, stores rotated tokens, and retries once', async () => {
    setTokens({ access: 'expired-access', refresh: 'valid-refresh' });

    const adapterSpy = vi.fn(async (config) => {
      if (config.headers.Authorization === 'Bearer expired-access') {
        throw makeAxiosError(config, 401);
      }
      return {
        data: { username: 'alice' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    });
    api.defaults.adapter = adapterSpy;

    const refreshSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { access: 'fresh-access', refresh: 'rotated-refresh' },
    });

    const response = await api.get(ENDPOINTS.AUTH.PROFILE);

    expect(response.data).toEqual({ username: 'alice' });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy).toHaveBeenCalledWith(
      `${API_BASE_URL}${ENDPOINTS.AUTH.TOKEN_REFRESH}`,
      { refresh: 'valid-refresh' },
      expect.any(Object)
    );
    expect(adapterSpy).toHaveBeenCalledTimes(2);
    expect(getAccessToken()).toBe('fresh-access');
    expect(getRefreshToken()).toBe('rotated-refresh');
  });

  it('clears storage and invokes auth failure handler when refresh fails without looping', async () => {
    setTokens({ access: 'expired-access', refresh: 'expired-refresh' });
    const onAuthFailure = vi.fn();
    unsubscribeFailure = registerAuthFailureHandler(onAuthFailure);

    const adapterSpy = vi.fn(async (config) => {
      throw makeAxiosError(config, 401, { detail: 'Token is invalid or expired' });
    });
    api.defaults.adapter = adapterSpy;

    const refreshSpy = vi
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(makeAxiosError({ url: ENDPOINTS.AUTH.TOKEN_REFRESH }, 401));

    await expect(api.get(ENDPOINTS.AUTH.PROFILE)).rejects.toMatchObject({
      isNormalizedApiError: true,
      status: 401,
    });

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(adapterSpy).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(onAuthFailure).toHaveBeenCalledTimes(1);
  });

  it('does not attempt refresh on 401 from login endpoint', async () => {
    setTokens({ access: 'some-access', refresh: 'some-refresh' });
    api.defaults.adapter = vi.fn(async (config) => {
      throw makeAxiosError(config, 401, { detail: 'Invalid username or password.' });
    });
    const refreshSpy = vi.spyOn(axios, 'post');

    await expect(
      api.post(ENDPOINTS.AUTH.LOGIN, { username: 'alice', password: 'wrong' })
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid username or password.',
    });

    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('queues multiple simultaneous 401 requests so refresh runs once and all requests succeed', async () => {
    setTokens({ access: 'expired-access', refresh: 'shared-refresh' });

    const adapterSpy = vi.fn(async (config) => {
      if (config.headers.Authorization === 'Bearer expired-access') {
        throw makeAxiosError(config, 401);
      }
      return {
        data: { path: config.url, auth: config.headers.Authorization },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    });
    api.defaults.adapter = adapterSpy;

    let resolveRefresh;
    const refreshPromise = new Promise((resolve) => {
      resolveRefresh = resolve;
    });
    const refreshSpy = vi.spyOn(axios, 'post').mockReturnValueOnce(refreshPromise);

    const p1 = api.get('/accounts/profile/');
    const p2 = api.get('/chatbot/conversations/');
    const p3 = api.get('/products/');

    // Allow initial 401 interceptors to settle into the shared refresh queue.
    await Promise.resolve();
    await Promise.resolve();

    resolveRefresh({
      data: { access: 'single-new-access', refresh: 'single-new-refresh' },
    });

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(r1.data.auth).toBe('Bearer single-new-access');
    expect(r2.data.auth).toBe('Bearer single-new-access');
    expect(r3.data.auth).toBe('Bearer single-new-access');
    expect(adapterSpy).toHaveBeenCalledTimes(6);
  });
});
