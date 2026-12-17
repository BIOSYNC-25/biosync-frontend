/**
 * Independent HTTP API client for BIOSYNC Hostel Backend (default http://127.0.0.1:8001).
 * Strictly isolated from academic src/utils/api.js and never falls back to port 8000.
 */

export const getHostelBaseUrl = () => {
  // Direct static access so Vite replaces import.meta.env.VITE_HOSTEL_API_URL at build time.
  const rawConfigured = import.meta.env.VITE_HOSTEL_API_URL;
  const configured =
    typeof rawConfigured === 'string' ? rawConfigured.trim().replace(/\/+$/, '') : '';

  if (configured) {
    let parsed;
    try {
      parsed = new URL(configured);
    } catch {
      throw new HostelApiError({
        message: `Configured VITE_HOSTEL_API_URL is invalid: '${configured}'.`,
        status: 0,
        errorCode: 'HOSTEL_API_URL_INVALID',
      });
    }
    if (
      parsed.port === '8000' ||
      parsed.hostname === 'hannelore-unabsorbable-vibratingly.ngrok-free.dev' ||
      parsed.hostname === 'interoptic-nonissuable-grayce.ngrok-free.dev'
    ) {
      throw new HostelApiError({
        message: 'VITE_HOSTEL_API_URL cannot point to the Academic backend.',
        status: 0,
        errorCode: 'HOSTEL_API_URL_ISOLATION_ERROR',
      });
    }
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'https:'
    ) {
      if (parsed.protocol !== 'https:') {
        throw new HostelApiError({
          message: 'VITE_HOSTEL_API_URL must use https:// when running on an HTTPS origin.',
          status: 0,
          errorCode: 'HOSTEL_API_URL_INSECURE',
        });
      }
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        throw new HostelApiError({
          message: 'VITE_HOSTEL_API_URL cannot target localhost in HTTPS production.',
          status: 0,
          errorCode: 'HOSTEL_API_URL_INVALID',
        });
      }
    }
    return configured;
  }

  const isLocalHost =
    typeof window === 'undefined' ||
    !window.location ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isLocalHost) {
    // Route local Vite development traffic through Vite's same-origin proxy (/__hostel_api -> 127.0.0.1:8001)
    // so localhost/127.0.0.1 on ports 3000 & 5173 work without loosening production CORS on port 8001.
    return import.meta.env.DEV ? '/__hostel_api' : 'http://127.0.0.1:8001';
  }

  throw new HostelApiError({
    message: 'Hostel API endpoint (VITE_HOSTEL_API_URL) is not configured for production.',
    status: 0,
    errorCode: 'HOSTEL_API_URL_NOT_CONFIGURED',
  });
};

export class HostelApiError extends Error {
  constructor({
    message,
    status = 0,
    errorCode = 'NETWORK_ERROR',
    correlationId = null,
    details = null,
    retryAfter = null,
    endpoint = '',
  }) {
    super(message || `Request failed (${status || 'network'})`);
    this.name = 'HostelApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.correlationId = correlationId;
    this.details = details;
    this.retryAfter = retryAfter;
    this.endpoint = endpoint;
  }

  get isUnauthorized() {
    return this.status === 401;
  }

  get isRevisionConflict() {
    return this.status === 409 && this.errorCode === 'REVISION_CONFLICT';
  }

  get isSafetyGate() {
    return this.status === 403 && (
      this.errorCode === 'LIVE_PROCESSING_DISABLED' ||
      this.errorCode === 'ENDPOINT_NOT_AUTHORIZED'
    );
  }

  get isRecentAuthRequired() {
    return this.status === 403 && this.errorCode === 'AUTHORIZATION_DENIED';
  }

  get isRateLimited() {
    return this.status === 429 || this.errorCode === 'RATE_LIMIT_EXCEEDED';
  }
}

const createAbortError = () => {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
};

