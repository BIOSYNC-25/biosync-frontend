import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createHoiAcademicApiClient, getAcademicHoiAuthBaseUrl, getAcademicHoiBaseUrl } from './hoiAcademicApi';
import {
  createHoiHostelApiClient,
  getHostelHoiBaseUrl,
  isHostelHoiFeatureEnabled,
} from './hoiHostelApi';

/**
 * Memory-only HOI Single Sign-On Context.
 *
 * Security invariants:
 * - Never stores access or refresh tokens in localStorage or sessionStorage.
 * - Holds audience-scoped `academic_token` and `hostel_token` strictly in refs.
 * - Supports silent single-flight token refresh and cross-backend logout/revocation propagation.
 * - Maintains independent Academic (:8000) and Hostel (:8001) live SSE + ETag synchronization.
 */
const HoiAuthContext = createContext(null);

const withHoiRefreshLock = async (fn) => {
  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request('biosync_hoi_refresh_lock', fn);
  }
  return fn();
};

const delayHoiMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const isHoiCookieRefreshEnabled = () => {
  const flag =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_HOI_COOKIE_REFRESH_ENABLED
      ? String(import.meta.env.VITE_HOI_COOKIE_REFRESH_ENABLED).trim().toLowerCase()
      : '';
  return flag === 'true' || flag === '1';
};

