import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Shared visibility-aware, single-loop, non-overlapping adaptive polling hook.
 *
 * Features:
 * - Chains setTimeout AFTER the current fetch completes (never overlaps requests).
 * - Uses AbortController to safely cancel pending background polls on unmount or hidden tab.
 * - Guards against stale out-of-order responses via monotonic sequence numbers.
 * - Pauses polling when `document.visibilityState === 'hidden'` and refreshes immediately when visible.
 * - Applies bounded exponential backoff when the backend is unavailable while preserving last verified data.
 */
export function useAdaptivePolling({
  fetcher,
  getIntervalMs,
  enabled = true,
  runImmediately = false,
  pauseWhenHidden = true,
  baseBackoffMs = 10000,
  maxBackoffMs = 120000,
}) {
  const fetcherRef = useRef(fetcher);
  const getIntervalRef = useRef(getIntervalMs);
  fetcherRef.current = fetcher;
  getIntervalRef.current = getIntervalMs;

  const timerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const consecutiveErrorsRef = useRef(0);
  const mountedRef = useRef(true);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const [connectionState, setConnectionState] = useState({
    isStale: false,
    consecutiveErrors: 0,
    lastError: null,
    lastSuccessAt: null,
    nextRetryMs: null,
  });

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightRef.current = false;
  }, []);

  const computeBackoffMs = useCallback(
    (errorCount) => {
      const exp = Math.min(maxBackoffMs, baseBackoffMs * Math.pow(2, Math.max(0, errorCount - 1)));
      const jitter = Math.round(exp * 0.1 * Math.random());
      return Math.min(maxBackoffMs, exp + jitter);
    },
    [baseBackoffMs, maxBackoffMs]
  );

  const scheduleNextRef = useRef(null);

  const runPoll = useCallback(
    async ({ force = false } = {}) => {
      if (!mountedRef.current || !enabledRef.current) return null;
      if (pauseWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return null;
      }

      if (inFlightRef.current) {
        if (!force) return null;
        // For explicit user-triggered/mutation refresh, abort stale poll and run fresh.
        abortInFlight();
      }

      clearScheduledTimer();
      const seq = ++requestSeqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightRef.current = true;

      let nextDelayOverride = null;
      try {
        const result = await fetcherRef.current({ signal: controller.signal, force });
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return result;
        }
        consecutiveErrorsRef.current = 0;
        setConnectionState({
          isStale: false,
          consecutiveErrors: 0,
          lastError: null,
          lastSuccessAt: Date.now(),
          nextRetryMs: null,
        });
        return result;
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          return null;
        }
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return null;
        }
        const nextErrors = consecutiveErrorsRef.current + 1;
        consecutiveErrorsRef.current = nextErrors;
        nextDelayOverride = computeBackoffMs(nextErrors);
        setConnectionState((prev) => ({
          isStale: true,
          consecutiveErrors: nextErrors,
          lastError: err?.message || 'Backend connection unavailable',
          lastSuccessAt: prev.lastSuccessAt,
          nextRetryMs: nextDelayOverride,
        }));
        return null;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        if (seq === requestSeqRef.current) {
          inFlightRef.current = false;
          if (mountedRef.current && enabledRef.current && scheduleNextRef.current) {
            scheduleNextRef.current(nextDelayOverride);
          }
        }
      }
    },
    [abortInFlight, clearScheduledTimer, computeBackoffMs, pauseWhenHidden]
  );

  const scheduleNext = useCallback(
    (overrideDelayMs = null) => {
      clearScheduledTimer();
      if (!mountedRef.current || !enabledRef.current) return;
      if (pauseWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const rawDelay =
        overrideDelayMs !== null && overrideDelayMs !== undefined
          ? overrideDelayMs
          : typeof getIntervalRef.current === 'function'
            ? getIntervalRef.current()
            : 60000;
      if (rawDelay === null || rawDelay === undefined || rawDelay < 0) {
        return;
      }
      const delayMs = Math.max(1000, Number(rawDelay) || 60000);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        runPoll();
      }, delayMs);
    },
    [clearScheduledTimer, pauseWhenHidden, runPoll]
  );

  scheduleNextRef.current = scheduleNext;

  const refreshNow = useCallback(() => {
    consecutiveErrorsRef.current = 0;
    return runPoll({ force: true });
  }, [runPoll]);

  const reschedule = useCallback(() => {
    if (!inFlightRef.current) {
      scheduleNext();
    }
  }, [scheduleNext]);

  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) {
      clearScheduledTimer();
      abortInFlight();
      return () => {
        mountedRef.current = false;
        clearScheduledTimer();
        abortInFlight();
      };
    }

    if (runImmediately) {
      runPoll();
    } else {
      scheduleNext();
    }

    const handleVisibilityChange = () => {
      if (!mountedRef.current || !enabledRef.current) return;
      if (document.visibilityState === 'visible') {
        runPoll();
      } else if (pauseWhenHidden) {
        clearScheduledTimer();
        abortInFlight();
      }
    };

    if (pauseWhenHidden && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      mountedRef.current = false;
      clearScheduledTimer();
      abortInFlight();
      if (pauseWhenHidden && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [enabled, runImmediately, pauseWhenHidden, clearScheduledTimer, abortInFlight, runPoll, scheduleNext]);

  return {
    connectionState,
    refreshNow,
    reschedule,
  };
}
