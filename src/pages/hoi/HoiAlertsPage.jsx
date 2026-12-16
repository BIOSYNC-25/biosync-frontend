import React, { useCallback, useEffect, useState } from 'react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLoadingState,
  HoiPagination,
  HoiSeverityBadge,
} from '../../components/hoi/HoiShared';

export default function HoiAlertsPage() {
  const { academicApi, refreshNonce } = useHoiAuth();
  const [stateFilter, setStateFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [noteById, setNoteById] = useState({});

  const loadAlerts = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), page_size: '25' });
      if (stateFilter) qs.set('state', stateFilter);
      if (severityFilter) qs.set('severity', severityFilter);
      const res = await academicApi.get(`/api/hoi/v1/alerts?${qs.toString()}`, { signal });
      setData(res);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, page, stateFilter, severityFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadAlerts({ signal: controller.signal });
    return () => controller.abort();
  }, [loadAlerts, refreshNonce]);

  const transitionAlert = async (alertId, nextState) => {
    try {
      await academicApi.post(`/api/hoi/v1/alerts/${encodeURIComponent(alertId)}/state`, {
        state: nextState,
        note: noteById[alertId] || undefined,
      });
      await loadAlerts();
    } catch (err) {
      setError(err);
    }
  };

  const sc = data?.state_counts || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadAlerts()} />

      <div className="hoi-kpi-grid">
        <HoiKpiCard label="New / Reopened" value={(sc.new || 0) + (sc.reopened || 0)} tone="danger" />
        <HoiKpiCard label="Acknowledged" value={sc.acknowledged || 0} tone="warning" />
        <HoiKpiCard label="Under Review" value={sc.under_review || 0} tone="info" />
        <HoiKpiCard label="Resolved" value={sc.resolved || 0} tone="success" />
      </div>

      <HoiCard
        title="Alerts & Exception Centre"
        subtitle="Deduplicated alerts across Academic attendance, devices, and telemetry (acknowledgement does not alter underlying attendance records)"
        right={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <select className="hoi-input-sm" value={stateFilter} onChange={(e) => { setStateFilter(e.target.value); setPage(1); }}>
              <option value="">All States</option>
              <option value="new">New</option>
              <option value="reopened">Reopened</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="under_review">Under Review</option>
              <option value="resolved">Resolved</option>
            </select>
            <select className="hoi-input-sm" value={severityFilter} onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }}>
              <option value="">All Severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>
          </div>
        }
      >
        {loading && !data ? <HoiLoadingState /> : !data?.alerts?.length ? (
          <HoiEmptyState title="No Alerts Found" message="No exceptions match the selected filter." />
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {data.alerts.map((a) => (
                <div key={a.alert_id} style={{ padding: '0.85rem', background: '#101010', border: '1px solid #262626', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <HoiSeverityBadge severity={a.severity} />
                      <HoiBadge label={a.state.toUpperCase()} />
                      <HoiBadge label={a.source_system.toUpperCase()} />
                      <strong style={{ fontSize: '0.84rem', color: '#fff' }}>{a.title}</strong>
                    </div>
                    <span style={{ fontSize: '0.7rem', color: '#777' }}>
                      First: {formatIstTimestamp(a.first_detected_ist)} · Last: {formatIstTimestamp(a.last_observed_ist)}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#9a9a9a' }}>
                    Entity: <strong style={{ color: '#ddd' }}>{a.entity_type}: {a.entity_label}</strong> · Evidence: <code>{JSON.stringify(a.evidence)}</code>
                  </div>
                  {a.acknowledged_by && (
                    <div style={{ fontSize: '0.72rem', color: '#fbbf24' }}>
                      Acknowledged by {a.acknowledged_by} ({formatIstTimestamp(a.acknowledged_at_ist)}) {a.management_note ? `— "${a.management_note}"` : ''}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      className="hoi-input-sm"
                      placeholder="Add management note..."
                      value={noteById[a.alert_id] || ''}
                      onChange={(e) => setNoteById((p) => ({ ...p, [a.alert_id]: e.target.value }))}
                      style={{ flex: '1 1 200px' }}
                    />
                    {a.state !== 'acknowledged' && (
                      <button type="button" className="hoi-btn-secondary" onClick={() => transitionAlert(a.alert_id, 'acknowledged')}>Acknowledge</button>
                    )}
                    {a.state !== 'under_review' && (
                      <button type="button" className="hoi-btn-secondary" onClick={() => transitionAlert(a.alert_id, 'under_review')}>Under Review</button>
                    )}
                    {a.state !== 'resolved' ? (
                      <button type="button" className="hoi-btn-secondary" onClick={() => transitionAlert(a.alert_id, 'resolved')}>Resolve</button>
                    ) : (
                      <button type="button" className="hoi-btn-secondary" onClick={() => transitionAlert(a.alert_id, 'reopened')}>Reopen</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <HoiPagination pagination={data.pagination} onPageChange={setPage} />
          </>
        )}
      </HoiCard>
    </div>
  );
}
