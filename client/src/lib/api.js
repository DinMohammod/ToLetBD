import { msg, translateText } from '@/i18n';
/**
 * Small fetch wrapper for the API.
 * - The access token lives only in memory (never localStorage), so injected scripts cannot read it from storage.
 * - The refresh token is an httpOnly cookie the browser sends to /api/v1/auth only.
 * - On 401 the client refreshes once (shared by parallel requests) and retries. If the session has
 *   ended, a GET is retried once as a guest so public pages still load.
 */
const BASE = '/api/v1';

let accessToken = null;
let refreshPromise = null;
let onSessionEnded = () => {};

export class ApiError extends Error {
  constructor(status, body) {
    // Server messages are English; shown in Bangla when that is the chosen language.
    super(translateText(body?.error?.message) || msg('Request failed'));
    this.status = status;
    this.code = body?.error?.code;
    this.details = (body?.error?.details || []).map((d) => ({
      ...d,
      message: translateText(d.message),
    }));
  }
}

export const setAccessToken = (token) => {
  accessToken = token;
};
export const setSessionEndedHandler = (fn) => {
  onSessionEnded = fn;
};

async function rawRequest(path, { method = 'GET', body, auth = true, as } = {}) {
  const headers = { Accept: as === 'blob' ? 'image/*' : 'application/json' };
  // FormData (photo uploads) sets its own multipart Content-Type with the boundary.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (res.status === 204) return { res, data: null };
  if (as === 'blob' && res.ok) return { res, data: await res.blob() };
  const data = await res.json().catch(() => null);
  return { res, data };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function tryRefresh() {
  const { res, data } = await rawRequest('/auth/refresh', { method: 'POST', auth: false });
  return res.ok ? data : null;
}

/**
 * Exchanges the refresh cookie for a new access token. Returns { accessToken, user } or null.
 * One retry: if another tab rotated the cookie at the same moment, the browser now holds the new one.
 */
export function refreshSession() {
  refreshPromise ??= tryRefresh()
    .then(async (data) => data ?? (await wait(800), tryRefresh()))
    .then((data) => {
      if (data) setAccessToken(data.accessToken);
      return data;
    })
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

export async function api(path, options = {}) {
  let { res, data } = await rawRequest(path, options);
  const retryable =
    res.status === 401 && options.auth !== false && !path.startsWith('/auth/refresh');
  if (retryable && accessToken) {
    const refreshed = await refreshSession();
    if (refreshed) {
      ({ res, data } = await rawRequest(path, options));
    } else {
      setAccessToken(null);
      onSessionEnded();
      // Public pages (e.g. a listing) still work for guests: read once more without the dead token.
      if ((options.method ?? 'GET') === 'GET') ({ res, data } = await rawRequest(path, options));
    }
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/** Copies server validation details onto react-hook-form fields. Returns true if any field got an error. */
export function applyFieldErrors(error, setError) {
  if (!(error instanceof ApiError) || !error.details?.length) return false;
  for (const d of error.details) {
    if (d.path) setError(d.path, { type: 'server', message: d.message });
  }
  return true;
}

/**
 * Loads a private image (nameplate, verification document) with the access token and returns a Blob.
 * These images have no public URL, so a plain <img src> can't load them.
 */
export const apiBlob = (path) => api(path, { as: 'blob' });
