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
  const refreshPromiseRef = useRef(null);
  const broadcastRef = useRef(null);
  const shouldRestoreOnBoot =
    typeof window !== 'undefined' &&
    Boolean(window.location?.pathname?.startsWith('/hostel'));

  const [sessionState, setSessionState] = useState({
    authStatus: shouldRestoreOnBoot ? 'restoring' : 'unauthenticated',
    isAuthenticated: false,
    admin: null,
    expiresAt: null,
    loggedInAtMs: null,
    sessionNotice: null,
  });

  const clearHostelSession = useCallback((notice = null) => {
    tokenRef.current = null;
    setSessionState({
      authStatus: 'unauthenticated',
      isAuthenticated: false,
      admin: null,
      expiresAt: null,
      loggedInAtMs: null,
      sessionNotice: notice,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }
    const run = (async () => {
      let baseUrl = '';
      try {
        baseUrl = getHostelBaseUrl();
      } catch {
        clearHostelSession(null);
        return false;
      }
      try {
        const res = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'ngrok-skip-browser-warning': 'true',
            'X-Biosync-Csrf': '1',
          },
          cache: 'no-store',
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            const payload = await res.json().catch(() => ({}));
            clearHostelSession(
              tokenRef.current
                ? payload?.message || 'Your hostel session has expired or was revoked.'
                : null
            );
          } else {
            setSessionState((prev) => ({
              ...prev,
              authStatus: tokenRef.current ? 'authenticated' : 'unauthenticated',
              sessionNotice:
                'Unable to verify Hostel session right now (backend unreachable).',
            }));
          }
          return false;
        }
        const data = await res.json();
        if (!data?.access_token || data?.admin?.role !== 'hostel_admin') {
          clearHostelSession(null);
          return false;
        }
        tokenRef.current = data.access_token;
        setSessionState((prev) => ({
          authStatus: 'authenticated',
          isAuthenticated: true,
          admin: data.admin,
          expiresAt: data.expires_at || data.admin?.session_expires_at || null,
          loggedInAtMs: prev.loggedInAtMs || Date.now(),
          sessionNotice: null,
        }));
        return true;
      } catch {
        setSessionState((prev) => ({
          ...prev,
          authStatus: tokenRef.current ? 'authenticated' : 'unauthenticated',
          sessionNotice:
            'Network or proxy error while contacting Hostel authentication service.',
        }));
        return false;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();
    refreshPromiseRef.current = run;
    return run;
  }, [clearHostelSession]);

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
        refreshSession,
        onUnauthorized: handleUnauthorized,
      }),
    [refreshSession, handleUnauthorized]
  );

  const clearHostelSessionWithCache = useCallback(
    (notice = null) => {
      hostelApi.clearCache();
      clearHostelSession(notice);
    },
    [hostelApi, clearHostelSession]
  );

  // Restore session cleanly via HttpOnly cookie when entering or refreshing /hostel/*
  useEffect(() => {
    if (!shouldRestoreOnBoot) return undefined;
    refreshSession();
    return undefined;
  }, [shouldRestoreOnBoot, refreshSession]);

  // Multi-tab logout & session sync without touching localStorage/sessionStorage
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    try {
      const ch = new BroadcastChannel('biosync_hostel_tab_sync');
      broadcastRef.current = ch;
      ch.onmessage = (ev) => {
        if (ev?.data?.type === 'hostel_session_invalidated' && tokenRef.current) {
          clearHostelSessionWithCache(ev.data.notice || 'Signed out from another tab.');
        }
      };
      return () => {
        broadcastRef.current = null;
        ch.close();
      };
    } catch {
      return undefined;
    }
  }, [clearHostelSessionWithCache]);

  const login = useCallback(
    async (username, password) => {
      hostelApi.clearCache();
      const resp = await hostelApi.post(
        '/api/auth/login',
        { username, password },
        { skipAuth: true, skipUnauthorizedHandler: true, credentials: 'include' }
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
        authStatus: 'authenticated',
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
        await hostelApi.post('/api/auth/logout', undefined, {
          skipUnauthorizedHandler: true,
          credentials: 'include',
        });
      }
    } catch {
      // Clear local memory session regardless of network failure
    } finally {
      try {
        broadcastRef.current?.postMessage({
          type: 'hostel_session_invalidated',
          notice: 'Signed out cleanly.',
        });
      } catch {
        // Ignore BroadcastChannel errors
      }
      clearHostelSessionWithCache(null);
    }
  }, [hostelApi, clearHostelSessionWithCache]);

  const recentAuthSecondsRemaining = useCallback(() => {
    if (!sessionState.isAuthenticated || !sessionState.loggedInAtMs) return 0;
    const elapsed = Math.floor((Date.now() - sessionState.loggedInAtMs) / 1000);
    return Math.max(0, RECENT_AUTH_WINDOW_SECONDS - elapsed);
  }, [sessionState.isAuthenticated, sessionState.loggedInAtMs]);

  // Periodically check local session expiry timestamp and renew seamlessly via cookie if near expiry
  useEffect(() => {
    if (!sessionState.isAuthenticated || !sessionState.expiresAt) return undefined;
    const timer = setInterval(() => {
      const expMs = Date.parse(sessionState.expiresAt);
      if (Number.isFinite(expMs)) {
        const remainingMs = expMs - Date.now();
        if (remainingMs <= 0) {
          refreshSession().then((ok) => {
            if (!ok) clearHostelSession('Session TTL elapsed. Please sign in again.');
          });
        } else if (remainingMs <= 120000) {
          refreshSession();
        }
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [sessionState.isAuthenticated, sessionState.expiresAt, refreshSession, clearHostelSession]);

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
      authStatus: sessionState.authStatus,
      isRestoring: sessionState.authStatus === 'restoring',
      isAuthenticated: sessionState.isAuthenticated,
      admin: sessionState.admin,
      expiresAt: sessionState.expiresAt,
      loggedInAtMs: sessionState.loggedInAtMs,
      sessionNotice: sessionState.sessionNotice,
      baseUrl,
      hostelApi,
      login,
      logout,
      refreshSession,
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
      refreshSession,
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
