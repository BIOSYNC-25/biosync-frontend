/**
 * Isolated Academic HOI API client targeting `/api/hoi/v1/*` on the Academic backend.
 *
 * Features:
 * - Strictly memory-only Bearer token retrieval via `getToken()` (never localStorage).
 * - Private ETag / HTTP 304 conditional caching + in-flight GET deduplication.
 * - Single-flight silent token refresh on 401 before invoking `onSessionExpired`.
 * - Ngrok warning bypass header + Retry-After rate-limit surfacing.
 */

export const getAcademicHoiBaseUrl = () => {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_ACADEMIC_API_URL
      ? String(import.meta.env.VITE_ACADEMIC_API_URL).trim().replace(/\/+$/, '')
      : '';
  if (configured) return configured;

  if (typeof window !== 'undefined' && window.__BIOSYNC_API_URL__) {
    return String(window.__BIOSYNC_API_URL__).replace(/\/+$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    return 'http://localhost:8000';
  }
  return 'https://interoptic-nonissuable-grayce.ngrok-free.dev';
};

export const getAcademicHoiAuthBaseUrl = () => {
  if (typeof window !== 'undefined' && window.__BIOSYNC_API_URL__) {
    return String(window.__BIOSYNC_API_URL__).replace(/\/+$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    window.location &&
    typeof window.location.origin === 'string' &&
    window.location.origin.startsWith('http')
  ) {
    return '';
  }
  return getAcademicHoiBaseUrl();
};

const isHoiCookieFlagOn = () => {
  const flag =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_HOI_COOKIE_REFRESH_ENABLED
      ? String(import.meta.env.VITE_HOI_COOKIE_REFRESH_ENABLED).trim().toLowerCase()
      : '';
  return flag === 'true' || flag === '1';
};

export class HoiApiError extends Error {
  constructor({ message, status = 0, errorCode = 'NETWORK_ERROR', retryAfter = null, correlationId = null }) {
    super(message || `Request failed (${status || 'network'})`);
    this.name = 'HoiApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.retryAfter = retryAfter;
    this.correlationId = correlationId;
  }
}

export function createHoiAcademicApiClient({ getToken, refreshSession, onSessionExpired, timeoutMs = 20000 }) {
  const etagCache = new Map();
  const inFlightGets = new Map();
  let cacheEpoch = 0;

  const clearCache = () => {
    cacheEpoch += 1;
    etagCache.clear();
    inFlightGets.clear();
  };

  const invalidatePrefixes = (prefixes) => {
    cacheEpoch += 1;
    for (const key of Array.from(etagCache.keys())) {
      const ep = key.split('||')[1] || '';
      if (prefixes.some((p) => ep.startsWith(p))) {
        etagCache.delete(key);
      }
    }
  };

  const requestRaw = async (endpoint, options = {}, _retried = false) => {
    const cookieFlag = isHoiCookieFlagOn();
    const isHoiAuthCookieEndpoint =
      endpoint === '/api/hoi/v1/auth/login' ||
      endpoint === '/api/hoi/v1/auth/refresh' ||
      endpoint === '/api/hoi/v1/auth/logout' ||
      endpoint === '/api/hoi/v1/auth/logout-all';
    const baseUrl = cookieFlag && isHoiAuthCookieEndpoint ? getAcademicHoiAuthBaseUrl() : getAcademicHoiBaseUrl();
    const method = (options.method || 'GET').toUpperCase();
    const url = `${baseUrl}${endpoint}`;
    const token = !options.skipAuth && typeof getToken === 'function' ? getToken() : null;

    const headers = {
      'ngrok-skip-browser-warning': 'true',
      ...(cookieFlag && isHoiAuthCookieEndpoint
        ? { 'X-Biosync-Csrf': '1', 'X-Biosync-Cookie-Mode': '1' }
        : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const cacheKey = `${baseUrl}||${endpoint}||${token ? token.slice(-16) : 'anon'}`;
    const cached = method === 'GET' && !options.bypassEtag ? etagCache.get(cacheKey) : null;
    if (cached?.etag && cached?.data !== undefined) {
      headers['If-None-Match'] = cached.etag;
    }

    const reqEpoch = cacheEpoch;
    const controller = new AbortController();
    const externalSig = options.signal;
    const onExtAbort = () => controller.abort();
    if (externalSig) {
      if (externalSig.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      externalSig.addEventListener('abort', onExtAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || timeoutMs);

    try {
      const useCookieCreds = cookieFlag && endpoint.startsWith('/api/hoi/v1/auth/');
      const res = await fetch(url, {
        method,
        headers,
        body: options.body,
        ...(useCookieCreds ? { credentials: 'include' } : {}),
        cache: 'no-store',
        signal: controller.signal,
      });

      if (res.status === 304 && cached?.data !== undefined) {
        return { data: cached.data, status: 304, etag: cached.etag, fromCache: true };
      }

      if (res.status === 401 && !options.skipAuth && !isHoiAuthCookieEndpoint && !_retried && typeof refreshSession === 'function') {
        const refreshed = await refreshSession();
        if (refreshed === true) {
          return requestRaw(endpoint, options, true);
        }
        if (refreshed === 'network_error') {
          throw new HoiApiError({
            message: 'Unable to renew HOI session due to temporary network interruption.',
            status: 0,
            errorCode: 'NETWORK_ERROR',
          });
        }
        if (!options.skipUnauthorizedHandler && typeof onSessionExpired === 'function') {
          onSessionExpired('Your HOI session has expired. Please sign in again.');
        }
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (options.responseType === 'blob') {
        if (!res.ok) {
          const errJson = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
          const detail = errJson?.detail || errJson;
          throw new HoiApiError({
            message: detail?.message || `Download failed (${res.status})`,
            status: res.status,
            errorCode: detail?.error_code || 'DOWNLOAD_ERROR',
          });
        }
        const blob = await res.blob();
        const disp = res.headers.get('content-disposition') || '';
        const match = disp.match(/filename="?([^"]+)"?/i);
        return { blob, filename: match ? match[1] : 'biosync_hoi_report' };
      }

      if (ct.includes('text/html')) {
        throw new HoiApiError({
          message: 'Academic backend returned HTML instead of JSON (check backend/ngrok availability).',
          status: res.status || 502,
          errorCode: 'BACKEND_HTML_RESPONSE',
        });
      }

      const payload = ct.includes('application/json') ? await res.json() : null;
      if (!res.ok) {
        const detail = payload?.detail || payload || {};
        throw new HoiApiError({
          message: detail?.message || detail?.detail || `Academic HOI API error (${res.status})`,
          status: res.status,
          errorCode: detail?.error_code || `HTTP_${res.status}`,
          retryAfter: res.headers.get('Retry-After'),
          correlationId: detail?.correlation_id || res.headers.get('X-Correlation-ID'),
        });
      }

      const etag = res.headers.get('ETag');
      if (method === 'GET' && etag && reqEpoch === cacheEpoch) {
        etagCache.set(cacheKey, { etag, data: payload });
      }
      if (method !== 'GET') {
        invalidatePrefixes([
          '/api/hoi/v1/preferences',
          '/api/hoi/v1/profile',
          '/api/hoi/v1/auth/sessions',
          '/api/hoi/v1/auth/me',
          '/api/hoi/v1/identity-mappings',
          '/api/hoi/v1/reports',
          '/api/hoi/v1/overview',
          '/api/hoi/v1/audit-logs',
        ]);
      }
      return { data: payload, status: res.status, etag, fromCache: false };
    } finally {
      clearTimeout(timer);
      if (externalSig) externalSig.removeEventListener('abort', onExtAbort);
    }
  };

  const withCallerAbort = (promise, extSig) => {
    if (!extSig) return promise;
    if (extSig.aborted) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
      extSig.addEventListener('abort', onAbort, { once: true });
      promise.then(
        (val) => {
          extSig.removeEventListener('abort', onAbort);
          resolve(val);
        },
        (err) => {
          extSig.removeEventListener('abort', onAbort);
          reject(err);
        }
      );
    });
  };

  const get = async (endpoint, options = {}) => {
    const token = typeof getToken === 'function' ? getToken() : null;
    const dedupKey = `${endpoint}||${token ? token.slice(-16) : 'anon'}||${options.bypassEtag ? '1' : '0'}`;
    let promise;
    if (!options.skipDedupe && inFlightGets.has(dedupKey)) {
      promise = inFlightGets.get(dedupKey);
    } else {
      const sharedOpts = options.skipDedupe ? options : { ...options, signal: undefined };
      promise = requestRaw(endpoint, { ...sharedOpts, method: 'GET' }).finally(() => {
        if (inFlightGets.get(dedupKey) === promise) {
          inFlightGets.delete(dedupKey);
        }
      });
      if (!options.skipDedupe) {
        inFlightGets.set(dedupKey, promise);
      }
    }
    const res = await withCallerAbort(promise, options.signal);
    return options.returnMeta ? res : res.data;
  };

  function invalidateAttendanceCaches() {
    invalidatePrefixes([
      '/api/hoi/v1/overview',
      '/api/hoi/v1/departments',
      '/api/hoi/v1/academic-years',
      '/api/hoi/v1/classes',
      '/api/hoi/v1/students',
      '/api/hoi/v1/attendance',
      '/api/hoi/v1/data-confidence',
      '/api/hoi/v1/system/health',
      '/api/hoi/v1/reports/jobs',
    ]);
  }

  function invalidateTelemetryCaches() {
    invalidatePrefixes([
      '/api/hoi/v1/overview',
      '/api/hoi/v1/devices',
      '/api/hoi/v1/automation',
      '/api/hoi/v1/system/health',
      '/api/hoi/v1/data-confidence',
    ]);
  }

  const post = async (endpoint, data, options = {}) => {
    const res = await requestRaw(endpoint, {
      ...options,
      method: 'POST',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    return res.data;
  };

  const patch = async (endpoint, data, options = {}) => {
    const res = await requestRaw(endpoint, {
      ...options,
      method: 'PATCH',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    return res.data;
  };

  const put = async (endpoint, data, options = {}) => {
    const res = await requestRaw(endpoint, {
      ...options,
      method: 'PUT',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    return res.data;
  };

  const del = async (endpoint, options = {}) => {
    const res = await requestRaw(endpoint, { ...options, method: 'DELETE' });
    return res.data;
  };

  const downloadBlob = async (endpoint, options = {}) => {
    return requestRaw(endpoint, { ...options, method: 'GET', responseType: 'blob', bypassEtag: true });
  };

  return {
    get,
    post,
    patch,
    put,
    del,
    downloadBlob,
    clearCache,
    invalidatePrefixes,
    invalidateAttendanceCaches,
    invalidateTelemetryCaches,
  };
}
