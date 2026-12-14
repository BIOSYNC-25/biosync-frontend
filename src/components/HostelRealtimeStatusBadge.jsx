import React from 'react';
import { HostelBadge } from './HostelShared';
import { useHostelRealtime } from '../utils/HostelRealtimeContext';

export default function HostelRealtimeStatusBadge() {
  const rt = useHostelRealtime();
  const mode = rt?.connectionMode || 'CONNECTING';
  const syncSt = String(rt?.syncSnapshot?.sync_status || '').toUpperCase();

  let tone = 'info';
  let label = 'Sync: Connecting';
  if (syncSt === 'SYNCING') {
    tone = 'warning';
    label = 'Workbook: Syncing';
  } else if (syncSt === 'ERROR') {
    tone = 'danger';
    label = 'Workbook: Sync Error';
  } else if (mode === 'SSE_LIVE') {
    tone = 'success';
    label = 'Live Sync: SSE';
  } else if (mode === 'CIRCUIT_OPEN') {
    tone = 'warning';
    label = 'Sync: Circuit Open';
  } else if (mode === 'QUOTA_EXHAUSTED') {
    tone = 'danger';
    label = 'Sync: Quota Limit';
  } else if (mode === 'AUTH_STOPPED') {
    tone = 'danger';
    label = 'Sync: Auth Required';
  } else if (mode === 'FALLBACK_POLLING') {
    tone = 'warning';
    label = 'Sync: Fallback';
  } else if (mode === 'OFFLINE') {
    tone = 'warning';
    label = 'Sync: Offline';
  }

  const circuitInfo = rt?.circuitState?.nextRetryAt
    ? ` • Next retry: ${new Date(rt.circuitState.nextRetryAt).toLocaleTimeString()}`
    : '';

  return (
    <HostelBadge
      tone={tone}
      title={
        (rt?.lastEventAt ? `Last realtime event: ${rt.lastEventAt}` : 'Event stream status') +
        circuitInfo
      }
    >
      {label}
    </HostelBadge>
  );
}
