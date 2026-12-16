const getBaseUrl = () => {
  if (typeof window !== 'undefined' && window.__BIOSYNC_API_URL__) {
    return window.__BIOSYNC_API_URL__;
  }
  if (typeof window !== 'undefined' && localStorage.getItem('biosync_api_url')) {
    return localStorage.getItem('biosync_api_url');
  }
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    return 'http://localhost:8000';
  }
  return "https://interoptic-nonissuable-grayce.ngrok-free.dev";
};

// In-memory conditional ETag cache and in-flight GET deduplication registry.
// Strictly scoped by baseUrl + auth/user identity + relevant request headers.
const etagCache = new Map();
const inFlightGets = new Map();
let globalCacheEpoch = 0;
let sessionEpoch = 0;
let portalAccessToken = null;
let onUnauthorizedCallback = null;

const getAuthScopeKey = () => {
  const tokenSuffix = portalAccessToken ? portalAccessToken.slice(-16) : 'anon';
  if (typeof window === 'undefined' || !window.localStorage) {
    return `ssr|${tokenSuffix}`;
  }
  const auth = window.localStorage.getItem('biosync_auth') || '';
  const role = window.localStorage.getItem('biosync_role') || '';
  const adminUser = window.localStorage.getItem('biosync_admin_user') || '';
  const deptUser = window.localStorage.getItem('biosync_department_user') || '';
  const parentUser = window.localStorage.getItem('biosync_parent_user') || '';
  return `${auth}|${role}|${adminUser}|${deptUser}|${parentUser}|${tokenSuffix}`;
};

const normalizeHeadersFingerprint = (headers) => {
  const relevantKeys = ['authorization', 'x-biosync-role', 'x-admin-user'];
  const entries = [];
  for (const [k, v] of Object.entries(headers || {})) {
    const lk = k.toLowerCase();
    if (relevantKeys.includes(lk) && v !== undefined && v !== null) {
      entries.push(`${lk}:${String(v)}`);
    }
  }
  entries.sort();
  return entries.join(';');
};

const buildResourceKey = (baseUrl, endpoint, headers) => {
  return `${baseUrl}||${endpoint}||${getAuthScopeKey()}||${normalizeHeadersFingerprint(headers)}`;
};

const invalidateRelatedCache = (endpoint) => {
  const pathOnly = String(endpoint || '').split('?')[0];
  const prefixes = new Set();

  if (pathOnly.startsWith('/automation')) {
    prefixes.add('/automation');
    prefixes.add('/sdk');
    prefixes.add('/devices');
  } else if (pathOnly.startsWith('/sdk') || pathOnly.startsWith('/run/sdk_pull') || pathOnly.startsWith('/run/combine')) {
    prefixes.add('/sdk');
    prefixes.add('/automation');
    prefixes.add('/data-management');
  } else if (pathOnly.startsWith('/devices')) {
    prefixes.add('/devices');
    prefixes.add('/automation');
    prefixes.add('/data-management');
  } else if (pathOnly.startsWith('/integrity')) {
    prefixes.add('/integrity');
    prefixes.add('/automation');
  } else if (pathOnly.startsWith('/data-management/adms')) {
    prefixes.add('/data-management/adms');
    prefixes.add('/devices');
  } else if (pathOnly.startsWith('/data-management')) {
    prefixes.add('/data-management');
    prefixes.add('/devices');
    prefixes.add('/integrity');
  } else if (pathOnly.startsWith('/report') || pathOnly.startsWith('/run/report')) {
    prefixes.add('/report');
  }

  if (prefixes.size === 0) {
    globalCacheEpoch += 1;
    etagCache.clear();
    inFlightGets.clear();
    return;
  }

  globalCacheEpoch += 1;
  for (const key of Array.from(etagCache.keys())) {
    const parts = key.split('||');
    const cachedEndpoint = parts[1] || '';
    for (const prefix of prefixes) {
      if (cachedEndpoint.startsWith(prefix)) {
        etagCache.delete(key);
        break;
      }
    }
  }
  for (const key of Array.from(inFlightGets.keys())) {
    const parts = key.split('||');
    const inFlightEndpoint = parts[1] || '';
    for (const prefix of prefixes) {
      if (inFlightEndpoint.startsWith(prefix)) {
        inFlightGets.delete(key);
        break;
      }
    }
  }
};

