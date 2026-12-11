import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createHostelApiClient, getHostelBaseUrl } from './hostelApi';

/**
 * Independent Hostel Management Administrator authentication context.
 * Strictly memory-only bearer token storage (never stored in localStorage or sessionStorage,
 * and never shared with the academic AuthContext / api.js).
 */
const HostelAuthContext = createContext(null);

const RECENT_AUTH_WINDOW_SECONDS = 900;

export const HostelAuthProvider = ({ children }) => {
  const tokenRef = useRef(null);
  const [sessionState, setSessionState] = useState({
    isAuthenticated: false,
    admin: null,
    expiresAt: null,
    loggedInAtMs: null,
    sessionNotice: null,
  });

  const clearHostelSession = useCallback((notice = null) => {
    tokenRef.current = null;
    setSessionState({
      isAuthenticated: false,
      admin: null,
      expiresAt: null,
      loggedInAtMs: null,
      sessionNotice: notice,
    });
  }, []);

  const handleUnauthorized = useCallback(
    (err) => {
      if (tokenRef.current) {
        clearHostelSession(err?.message || 'Your hostel session has expired or was revoked. Please sign in again.');
      }
    },
    [clearHostelSession]
  );

  const hostelApi = useMemo(
    () =>
      createHostelApiClient({
        getToken: () => tokenRef.current,
        onUnauthorized: handleUnauthorized,
      }),
    [handleUnauthorized]
  );

  const clearHostelSessionWithCache = useCallback(
    (notice = null) => {
      hostelApi.clearCache();
      clearHostelSession(notice);
    },
    [hostelApi, clearHostelSession]
  );

  const login = useCallback(
    async (username, password) => {
      hostelApi.clearCache();
      const resp = await hostelApi.post(
        '/api/auth/login',
        { username, password },
        { skipAuth: true, skipUnauthorizedHandler: true }
      );
      if (!resp || !resp.access_token || resp.admin?.role !== 'hostel_admin') {
        throw new Error('Unexpected hostel authentication response or invalid role.');
      }
      hostelApi.clearCache();
      tokenRef.current = resp.access_token;

      // Immediately verify issued token and administrator profile via GET /api/auth/me
      const profile = await hostelApi.get('/api/auth/me');
      if (!profile || profile.role !== 'hostel_admin') {
        tokenRef.current = null;
        throw new Error('Hostel administrator profile verification failed.');
      }

      setSessionState({
        isAuthenticated: true,
        admin: profile,
        expiresAt: resp.expires_at || profile.session_expires_at || null,
        loggedInAtMs: Date.now(),
        sessionNotice: null,
      });
      return profile;
    },
    [hostelApi]
  );

  const refreshProfile = useCallback(async () => {
    if (!tokenRef.current) return null;
    const profile = await hostelApi.get('/api/auth/me');
    setSessionState((prev) => ({
      ...prev,
      admin: profile,
      expiresAt: profile?.session_expires_at || prev.expiresAt,
    }));
    return profile;
  }, [hostelApi]);

  const logout = useCallback(async () => {
    const activeToken = tokenRef.current;
    try {
      if (activeToken) {
        await hostelApi.post('/api/auth/logout', undefined, { skipUnauthorizedHandler: true });
      }
    } catch {
      // Clear local memory session regardless of network failure
    } finally {
      clearHostelSessionWithCache(null);
    }
  }, [hostelApi, clearHostelSessionWithCache]);

  const recentAuthSecondsRemaining = useCallback(() => {
    if (!sessionState.isAuthenticated || !sessionState.loggedInAtMs) return 0;
    const elapsed = Math.floor((Date.now() - sessionState.loggedInAtMs) / 1000);
    return Math.max(0, RECENT_AUTH_WINDOW_SECONDS - elapsed);
  }, [sessionState.isAuthenticated, sessionState.loggedInAtMs]);

  // Periodically check local session expiry timestamp
  useEffect(() => {
    if (!sessionState.isAuthenticated || !sessionState.expiresAt) return undefined;
    const timer = setInterval(() => {
      const expMs = Date.parse(sessionState.expiresAt);
      if (Number.isFinite(expMs) && Date.now() >= expMs) {
        clearHostelSession('Session TTL elapsed. Please sign in again.');
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [sessionState.isAuthenticated, sessionState.expiresAt, clearHostelSession]);

  const baseUrl = useMemo(() => {
    try {
      return getHostelBaseUrl();
    } catch {
      // Defer missing VITE_HOSTEL_API_URL errors to actual Hostel API requests so
      // Academic routes do not crash at root mount when Hostel env config is absent.
      return '';
    }
  }, []);

  const value = useMemo(
    () => ({
      isAuthenticated: sessionState.isAuthenticated,
      admin: sessionState.admin,
      expiresAt: sessionState.expiresAt,
      loggedInAtMs: sessionState.loggedInAtMs,
      sessionNotice: sessionState.sessionNotice,
      baseUrl,
      hostelApi,
      login,
      logout,
      refreshProfile,
      clearHostelSession,
      recentAuthSecondsRemaining,
    }),
    [
      sessionState,
      baseUrl,
      hostelApi,
      login,
      logout,
      refreshProfile,
      clearHostelSession,
      recentAuthSecondsRemaining,
    ]
  );

  return <HostelAuthContext.Provider value={value}>{children}</HostelAuthContext.Provider>;
};

export const useHostelAuth = () => {
  const ctx = useContext(HostelAuthContext);
  if (!ctx) {
    throw new Error('useHostelAuth must be used inside HostelAuthProvider');
  }
  return ctx;
};
