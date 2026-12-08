/**
 * Independent HTTP API client for BIOSYNC Hostel Backend (default http://127.0.0.1:8001).
 * Strictly isolated from academic src/utils/api.js and never falls back to port 8000.
 */

export const getHostelBaseUrl = () => {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_HOSTEL_API_URL
      ? String(import.meta.env.VITE_HOSTEL_API_URL).trim().replace(/\/+$/, '')
      : '';

  if (configured) {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'https:' &&
      !configured.startsWith('https://')
    ) {
      throw new HostelApiError({
        message: 'VITE_HOSTEL_API_URL must use https:// when running on an HTTPS origin.',
        status: 0,
        errorCode: 'HOSTEL_API_URL_INSECURE',
      });
    }
    return configured;
  }

  const isLocalHost =
    typeof window === 'undefined' ||
    !window.location ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isLocalHost) {
    // Route local Vite development traffic through Vite's same-origin proxy (/ __hostel_api -> 127.0.0.1:8001)
    // so localhost/127.0.0.1 on ports 3000 & 5173 work without loosening production CORS on port 8001.
    const isViteDev = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV;
    return isViteDev ? '/__hostel_api' : 'http://127.0.0.1:8001';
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

export function createHostelApiClient({
  getToken,
  onUnauthorized,
  defaultTimeoutMs = 15000,
} = {}) {
  const request = async (endpoint, options = {}) => {
    const baseUrl = getHostelBaseUrl();
    const url = `${baseUrl}${endpoint}`;
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
    const controller = new AbortController();
    const callerSignal = options.signal;

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onCallerAbort = () => controller.abort();
    if (callerSignal) {
      if (callerSignal.aborted) {
        clearTimeout(timer);
        controller.abort();
      } else {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
    }

    const token = typeof getToken === 'function' ? getToken() : null;
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const isBinary =
      options.isBinary ||
      (typeof File !== 'undefined' && options.body instanceof File) ||
      (typeof Blob !== 'undefined' && options.body instanceof Blob) ||
      options.body instanceof ArrayBuffer ||
      ArrayBuffer.isView(options.body);

    const headers = {
      'ngrok-skip-browser-warning': 'true',
      ...(isFormData || isBinary || options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token && !options.skipAuth ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    };

    try {
      const response = await fetch(url, {
        method: options.method || 'GET',
        body: options.body,
        headers,
        cache: 'no-store',
        signal: controller.signal,
      });

      const respCorrelationId = response.headers.get('X-Correlation-ID');
      const retryAfterHeader = response.headers.get('Retry-After');
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;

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

        if (response.status === 401 && !options.skipUnauthorizedHandler && typeof onUnauthorized === 'function') {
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
        return null;
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return await response.json();
      }
      return await response.text();
    } catch (err) {
      if (err instanceof HostelApiError) {
        throw err;
      }
      if (err && err.name === 'AbortError') {
        throw new HostelApiError({
          message: timedOut
            ? `Hostel backend request timed out after ${Math.round(timeoutMs / 1000)}s.`
            : 'Request was cancelled.',
          status: 0,
          errorCode: timedOut ? 'REQUEST_TIMEOUT' : 'REQUEST_CANCELLED',
          endpoint,
        });
      }
      throw new HostelApiError({
        message: `Unable to reach Hostel backend service at ${baseUrl}.`,
        status: 0,
        errorCode: 'BACKEND_UNREACHABLE',
        endpoint,
      });
    } finally {
      clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  };

  return {
    get: (endpoint, options = {}) => request(endpoint, { ...options, method: 'GET' }),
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
