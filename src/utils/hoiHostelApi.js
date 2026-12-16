/**
 * Isolated Hostel HOI API client targeting `/api/hoi/v1/*` on the Hostel backend (port 8001).
 *
 * During Stage 1 (CSE account), Hostel HOI endpoints are deferred to Stage 3
 * under the BIOSY account. `isHostelHoiFeatureEnabled()` prevents unnecessary
 * network calls against unimplemented Hostel HOI endpoints until explicitly enabled.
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

  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (isLocal) {
    return typeof import.meta !== 'undefined' && import.meta.env?.DEV
      ? '/__hostel_api'
      : 'http://127.0.0.1:8001';
  }
  return '';
};

export function createHoiHostelApiClient({ getToken, timeoutMs = 15000 } = {}) {
  const etagCache = new Map();

  const clearCache = () => {
    etagCache.clear();
  };

  const get = async (endpoint, options = {}) => {
    if (!isHostelHoiFeatureEnabled() && !options.forceProbe) {
      return {
        status: 'pending_integration',
        source_system: 'hostel',
        message: 'HOSTEL ANALYTICS — INTEGRATION PENDING (Stage 3 under BIOSY account).',
      };
    }
    const baseUrl = getHostelHoiBaseUrl();
    if (!baseUrl) {
      throw new Error('VITE_HOSTEL_API_URL is not configured.');
    }
    const token = typeof getToken === 'function' ? getToken() : null;
    const headers = {
      'ngrok-skip-browser-warning': 'true',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };
    const cached = etagCache.get(endpoint);
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: options.signal || controller.signal,
      });
      if (res.status === 304 && cached?.data !== undefined) {
        return cached.data;
      }
      if (!res.ok) {
        throw new Error(`Hostel HOI API returned HTTP ${res.status}`);
      }
      const data = await res.json();
      const etag = res.headers.get('ETag');
      if (etag) etagCache.set(endpoint, { etag, data });
      return data;
    } finally {
      clearTimeout(timer);
    }
  };

  return { get, clearCache, isEnabled: isHostelHoiFeatureEnabled };
}