export const HoiAuthProvider = ({ children }) => {
  const academicTokenRef = useRef(null);
  const hostelTokenRef = useRef(null);
  const refreshTokenRef = useRef(null);
  const refreshPromiseRef = useRef(null);
  const shouldRestoreHoiOnBoot =
    typeof window !== 'undefined' &&
    Boolean(window.location?.pathname?.startsWith('/hoi')) &&
    isHoiCookieRefreshEnabled();

  const syncBaselineRef = useRef({
    attendanceRev: null,
    telemetryRev: null,
    archiveRev: null,
    dateIst: null,
  });
  const hostelSyncBaselineRef = useRef({
    attendanceRev: null,
    telemetryRev: null,
    archiveRev: null,
    reportRev: null,
    dateIst: null,
  });

  const updateBannerTimerRef = useRef(null);
  const hostelBannerTimerRef = useRef(null);
  const broadcastRef = useRef(null);

  const [sessionState, setSessionState] = useState({
    isRestoring: shouldRestoreHoiOnBoot,
    restoreNetworkError: false,
    isAuthenticated: false,
    user: null,
    accessExpiresAtUtc: null,
    sessionExpiresAtUtc: null,
    sessionNotice: null,
    lastVerifiedSyncIst: null,
    lastHostelSyncIst: null,
  });

  const [academicConnection, setAcademicConnection] = useState('disconnected'); // connected | stale | offline | disconnected
  const [hostelConnection, setHostelConnection] = useState(
    isHostelHoiFeatureEnabled() ? 'disconnected' : 'pending_integration'
  );

  const [dateRange, setDateRange] = useState({
    preset: 'today',
    startDate: '',
    endDate: '',
  });
  const [preferences, setPreferences] = useState(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [attendanceSyncNonce, setAttendanceSyncNonce] = useState(0);
  const [deviceSyncNonce, setDeviceSyncNonce] = useState(0);
  const [hostelAttendanceSyncNonce, setHostelAttendanceSyncNonce] = useState(0);
  const [hostelDeviceSyncNonce, setHostelDeviceSyncNonce] = useState(0);

  const [liveSyncState, setLiveSyncState] = useState({
    mode: 'idle',
    isUpdating: false,
    updatesCount: 0,
    lastRevision: null,
  });
  const [hostelLiveSyncState, setHostelLiveSyncState] = useState({
    mode: isHostelHoiFeatureEnabled() ? 'idle' : 'pending_integration',
    isUpdating: false,
    updatesCount: 0,
    lastRevision: null,
  });

  const clearSession = useCallback((notice = null) => {
    academicTokenRef.current = null;
    hostelTokenRef.current = null;
    refreshTokenRef.current = null;
    syncBaselineRef.current = { attendanceRev: null, telemetryRev: null, archiveRev: null, dateIst: null };
    hostelSyncBaselineRef.current = { attendanceRev: null, telemetryRev: null, archiveRev: null, reportRev: null, dateIst: null };
    if (updateBannerTimerRef.current) {
      clearTimeout(updateBannerTimerRef.current);
      updateBannerTimerRef.current = null;
    }
    if (hostelBannerTimerRef.current) {
      clearTimeout(hostelBannerTimerRef.current);
      hostelBannerTimerRef.current = null;
    }
    setAcademicConnection('disconnected');
    setHostelConnection(isHostelHoiFeatureEnabled() ? 'disconnected' : 'pending_integration');
    setPreferences(null);
    setLiveSyncState({ mode: 'idle', isUpdating: false, updatesCount: 0, lastRevision: null });
    setHostelLiveSyncState({
      mode: isHostelHoiFeatureEnabled() ? 'idle' : 'pending_integration',
      isUpdating: false,
      updatesCount: 0,
      lastRevision: null,
    });
    setSessionState({
      isRestoring: false,
      restoreNetworkError: false,
      isAuthenticated: false,
      user: null,
      accessExpiresAtUtc: null,
      sessionExpiresAtUtc: null,
      sessionNotice: notice,
      lastVerifiedSyncIst: null,
      lastHostelSyncIst: null,
    });
  }, []);

  const refreshSession = useCallback(async ({ allowCookieRestore = false, retryOnTransient = false } = {}) => {
    const useCookieMode = isHoiCookieRefreshEnabled();
    if (!refreshTokenRef.current && !(allowCookieRestore && useCookieMode)) {
      if (allowCookieRestore) {
        setSessionState((prev) => ({ ...prev, isRestoring: false, restoreNetworkError: false }));
      }
      return false;
    }
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }
    const baseUrl = useCookieMode ? getAcademicHoiAuthBaseUrl() : getAcademicHoiBaseUrl();
    const maxAttempts = retryOnTransient ? 3 : 1;

    const run = withHoiRefreshLock(async () => {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const res = await fetch(`${baseUrl}/api/hoi/v1/auth/refresh`, {
            method: 'POST',
            ...(useCookieMode ? { credentials: 'include' } : {}),
            headers: {
              'Content-Type': 'application/json',
              'ngrok-skip-browser-warning': 'true',
              ...(useCookieMode ? { 'X-Biosync-Csrf': '1', 'X-Biosync-Cookie-Mode': '1' } : {}),
            },
            body: JSON.stringify(
              !useCookieMode && refreshTokenRef.current ? { refresh_token: refreshTokenRef.current } : {}
            ),
            cache: 'no-store',
          });

          if (res.status === 502 || res.status === 503 || res.status === 504) {
            if (attempt < maxAttempts) {
              await delayHoiMs(attempt * 500);
              continue;
            }
            setSessionState((prev) => ({
              ...prev,
              isRestoring: false,
              restoreNetworkError: !academicTokenRef.current,
              sessionNotice: 'Unable to verify HOI session right now (backend temporarily unreachable).',
            }));
            return 'network_error';
          }

          if (!res.ok) {
            const payload = await res.json().catch(() => ({}));
            const code = payload?.error_code || payload?.detail?.error_code || '';
            const msg = payload?.message || payload?.detail?.message || null;
            if (academicTokenRef.current || ['TOKEN_REUSE_REVOKED', 'ACCOUNT_DISABLED'].includes(code)) {
              clearSession(msg || 'Your HOI session has expired or was revoked.');
            } else {
              setSessionState((prev) => ({ ...prev, isRestoring: false, restoreNetworkError: false }));
            }
            return false;
          }

          const data = await res.json();
          if (!data?.academic_token || data?.user?.role !== 'hoi') {
            clearSession(null);
            return false;
          }
          academicTokenRef.current = data.academic_token;
          hostelTokenRef.current = data.hostel_token || null;
          refreshTokenRef.current = useCookieMode ? null : (data.refresh_token || null);
          setAcademicConnection('connected');
          setHostelConnection(
            isHostelHoiFeatureEnabled()
              ? (data.hostel_token ? 'connected' : 'offline')
              : 'pending_integration'
          );
          setSessionState((prev) => ({
            ...prev,
            isRestoring: false,
            restoreNetworkError: false,
            isAuthenticated: true,
            user: data.user || prev.user,
            accessExpiresAtUtc: data.access_expires_at_utc || prev.accessExpiresAtUtc,
            sessionExpiresAtUtc: data.session_expires_at_utc || prev.sessionExpiresAtUtc,
            sessionNotice: null,
            lastVerifiedSyncIst: prev.lastVerifiedSyncIst || new Date().toISOString(),
            lastHostelSyncIst: isHostelHoiFeatureEnabled()
              ? (prev.lastHostelSyncIst || new Date().toISOString())
              : null,
          }));
          return true;
        } catch {
          if (attempt < maxAttempts) {
            await delayHoiMs(attempt * 500);
            continue;
          }
          setSessionState((prev) => ({
            ...prev,
            isRestoring: false,
            restoreNetworkError: !academicTokenRef.current,
            sessionNotice: 'Network or proxy error while verifying HOI session.',
          }));
          return 'network_error';
        }
      }
      return 'network_error';
    }).finally(() => {
      refreshPromiseRef.current = null;
    });
    refreshPromiseRef.current = run;
    return run;
  }, [clearSession]);

  useEffect(() => {
    if (!shouldRestoreHoiOnBoot) return undefined;
    refreshSession({ allowCookieRestore: true, retryOnTransient: true });
    return undefined;
  }, [shouldRestoreHoiOnBoot, refreshSession]);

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
        refreshSession,
        onSessionRevoked: clearSession,
        onStatusChange: (statusVal) => {
          if (isHostelHoiFeatureEnabled()) {
            setHostelConnection(statusVal);
          }
        },
      }),
    [refreshSession, clearSession]
  );

  const revokeHostelSession = useCallback(
    async ({ sessionId = null, revokeAll = false, reason = 'logout' } = {}) => {
      if (!isHostelHoiFeatureEnabled() || !hostelTokenRef.current) return;
      try {
        await hostelApi.post('/api/hoi/v1/auth/revoke-session', {
          session_id: sessionId,
          revoke_all_user_sessions: Boolean(revokeAll),
          reason,
        });
      } catch {
        // Best-effort cross-backend revocation propagation when Hostel is reachable
      }
    },
    [hostelApi]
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
      refreshTokenRef.current = isHoiCookieRefreshEnabled() ? null : (resp.refresh_token || null);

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
      setHostelConnection(
        isHostelHoiFeatureEnabled()
          ? (resp.hostel_token ? 'connected' : 'offline')
          : 'pending_integration'
      );
      setSessionState({
        isRestoring: false,
        isAuthenticated: true,
        user: meResp.user,
        accessExpiresAtUtc: resp.access_expires_at_utc || null,
        sessionExpiresAtUtc: resp.session_expires_at_utc || null,
        sessionNotice: null,
        lastVerifiedSyncIst: new Date().toISOString(),
        lastHostelSyncIst: isHostelHoiFeatureEnabled() ? new Date().toISOString() : null,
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
    async (notice, { revokeAll = false } = {}) => {
      await revokeHostelSession({ revokeAll, reason: 'credential_or_session_change' });
      try {
        broadcastRef.current?.postMessage({ type: 'session_invalidated', notice });
      } catch {
        // Ignore BroadcastChannel errors
      }
      academicApi.clearCache();
      hostelApi.clearCache();
      clearSession(notice || 'Credentials updated. Sign in again to continue.');
    },
    [academicApi, hostelApi, revokeHostelSession, clearSession]
  );

  const logout = useCallback(async () => {
    const shouldCallBackendLogout = Boolean(academicTokenRef.current) || isHoiCookieRefreshEnabled();
    await Promise.allSettled([
      revokeHostelSession({ revokeAll: false, reason: 'logout' }),
      shouldCallBackendLogout
        ? academicApi.post('/api/hoi/v1/auth/logout', undefined, { skipUnauthorizedHandler: true })
        : Promise.resolve(),
    ]);
    try {
      broadcastRef.current?.postMessage({ type: 'session_invalidated', notice: 'Signed out cleanly.' });
    } catch {
      // Ignore BroadcastChannel errors
    }
    academicApi.clearCache();
    hostelApi.clearCache();
    clearSession(null);
  }, [academicApi, hostelApi, revokeHostelSession, clearSession]);

  const markSyncTimestamp = useCallback((ts = null, state = 'connected') => {
    setAcademicConnection(state);
    if (ts) {
      setSessionState((prev) => ({ ...prev, lastVerifiedSyncIst: ts }));
    }
  }, []);

  const markHostelSyncTimestamp = useCallback((ts = null, state = 'connected') => {
    if (!isHostelHoiFeatureEnabled()) return;
    setHostelConnection(state);
    if (ts) {
      setSessionState((prev) => ({ ...prev, lastHostelSyncIst: ts }));
    }
  }, []);

  const triggerGlobalRefresh = useCallback(() => {
    academicApi.clearCache();
    hostelApi.clearCache();
    setRefreshNonce((n) => n + 1);
  }, [academicApi, hostelApi]);

  const applyRevisionSnapshot = useCallback(
    (snap) => {
      if (!snap || !snap.revision) return;
      const base = syncBaselineRef.current;
      if (base.attendanceRev === null) {
        syncBaselineRef.current = {
          attendanceRev: snap.attendance_revision,
          telemetryRev: snap.telemetry_revision,
          archiveRev: snap.archive_revision,
          dateIst: snap.date_ist,
        };
        setLiveSyncState((prev) => ({ ...prev, lastRevision: snap.revision }));
        return;
      }

      const attChanged =
        snap.attendance_revision !== base.attendanceRev ||
        snap.archive_revision !== base.archiveRev ||
        snap.date_ist !== base.dateIst;
      const telChanged = snap.telemetry_revision !== base.telemetryRev;

      if (!attChanged && !telChanged) {
        setLiveSyncState((prev) => ({ ...prev, lastRevision: snap.revision }));
        return;
      }

      syncBaselineRef.current = {
        attendanceRev: snap.attendance_revision,
        telemetryRev: snap.telemetry_revision,
        archiveRev: snap.archive_revision,
        dateIst: snap.date_ist,
      };

      if (attChanged) {
        academicApi.invalidateAttendanceCaches();
        setAttendanceSyncNonce((n) => n + 1);
      }
      if (telChanged) {
        academicApi.invalidateTelemetryCaches();
        setDeviceSyncNonce((n) => n + 1);
      }

      setAcademicConnection('connected');
      setSessionState((prev) => ({ ...prev, lastVerifiedSyncIst: new Date().toISOString() }));
      setLiveSyncState((prev) => ({
        ...prev,
        isUpdating: true,
        updatesCount: prev.updatesCount + 1,
        lastRevision: snap.revision,
      }));
      if (updateBannerTimerRef.current) clearTimeout(updateBannerTimerRef.current);
      updateBannerTimerRef.current = setTimeout(() => {
        setLiveSyncState((prev) => ({ ...prev, isUpdating: false }));
      }, 1500);
    },
    [academicApi]
  );

  const applyHostelRevisionSnapshot = useCallback(
    (snap) => {
      if (!snap || !snap.revision || !isHostelHoiFeatureEnabled()) return;
      const base = hostelSyncBaselineRef.current;
      if (base.attendanceRev === null) {
        hostelSyncBaselineRef.current = {
          attendanceRev: snap.attendance_revision,
          telemetryRev: snap.telemetry_revision,
          archiveRev: snap.archive_revision,
          reportRev: snap.report_revision,
          dateIst: snap.date_ist,
        };
        setHostelLiveSyncState((prev) => ({ ...prev, lastRevision: snap.revision }));
        setHostelConnection('connected');
        return;
      }

      const attChanged =
        snap.attendance_revision !== base.attendanceRev ||
        (snap.archive_revision && snap.archive_revision !== base.archiveRev) ||
        snap.date_ist !== base.dateIst;
      const telChanged = snap.telemetry_revision !== base.telemetryRev;
      const repChanged = snap.report_revision && snap.report_revision !== base.reportRev;

      if (!attChanged && !telChanged && !repChanged) {
        setHostelLiveSyncState((prev) => ({ ...prev, lastRevision: snap.revision }));
        return;
      }

      hostelSyncBaselineRef.current = {
        attendanceRev: snap.attendance_revision,
        telemetryRev: snap.telemetry_revision,
        archiveRev: snap.archive_revision || base.archiveRev,
        reportRev: snap.report_revision || base.reportRev,
        dateIst: snap.date_ist,
      };

      if (attChanged) {
        hostelApi.invalidateAttendanceCaches();
        setHostelAttendanceSyncNonce((n) => n + 1);
      }
      if (telChanged) {
        hostelApi.invalidateTelemetryCaches();
        setHostelDeviceSyncNonce((n) => n + 1);
      }
      if (repChanged) {
        hostelApi.invalidateReportCaches();
      }

      setHostelConnection('connected');
      setSessionState((prev) => ({ ...prev, lastHostelSyncIst: new Date().toISOString() }));
      setHostelLiveSyncState((prev) => ({
        ...prev,
        isUpdating: true,
        updatesCount: prev.updatesCount + 1,
        lastRevision: snap.revision,
      }));
      if (hostelBannerTimerRef.current) clearTimeout(hostelBannerTimerRef.current);
      hostelBannerTimerRef.current = setTimeout(() => {
        setHostelLiveSyncState((prev) => ({ ...prev, isUpdating: false }));
      }, 1500);
    },
    [hostelApi]
  );

  // Multi-tab coordination without touching localStorage/sessionStorage
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    try {
      const ch = new BroadcastChannel('biosync_hoi_tab_sync');
      broadcastRef.current = ch;
      ch.onmessage = (ev) => {
        if (ev?.data?.type === 'session_invalidated' && sessionState.isAuthenticated) {
          academicApi.clearCache();
          hostelApi.clearCache();
          clearSession(ev.data.notice || 'Signed out from another tab.');
        } else if (ev?.data?.type === 'refresh_requested' && sessionState.isAuthenticated) {
          academicApi.clearCache();
          hostelApi.clearCache();
          setRefreshNonce((n) => n + 1);
        }
      };
      return () => {
        broadcastRef.current = null;
        ch.close();
      };
    } catch {
      return undefined;
    }
  }, [sessionState.isAuthenticated, academicApi, hostelApi, clearSession]);

  // Automatic Academic Live Sync: SSE push stream + ETag 304 fallback + visibility pause/resume
  useEffect(() => {
    if (!sessionState.isAuthenticated) return undefined;
    const autoEnabled = preferences ? preferences.auto_refresh_enabled !== false : true;
    if (!autoEnabled) {
      setLiveSyncState((prev) => ({ ...prev, mode: 'disabled' }));
      return undefined;
    }

    let disposed = false;
    let streamController = null;
    let reconnectTimer = null;
    let pollTimer = null;
    let retryDelayMs = 2500;
    let sseActive = false;

    const checkRevisionOnce = async () => {
      if (disposed || document.hidden || !academicTokenRef.current) return;
      try {
        const rev = await academicApi.get('/api/hoi/v1/sync/revision');
        if (!disposed && rev) {
          applyRevisionSnapshot(rev);
          setAcademicConnection('connected');
        }
      } catch {
        // Leave existing UI state intact during transient backend interruption
      }
    };

    const scheduleFallbackPoll = () => {
      if (pollTimer) clearInterval(pollTimer);
      const rawSec = Number(preferences?.refresh_interval_seconds || 30);
      const intervalMs = Math.min(Math.max(rawSec * 1000, 10000), 60000);
      pollTimer = setInterval(() => {
        if (!sseActive && !document.hidden) {
          checkRevisionOnce();
        }
      }, intervalMs);
    };

    const connectSse = async () => {
      if (disposed || document.hidden || !academicTokenRef.current) return;
      if (streamController) streamController.abort();
      streamController = new AbortController();
      const baseUrl = getAcademicHoiBaseUrl();

      try {
        const res = await fetch(`${baseUrl}/api/hoi/v1/events/stream`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${academicTokenRef.current}`,
            Accept: 'text/event-stream',
            'ngrok-skip-browser-warning': 'true',
          },
          cache: 'no-store',
          signal: streamController.signal,
        });

        if (res.status === 401) {
          const ok = await refreshSession();
          if (ok && !disposed) {
            reconnectTimer = setTimeout(connectSse, 300);
          } else if (!disposed) {
            clearSession('Your HOI session expired. Please sign in again.');
          }
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error(`SSE unavailable (${res.status})`);
        }

        sseActive = true;
        retryDelayMs = 2500;
        setLiveSyncState((prev) => ({ ...prev, mode: 'sse' }));
        setAcademicConnection('connected');

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (!disposed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let sepIdx;
          while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
            const rawFrame = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            let eventName = 'message';
            const dataLines = [];
            for (const line of rawFrame.split('\n')) {
              if (!line || line.startsWith(':')) continue;
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (eventName === 'hoi_revision' && dataLines.length > 0) {
              try {
                const payload = JSON.parse(dataLines.join('\n'));
                applyRevisionSnapshot(payload);
              } catch {
                // Ignore malformed partial frame
              }
            }
          }
        }
        sseActive = false;
      } catch (err) {
        sseActive = false;
        if (err?.name === 'AbortError' || disposed || document.hidden) return;
      }

      if (!disposed && !document.hidden) {
        setLiveSyncState((prev) => ({ ...prev, mode: 'polling' }));
        reconnectTimer = setTimeout(connectSse, retryDelayMs);
        retryDelayMs = Math.min(retryDelayMs * 2, 15000);
      }
    };

    const handleVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        sseActive = false;
        if (streamController) streamController.abort();
        if (reconnectTimer) clearTimeout(reconnectTimer);
        setLiveSyncState((prev) => ({ ...prev, mode: 'paused' }));
      } else {
        setLiveSyncState((prev) => ({ ...prev, mode: 'sse' }));
        checkRevisionOnce();
        connectSse();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    scheduleFallbackPoll();
    if (document.hidden) {
      setLiveSyncState((prev) => ({ ...prev, mode: 'paused' }));
    } else {
      connectSse();
    }

    return () => {
      disposed = true;
      sseActive = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (streamController) streamController.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [sessionState.isAuthenticated, preferences, academicApi, applyRevisionSnapshot, refreshSession, clearSession]);

  // Independent Automatic Hostel Live Sync: scoped SSE stream + ETag 304 fallback + visibility pause/resume
  useEffect(() => {
    if (!sessionState.isAuthenticated || !isHostelHoiFeatureEnabled()) return undefined;
    const autoEnabled = preferences ? preferences.auto_refresh_enabled !== false : true;
    if (!autoEnabled) {
      setHostelLiveSyncState((prev) => ({ ...prev, mode: 'disabled' }));
      return undefined;
    }

    let disposed = false;
    let streamController = null;
    let reconnectTimer = null;
    let pollTimer = null;
    let retryDelayMs = 2500;
    let sseActive = false;

    const checkHostelRevisionOnce = async () => {
      if (disposed || document.hidden || !hostelTokenRef.current) return;
      try {
        const rev = await hostelApi.get('/api/hoi/v1/sync/revision');
        if (!disposed && rev) {
          applyHostelRevisionSnapshot(rev);
          setHostelConnection('connected');
        }
      } catch {
        if (!disposed) {
          setHostelConnection('offline');
        }
      }
    };

    const scheduleFallbackPoll = () => {
      if (pollTimer) clearInterval(pollTimer);
      const rawSec = Number(preferences?.refresh_interval_seconds || 30);
      const intervalMs = Math.min(Math.max(rawSec * 1000, 10000), 60000);
      pollTimer = setInterval(() => {
        if (!sseActive && !document.hidden) {
          checkHostelRevisionOnce();
        }
      }, intervalMs);
    };

    const connectHostelSse = async () => {
      if (disposed || document.hidden || !hostelTokenRef.current) return;
      if (streamController) streamController.abort();
      streamController = new AbortController();
      const baseUrl = getHostelHoiBaseUrl();

      try {
        const res = await fetch(`${baseUrl}/api/hoi/v1/events/stream`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${hostelTokenRef.current}`,
            Accept: 'text/event-stream',
            'ngrok-skip-browser-warning': 'true',
          },
          cache: 'no-store',
          signal: streamController.signal,
        });

        if (res.status === 401) {
          const ct401 = (res.headers.get('content-type') || '').toLowerCase();
          const errJson = ct401.includes('application/json') ? await res.json().catch(() => ({})) : {};
          const code = errJson?.detail?.error_code || '';
          if (['SESSION_REVOKED', 'TOKEN_REVOKED', 'ACCOUNT_DISABLED'].includes(code)) {
            if (!disposed) {
              clearSession(errJson?.detail?.message || 'Your HOI session has been revoked.');
            }
            return;
          }
          const ok = await refreshSession();
          if (ok && !disposed) {
            reconnectTimer = setTimeout(connectHostelSse, 300);
          } else if (!disposed) {
            setHostelConnection('offline');
          }
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error(`Hostel SSE unavailable (${res.status})`);
        }

        sseActive = true;
        retryDelayMs = 2500;
        setHostelLiveSyncState((prev) => ({ ...prev, mode: 'sse' }));
        setHostelConnection('connected');

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (!disposed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let sepIdx;
          while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
            const rawFrame = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            let eventName = 'message';
            const dataLines = [];
            for (const line of rawFrame.split('\n')) {
              if (!line || line.startsWith(':')) continue;
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (eventName === 'session_revoked') {
              if (!disposed) {
                clearSession('Your HOI session was revoked or expired.');
              }
              return;
            }
            if (eventName === 'hoi_revision' && dataLines.length > 0) {
              try {
                const payload = JSON.parse(dataLines.join('\n'));
                applyHostelRevisionSnapshot(payload);
              } catch {
                // Ignore malformed partial frame
              }
            }
          }
        }
        sseActive = false;
      } catch (err) {
        sseActive = false;
        if (err?.name === 'AbortError' || disposed || document.hidden) return;
        setHostelConnection('offline');
      }

      if (!disposed && !document.hidden) {
        setHostelLiveSyncState((prev) => ({ ...prev, mode: 'polling' }));
        reconnectTimer = setTimeout(connectHostelSse, retryDelayMs);
        retryDelayMs = Math.min(retryDelayMs * 2, 15000);
      }
    };

    const handleVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        sseActive = false;
        if (streamController) streamController.abort();
        if (reconnectTimer) clearTimeout(reconnectTimer);
        setHostelLiveSyncState((prev) => ({ ...prev, mode: 'paused' }));
      } else {
        setHostelLiveSyncState((prev) => ({ ...prev, mode: 'sse' }));
        checkHostelRevisionOnce();
        connectHostelSse();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    scheduleFallbackPoll();
    if (document.hidden) {
      setHostelLiveSyncState((prev) => ({ ...prev, mode: 'paused' }));
    } else {
      connectHostelSse();
    }

    return () => {
      disposed = true;
      sseActive = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (streamController) streamController.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [sessionState.isAuthenticated, preferences, hostelApi, applyHostelRevisionSnapshot, refreshSession, clearSession]);

  // Load preferences automatically after cookie-based session restoration
  useEffect(() => {
    if (!sessionState.isAuthenticated || preferences !== null || !academicTokenRef.current) return undefined;
    let cancelled = false;
    academicApi
      .get('/api/hoi/v1/preferences', { bypassEtag: true })
      .then((prefResp) => {
        if (cancelled) return;
        const loadedPrefs = prefResp?.preferences || null;
        if (loadedPrefs) {
          setPreferences(loadedPrefs);
          if (loadedPrefs.default_date_range && loadedPrefs.default_date_range !== 'custom') {
            setDateRange((prev) => ({ ...prev, preset: loadedPrefs.default_date_range }));
          }
        }
      })
      .catch(() => {
        // Non-blocking preference initialization
      });
    return () => {
      cancelled = true;
    };
  }, [sessionState.isAuthenticated, preferences, academicApi]);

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

  const retryRestore = useCallback(() => {
    setSessionState((prev) => ({
      ...prev,
      isRestoring: true,
      restoreNetworkError: false,
      sessionNotice: null,
    }));
    return refreshSession({ allowCookieRestore: true, retryOnTransient: true });
  }, [refreshSession]);

  const value = useMemo(
    () => ({
      isRestoring: Boolean(sessionState.isRestoring),
      restoreNetworkError: Boolean(sessionState.restoreNetworkError),
      cookieRefreshEnabled: isHoiCookieRefreshEnabled(),
      isAuthenticated: sessionState.isAuthenticated,
      user: sessionState.user,
      accessExpiresAtUtc: sessionState.accessExpiresAtUtc,
      sessionExpiresAtUtc: sessionState.sessionExpiresAtUtc,
      sessionNotice: sessionState.sessionNotice,
      lastVerifiedSyncIst: sessionState.lastVerifiedSyncIst,
      lastHostelSyncIst: sessionState.lastHostelSyncIst,
      academicConnection,
      hostelConnection,
      academicApi,
      hostelApi,
      hostelEnabled: isHostelHoiFeatureEnabled(),
      dateRange,
      setDateRange,
      preferences,
      updateUserInSession,
      updatePreferencesInSession,
      forceRelogin,
      revokeHostelSession,
      refreshNonce,
      attendanceSyncNonce,
      deviceSyncNonce,
      hostelAttendanceSyncNonce,
      hostelDeviceSyncNonce,
      liveSyncState,
      hostelLiveSyncState,
      triggerGlobalRefresh,
      markSyncTimestamp,
      markHostelSyncTimestamp,
      login,
      logout,
      retryRestore,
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
      revokeHostelSession,
      refreshNonce,
      attendanceSyncNonce,
      deviceSyncNonce,
      hostelAttendanceSyncNonce,
      hostelDeviceSyncNonce,
      liveSyncState,
      hostelLiveSyncState,
      triggerGlobalRefresh,
      markSyncTimestamp,
      markHostelSyncTimestamp,
      login,
      logout,
      retryRestore,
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
