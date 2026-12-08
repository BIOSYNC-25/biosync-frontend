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
  return "https://hannelore-unabsorbable-vibratingly.ngrok-free.dev";
};

export const api = {
  request: async (endpoint, options = {}) => {
    const url = `${getBaseUrl()}${endpoint}`;
    const isFormData = options.body instanceof FormData;
    const headers = {
      'ngrok-skip-browser-warning': 'true',
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    };

    try {
      const response = await fetch(url, { ...options, headers });

      // Handle non-2xx responses
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const detailObj = errorData && typeof errorData.detail === 'object' && errorData.detail !== null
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
        throw err;
      }

      // Check if response has content before parsing JSON
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        return await response.json();
      }
      return null;
    } catch (error) {
      if (error?.name !== 'AbortError') {
        console.error('API Request failed:', error);
      }
      throw error;
    }
  },

  get: (endpoint, options = {}) => api.request(endpoint, { ...options, method: 'GET' }),

  post: (endpoint, data) => api.request(endpoint, {
    method: 'POST',
    body: data !== undefined ? (data instanceof FormData ? data : JSON.stringify(data)) : undefined,
  }),

  postForm: (endpoint, formData) => api.request(endpoint, {
    method: 'POST',
    body: formData,
  }),

  put: (endpoint, data) => api.request(endpoint, {
    method: 'PUT',
    body: data !== undefined ? JSON.stringify(data) : undefined,
  }),

  delete: (endpoint) => api.request(endpoint, {
    method: 'DELETE',
  }),
};