export function createHostelApiClient({
  getToken,
  refreshSession,
  onUnauthorized,
  defaultTimeoutMs = 15000,
} = {}) {
  // Independent private client-scoped ETag cache and in-flight GET registry.
  // Never shared with Academic api.js and cleared/isolated across token changes.
  const etagCache = new Map();
  const inFlightGets = new Map();
  let cacheEpoch = 0;
  let sessionEpoch = 0;
  let consumerCounter = 0;
  let lastTokenRef = null;
  let tokenEpoch = 0;

  const resolveAuthScope = () => {
    const tok = typeof getToken === 'function' ? getToken() || null : null;
    if (tok !== lastTokenRef) {
      lastTokenRef = tok;
      tokenEpoch += 1;
      cacheEpoch += 1;
      etagCache.clear();
      inFlightGets.clear();
    }
    return tok ? `tok_${tokenEpoch}` : 'anon';
  };

  const invalidateRelatedCache = (endpoint) => {
    const pathOnly = String(endpoint || '').split('?')[0];
    const prefixes = new Set();

    if (pathOnly.startsWith('/api/dashboard')) {
      prefixes.add('/api/dashboard');
      prefixes.add('/api/sync');
      prefixes.add('/api/devices');
      prefixes.add('/api/automation');
    } else if (pathOnly.startsWith('/api/sync')) {
      prefixes.add('/api/sync');
      prefixes.add('/api/dashboard');
      prefixes.add('/api/automation');
      prefixes.add('/api/data');
      prefixes.add('/api/reports');
    } else if (pathOnly.startsWith('/api/devices')) {
      prefixes.add('/api/devices');
      prefixes.add('/api/dashboard');
      prefixes.add('/api/automation');
      prefixes.add('/api/sync');
      prefixes.add('/api/data');
    } else if (pathOnly.startsWith('/api/automation')) {
      prefixes.add('/api/automation');
      prefixes.add('/api/dashboard');
      prefixes.add('/api/sync');
      prefixes.add('/api/devices');
      prefixes.add('/api/reports');
    } else if (pathOnly.startsWith('/api/data')) {
      prefixes.add('/api/data');
      prefixes.add('/api/dashboard');
      prefixes.add('/api/devices');
      prefixes.add('/api/automation');
      prefixes.add('/api/reports');
    } else if (pathOnly.startsWith('/api/reports')) {
      prefixes.add('/api/reports');
      prefixes.add('/api/dashboard');
      prefixes.add('/api/automation');
    }

    cacheEpoch += 1;
    if (prefixes.size === 0) {
      etagCache.clear();
      inFlightGets.clear();
      return;
    }

    for (const key of Array.from(etagCache.keys())) {
      const ep = key.split('||')[1] || '';
      for (const prefix of prefixes) {
        if (ep.startsWith(prefix)) {
          etagCache.delete(key);
          break;
        }
      }
    }
    for (const key of Array.from(inFlightGets.keys())) {
      const ep = key.split('||')[1] || '';
      for (const prefix of prefixes) {
        if (ep.startsWith(prefix)) {
          inFlightGets.delete(key);
          break;
        }
      }
    }
  };

  const invalidatePrefixes = (prefixesInput) => {
    const prefixes = Array.from(prefixesInput || []).filter(Boolean);
    if (prefixes.length === 0) return;
    cacheEpoch += 1;
    for (const key of Array.from(etagCache.keys())) {
      const ep = key.split('||')[1] || '';
      for (const prefix of prefixes) {
        if (ep.startsWith(prefix)) {
          etagCache.delete(key);
          break;
        }
      }
    }
    for (const key of Array.from(inFlightGets.keys())) {
      const ep = key.split('||')[1] || '';
      for (const prefix of prefixes) {
        if (ep.startsWith(prefix)) {
          inFlightGets.delete(key);
          break;
        }
      }
    }
  };

  const CATEGORY_PREFIX_MAP = {
    ROSTER_UPDATED: ['/api/data', '/api/dashboard', '/api/automation/device-scope', '/api/reports'],
    WORKBOOK_SYNC_STARTED: ['/api/data/sync/status'],
    WORKBOOK_SYNC_COMPLETED: ['/api/data/sync/status', '/api/data/overview', '/api/dashboard', '/api/reports/overview'],
    WORKBOOK_SYNC_FAILED: ['/api/data/sync/status'],
    ATTENDANCE_UPDATED: ['/api/data/overview', '/api/data/residents', '/api/data/worksheets', '/api/dashboard', '/api/reports'],
    DEVICE_REGISTRY_UPDATED: ['/api/devices', '/api/data/hostels', '/api/data/worksheets', '/api/dashboard', '/api/automation', '/api/sync/status'],
    SDK_JOB_UPDATED: ['/api/sync', '/api/dashboard', '/api/automation/status'],
    REPORT_UPDATED: ['/api/reports', '/api/automation/status'],
    AUTOMATION_UPDATED: ['/api/automation', '/api/dashboard/overview'],
  };

  const invalidateCategories = (categories) => {
    const prefixes = new Set();
    for (const cat of categories || []) {
      const list = CATEGORY_PREFIX_MAP[String(cat || '').toUpperCase()] || [];
      for (const p of list) prefixes.add(p);
    }
    invalidatePrefixes(prefixes);
  };

  const clearCache = () => {
    cacheEpoch += 1;
    sessionEpoch += 1;
    etagCache.clear();
    inFlightGets.clear();
  };

  const executeSingleRequest = async (
    baseUrl,
    endpoint,
    options,
    headers,
    signal,
    resourceKey,
    bypassEtag,
    _retried = false
  ) => {
    const url = `${baseUrl}${endpoint}`;
    const method = String(options.method || 'GET').toUpperCase();
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
    const controller = new AbortController();
    const reqCacheEpoch = cacheEpoch;
    const reqSessionEpoch = sessionEpoch;
    const reqAuthScope = resolveAuthScope();

    const isConditionalGet =
      method === 'GET' &&
      !bypassEtag &&
      options.responseType !== 'blob' &&
      !endpoint.startsWith('/api/auth/');

    const cachedEntry = isConditionalGet ? etagCache.get(resourceKey) : null;
    const requestHeaders = { ...headers };
    if (
      isConditionalGet &&
      cachedEntry &&
      cachedEntry.etag &&
      cachedEntry.data !== undefined &&
      !requestHeaders['If-None-Match']
    ) {
      requestHeaders['If-None-Match'] = cachedEntry.etag;
    }

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onCallerAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        controller.abort();
      } else {
        signal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }

    const requestCredentials =
      options.credentials || (endpoint.startsWith('/api/auth/') ? 'include' : 'same-origin');

    try {
      const response = await fetch(url, {
        method,
        body: options.body,
        headers: requestHeaders,
        credentials: requestCredentials,
        cache: 'no-store',
        signal: controller.signal,
      });

      const respCorrelationId = response.headers.get('X-Correlation-ID');
      const retryAfterHeader = response.headers.get('Retry-After');
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;

      const canPopulateCache =
        reqCacheEpoch === cacheEpoch &&
        reqSessionEpoch === sessionEpoch &&
        reqAuthScope === resolveAuthScope();

      if (response.status === 304) {
        if (isConditionalGet && cachedEntry && cachedEntry.data !== undefined && canPopulateCache) {
          const nextEtag = response.headers.get('etag') || cachedEntry.etag;
          etagCache.set(resourceKey, {
            etag: nextEtag,
            data: cachedEntry.data,
            updatedAt: Date.now(),
          });
          return cachedEntry.data;
        }
        // Defensive fallback if entry was evicted mid-flight
        const cleanHeaders = { ...headers };
        delete cleanHeaders['If-None-Match'];
        delete cleanHeaders['if-none-match'];
        const retryResp = await fetch(url, {
          method,
          body: options.body,
          headers: cleanHeaders,
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!retryResp.ok) {
          throw new HostelApiError({
            message: `Hostel backend error (${retryResp.status})`,
            status: retryResp.status,
            correlationId: retryResp.headers.get('X-Correlation-ID'),
            endpoint,
          });
        }
        const retryCt = retryResp.headers.get('content-type') || '';
        const retryParsed = retryCt.includes('application/json') ? await retryResp.json() : await retryResp.text();
        const retryEtag = retryResp.headers.get('etag');
        if (
          isConditionalGet &&
          retryEtag &&
          retryParsed !== null &&
          retryParsed !== undefined &&
          cacheEpoch === reqCacheEpoch &&
          sessionEpoch === reqSessionEpoch &&
          resolveAuthScope() === reqAuthScope
        ) {
          etagCache.set(resourceKey, {
            etag: retryEtag,
            data: retryParsed,
            updatedAt: Date.now(),
          });
        }
        return retryParsed;
      }

      if (!response.ok) {
        let errorPayload = {};
        try {
          errorPayload = await response.json();
        } catch {
          errorPayload = {};
        }

        const errorCode =
          errorPayload.error_code ||
          (response.status === 401 ? 'AUTHENTICATION_FAILED' : 'HTTP_ERROR');
        const message =
          errorPayload.message ||
          (typeof errorPayload.detail === 'string' ? errorPayload.detail : null) ||
          `Hostel backend error (${response.status})`;

        const apiErr = new HostelApiError({
          message,
          status: response.status,
          errorCode,
          correlationId: errorPayload.correlation_id || respCorrelationId,
          details: errorPayload.details || null,
          retryAfter,
          endpoint,
        });

        if (
          response.status === 401 &&
          !options.skipAuth &&
          !endpoint.startsWith('/api/auth/') &&
          !_retried &&
          typeof refreshSession === 'function'
        ) {
          const restored = await refreshSession();
          if (restored) {
            const freshToken = typeof getToken === 'function' ? getToken() : null;
            const retryHeaders = { ...headers };
            if (freshToken) {
              retryHeaders.Authorization = `Bearer ${freshToken}`;
            }
            return executeSingleRequest(
              baseUrl,
              endpoint,
              options,
              retryHeaders,
              signal,
              resourceKey,
              true,
              true
            );
          }
        }

        if (response.status === 401 && !options.skipUnauthorizedHandler && typeof onUnauthorized === 'function') {
          clearCache();
          onUnauthorized(apiErr);
        }

        throw apiErr;
      }

      if (options.responseType === 'blob') {
        const blob = await response.blob();
        const disposition = response.headers.get('content-disposition') || '';
        const match = disposition.match(/filename="?([^"]+)"?/i);
        return {
          blob,
          filename: match ? match[1] : options.fallbackFilename || 'download.bin',
          correlationId: respCorrelationId,
        };
      }

      if (response.status === 204) {
        if (method !== 'GET') {
          invalidateRelatedCache(endpoint);
        }
        return null;
      }

      const contentType = response.headers.get('content-type') || '';
      const parsed = contentType.includes('application/json')
        ? await response.json()
        : await response.text();

      if (method === 'GET') {
        const etag = response.headers.get('etag');
        if (isConditionalGet && etag && parsed !== null && parsed !== undefined && canPopulateCache) {
          etagCache.set(resourceKey, {
            etag,
            data: parsed,
            updatedAt: Date.now(),
          });
        }
      } else {
        invalidateRelatedCache(endpoint);
      }

      return parsed;
    } catch (err) {
      if (err instanceof HostelApiError) {
        throw err;
      }
      if (err && err.name === 'AbortError') {
        if (timedOut) {
          throw new HostelApiError({
            message: `Hostel backend request timed out after ${Math.round(timeoutMs / 1000)}s.`,
            status: 0,
            errorCode: 'REQUEST_TIMEOUT',
            endpoint,
          });
        }
        throw createAbortError();
      }
      throw new HostelApiError({
        message: `Unable to reach Hostel backend service at ${baseUrl}.`,
        status: 0,
        errorCode: 'BACKEND_UNREACHABLE',
        endpoint,
      });
    } finally {
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener('abort', onCallerAbort);
      }
    }
  };

  const request = async (endpoint, options = {}) => {
    const baseUrl = getHostelBaseUrl();
    const method = String(options.method || 'GET').toUpperCase();
    const token = typeof getToken === 'function' ? getToken() : null;
    const authScope = resolveAuthScope();
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const isBinary =
      options.isBinary ||
      (typeof File !== 'undefined' && options.body instanceof File) ||
      (typeof Blob !== 'undefined' && options.body instanceof Blob) ||
      options.body instanceof ArrayBuffer ||
      ArrayBuffer.isView(options.body);

    const headers = {
      'ngrok-skip-browser-warning': 'true',
      ...(endpoint === '/api/auth/refresh' ? { 'X-Biosync-Csrf': '1' } : {}),
      ...(isFormData || isBinary || options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token && !options.skipAuth ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    };

    const bypassEtag = Boolean(options.bypassEtag);
    const dedupe = options.dedupe !== false;
    const resourceKey = `${baseUrl}||${endpoint}||${authScope}||${options.skipAuth ? 'noauth' : 'auth'}`;

    if (
      method === 'GET' &&
      dedupe &&
      !bypassEtag &&
      options.responseType !== 'blob' &&
      !endpoint.startsWith('/api/auth/')
    ) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }

      let entry = inFlightGets.get(resourceKey);
      if (!entry) {
        const sharedController = new AbortController();
        const consumers = new Set();
        const promise = executeSingleRequest(
          baseUrl,
          endpoint,
          options,
          headers,
          sharedController.signal,
          resourceKey,
          bypassEtag
        ).finally(() => {
          if (inFlightGets.get(resourceKey) === entry) {
            inFlightGets.delete(resourceKey);
          }
        });
        entry = { promise, controller: sharedController, consumers };
        inFlightGets.set(resourceKey, entry);
      }

      const consumerId = ++consumerCounter;
      entry.consumers.add(consumerId);

      return await new Promise((resolve, reject) => {
        let settled = false;
        const cleanupListener = () => {
          if (options.signal) {
            options.signal.removeEventListener('abort', onCallerAbort);
          }
        };
        const onCallerAbort = () => {
          if (settled) return;
          settled = true;
          entry.consumers.delete(consumerId);
          cleanupListener();
          if (entry.consumers.size === 0) {
            entry.controller.abort();
            if (inFlightGets.get(resourceKey) === entry) {
              inFlightGets.delete(resourceKey);
            }
          }
          reject(createAbortError());
        };

        if (options.signal) {
          options.signal.addEventListener('abort', onCallerAbort, { once: true });
        }

        entry.promise.then(
          (res) => {
            if (settled) return;
            settled = true;
            entry.consumers.delete(consumerId);
            cleanupListener();
            resolve(res);
          },
          (err) => {
            if (settled) return;
            settled = true;
            entry.consumers.delete(consumerId);
            cleanupListener();
            reject(err);
          }
        );
      });
    }

    return executeSingleRequest(
      baseUrl,
      endpoint,
      options,
      headers,
      options.signal,
      resourceKey,
      bypassEtag
    );
  };

  return {
    get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
    clearCache,
    invalidateCache: invalidateRelatedCache,
    invalidateCategories,
    openEventStream: async ({ lastEventId = null, signal } = {}) => {
      const baseUrl = getHostelBaseUrl();
      const attemptStream = async (tok) => {
        const headers = {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${tok}`,
          'ngrok-skip-browser-warning': 'true',
          ...(lastEventId !== null && lastEventId !== undefined ? { 'Last-Event-ID': String(lastEventId) } : {}),
        };
        return fetch(`${baseUrl}/api/events/stream`, {
          method: 'GET',
          headers,
          cache: 'no-store',
          signal,
        });
      };

      let token = typeof getToken === 'function' ? getToken() : null;
      if (!token && typeof refreshSession === 'function') {
        const ok = await refreshSession();
        if (ok) token = typeof getToken === 'function' ? getToken() : null;
      }
      if (!token) {
        throw new HostelApiError({
          message: 'Hostel authentication session is not active.',
          status: 401,
          errorCode: 'AUTHENTICATION_FAILED',
          endpoint: '/api/events/stream',
        });
      }
      let response = await attemptStream(token);
      if (response.status === 401 && typeof refreshSession === 'function') {
        const refreshed = await refreshSession();
        if (refreshed) {
          const freshTok = typeof getToken === 'function' ? getToken() : null;
          if (freshTok) {
            response = await attemptStream(freshTok);
          }
        }
      }
      if (response.status === 401 && typeof onUnauthorized === 'function') {
        clearCache();
        onUnauthorized(
          new HostelApiError({
            message: 'Hostel session expired or revoked.',
            status: 401,
            errorCode: 'AUTHENTICATION_FAILED',
            endpoint: '/api/events/stream',
          })
        );
      }
      if (!response.ok) {
        const retryAfter = response.headers.get('retry-after');
        let errSnippet = '';
        try {
          errSnippet = (await response.text()).slice(0, 300);
        } catch {
          errSnippet = '';
        }
        const isQuota =
          response.status === 402 ||
          /err_ngrok_3\d+|quota exceeded|bandwidth limit|monthly request limit/i.test(errSnippet);
        throw new HostelApiError({
          message: `Event stream connection failed (${response.status}).`,
          status: response.status,
          errorCode:
            response.status === 401
              ? 'AUTHENTICATION_FAILED'
              : response.status === 403
                ? 'FORBIDDEN'
                : isQuota
                  ? 'NGROK_QUOTA_EXHAUSTED'
                  : response.status === 429
                    ? 'RATE_LIMITED'
                    : 'SSE_CONNECTION_ERROR',
          retryAfter,
          details: errSnippet ? { snippet: errSnippet } : null,
          endpoint: '/api/events/stream',
        });
      }
      return response;
    },
    post: (endpoint, data, options = {}) =>
      request(endpoint, {
        ...options,
        method: 'POST',
        body: data !== undefined ? (data instanceof FormData ? data : JSON.stringify(data)) : undefined,
      }),
    put: (endpoint, data, options = {}) =>
      request(endpoint, {
        ...options,
        method: 'PUT',
        body: data !== undefined ? JSON.stringify(data) : undefined,
      }),
    delete: (endpoint, data, options = {}) =>
      request(endpoint, {
        ...options,
        method: 'DELETE',
        body: data !== undefined ? JSON.stringify(data) : undefined,
      }),
    uploadBinary: (endpoint, fileOrBytes, options = {}) =>
      request(endpoint, {
        ...options,
        method: 'POST',
        isBinary: true,
        timeoutMs: options.timeoutMs ?? 60000,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ...options.headers,
        },
        body: fileOrBytes,
      }),
    downloadBlob: async (endpoint, options = {}) => {
      const { blob, filename, correlationId } = await request(endpoint, {
        ...options,
        method: 'GET',
        responseType: 'blob',
        timeoutMs: options.timeoutMs ?? 60000,
      });
      const objectUrl = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
      return { filename, correlationId };
    },
    request,
  };
}
