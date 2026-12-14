import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useHostelAuth } from './HostelAuthContext';
import {
  CIRCUIT_OPEN_IDLE_POLL_MS,
  FALLBACK_ACTIVE_MS,
  FALLBACK_IDLE_MS,
  classifyStreamFailure,
  computeSessionScopeId,
  createSseFrameParser,
  diffRevisionVectors,
  evaluateCircuitTransition,
} from './sseStreamParser';

const HostelRealtimeContext = createContext(null);

const SLEEP_GAP_THRESHOLD_MS = 90000;
const STALL_HEARTBEAT_TIMEOUT_MS = 65000;
const LEADER_TTL_MS = 9000;
const LEADER_HEARTBEAT_MS = 3000;
const RECONCILE_THROTTLE_MS = 3000;

export const HostelRealtimeProvider = ({ children }) => {
  const { isAuthenticated, admin, expiresAt, baseUrl, hostelApi, clearHostelSession } = useHostelAuth();

  const tabIdRef = useRef(`tab_${Math.random().toString(36).slice(2, 10)}_${Date.now()}`);
  const subscribersRef = useRef(new Map());
  const nextSubIdRef = useRef(1);
  const mountedRef = useRef(true);
  const lastSeqRef = useRef(null);
  const serverBootIdRef = useRef(null);
  const lastActivityMsRef = useRef(Date.now());
  const lastWallTickRef = useRef(Date.now());
  const revisionsRef = useRef(null);
  const syncStatusRef = useRef('IDLE');
  const leaderClaimRef = useRef({ leaderId: null, expiresAtMs: 0 });
  const isLeaderRef = useRef(false);
  const channelRef = useRef(null);
  const streamAbortRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const fallbackTimerRef = useRef(null);
  const consecutiveFailuresRef = useRef(0);
  const circuitOpenRoundsRef = useRef(0);
  const fallbackPollIdleMsRef = useRef(FALLBACK_IDLE_MS);
  const authBlockedRef = useRef(false);
  const quotaStoppedRef = useRef(false);
  const lastReconcileMsRef = useRef(0);
  const syncInFlightRef = useRef(false);

  const [connectionMode, setConnectionMode] = useState('CONNECTING');
  const [isLeaderTab, setIsLeaderTab] = useState(true);
  const [lastEventSeq, setLastEventSeq] = useState(null);
  const [lastEventAt, setLastEventAt] = useState(null);
  const [syncSnapshot, setSyncSnapshot] = useState(null);
  const [circuitState, setCircuitState] = useState({
    circuitOpen: false,
    openRounds: 0,
    quotaExhausted: false,
    authBlocked: false,
    nextRetryAt: null,
    fallbackPollIntervalMs: FALLBACK_IDLE_MS,
  });
  const [syncConnectionState, setSyncConnectionState] = useState({
    isStale: false,
    consecutiveErrors: 0,
    lastError: null,
    lastSuccessAt: null,
    nextRetryMs: null,
  });

  const sessionScope = useMemo(
    () =>
      isAuthenticated
        ? computeSessionScopeId({
            baseUrl: baseUrl || '',
            username: admin?.username || '',
          })
        : null,
    [isAuthenticated, baseUrl, admin?.username]
  );

  const fetchSyncStatusSnapshot = useCallback(
    async ({ force = false, signal } = {}) => {
      if (!isAuthenticated || syncInFlightRef.current) return null;
      syncInFlightRef.current = true;
      try {
        const res = await hostelApi.get('/api/data/sync/status', {
          bypassEtag: force,
          signal,
        });
        if (!mountedRef.current || !res) return res;
        syncStatusRef.current = res?.sync_status || 'IDLE';
        setSyncSnapshot(res);
        setSyncConnectionState({
          isStale: false,
          consecutiveErrors: 0,
          lastError: null,
          lastSuccessAt: Date.now(),
          nextRetryMs: null,
        });
        return res;
      } catch (err) {
        if (err?.name === 'AbortError') return null;
        if (mountedRef.current) {
          setSyncConnectionState((prev) => ({
            ...prev,
            isStale: true,
            consecutiveErrors: prev.consecutiveErrors + 1,
            lastError: err,
          }));
        }
        return null;
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [isAuthenticated, hostelApi]
  );

  const dispatchEventToSubscribers = useCallback(
    (evt, { rebroadcast = false } = {}) => {
      if (!evt || !evt.event) return;
      const category = String(evt.event).toUpperCase();
      const payload = evt.data && typeof evt.data === 'object' ? evt.data : {};

      if (evt.id !== null && evt.id !== undefined && Number.isFinite(Number(evt.id))) {
        lastSeqRef.current = Number(evt.id);
        if (mountedRef.current) {
          setLastEventSeq(Number(evt.id));
        }
      }
      lastActivityMsRef.current = Date.now();
      if (mountedRef.current) {
        setLastEventAt(payload.timestamp || new Date().toISOString());
      }

      if (category === 'SESSION_EXPIRED') {
        if (channelRef.current && isLeaderRef.current) {
          try {
            channelRef.current.postMessage({ type: 'LEADER_RESIGN', leaderId: tabIdRef.current });
          } catch {
            // Ignore
          }
        }
        clearHostelSession('Session expired or signed out.');
        return;
      }

      if (category === 'STREAM_READY') {
        const prevVec = revisionsRef.current;
        const prevBoot = serverBootIdRef.current;
        const nextBoot = payload.server_boot_id || prevBoot;
        const bootChanged = Boolean(prevBoot && nextBoot && prevBoot !== nextBoot);
        if (payload.event_seq !== undefined && payload.event_seq !== null && Number.isFinite(Number(payload.event_seq))) {
          lastSeqRef.current = Number(payload.event_seq);
          if (mountedRef.current) setLastEventSeq(Number(payload.event_seq));
        }
        serverBootIdRef.current = nextBoot || null;
        revisionsRef.current = payload;

        const forceFullCatchup = Boolean(payload.seq_reset || payload.replay_truncated || bootChanged);
        const catchupCategories = diffRevisionVectors(prevVec, payload, { forceFullCatchup });
        for (const cat of catchupCategories) {
          dispatchEventToSubscribers(
            {
              id: lastSeqRef.current,
              event: cat,
              data: { ...payload, source: bootChanged ? 'SERVER_RESTART_CATCHUP' : 'REPLAY_CATCHUP', timestamp: new Date().toISOString() },
            },
            { rebroadcast: false }
          );
        }
        return;
      }

      if (category === 'STREAM_ROLLOVER') {
        return;
      }

      // Targeted ETag invalidation ONLY for affected endpoints
      hostelApi.invalidateCategories([category]);

      // Lightweight local syncStatus update on workbook sync events without extra HTTP polling
      if (category.startsWith('WORKBOOK_SYNC_') || category === 'ROSTER_UPDATED') {
        const nextStatus =
          category === 'WORKBOOK_SYNC_STARTED'
            ? 'SYNCING'
            : category === 'WORKBOOK_SYNC_FAILED'
              ? 'ERROR'
              : payload.status || 'IN_SYNC';
        syncStatusRef.current = nextStatus;
        setSyncSnapshot((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            sync_revision: payload.sync_revision ?? prev.sync_revision,
            sync_status: nextStatus,
            last_sync_at: payload.timestamp || prev.last_sync_at,
            active_residents: payload.roster_count ?? prev.active_residents,
            active_worksheets: payload.worksheets_count ?? prev.active_worksheets,
          };
        });
      }

      if (rebroadcast && channelRef.current) {
        try {
          channelRef.current.postMessage({
            type: 'SSE_EVENT',
            senderId: tabIdRef.current,
            evt,
          });
        } catch {
          // Ignore BroadcastChannel serialization errors
        }
      }

      for (const sub of subscribersRef.current.values()) {
        if (!sub.categories || sub.categories.includes('*') || sub.categories.includes(category)) {
          try {
            sub.handler({ category, payload, seq: evt.id ?? null });
          } catch {
            // Isolate subscriber failures
          }
        }
      }
    },
    [hostelApi, clearHostelSession]
  );

  const reconcileRevisions = useCallback(
    async ({ force = false, minIntervalMs = RECONCILE_THROTTLE_MS } = {}) => {
      if (!isAuthenticated || authBlockedRef.current) return null;
      const nowMs = Date.now();
      if (!force && nowMs - lastReconcileMsRef.current < minIntervalMs) {
        return revisionsRef.current;
      }
      lastReconcileMsRef.current = nowMs;
      try {
      const vec = await hostelApi.get('/api/events/revisions');
      if (!vec || !mountedRef.current) return vec;
      const prev = revisionsRef.current;
      const bootChanged = Boolean(
        serverBootIdRef.current && vec.server_boot_id && vec.server_boot_id !== serverBootIdRef.current
      );
      if (vec.server_boot_id) serverBootIdRef.current = vec.server_boot_id;
      revisionsRef.current = vec;
      lastActivityMsRef.current = Date.now();
      if (!prev) return vec;

      const changedCategories = diffRevisionVectors(prev, vec, { forceFullCatchup: bootChanged });

      for (const cat of changedCategories) {
        dispatchEventToSubscribers(
          {
            id: vec.event_seq ?? lastSeqRef.current,
            event: cat,
            data: { ...vec, source: 'REVISION_CATCHUP', timestamp: new Date().toISOString() },
          },
          { rebroadcast: false }
        );
      }
      return vec;
    } catch {
      return null;
    }
  }, [isAuthenticated, hostelApi, dispatchEventToSubscribers]);

  const subscribe = useCallback((categories, handler) => {
    const id = nextSubIdRef.current++;
    const normalized = Array.isArray(categories)
      ? categories.map((c) => String(c).toUpperCase())
      : ['*'];
    subscribersRef.current.set(id, { categories: normalized, handler });
    return () => {
      subscribersRef.current.delete(id);
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load initial sync snapshot once per authenticated Hostel session mount
  useEffect(() => {
    if (!isAuthenticated) {
      setSyncSnapshot(null);
      revisionsRef.current = null;
      lastSeqRef.current = null;
      return;
    }
    fetchSyncStatusSnapshot();
  }, [isAuthenticated, fetchSyncStatusSnapshot]);

  // Persistent single-leader SSE stream + cross-tab coordination + fallback polling
  useEffect(() => {
    if (!isAuthenticated || !sessionScope) {
      setConnectionMode('OFFLINE');
      return undefined;
    }

    let cancelled = false;
    const tabId = tabIdRef.current;
    const canBroadcast = typeof BroadcastChannel !== 'undefined';
    const bc = canBroadcast ? new BroadcastChannel(`biosync_hostel_rt_v1_${sessionScope}`) : null;
    channelRef.current = bc;

    const clearTimers = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };

    const closeActiveStream = () => {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }
    };

    const broadcastLeaderHeartbeat = () => {
      if (!bc || !isLeaderRef.current) return;
      try {
        bc.postMessage({
          type: 'LEADER_HEARTBEAT',
          leaderId: tabId,
          expiresAtMs: Date.now() + LEADER_TTL_MS,
        });
      } catch {
        // Ignore
      }
    };

    const tryClaimLeadership = () => {
      if (!bc) {
        if (!isLeaderRef.current) {
          isLeaderRef.current = true;
          if (mountedRef.current) setIsLeaderTab(true);
        }
        return true;
      }
      const now = Date.now();
      const claim = leaderClaimRef.current;
      const tabVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      if (
        claim.leaderId === tabId ||
        !claim.leaderId ||
        claim.expiresAtMs <= now ||
        (isLeaderRef.current && claim.expiresAtMs <= now + 1500)
      ) {
        if (!claim.leaderId && !tabVisible) {
          return false;
        }
        leaderClaimRef.current = { leaderId: tabId, expiresAtMs: now + LEADER_TTL_MS };
        if (!isLeaderRef.current) {
          isLeaderRef.current = true;
          if (mountedRef.current) setIsLeaderTab(true);
        }
        broadcastLeaderHeartbeat();
        return true;
      }
      if (isLeaderRef.current) {
        isLeaderRef.current = false;
        if (mountedRef.current) setIsLeaderTab(false);
        closeActiveStream();
      }
      return false;
    };

    const scheduleFallbackPoll = () => {
      if (
        cancelled ||
        fallbackTimerRef.current ||
        !isLeaderRef.current ||
        authBlockedRef.current ||
        quotaStoppedRef.current
      ) {
        return;
      }
      const isActive =
        String(syncStatusRef.current || '').toUpperCase() === 'SYNCING' ||
        Boolean(revisionsRef.current?.active_sdk_job_id) ||
        Boolean(revisionsRef.current?.active_report_job_id);
      const idleTargetMs = fallbackPollIdleMsRef.current || FALLBACK_IDLE_MS;
      const delay = isActive ? FALLBACK_ACTIVE_MS : idleTargetMs;
      fallbackTimerRef.current = setTimeout(async () => {
        fallbackTimerRef.current = null;
        if (cancelled || !isLeaderRef.current || authBlockedRef.current || quotaStoppedRef.current) {
          return;
        }
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          await reconcileRevisions({ minIntervalMs: 1000 });
        }
        scheduleFallbackPoll();
      }, delay);
    };

    const connectSseStream = async () => {
      if (cancelled || !isLeaderRef.current || authBlockedRef.current || quotaStoppedRef.current) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (mountedRef.current) setConnectionMode('OFFLINE');
        return;
      }
      if (streamAbortRef.current) return;

      const abortController = new AbortController();
      streamAbortRef.current = abortController;
      if (mountedRef.current) {
        setConnectionMode(
          circuitOpenRoundsRef.current > 0
            ? 'CIRCUIT_OPEN'
            : consecutiveFailuresRef.current > 0
              ? 'RECONNECTING'
              : 'CONNECTING'
        );
      }

      let stallTimer = null;
      let lastFailureMeta = null;
      const resetStallTimer = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          abortController.abort();
        }, STALL_HEARTBEAT_TIMEOUT_MS);
      };

      try {
        const resp = await hostelApi.openEventStream({
          lastEventId: lastSeqRef.current,
          signal: abortController.signal,
        });
        if (cancelled || abortController.signal.aborted) return;

        consecutiveFailuresRef.current = 0;
        circuitOpenRoundsRef.current = 0;
        fallbackPollIdleMsRef.current = FALLBACK_IDLE_MS;
        authBlockedRef.current = false;
        quotaStoppedRef.current = false;
        if (fallbackTimerRef.current) {
          clearTimeout(fallbackTimerRef.current);
          fallbackTimerRef.current = null;
        }
        if (mountedRef.current) {
          setConnectionMode('SSE_LIVE');
          setCircuitState({
            circuitOpen: false,
            openRounds: 0,
            quotaExhausted: false,
            authBlocked: false,
            nextRetryAt: null,
            fallbackPollIntervalMs: FALLBACK_IDLE_MS,
          });
          setSyncConnectionState((prev) => ({
            ...prev,
            isStale: false,
            consecutiveErrors: 0,
            lastError: null,
            lastSuccessAt: Date.now(),
            nextRetryMs: null,
          }));
        }
        if (bc) {
          try {
            bc.postMessage({ type: 'LEADER_STATE', mode: 'SSE_LIVE', leaderId: tabId });
          } catch {
            // Ignore
          }
        }

        const reader = resp.body?.getReader ? resp.body.getReader() : null;
        if (!reader) {
          throw new Error('ReadableStream not supported for SSE.');
        }

        const decoder = new TextDecoder('utf-8');
        let shouldImmediateReconnect = false;
        const parser = createSseFrameParser({
          onComment: () => {
            lastActivityMsRef.current = Date.now();
            resetStallTimer();
          },
          onEvent: (evt) => {
            resetStallTimer();
            if (String(evt?.event || '').toUpperCase() === 'STREAM_ROLLOVER') {
              shouldImmediateReconnect = true;
            }
            dispatchEventToSubscribers(evt, { rebroadcast: true });
          },
        });

        resetStallTimer();
        while (!cancelled && !abortController.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            parser.feed(decoder.decode(value, { stream: true }));
          }
        }
        parser.flush();
        if (shouldImmediateReconnect) {
          consecutiveFailuresRef.current = 0;
          circuitOpenRoundsRef.current = 0;
        }
      } catch (err) {
        if (cancelled) return;
        lastFailureMeta = classifyStreamFailure({
          status: err?.status || 0,
          errorCode: err?.errorCode || '',
          message: err?.message || '',
          bodyText: err?.details?.snippet || '',
          retryAfter: err?.retryAfter || null,
        });
        if (lastFailureMeta.authStopped) {
          authBlockedRef.current = true;
          clearTimers();
          if (mountedRef.current) {
            setConnectionMode('AUTH_STOPPED');
            setCircuitState((prev) => ({ ...prev, authBlocked: true, nextRetryAt: null }));
          }
          return;
        }
        if (abortController.signal.aborted && !lastFailureMeta.rateLimited && !lastFailureMeta.quotaExhausted) {
          lastFailureMeta = null;
        }
      } finally {
        if (stallTimer) clearTimeout(stallTimer);
        if (streamAbortRef.current === abortController) {
          streamAbortRef.current = null;
        }
      }

      if (!cancelled && isLeaderRef.current && !authBlockedRef.current) {
        if (lastFailureMeta !== null) {
          const transition = evaluateCircuitTransition(
            {
              consecutiveFailures: consecutiveFailuresRef.current,
              circuitOpenRounds: circuitOpenRoundsRef.current,
            },
            lastFailureMeta
          );
          consecutiveFailuresRef.current = transition.consecutiveFailures;
          circuitOpenRoundsRef.current = transition.circuitOpenRounds;
          fallbackPollIdleMsRef.current =
            transition.fallbackPollIntervalMs || CIRCUIT_OPEN_IDLE_POLL_MS;
          quotaStoppedRef.current = transition.quotaExhausted;

          const nextRetryAt =
            transition.nextReconnectDelayMs !== null
              ? Date.now() + transition.nextReconnectDelayMs
              : null;

          if (mountedRef.current) {
            setConnectionMode(transition.mode);
            setCircuitState({
              circuitOpen: transition.circuitOpen,
              openRounds: transition.circuitOpenRounds,
              quotaExhausted: transition.quotaExhausted,
              authBlocked: transition.authStopped,
              nextRetryAt,
              fallbackPollIntervalMs: transition.fallbackPollIntervalMs,
            });
            setSyncConnectionState((prev) => ({
              ...prev,
              isStale: true,
              consecutiveErrors: transition.consecutiveFailures,
              nextRetryMs: transition.nextReconnectDelayMs,
            }));
          }

          if (bc) {
            try {
              bc.postMessage({ type: 'LEADER_STATE', mode: transition.mode, leaderId: tabId });
            } catch {
              // Ignore
            }
          }

          if (transition.authStopped || transition.quotaExhausted || transition.nextReconnectDelayMs === null) {
            clearTimers();
            return;
          }

          if (transition.consecutiveFailures >= 2) {
            scheduleFallbackPoll();
          }

          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            connectSseStream();
          }, transition.nextReconnectDelayMs);
          return;
        }

        // Clean rollover or stream EOF without transport error -> quick re-establish with Last-Event-ID
        const delayMs = 500;
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          connectSseStream();
        }, delayMs);
      }
    };

    if (bc) {
      bc.onmessage = (msgEvent) => {
        const msg = msgEvent?.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'LEADER_HEARTBEAT') {
          if (msg.leaderId && msg.leaderId !== tabId) {
            leaderClaimRef.current = {
              leaderId: msg.leaderId,
              expiresAtMs: Number(msg.expiresAtMs) || Date.now() + LEADER_TTL_MS,
            };
            if (isLeaderRef.current) {
              isLeaderRef.current = false;
              if (mountedRef.current) setIsLeaderTab(false);
              closeActiveStream();
            }
          }
        } else if (msg.type === 'LEADER_STATE' && msg.leaderId !== tabId) {
          if (mountedRef.current) setConnectionMode(msg.mode || 'SSE_LIVE');
        } else if (msg.type === 'SSE_EVENT' && msg.senderId !== tabId && msg.evt) {
          dispatchEventToSubscribers(msg.evt, { rebroadcast: false });
        } else if (msg.type === 'LEADER_RESIGN' && msg.leaderId !== tabId) {
          leaderClaimRef.current = { leaderId: null, expiresAtMs: 0 };
          setTimeout(() => {
            if (!cancelled && tryClaimLeadership()) {
              connectSseStream();
            }
          }, Math.round(50 + Math.random() * 250));
        }
      };
    }

    const startJitter = bc ? Math.round(25 + Math.random() * 140) : 0;
    const initTimer = setTimeout(() => {
      if (cancelled) return;
      if (tryClaimLeadership()) {
        connectSseStream();
      } else {
        if (mountedRef.current) setConnectionMode('SSE_LIVE');
      }
    }, startJitter);

    lastWallTickRef.current = Date.now();
    const leaderTimer = setInterval(() => {
      if (cancelled) return;
      const now = Date.now();
      const wallDelta = now - lastWallTickRef.current;
      lastWallTickRef.current = now;
      // Detect OS sleep/hibernate jump even when the browser tab stayed visible
      if (wallDelta > 35000) {
        reconcileRevisions();
        if (isLeaderRef.current) {
          closeActiveStream();
          consecutiveFailuresRef.current = 0;
          connectSseStream();
        }
      }
      if (isLeaderRef.current) {
        leaderClaimRef.current = { leaderId: tabId, expiresAtMs: now + LEADER_TTL_MS };
        broadcastLeaderHeartbeat();
      } else if (leaderClaimRef.current.expiresAtMs <= now) {
        if (tryClaimLeadership()) {
          connectSseStream();
        }
      }
    }, LEADER_HEARTBEAT_MS);

    const handleVisibilityChange = () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        const gap = Date.now() - lastActivityMsRef.current;
        if (gap > SLEEP_GAP_THRESHOLD_MS || !streamAbortRef.current) {
          reconcileRevisions();
        }
        if (isLeaderRef.current && !streamAbortRef.current) {
          consecutiveFailuresRef.current = 0;
          connectSseStream();
        } else if (!isLeaderRef.current && tryClaimLeadership()) {
          connectSseStream();
        }
      }
    };

    const handleOnline = () => {
      if (cancelled) return;
      consecutiveFailuresRef.current = 0;
      reconcileRevisions();
      if (isLeaderRef.current && !streamAbortRef.current) {
        connectSseStream();
      }
    };

    const handleOffline = () => {
      if (cancelled) return;
      closeActiveStream();
      if (mountedRef.current) setConnectionMode('OFFLINE');
    };

    const handleBeforeUnload = () => {
      if (bc && isLeaderRef.current) {
        try {
          bc.postMessage({ type: 'LEADER_RESIGN', leaderId: tabId });
        } catch {
          // Ignore
        }
      }
      closeActiveStream();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      window.addEventListener('beforeunload', handleBeforeUnload);
    }

    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      clearInterval(leaderTimer);
      clearTimers();
      closeActiveStream();
      if (bc && isLeaderRef.current) {
        try {
          bc.postMessage({ type: 'LEADER_RESIGN', leaderId: tabId });
        } catch {
          // Ignore
        }
      }
      isLeaderRef.current = false;
      if (bc) {
        bc.close();
      }
      channelRef.current = null;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('beforeunload', handleBeforeUnload);
      }
    };
  }, [
    isAuthenticated,
    sessionScope,
    hostelApi,
    dispatchEventToSubscribers,
    reconcileRevisions,
  ]);

  const value = useMemo(
    () => ({
      connectionMode,
      isLeaderTab,
      lastEventSeq,
      lastEventAt,
      syncSnapshot,
      syncConnectionState,
      circuitState,
      setSyncSnapshot,
      refreshSyncSnapshot: fetchSyncStatusSnapshot,
      reconcileRevisions,
      subscribe,
    }),
    [
      connectionMode,
      isLeaderTab,
      lastEventSeq,
      lastEventAt,
      syncSnapshot,
      syncConnectionState,
      circuitState,
      fetchSyncStatusSnapshot,
      reconcileRevisions,
      subscribe,
    ]
  );

  return (
    <HostelRealtimeContext.Provider value={value}>
      {children}
    </HostelRealtimeContext.Provider>
  );
};

export const useHostelRealtime = () => {
  return useContext(HostelRealtimeContext);
};
