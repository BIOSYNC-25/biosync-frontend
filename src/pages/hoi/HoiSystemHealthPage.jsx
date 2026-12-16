import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiConfidenceBadge,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLoadingState,
} from '../../components/hoi/HoiShared';

export default function HoiSystemHealthPage() {
  const {
    academicApi,
    hostelApi,
    hostelEnabled,
    refreshNonce,
    attendanceSyncNonce,
    deviceSyncNonce,
    hostelAttendanceSyncNonce,
    hostelDeviceSyncNonce,
    liveSyncState,
    hostelLiveSyncState,
  } = useHoiAuth();

  const [health, setHealth] = useState(null);
  const [hostelHealth, setHostelHealth] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [hostelAuditLogs, setHostelAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hostelErr, setHostelErr] = useState(null);

  const lastSyncRef = useRef({
    att: attendanceSyncNonce,
    dev: deviceSyncNonce,
    hatt: hostelAttendanceSyncNonce,
    hdev: hostelDeviceSyncNonce,
  });

  const loadHealth = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    setHostelErr(null);

    const tasks = [
      Promise.all([
        academicApi.get('/api/hoi/v1/system/health', { signal }),
        academicApi.get('/api/hoi/v1/audit-logs?page=1&page_size=25', { signal }),
      ])
        .then(([hRes, aRes]) => {
          if (signal?.aborted) return;
          setHealth(hRes);
          setAuditLogs((aRes?.logs || []).map((l) => ({ ...l, _source: 'academic' })));
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') setError(err);
        }),
    ];

    if (hostelEnabled) {
      tasks.push(
        Promise.all([
          hostelApi.get('/api/hoi/v1/system/health', { signal }),
          hostelApi.get('/api/hoi/v1/audit-logs?page=1&page_size=25', { signal }).catch(() => ({ logs: [] })),
        ])
          .then(([hhRes, haRes]) => {
            if (signal?.aborted) return;
            setHostelHealth(hhRes);
            setHostelAuditLogs((haRes?.logs || []).map((l) => ({ ...l, _source: 'hostel' })));
          })
          .catch((err) => {
            if (err?.name !== 'AbortError') setHostelErr(err);
          })
      );
    }

    try {
      await Promise.allSettled(tasks);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi, hostelApi, hostelEnabled]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastSyncRef.current.att !== attendanceSyncNonce ||
      lastSyncRef.current.dev !== deviceSyncNonce ||
      lastSyncRef.current.hatt !== hostelAttendanceSyncNonce ||
      lastSyncRef.current.hdev !== hostelDeviceSyncNonce;
    lastSyncRef.current = {
      att: attendanceSyncNonce,
      dev: deviceSyncNonce,
      hatt: hostelAttendanceSyncNonce,
      hdev: hostelDeviceSyncNonce,
    };
    loadHealth({ signal: controller.signal, silent: isAutoOnly && Boolean(health || hostelHealth) });
    return () => controller.abort();
  }, [
    loadHealth,
    refreshNonce,
    attendanceSyncNonce,
    deviceSyncNonce,
    hostelAttendanceSyncNonce,
    hostelDeviceSyncNonce,
  ]);

  if (loading && !health && !hostelHealth) {
    return <HoiLoadingState label="Checking Academic & Hostel System Health..." />;
  }

  const combinedLogs = [...hostelAuditLogs, ...auditLogs].sort((a, b) =>
    String(b.timestamp_ist || '').localeCompare(String(a.timestamp_ist || ''))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadHealth()} />
      {hostelErr && <HoiErrorBanner error={{ message: `Hostel Health Check: ${hostelErr.message}` }} onRetry={() => loadHealth()} />}

      <div className="hoi-grid-2">
        <HoiCard
          title="Academic Backend Health (Port 8000)"
          right={<HoiBadge label={(health?.status || 'offline').toUpperCase()} color={health?.status === 'healthy' ? '#4ade80' : '#f87171'} />}
        >
          {!health ? (
            <HoiEmptyState title="Academic Backend Unavailable" message="Port 8000 did not respond to health telemetry." />
          ) : (
            <>
              <div className="hoi-kpi-grid">
                <HoiKpiCard label="HOI SQLite Integrity" value={health?.database_health?.hoi_sqlite_integrity || '—'} tone={health?.database_health?.hoi_sqlite_integrity === 'ok' ? 'success' : 'warning'} />
                <HoiKpiCard label="Archive Days Indexed" value={health?.database_health?.archive_days_indexed ?? 0} />
                <HoiKpiCard label="Master Workbook" value={health?.excel_synchronization?.master_workbook_present ? 'Present' : 'Missing'} subtext={formatIstTimestamp(health?.excel_synchronization?.master_last_modified_ist)} tone={health?.excel_synchronization?.master_workbook_present ? 'success' : 'danger'} />
                <HoiKpiCard label="Automation Operational State" value={health?.automation?.state || 'UNKNOWN'} subtext={`Health: ${health?.automation?.health_state || 'UNKNOWN'}`} />
                <HoiKpiCard label="Last Automation Run" value={formatIstTimestamp(health?.automation?.last_run_at)} subtext={`Next: ${health?.automation?.next_scheduled_run || 'Scheduled'}`} />
                <HoiKpiCard label="Last SDK Run" value={formatIstTimestamp(health?.sdk_processing?.last_run)} />
                <HoiKpiCard label="Last Verified Backup" value={formatIstTimestamp(health?.last_verified_backup_timestamp)} />
              </div>
              <div style={{ fontSize: '0.75rem', color: '#888' }}>
                Sync Transport: <strong>{health?.sse_supported ? `SSE Push + ETag 304 (${liveSyncState?.mode || 'active'})` : 'Conditional ETag Polling'}</strong> · Recovery Queue Ready: <strong>{health?.recovery_operations?.queue_ready ?? 0}</strong> · Daily Master Work Date: <strong>{health?.excel_synchronization?.daily_master?.current_work_date || '—'}</strong>
              </div>
            </>
          )}
        </HoiCard>

        <HoiCard
          title="Hostel Backend Health (Port 8001)"
          right={
            !hostelEnabled ? (
              <HoiConfidenceBadge status="HOSTEL_PENDING" />
            ) : (
              <HoiBadge
                label={(hostelHealth?.status || 'offline').toUpperCase()}
                color={hostelHealth?.status === 'healthy' ? '#4ade80' : '#f87171'}
              />
            )
          }
        >
          {!hostelEnabled ? (
            <HoiEmptyState title="Hostel Disabled" message="Enable VITE_HOI_HOSTEL_ENABLED to inspect port 8001 telemetry." />
          ) : !hostelHealth ? (
            <HoiEmptyState title="Hostel Backend Unavailable" message="Port 8001 did not respond to health telemetry." />
          ) : (
            <>
              <div className="hoi-kpi-grid">
                <HoiKpiCard label="SQLite Integrity" value={hostelHealth?.database_health?.sqlite_integrity || '—'} tone={hostelHealth?.database_health?.sqlite_integrity === 'ok' ? 'success' : 'warning'} subtext={`Archives: ${hostelHealth?.database_health?.archive_days_indexed ?? 0} days`} />
                <HoiKpiCard
                  label="Active Workbook & Watcher"
                  value={hostelHealth?.excel_synchronization?.master_workbook_present ? 'Present' : 'Missing'}
                  subtext={`Watcher: ${hostelHealth?.excel_synchronization?.watcher_running ? hostelHealth?.excel_synchronization?.watcher_state : 'Stopped'} · Mod: ${formatIstTimestamp(hostelHealth?.excel_synchronization?.master_last_modified_ist)}`}
                  tone={hostelHealth?.excel_synchronization?.master_workbook_present ? 'success' : 'danger'}
                />
                <HoiKpiCard
                  label="DB-Excel Reconciliation"
                  value={`${hostelHealth?.excel_synchronization?.sync_status || 'UNKNOWN'} (rev ${hostelHealth?.excel_synchronization?.sync_revision ?? 0})`}
                  subtext={`Pending: ${hostelHealth?.excel_synchronization?.pending_changes ?? 0} · Conflicts: ${hostelHealth?.excel_synchronization?.conflict_count ?? 0}`}
                  tone={(hostelHealth?.excel_synchronization?.conflict_count || 0) > 0 ? 'warning' : 'success'}
                />
                <HoiKpiCard
                  label="SDK Retrieval (OK / Fail)"
                  value={formatIstTimestamp(hostelHealth?.sdk_processing?.last_successful_retrieval)}
                  subtext={hostelHealth?.sdk_processing?.last_failed_retrieval ? `Last Fail: ${formatIstTimestamp(hostelHealth.sdk_processing.last_failed_retrieval)}` : 'No failed retrievals'}
                />
                <HoiKpiCard
                  label="Automation State"
                  value={hostelHealth?.automation?.state || 'UNKNOWN'}
                  subtext={`Last run: ${formatIstTimestamp(hostelHealth?.automation?.last_run_at)} · Recovery pending: ${hostelHealth?.recovery_operations?.pending_count ?? 0}`}
                />
                <HoiKpiCard
                  label="Report & Snapshot"
                  value={hostelHealth?.reporting?.latest_report_verification_status || 'NONE'}
                  subtext={`Report: ${formatIstTimestamp(hostelHealth?.reporting?.latest_report_compiled_at)} · Snap: ${formatIstTimestamp(hostelHealth?.last_verified_snapshot_timestamp)}`}
                />
              </div>
              <div style={{ fontSize: '0.75rem', color: '#888' }}>
                Hostel SSE Transport: <strong>{hostelHealth?.sse_supported ? `Scoped SSE + ETag 304 (${hostelLiveSyncState?.mode || 'active'})` : 'Polling'}</strong> · Checked: <strong>{formatIstTimestamp(hostelHealth?.checked_at_ist)}</strong>
              </div>
            </>
          )}
        </HoiCard>
      </div>

      <HoiCard title="Recent HOI Security & Access Audit Logs" subtitle="Combined Academic and Hostel audit entries — sensitive tokens and private paths are never exposed">
        {!combinedLogs.length ? (
          <HoiEmptyState title="No Audit Entries" />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead><tr><th>Timestamp (IST)</th><th>Source</th><th>Actor</th><th>Designation</th><th>Action</th><th>Target</th><th>Status</th></tr></thead>
              <tbody>
                {combinedLogs.map((l) => (
                  <tr key={`${l._source}-${l.id}`}>
                    <td>{formatIstTimestamp(l.timestamp_ist)}</td>
                    <td><HoiBadge label={l._source.toUpperCase()} color={l._source === 'hostel' ? '#60a5fa' : '#4ade80'} /></td>
                    <td><strong>{l.actor_username}</strong></td>
                    <td>{l.actor_designation || '—'}</td>
                    <td><code>{l.action}</code></td>
                    <td>{l.target_type ? `${l.target_type}:${l.target_id}` : '—'}</td>
                    <td><HoiBadge label={String(l.status || '').toUpperCase()} color={l.status === 'success' ? '#4ade80' : '#f87171'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </HoiCard>
    </div>
  );
}
