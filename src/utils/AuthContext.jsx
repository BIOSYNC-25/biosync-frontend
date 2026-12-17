import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getAcademicAuthBaseUrl } from './api';

const AuthContext = createContext(null);

const ALLOWED_PORTAL_ROLES = new Set(['admin', 'department', 'parent']);

const cleanupLegacyAuthStorage = () => {
  try {
    if (typeof localStorage === 'undefined') return;
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('biosync_') && key !== 'biosync_theme' && key !== 'biosync_api_url') {
        toRemove.push(key);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage cleanup errors
  }
};

const withCrossTabRefreshLock = async (lockName, fn) => {
  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request(lockName, fn);
  }
  return fn();
};

const delayMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const AuthProvider = ({ children }) => {
  const tokenRef = useRef(null);
  const refreshPromiseRef = useRef(null);
  const broadcastRef = useRef(null);

  const shouldRestoreOnBoot =
    typeof window !== 'undefined' &&
    !window.location?.pathname?.startsWith('/hostel') &&
    !window.location?.pathname?.startsWith('/hoi');

  const [sessionState, setSessionState] = useState({
    authStatus: shouldRestoreOnBoot ? 'restoring' : 'unauthenticated',
    isAuthenticated: false,
    userRole: null,
    user: null,
    expiresAt: null,
    sessionExpiresAt: null,
    sessionNotice: null,
  });

  const clearClientSession = useCallback((notice = null) => {
    tokenRef.current = null;
    api.setPortalToken(null);
    api.setPortalScope(null, null, null);
    api.clearCache();
    cleanupLegacyAuthStorage();
    setSessionState({
      authStatus: 'unauthenticated',
      isAuthenticated: false,
      userRole: null,
      user: null,
      expiresAt: null,
      sessionExpiresAt: null,
      sessionNotice: notice,
    });
  }, []);

  const refreshSession = useCallback(
    async ({ retryOnTransient = false } = {}) => {
      if (refreshPromiseRef.current) {
        return refreshPromiseRef.current;
      }

      const run = withCrossTabRefreshLock('biosync_academic_refresh_lock', async () => {
        const baseUrl = getAcademicAuthBaseUrl();
        const maxAttempts = retryOnTransient ? 3 : 1;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            const res = await fetch(`${baseUrl}/auth/refresh`, {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                'ngrok-skip-browser-warning': 'true',
                'X-Biosync-Csrf': '1',
              },
              cache: 'no-store',
            });

            if (res.status === 502 || res.status === 503 || res.status === 504) {
              if (attempt < maxAttempts) {
                await delayMs(attempt * 500);
                continue;
              }
              if (tokenRef.current) {
                setSessionState((prev) => ({
                  ...prev,
                  authStatus: 'authenticated',
                  sessionNotice: 'Academic service temporarily unreachable; keeping active session.',
                }));
              } else {
                setSessionState((prev) => ({
                  ...prev,
                  authStatus: 'network_error',
                  isAuthenticated: false,
                  sessionNotice: 'Unable to verify Academic session right now (backend temporarily unreachable).',
                }));
              }
              return 'network_error';
            }

            if (!res.ok) {
              const payload = await res.json().catch(() => ({}));
              const msg = payload?.message || payload?.detail?.message || null;
              const code = payload?.error_code || payload?.detail?.error_code || '';
              if (res.status === 401 || res.status === 403) {
                const notice =
                  tokenRef.current || ['TOKEN_REUSE_REVOKED', 'ACCOUNT_DISABLED'].includes(code)
                    ? msg || 'Your Academic session has expired or was revoked.'
                    : null;
                clearClientSession(notice);
                return false;
              }
              if (tokenRef.current) {
                setSessionState((prev) => ({
                  ...prev,
                  authStatus: 'authenticated',
                  sessionNotice: msg || 'Unable to verify Academic session right now.',
                }));
                return 'network_error';
              }
              clearClientSession(null);
              return false;
            }

            const data = await res.json().catch(() => null);
            const role = String(data?.role || data?.user?.role || '').trim().toLowerCase();
            if (!data?.access_token || !ALLOWED_PORTAL_ROLES.has(role)) {
              clearClientSession(null);
              return false;
            }

            const userProfile = data.user || {
              role,
              username: data.username || '',
              department: data.department || undefined,
              display_name: data.display_name || data.department || data.username || '',
              bound_reg_no: data.bound_reg_no || undefined,
            };

            tokenRef.current = data.access_token;
            api.setPortalToken(data.access_token);
            api.setPortalScope(role, userProfile.username, userProfile.department || '');
            cleanupLegacyAuthStorage();
            setSessionState({
              authStatus: 'authenticated',
              isAuthenticated: true,
              userRole: role,
              user: userProfile,
              expiresAt: data.expires_at_utc || null,
              sessionExpiresAt: data.session_expires_at_utc || null,
              sessionNotice: null,
            });
            return true;
          } catch {
            if (attempt < maxAttempts) {
              await delayMs(attempt * 500);
              continue;
            }
            if (tokenRef.current) {
              setSessionState((prev) => ({
                ...prev,
                authStatus: 'authenticated',
                sessionNotice: 'Network interruption while renewing Academic session.',
              }));
            } else {
              setSessionState((prev) => ({
                ...prev,
                authStatus: 'network_error',
                isAuthenticated: false,
                sessionNotice: 'Network or proxy error while contacting Academic authentication service.',
              }));
            }
            return 'network_error';
          }
        }
        return 'network_error';
      }).finally(() => {
        refreshPromiseRef.current = null;
      });

      refreshPromiseRef.current = run;
      return run;
    },
    [clearClientSession]
  );

  useEffect(() => {
    cleanupLegacyAuthStorage();
    api.setOnUnauthorized(() => {
      if (tokenRef.current) {
        clearClientSession('Your Academic session has expired or was revoked. Please sign in again.');
      } else {
        clearClientSession(null);
      }
    });
    api.setRefreshSession(() => refreshSession());
    return () => {
      api.setOnUnauthorized(null);
      api.setRefreshSession(null);
    };
  }, [clearClientSession, refreshSession]);

  // Restore Academic session cleanly via HttpOnly cookie on initial load / refresh
  useEffect(() => {
    if (!shouldRestoreOnBoot) return undefined;
    refreshSession({ retryOnTransient: true });
    return undefined;
  }, [shouldRestoreOnBoot, refreshSession]);

  // Multi-tab logout synchronization via BroadcastChannel (no localStorage/sessionStorage)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    try {
      const ch = new BroadcastChannel('biosync_academic_tab_sync');
      broadcastRef.current = ch;
      ch.onmessage = (ev) => {
        if (ev?.data?.type === 'academic_session_invalidated' && tokenRef.current) {
          clearClientSession(ev.data.notice || 'Signed out from another tab.');
        }
      };
      return () => {
        broadcastRef.current = null;
        ch.close();
      };
    } catch {
      return undefined;
    }
  }, [clearClientSession]);

  // Proactive short-lived access token renewal before expiry
  useEffect(() => {
    if (!sessionState.isAuthenticated || !sessionState.expiresAt) return undefined;
    const timer = setInterval(() => {
      const expMs = Date.parse(sessionState.expiresAt);
      if (Number.isFinite(expMs)) {
        const remainingMs = expMs - Date.now();
        if (remainingMs <= 120000) {
          refreshSession();
        }
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [sessionState.isAuthenticated, sessionState.expiresAt, refreshSession]);

  const login = useCallback((role, token = null, userProfile = null, expiresAt = null, sessionExpiresAt = null) => {
    const cleanRole = String(role || '').trim().toLowerCase();
    if (!ALLOWED_PORTAL_ROLES.has(cleanRole)) {
      throw new Error('Unsupported Academic portal role.');
    }
    if (!token || typeof token !== 'string') {
      throw new Error('Verified portal access token required.');
    }
    const profile = userProfile || { role: cleanRole, username: '', display_name: cleanRole.toUpperCase() };
    tokenRef.current = token;
    api.setPortalToken(token);
    api.setPortalScope(cleanRole, profile.username || '', profile.department || '');
    api.clearCache();
    cleanupLegacyAuthStorage();
    setSessionState({
      authStatus: 'authenticated',
      isAuthenticated: true,
      userRole: cleanRole,
      user: profile,
      expiresAt: expiresAt || null,
      sessionExpiresAt: sessionExpiresAt || null,
      sessionNotice: null,
    });
  }, []);

  const logout = useCallback(async () => {
    const activeToken = tokenRef.current;
    const baseUrl = getAcademicAuthBaseUrl();
    try {
      await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
          'X-Biosync-Csrf': '1',
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        cache: 'no-store',
      });
    } catch {
      // Proceed with local session teardown even if backend is unreachable
    } finally {
      try {
        broadcastRef.current?.postMessage({
          type: 'academic_session_invalidated',
          notice: 'Signed out cleanly.',
        });
      } catch {
        // Ignore BroadcastChannel errors
      }
      clearClientSession(null);
    }
  }, [clearClientSession]);

  const retryRestore = useCallback(() => {
    setSessionState((prev) => ({
      ...prev,
      authStatus: 'restoring',
      sessionNotice: null,
    }));
    return refreshSession({ retryOnTransient: true });
  }, [refreshSession]);

  const value = useMemo(
    () => ({
      authStatus: sessionState.authStatus,
      isRestoring: sessionState.authStatus === 'restoring',
      isAuthenticated: sessionState.isAuthenticated,
      userRole: sessionState.userRole,
      user: sessionState.user,
      expiresAt: sessionState.expiresAt,
      sessionExpiresAt: sessionState.sessionExpiresAt,
      sessionNotice: sessionState.sessionNotice,
      login,
      logout,
      refreshSession,
      retryRestore,
      clearClientSession,
    }),
    [sessionState, login, logout, refreshSession, retryRestore, clearClientSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
