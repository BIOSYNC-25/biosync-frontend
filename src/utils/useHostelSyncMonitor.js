import { useCallback, useRef, useState } from 'react';
import { useAdaptivePolling } from './useAdaptivePolling';

/**
 * Lightweight, visibility-aware revision monitor using GET /api/data/sync/status (ETag-enabled).
 * Only triggers `onRevisionChanged` when `sync_revision` or `device_registry_revision` advances
 * after initial load, preventing unnecessary network payloads and avoiding unsaved form loss.
 */
export function useHostelSyncMonitor({
  hostelApi,
  enabled = true,
  onRevisionChanged,
  onDeviceRegistryChanged,
  pauseWhenHidden = true,
}) {
  const [syncStatus, setSyncStatus] = useState(null);
  const [syncingNow, setSyncingNow] = useState(false);

  const lastSyncRevRef = useRef(null);
  const lastDeviceRevRef = useRef(null);
  const lastReportJobRef = useRef(null);
  const lastSdkJobRef = useRef(null);

  const onRevisionChangedRef = useRef(onRevisionChanged);
  const onDeviceRegistryChangedRef = useRef(onDeviceRegistryChanged);
  onRevisionChangedRef.current = onRevisionChanged;
  onDeviceRegistryChangedRef.current = onDeviceRegistryChanged;

  const fetchSyncStatus = useCallback(
    async ({ signal } = {}) => {
      if (!hostelApi) return null;
      const data = await hostelApi.get('/api/data/sync/status', { signal });
      if (!data) return data;
      setSyncStatus(data);

      const nextSyncRev = Number(data.sync_revision ?? 0);
      const nextDevRev = Number(data.device_registry_revision ?? 0);
      const nextReport = data.module_revisions?.latest_report_job ?? null;
      const nextSdk = data.module_revisions?.latest_sdk_job ?? null;

      const prevSyncRev = lastSyncRevRef.current;
      const prevDevRev = lastDeviceRevRef.current;
      const prevReport = lastReportJobRef.current;
      const prevSdk = lastSdkJobRef.current;

      lastSyncRevRef.current = nextSyncRev;
      lastDeviceRevRef.current = nextDevRev;
      lastReportJobRef.current = nextReport;
      lastSdkJobRef.current = nextSdk;

      const syncChanged =
        (prevSyncRev !== null && nextSyncRev !== prevSyncRev) ||
        (prevReport !== null && nextReport !== prevReport) ||
        (prevSdk !== null && nextSdk !== prevSdk);
      const devChanged = prevDevRev !== null && nextDevRev !== prevDevRev;

      if (syncChanged || devChanged) {
        hostelApi.clearCache?.();
        if (devChanged && onDeviceRegistryChangedRef.current) {
          onDeviceRegistryChangedRef.current(data);
        }
        if ((syncChanged || devChanged) && onRevisionChangedRef.current) {
          onRevisionChangedRef.current(data);
        }
      }
      return data;
    },
    [hostelApi]
  );

  const { connectionState, refreshNow } = useAdaptivePolling({
    fetcher: fetchSyncStatus,
    getIntervalMs: () => {
      const wState = syncStatus?.watcher?.state;
      const pending = Number(syncStatus?.pending_changes || 0);
      if (wState === 'SYNCING' || wState === 'DEBOUNCING' || pending > 0) {
        return 3000;
      }
      return 15000;
    },
    enabled: Boolean(enabled && hostelApi),
    runImmediately: true,
    pauseWhenHidden,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
  });

  const triggerSyncNow = useCallback(async () => {
    if (!hostelApi || syncingNow) return null;
    setSyncingNow(true);
    try {
      const res = await hostelApi.post('/api/data/sync/now', {});
      hostelApi.clearCache?.();
      await refreshNow();
      return res;
    } finally {
      setSyncingNow(false);
    }
  }, [hostelApi, syncingNow, refreshNow]);

  return {
    syncStatus,
    syncingNow,
    triggerSyncNow,
    refreshSyncStatus: refreshNow,
    connectionState,
  };
}
