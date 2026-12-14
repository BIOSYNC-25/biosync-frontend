import { useCallback, useEffect, useRef, useState } from 'react';
import { useHostelAuth } from './HostelAuthContext';
import { useHostelRealtime } from './HostelRealtimeContext';

const REVISION_CATEGORIES = [
  'ROSTER_UPDATED',
  'WORKBOOK_SYNC_COMPLETED',
  'WORKBOOK_SYNC_FAILED',
  'ATTENDANCE_UPDATED',
  'DEVICE_REGISTRY_UPDATED',
];

/**
 * Event-driven Hostel sync monitor backed by HostelRealtimeContext SSE stream.
 *
 * Replaces 3s/15s idle polling with zero idle HTTP requests while SSE is live,
 * and exposes triggerSyncNow() + selective revision callbacks matching existing page contracts.
 */
export function useHostelSyncMonitor({
  hostelApi: passedApi = null,
  enabled = true,
  onRevisionChanged = null,
  onDeviceRegistryChanged = null,
} = {}) {
  const { hostelApi: contextApi } = useHostelAuth();
  const api = passedApi || contextApi;
  const realtime = useHostelRealtime();

  const onRevisionChangedRef = useRef(onRevisionChanged);
  const onDeviceChangedRef = useRef(onDeviceRegistryChanged);
  onRevisionChangedRef.current = onRevisionChanged;
  onDeviceChangedRef.current = onDeviceRegistryChanged;

  const [manualSyncing, setManualSyncing] = useState(false);

  const syncStatus = realtime?.syncSnapshot || null;
  const syncRevisionRef = useRef(syncStatus?.sync_revision ?? null);
  syncRevisionRef.current = syncStatus?.sync_revision ?? null;

  const syncConnectionState = realtime?.syncConnectionState || {
    isStale: false,
    consecutiveErrors: 0,
    lastError: null,
    lastSuccessAt: null,
    nextRetryMs: null,
  };

  useEffect(() => {
    if (!enabled || !realtime?.subscribe) return undefined;
    return realtime.subscribe(REVISION_CATEGORIES, ({ category, payload }) => {
      if (category === 'DEVICE_REGISTRY_UPDATED') {
        if (typeof onDeviceChangedRef.current === 'function') {
          onDeviceChangedRef.current(payload);
        } else if (typeof onRevisionChangedRef.current === 'function') {
          onRevisionChangedRef.current({
            category,
            sync_revision: payload?.sync_revision ?? syncRevisionRef.current,
            device_registry_revision: payload?.device_registry_revision,
            payload,
          });
        }
        return;
      }

      if (category === 'WORKBOOK_SYNC_FAILED') {
        return;
      }

      if (typeof onRevisionChangedRef.current === 'function') {
        onRevisionChangedRef.current({
          category,
          sync_revision: payload?.sync_revision ?? syncRevisionRef.current,
          device_registry_revision: payload?.device_registry_revision,
          payload,
        });
      }
    });
  }, [enabled, realtime]);

  const checkNow = useCallback(
    async ({ force = true } = {}) => {
      if (realtime?.refreshSyncSnapshot) {
        return realtime.refreshSyncSnapshot({ force });
      }
      if (!api) return null;
      return api.get('/api/data/sync/status', { bypassEtag: force });
    },
    [realtime, api]
  );

  const triggerSyncNow = useCallback(async () => {
    if (!api) return null;
    setManualSyncing(true);
    try {
      const res = await api.post('/api/data/sync/now', {});
      await checkNow({ force: true });
      return res;
    } finally {
      setManualSyncing(false);
    }
  }, [api, checkNow]);

  const syncingNow =
    manualSyncing || String(syncStatus?.sync_status || '').toUpperCase() === 'SYNCING';

  return {
    syncStatus,
    syncingNow,
    triggerSyncNow,
    connectionMode: realtime?.connectionMode || 'CONNECTING',
    connectionState: syncConnectionState,
    checkNow,
  };
}
