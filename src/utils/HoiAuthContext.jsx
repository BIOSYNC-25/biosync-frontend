import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createHoiAcademicApiClient, getAcademicHoiBaseUrl } from './hoiAcademicApi';
import { createHoiHostelApiClient, isHostelHoiFeatureEnabled } from './hoiHostelApi';

/**
 * Memory-only HOI Single Sign-On Context.
 *
 * Security invariants:
 * - Never stores access or refresh tokens in localStorage or sessionStorage.
 * - Holds audience-scoped `academic_token` and `hostel_token` strictly in refs.
 * - Supports silent single-flight token refresh and cross-backend logout revocation.
 */
const HoiAuthContext = createContext(null);

export const HoiAuthProvider = ({ children }) => {
  const academicTokenRef = useRef(null);
  const hostelTokenRef = useRef(null);
  const refreshTokenRef = useRef(null);
  const refreshPromiseRef = useRef(null);

  const [sessionState, setSessionState] = useState({
    isAuthenticated: false,
    user: null,
    accessExpiresAtUtc: null,
    sessionExpiresAtUtc: null,
    sessionNotice: null,
    lastVerifiedSyncIst: null,
  });

  const [academicConnection, setAcademicConnection] = useState('disconnected'); // connected | stale | offline | disconnected
  const [hostelConnection] = useState(
    isHostelHoiFeatureEnabled() ? 'connected' : 'pending_integration'
  );

  const [dateRange, setDateRange] = useState({
    preset: 'today',
    startDate: '',
    endDate: '',
  });
  const [preferences, setPreferences] = useState(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const clearSession = useCallback((notice = null) => {
    academicTokenRef.current = null;
    hostelTokenRef.current = null;
    refreshTokenRef.current = null;
    setAcademicConnection('disconnected');
    setPreferences(null);
    setSessionState({
      isAuthenticated: false,
      user: null,
      accessExpiresAtUtc: null,
      sessionExpiresAtUtc: null,
      sessionNotice: notice,
      lastVerifiedSyncIst: null,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    if (!refreshTokenRef.current) return false;
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }
    const baseUrl = getAcademicHoiBaseUrl();
    const run = (async () => {
      try {
        const res = await fetch(`${baseUrl}/api/hoi/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({ refresh_token: refreshTokenRef.current }),
          cache: 'no-store',
        });
        if (!res.ok) return false;
        const data = await res.json();
        academicTokenRef.current = data.academic_token;
        hostelTokenRef.current = data.hostel_token;
        refreshTokenRef.current = data.refresh_token;
        setSessionState((prev) => ({
          ...prev,
          isAuthenticated: true,
          user: data.user || prev.user,
          accessExpiresAtUtc: data.access_expires_at_utc || prev.accessExpiresAtUtc,
          sessionExpiresAtUtc: data.session_expires_at_utc || prev.sessionExpiresAtUtc,
        }));
        return true;
      } catch {
        return false;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();
    refreshPromiseRef.current = run;
    return run;
  }, []);

  const academicApi = useMemo(
    () =>
      createHoiAcademicApiClient({
        getToken: () => academicTokenRef.current,
        refreshSession,
        onSessionExpired: clearSession,
      }),
    [refreshSession, clearSession]
  );

  const hostelApi = useMemo(
    () =>
      createHoiHostelApiClient({
        getToken: () => hostelTokenRef.current,
      }),
    []
  );

  const login = useCallback(
    async (username, password) => {
      academicApi.clearCache();
      hostelApi.clearCache();
      const resp = await academicApi.post(
        '/api/hoi/v1/auth/login',
        { username: String(username || '').trim(), password },
        { skipAuth: true }
      );
      if (!resp || !resp.academic_token || resp.user?.role !== 'hoi') {
        throw new Error('Invalid HOI authentication response.');
      }
      academicTokenRef.current = resp.academic_token;
      hostelTokenRef.current = resp.hostel_token || null;
      refreshTokenRef.current = resp.refresh_token || null;

      const meResp = await academicApi.get('/api/hoi/v1/auth/me', { bypassEtag: true });
      if (!meResp?.user || meResp.user.role !== 'hoi') {
        clearSession('HOI profile verification failed.');
        throw new Error('HOI profile verification failed.');
      }

      let loadedPrefs = null;
      try {
        const prefResp = await academicApi.get('/api/hoi/v1/preferences', { bypassEtag: true });
        loadedPrefs = prefResp?.preferences || null;
        if (loadedPrefs?.default_date_range && loadedPrefs.default_date_range !== 'custom') {
          setDateRange((prev) => ({ ...prev, preset: loadedPrefs.default_date_range }));
        }
      } catch {
        // Non-blocking preference initialization
      }

      setPreferences(loadedPrefs);
      setAcademicConnection('connected');
      setSessionState({
        isAuthenticated: true,
        user: meResp.user,
        accessExpiresAtUtc: resp.access_expires_at_utc || null,
        sessionExpiresAtUtc: resp.session_expires_at_utc || null,
        sessionNotice: null,
        lastVerifiedSyncIst: new Date().toISOString(),
      });
      return {
        ...meResp.user,
        default_landing_page: loadedPrefs?.default_landing_page || '/hoi',
      };
    },
    [academicApi, hostelApi, clearSession]
  );

  const updateUserInSession = useCallback((updatedProfile) => {
    if (!updatedProfile) return;
    setSessionState((prev) => ({
      ...prev,
      user: prev.user ? { ...prev.user, ...updatedProfile } : updatedProfile,
    }));
  }, []);

  const updatePreferencesInSession = useCallback((updatedPrefs) => {
    setPreferences(updatedPrefs || null);
    if (updatedPrefs?.default_date_range && updatedPrefs.default_date_range !== 'custom') {
      setDateRange((prev) => ({ ...prev, preset: updatedPrefs.default_date_range }));
    }
  }, []);

  const forceRelogin = useCallback(
    (notice) => {
      academicApi.clearCache();
      hostelApi.clearCache();
      clearSession(notice || 'Credentials updated. Sign in again to continue.');
    },
    [academicApi, hostelApi, clearSession]
  );

  const logout = useCallback(async () => {
    try {
      if (academicTokenRef.current) {
        await academicApi.post('/api/hoi/v1/auth/logout', undefined);
      }
    } catch {
      // Clear memory session even if backend is temporarily unreachable
    } finally {
      academicApi.clearCache();
      hostelApi.clearCache();
      clearSession(null);
    }
  }, [academicApi, hostelApi, clearSession]);

  const markSyncTimestamp = useCallback((ts = null, state = 'connected') => {
    setAcademicConnection(state);
    if (ts) {
      setSessionState((prev) => ({ ...prev, lastVerifiedSyncIst: ts }));
    }
  }, []);

  const triggerGlobalRefresh = useCallback(() => {
    academicApi.clearCache();
    setRefreshNonce((n) => n + 1);
  }, [academicApi]);

  // Proactive refresh 90 seconds before short-lived access token expires
  useEffect(() => {
    if (!sessionState.isAuthenticated || !sessionState.accessExpiresAtUtc) return undefined;
    const id = setInterval(() => {
      const expMs = Date.parse(sessionState.accessExpiresAtUtc);
      if (Number.isFinite(expMs) && expMs - Date.now() <= 90000) {
        refreshSession();
      }
    }, 30000);
    return () => clearInterval(id);
  }, [sessionState.isAuthenticated, sessionState.accessExpiresAtUtc, refreshSession]);

  const value = useMemo(
    () => ({
      isAuthenticated: sessionState.isAuthenticated,
      user: sessionState.user,
      accessExpiresAtUtc: sessionState.accessExpiresAtUtc,
      sessionExpiresAtUtc: sessionState.sessionExpiresAtUtc,
      sessionNotice: sessionState.sessionNotice,
      lastVerifiedSyncIst: sessionState.lastVerifiedSyncIst,
      academicConnection,
      hostelConnection,
      academicApi,
      hostelApi,
      dateRange,
      setDateRange,
      preferences,
      updateUserInSession,
      updatePreferencesInSession,
      forceRelogin,
      refreshNonce,
      triggerGlobalRefresh,
      markSyncTimestamp,
      login,
      logout,
      clearSession,
    }),
    [
      sessionState,
      academicConnection,
      hostelConnection,
      academicApi,
      hostelApi,
      dateRange,
      preferences,
      updateUserInSession,
      updatePreferencesInSession,
      forceRelogin,
      refreshNonce,
      triggerGlobalRefresh,
      markSyncTimestamp,
      login,
      logout,
      clearSession,
    ]
  );

  return <HoiAuthContext.Provider value={value}>{children}</HoiAuthContext.Provider>;
};

export const useHoiAuth = () => {
  const ctx = useContext(HoiAuthContext);
  if (!ctx) {
    throw new Error('useHoiAuth must be used inside HoiAuthProvider');
  }
  return ctx;
};
