import React, { useCallback, useEffect, useState } from 'react';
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
  const { academicApi, refreshNonce } = useHoiAuth();
  const [health, setHealth] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadHealth = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, aRes] = await Promise.all([
        academicApi.get('/api/hoi/v1/system/health', { signal }),
        academicApi.get('/api/hoi/v1/audit-logs?page=1&page_size=25', { signal }),
      ]);
      setHealth(hRes);
      setAuditLogs(aRes?.logs || []);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi]);

  useEffect(() => {
    const controller = new AbortController();
    loadHealth({ signal: controller.signal });
    return () => controller.abort();
  }, [loadHealth, refreshNonce]);

  if (loading && !health) return <HoiLoadingState label="Checking Academic & Hostel System Health..." />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadHealth()} />

      <div className="hoi-grid-2">
        <HoiCard title="Academic Backend Health (Port 8000)" right={<HoiBadge label={(health?.status || 'unknown').toUpperCase()} color={health?.status === 'healthy' ? '#4ade80' : '#fbbf24'} />}>
          <div className="hoi-kpi-grid">
            <HoiKpiCard label="HOI SQLite Integrity" value={health?.database_health?.hoi_sqlite_integrity || '—'} tone={health?.database_health?.hoi_sqlite_integrity === 'ok' ? 'success' : 'warning'} />
            <HoiKpiCard label="Archive Days Indexed" value={health?.database_health?.archive_days_indexed ?? 0} />
            <HoiKpiCard label="Master Workbook" value={health?.excel_synchronization?.master_workbook_present ? 'Present' : 'Missing'} subtext={formatIstTimestamp(health?.excel_synchronization?.master_last_modified_ist)} tone={health?.excel_synchronization?.master_workbook_present ? 'success' : 'danger'} />
            <HoiKpiCard label="Automation State" value={health?.automation?.state || 'UNKNOWN'} subtext={`Health: ${health?.automation?.health_state || 'UNKNOWN'}`} />
            <HoiKpiCard label="Last SDK Run" value={formatIstTimestamp(health?.sdk_processing?.last_run)} />
            <HoiKpiCard label="Last Verified Backup" value={formatIstTimestamp(health?.last_verified_backup_timestamp)} />
          </div>
          <div style={{ fontSize: '0.75rem', color: '#888' }}>
            Transport: <strong>{health?.realtime_transport}</strong> · Recovery Queue Ready: <strong>{health?.recovery_operations?.queue_ready ?? 0}</strong> · Daily Master Work Date: <strong>{health?.excel_synchronization?.daily_master?.current_work_date || '—'}</strong>
          </div>
        </HoiCard>

        <HoiCard title="Hostel Backend Health (Port 8001)" right={<HoiConfidenceBadge status="HOSTEL_PENDING" />}>
          <div style={{ padding: '1rem', background: '#101010', border: '1px dashed #2e2e2e', borderRadius: '4px', fontSize: '0.79rem', color: '#aaa', lineHeight: 1.55 }}>
            Hostel HOI system health telemetry (`GET /api/hoi/v1/system/health` on port 8001 + scoped SSE connectivity) will connect here during Stage 3 under the authorized BIOSY account. Academic monitoring remains 100% independent.
          </div>
        </HoiCard>
      </div>

      <HoiCard title="Recent HOI Security & Access Audit Logs" subtitle="Sensitive credentials and raw tokens are never logged">
        {!auditLogs.length ? (
          <HoiEmptyState title="No Audit Entries" />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead><tr><th>Timestamp (IST)</th><th>Actor</th><th>Designation</th><th>Action</th><th>Target</th><th>Status</th></tr></thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td>{formatIstTimestamp(l.timestamp_ist)}</td>
                    <td><strong>{l.actor_username}</strong></td>
                    <td>{l.actor_designation || '—'}</td>
                    <td><code>{l.action}</code></td>
                    <td>{l.target_type ? `${l.target_type}:${l.target_id}` : '—'}</td>
                    <td><HoiBadge label={l.status.toUpperCase()} color={l.status === 'success' ? '#4ade80' : '#f87171'} /></td>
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
