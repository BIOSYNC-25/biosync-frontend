import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { deviceStateMeta, formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiDoughnutChart,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLineChart,
  HoiLoadingState,
} from '../../components/hoi/HoiShared';

export default function HoiDeviceIntelligencePage() {
  const { academicApi, refreshNonce, deviceSyncNonce, attendanceSyncNonce } = useHoiAuth();
  const [devicesData, setDevicesData] = useState(null);
  const [impactData, setImpactData] = useState(null);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [selectedDev, setSelectedDev] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const lastSyncRef = React.useRef({ dev: deviceSyncNonce, att: attendanceSyncNonce });

  const loadData = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [dRes, iRes] = await Promise.all([
        academicApi.get('/api/hoi/v1/devices', { signal }),
        academicApi.get('/api/hoi/v1/devices/impact', { signal }),
      ]);
      if (signal?.aborted) return;
      setDevicesData(dRes);
      setImpactData(iRes);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastSyncRef.current.dev !== deviceSyncNonce || lastSyncRef.current.att !== attendanceSyncNonce;
    lastSyncRef.current = { dev: deviceSyncNonce, att: attendanceSyncNonce };
    loadData({ signal: controller.signal, silent: isAutoOnly && Boolean(devicesData) });
    return () => controller.abort();
  }, [loadData, refreshNonce, deviceSyncNonce, attendanceSyncNonce]);

  const inspectDevice = async (devId) => {
    try {
      const res = await academicApi.get(`/api/hoi/v1/devices/${encodeURIComponent(devId)}`);
      setSelectedDev(res);
    } catch (err) {
      setError(err);
    }
  };

  if (loading && !devicesData) return <HoiLoadingState label="Loading Biometric Device Intelligence..." />;

  const devices = devicesData?.devices || [];
  const counts = devices.reduce((acc, d) => {
    acc[d.connectivity_state] = (acc[d.connectivity_state] || 0) + 1;
    return acc;
  }, {});

  const filtered = devices.filter((d) => {
    if (stateFilter && d.connectivity_state !== stateFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return `${d.device_name} ${d.department} ${d.ip} ${(d.mapped_sheets || []).join(' ')}`.toLowerCase().includes(q);
    }
    return true;
  });

  const hist = devicesData?.availability_history || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadData()} />

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.65rem 0.9rem', background: '#111', border: '1px solid #262626', borderRadius: '4px', fontSize: '0.75rem', color: '#bbb' }}>
        <ShieldCheck size={16} style={{ color: '#4ade80', flexShrink: 0 }} />
        <span>
          Strict Hardware Protection Active: HOI Device Intelligence reads passive backend telemetry only (last SDK run: <strong>{formatIstTimestamp(devicesData?.last_sdk_run_ist)}</strong>). Viewing this screen never opens TCP/SDK device connections.
        </span>
      </div>

      <div className="hoi-kpi-grid">
        <HoiKpiCard label="Registered Academic Devices" value={devices.length} />
        <HoiKpiCard label="Online (Verified)" value={counts.online_recently_verified || 0} tone="success" />
        <HoiKpiCard label="Offline (Verified)" value={counts.offline_recently_verified || 0} tone={(counts.offline_recently_verified || 0) > 0 ? 'danger' : 'default'} />
        <HoiKpiCard label="Maintenance / Excluded" value={(counts.under_maintenance || 0) + (counts.administratively_excluded || 0) + (counts.disabled || 0)} tone="muted" />
        <HoiKpiCard label="Affected Students (Dedup)" value={impactData?.deduplicated_affected_students ?? 0} subtext={`${impactData?.affected_classes_count ?? 0} classes impacted`} tone={(impactData?.affected_classes_count || 0) > 0 ? 'warning' : 'success'} />
        <HoiKpiCard label="Pending Verification" value={impactData?.pending_verification_students ?? 0} subtext="Not converted to absent" tone="warning" />
      </div>

      <div className="hoi-grid-2">
        <HoiCard title="Device Classification Distribution">
          <HoiDoughnutChart
            labels={['Online', 'Offline', 'Maintenance', 'Disabled/Excluded', 'Stale/Unknown']}
            data={[
              counts.online_recently_verified || 0,
              counts.offline_recently_verified || 0,
              counts.under_maintenance || 0,
              (counts.disabled || 0) + (counts.administratively_excluded || 0),
              (counts.stale_telemetry || 0) + (counts.unknown || 0),
            ]}
            colors={['#4ade80', '#f87171', '#60a5fa', '#6b7280', '#fbbf24']}
          />
        </HoiCard>

        <HoiCard title="Observed Daily Availability History" subtitle="Passive snapshots collected without fabricating prior uptime">
          <HoiLineChart
            labels={hist.map((h) => h.date)}
            yMax={Math.max(devices.length, 5)}
            datasets={[
              { label: 'Online', data: hist.map((h) => h.online), borderColor: '#4ade80', fill: false },
              { label: 'Offline', data: hist.map((h) => h.offline), borderColor: '#f87171', fill: false },
            ]}
          />
        </HoiCard>
      </div>

      {/* Coverage Impact Analysis */}
      <HoiCard title="Device Coverage Impact Analysis" subtitle="Deduplicated class & student impact for partial, offline, stale, or unmapped device coverage">
        {!impactData?.affected_classes?.length ? (
          <HoiEmptyState title="Full Verified Coverage" message="All active classes have verified online device coverage." />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead>
                <tr><th>Class</th><th>Department</th><th>Students</th><th>Pending Ver.</th><th>Coverage</th><th>Alt. Device</th><th>Offline / Stale Devices</th></tr>
              </thead>
              <tbody>
                {impactData.affected_classes.map((c) => (
                  <tr key={c.sheet_name}>
                    <td><strong>{c.sheet_name}</strong></td>
                    <td>{c.department}</td>
                    <td>{c.total_students}</td>
                    <td>{c.pending_verification_students}</td>
                    <td><HoiBadge label={c.coverage_status} color={c.coverage_status === 'offline' ? '#f87171' : '#fbbf24'} /></td>
                    <td>{c.has_alternate_device_coverage ? 'Yes' : 'No'}</td>
                    <td>{(c.offline_or_stale_devices || []).join(', ') || 'Unmapped'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </HoiCard>

      {selectedDev && (
        <HoiCard
          title={`Device Telemetry Detail: ${selectedDev.device.device_name}`}
          right={<button type="button" className="hoi-btn-secondary" onClick={() => setSelectedDev(null)}>Close</button>}
        >
          <div style={{ fontSize: '0.78rem', color: '#ccc', display: 'flex', flexWrap: 'wrap', gap: '1.25rem' }}>
            <span>IP: <strong>{selectedDev.device.ip}:{selectedDev.device.port}</strong></span>
            <span>Mapped Sheets: <strong>{(selectedDev.device.mapped_sheets || []).join(', ') || 'None'}</strong></span>
            <span>ADMS Serial: <strong>{selectedDev.device.adms_serial || 'Unbound'}</strong></span>
            <span>Failure Class: <strong>{selectedDev.device.failure_classification || 'None'}</strong></span>
          </div>
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead><tr><th>Date</th><th>Captured (IST)</th><th>Connectivity</th><th>SDK Outcome</th></tr></thead>
              <tbody>
                {(selectedDev.reliability_history || []).map((h, i) => (
                  <tr key={i}>
                    <td>{h.snapshot_date}</td>
                    <td>{formatIstTimestamp(h.captured_at_ist)}</td>
                    <td>{h.connectivity_state}</td>
                    <td>{h.sdk_outcome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </HoiCard>
      )}

      <HoiCard
        title={`Academic Biometric Device Registry (${filtered.length})`}
        right={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <input className="hoi-input-sm" placeholder="Search device, IP, sheet..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="hoi-input-sm" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
              <option value="">All States</option>
              <option value="online_recently_verified">Online (Verified)</option>
              <option value="offline_recently_verified">Offline (Verified)</option>
              <option value="under_maintenance">Maintenance</option>
              <option value="administratively_excluded">Excluded</option>
              <option value="disabled">Disabled</option>
              <option value="stale_telemetry">Stale Telemetry</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
        }
      >
        <div className="hoi-table-wrap">
          <table className="hoi-table">
            <thead>
              <tr><th>Device</th><th>Dept</th><th>Mapped Sheets</th><th>Pop.</th><th>Connectivity</th><th>SDK</th><th>Last Retrieval</th><th>Failure</th></tr>
            </thead>
            <tbody>
              {filtered.map((d) => {
                const sm = deviceStateMeta(d.connectivity_state);
                const rawFail = d.failure_reason;
                const failText =
                  rawFail && typeof rawFail === 'object'
                    ? rawFail.reason || rawFail.failure_category || rawFail.status || JSON.stringify(rawFail)
                    : rawFail;
                const rawOutcome = d.sdk_outcome;
                const outcomeText =
                  rawOutcome && typeof rawOutcome === 'object'
                    ? rawOutcome.status || rawOutcome.reason || JSON.stringify(rawOutcome)
                    : rawOutcome;
                return (
                  <tr key={d.device_id} style={{ cursor: 'pointer' }} onClick={() => inspectDevice(d.device_id)}>
                    <td><strong style={{ color: '#60a5fa' }}>{d.device_name}</strong></td>
                    <td>{d.department}</td>
                    <td>{(d.mapped_sheets || []).join(', ') || '—'}</td>
                    <td>{d.mapped_student_population}</td>
                    <td><HoiBadge label={sm.label} color={sm.color} bg={sm.bg} border={sm.border} /></td>
                    <td>{outcomeText || '—'}</td>
                    <td>{formatIstTimestamp(d.last_successful_retrieval)}</td>
                    <td>{failText || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </HoiCard>
    </div>
  );
}