const createAbortError = () => {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
};

const executeFetch = async (url, endpoint, fetchOptions, headers, resourceKey, options) => {
  const bypassEtag = Boolean(options.bypassEtag);
  const requestGlobalEpoch = globalCacheEpoch;
  const requestSessionEpoch = sessionEpoch;
  const requestAuthScope = getAuthScopeKey();
  const cachedEntry = !bypassEtag && fetchOptions.method === 'GET' ? etagCache.get(resourceKey) : null;
  const requestHeaders = { ...headers };

  if (cachedEntry && cachedEntry.etag && cachedEntry.data !== undefined && !requestHeaders['If-None-Match']) {
    requestHeaders['If-None-Match'] = cachedEntry.etag;
  }

  let response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      cache: fetchOptions.cache || 'no-store',
      headers: requestHeaders,
    });
  } catch (networkErr) {
    if (networkErr?.name === 'AbortError') {
      throw networkErr;
    }
    const err = new Error(networkErr?.message || 'Unable to reach BIOSYNC backend.');
    err.status = 0;
    err.isNetworkError = true;
    err.endpoint = endpoint;
    throw err;
  }

  const canPopulateCache =
    requestGlobalEpoch === globalCacheEpoch &&
    requestSessionEpoch === sessionEpoch &&
    requestAuthScope === getAuthScopeKey();

  // Handle HTTP 304 Not Modified BEFORE generic non-2xx error handling.
  if (response.status === 304) {
    if (cachedEntry && cachedEntry.data !== undefined && canPopulateCache) {
      const nextEtag = response.headers.get('etag') || cachedEntry.etag;
      etagCache.set(resourceKey, {
        etag: nextEtag,
        data: cachedEntry.data,
        updatedAt: Date.now(),
      });
      return {
        data: cachedEntry.data,
        notModified: true,
        etag: nextEtag,
        status: 304,
      };
    }

    // Defensive fallback: never reuse missing or invalidated state; perform a clean uncached fetch.
    const cleanHeaders = { ...headers };
    delete cleanHeaders['If-None-Match'];
    delete cleanHeaders['if-none-match'];
    const fallbackGlobalEpoch = globalCacheEpoch;
    const fallbackSessionEpoch = sessionEpoch;
    const fallbackAuthScope = getAuthScopeKey();
    const retryResponse = await fetch(url, {
      ...fetchOptions,
      cache: 'no-store',
      headers: cleanHeaders,
    });
    if (!retryResponse.ok) {
      const err = new Error(`API error: ${retryResponse.status}`);
      err.status = retryResponse.status;
      err.endpoint = endpoint;
      throw err;
    }
    const retryCt = retryResponse.headers.get('content-type');
    const retryData = retryCt && retryCt.includes('application/json') ? await retryResponse.json() : null;
    const retryEtag = retryResponse.headers.get('etag');
    if (
      retryEtag &&
      retryData !== null &&
      retryData !== undefined &&
      fallbackGlobalEpoch === globalCacheEpoch &&
      fallbackSessionEpoch === sessionEpoch &&
      fallbackAuthScope === getAuthScopeKey()
    ) {
      etagCache.set(resourceKey, { etag: retryEtag, data: retryData, updatedAt: Date.now() });
    }
    return {
      data: retryData,
      notModified: false,
      etag: retryEtag || null,
      status: retryResponse.status,
    };
  }

  if (!response.ok) {
    if (response.status === 401 && !String(endpoint || '').endsWith('/login')) {
      try {
        onUnauthorizedCallback?.(endpoint);
      } catch {
        // Ignore callback failures
      }
    }
    const errorData = await response.json().catch(() => ({}));
    const detailObj =
      errorData && typeof errorData.detail === 'object' && errorData.detail !== null
        ? errorData.detail
        : null;
    const message =
      (typeof errorData.detail === 'string' && errorData.detail) ||
      detailObj?.message ||
      errorData.message ||
      `API error: ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = errorData;
    err.detail = detailObj || errorData.detail;
    err.endpoint = endpoint;
    err.isNetworkError = response.status >= 502 && response.status <= 504;
    throw err;
  }

  const contentType = response.headers.get('content-type');
  const parsed = contentType && contentType.includes('application/json') ? await response.json() : null;

  if (fetchOptions.method === 'GET') {
    const etag = response.headers.get('etag');
    if (etag && parsed !== null && parsed !== undefined && canPopulateCache) {
      etagCache.set(resourceKey, {
        etag,
        data: parsed,
        updatedAt: Date.now(),
      });
    }
  } else {
    invalidateRelatedCache(endpoint);
  }

  return {
    data: parsed,
    notModified: false,
    etag: response.headers.get('etag') || null,
    status: response.status,
  };
};

let consumerCounter = 0;

export const api = {
  getBaseUrl,

  setPortalToken: (token) => {
    portalAccessToken = token || null;
    globalCacheEpoch += 1;
    sessionEpoch += 1;
    etagCache.clear();
    inFlightGets.clear();
  },

  getPortalToken: () => portalAccessToken,

  setOnUnauthorized: (cb) => {
    onUnauthorizedCallback = typeof cb === 'function' ? cb : null;
  },

  clearCache: () => {
    globalCacheEpoch += 1;
    sessionEpoch += 1;
    etagCache.clear();
    inFlightGets.clear();
  },

  invalidateCache: (endpointPrefix) => {
    if (!endpointPrefix) {
      etagCache.clear();
      return;
    }
    invalidateRelatedCache(endpointPrefix);
  },

  request: async (endpoint, options = {}) => {
    const baseUrl = getBaseUrl();
    const url = `${baseUrl}${endpoint}`;
    const method = String(options.method || 'GET').toUpperCase();
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const hasBody = options.body !== undefined;

    const {
      signal: callerSignal,
      dedupe = true,
      bypassEtag = false,
      returnMeta = false,
      skipAuth = false,
      ...restOptions
    } = options;

    const headers = {
      'ngrok-skip-browser-warning': 'true',
      ...(hasBody && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(!skipAuth && portalAccessToken ? { Authorization: `Bearer ${portalAccessToken}` } : {}),
      ...options.headers,
    };

    const resourceKey = buildResourceKey(baseUrl, endpoint, headers);

    try {
      // Deduplicate simultaneous identical GET requests while keeping per-consumer
      // AbortSignal isolation so cancelling one consumer never disrupts others.
      if (method === 'GET' && dedupe !== false && !bypassEtag) {
        if (callerSignal?.aborted) {
          throw createAbortError();
        }

        let entry = inFlightGets.get(resourceKey);
        if (!entry) {
          const sharedController = new AbortController();
          const consumers = new Set();
          const promise = executeFetch(
            url,
            endpoint,
            { ...restOptions, method, signal: sharedController.signal },
            headers,
            resourceKey,
            { bypassEtag }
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

        const result = await new Promise((resolve, reject) => {
          let settled = false;
          const cleanupListener = () => {
            if (callerSignal) {
              callerSignal.removeEventListener('abort', onCallerAbort);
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

          if (callerSignal) {
            callerSignal.addEventListener('abort', onCallerAbort, { once: true });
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

        return returnMeta ? result : result.data;
      }

      const result = await executeFetch(
        url,
        endpoint,
        { ...restOptions, method, signal: callerSignal },
        headers,
        resourceKey,
        { bypassEtag }
      );
      return returnMeta ? result : result.data;
    } catch (error) {
      if (error?.name !== 'AbortError') {
        console.error('API Request failed:', error);
      }
      throw error;
    }
  },

  get: (endpoint, options = {}) => api.request(endpoint, { ...options, method: 'GET' }),

  getWithMeta: (endpoint, options = {}) =>
    api.request(endpoint, { ...options, method: 'GET', returnMeta: true }),

  post: (endpoint, data, options = {}) =>
    api.request(endpoint, {
      ...options,
      method: 'POST',
      body: data !== undefined ? (data instanceof FormData ? data : JSON.stringify(data)) : undefined,
    }),

  postForm: (endpoint, formData, options = {}) =>
    api.request(endpoint, {
      ...options,
      method: 'POST',
      body: formData,
    }),

  put: (endpoint, data, options = {}) =>
    api.request(endpoint, {
      ...options,
      method: 'PUT',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    }),

  delete: (endpoint, options = {}) =>
    api.request(endpoint, {
      ...options,
      method: 'DELETE',
    }),
};
