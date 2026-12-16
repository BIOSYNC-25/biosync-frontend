import { HoiApiError } from './hoiAcademicApi.js';

/**
 * Isolated Hostel HOI API client targeting `/api/hoi/v1/*` on the Hostel backend (port 8001).
 *
 * Features:
 * - Feature-flag gate (`VITE_HOI_HOSTEL_ENABLED`) preventing unready calls when disabled.
 * - Memory-only Ed25519 Bearer token binding (`aud="biosync-hostel-hoi"`).
 * - Private ETag / HTTP 304 conditional caching + in-flight GET deduplication.
 * - Single-flight silent token refresh on 401 before flagging Hostel outage/expiry.
 */

export const isHostelHoiFeatureEnabled = () => {
  const flag =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_HOI_HOSTEL_ENABLED
      ? String(import.meta.env.VITE_HOI_HOSTEL_ENABLED).trim().toLowerCase()
      : '';
  return flag === 'true' || flag === '1';
};

export const getHostelHoiBaseUrl = () => {
  const rawConfigured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_HOSTEL_API_URL
      ? String(import.meta.env.VITE_HOSTEL_API_URL).trim().replace(/\/+$/, '')
      : '';
  if (rawConfigured) return rawConfigured;

  if (typeof window !== 'undefined' && window.__BIOSYNC_HOSTEL_API_URL__) {
    return String(window.__BIOSYNC_HOSTEL_API_URL__).replace(/\/+$/, '');
  }

  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (isLocal) {
    return '/__hostel_api';
  }
  return 'https://nonvitally-unfrosty-sindy.ngrok-free.dev';
};

export function createHoiHostelApiClient({
  getToken,
  refreshSession,
  onSessionRevoked,
  onStatusChange,
  timeoutMs = 20000,
} = {}) {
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
    if (!isHostelHoiFeatureEnabled() && !options.forceProbe) {
      return {
        data: {
          status: 'pending_integration',
          source_system: 'hostel',
          message: 'Hostel HOI feature flag is disabled.',
        },
        status: 200,
        etag: null,
        fromCache: false,
      };
    }

    const baseUrl = getHostelHoiBaseUrl();
    const method = (options.method || 'GET').toUpperCase();
    const url = `${baseUrl}${endpoint}`;
    const token = !options.skipAuth && typeof getToken === 'function' ? getToken() : null;

    const headers = {
      'ngrok-skip-browser-warning': 'true',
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
      const res = await fetch(url, {
        method,
        headers,
        body: options.body,
        cache: 'no-store',
        signal: controller.signal,
      });

      if (res.status === 304 && cached?.data !== undefined) {
        if (typeof onStatusChange === 'function') onStatusChange('connected');
        return { data: cached.data, status: 304, etag: cached.etag, fromCache: true };
      }

      if (res.status === 401 && !options.skipAuth) {
        const ct401 = (res.headers.get('content-type') || '').toLowerCase();
        const errPayload = ct401.includes('application/json') ? await res.json().catch(() => ({})) : {};
        const detail = errPayload?.detail || errPayload || {};
        const code = detail?.error_code || '';
        if (['SESSION_REVOKED', 'TOKEN_REVOKED', 'ACCOUNT_DISABLED'].includes(code)) {
          if (typeof onSessionRevoked === 'function') {
            onSessionRevoked(detail?.message || 'Your HOI session was revoked.');
          }
          throw new HoiApiError({
            message: detail?.message || 'Your HOI session was revoked.',
            status: res.status,
            errorCode: code,
          });
        }
        if (!_retried && typeof refreshSession === 'function') {
          const refreshed = await refreshSession();
          if (refreshed) {
            return requestRaw(endpoint, options, true);
          }
        }
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (options.responseType === 'blob') {
        if (!res.ok) {
          const errJson = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
          const detail = errJson?.detail || errJson;
          throw new HoiApiError({
            message: detail?.message || `Hostel download failed (${res.status})`,
            status: res.status,
            errorCode: detail?.error_code || 'DOWNLOAD_ERROR',
          });
        }
        const blob = await res.blob();
        const disp = res.headers.get('content-disposition') || '';
        const match = disp.match(/filename="?([^"]+)"?/i);
        return { blob, filename: match ? match[1] : 'biosync_hostel_hoi_report' };
      }

      if (ct.includes('text/html')) {
        if (typeof onStatusChange === 'function') onStatusChange('offline');
        throw new HoiApiError({
          message: 'Hostel backend returned HTML instead of JSON (check port 8001 / ngrok availability).',
          status: res.status || 502,
          errorCode: 'BACKEND_HTML_RESPONSE',
        });
      }

      const payload = ct.includes('application/json') ? await res.json() : null;
      if (!res.ok) {
        if (res.status >= 500 && typeof onStatusChange === 'function') onStatusChange('offline');
        const detail = payload?.detail || payload || {};
        throw new HoiApiError({
          message: detail?.message || detail?.detail || `Hostel HOI API error (${res.status})`,
          status: res.status,
          errorCode: detail?.error_code || `HTTP_${res.status}`,
          retryAfter: res.headers.get('Retry-After'),
          correlationId: detail?.correlation_id || res.headers.get('X-Correlation-ID'),
        });
      }

      if (typeof onStatusChange === 'function') onStatusChange('connected');
      const etag = res.headers.get('ETag');
      if (method === 'GET' && etag && reqEpoch === cacheEpoch) {
        etagCache.set(cacheKey, { etag, data: payload });
      }
      if (method !== 'GET') {
        invalidatePrefixes([
          '/api/hoi/v1/reports',
          '/api/hoi/v1/audit-logs',
        ]);
      }
      return { data: payload, status: res.status, etag, fromCache: false };
    } catch (err) {
      if (err?.name !== 'AbortError' && !(err instanceof HoiApiError)) {
        if (typeof onStatusChange === 'function') onStatusChange('offline');
      }
      throw err;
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
      '/api/hoi/v1/hostel-groups',
      '/api/hoi/v1/departments',
      '/api/hoi/v1/worksheets',
      '/api/hoi/v1/residents',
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

  function invalidateReportCaches() {
    invalidatePrefixes([
      '/api/hoi/v1/reports',
      '/api/hoi/v1/overview',
      '/api/hoi/v1/system/health',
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

  const downloadBlob = async (endpoint, options = {}) => {
    return requestRaw(endpoint, { ...options, method: 'GET', responseType: 'blob', bypassEtag: true });
  };

  return {
    get,
    post,
    downloadBlob,
    clearCache,
    invalidatePrefixes,
    invalidateAttendanceCaches,
    invalidateTelemetryCaches,
    invalidateReportCaches,
    isEnabled: isHostelHoiFeatureEnabled,
  };
}
