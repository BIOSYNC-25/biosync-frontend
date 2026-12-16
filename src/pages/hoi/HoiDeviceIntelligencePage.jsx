import React, { useCallback, useEffect, useRef, useState } from 'react';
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

function normalizeTelemetryText(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'object') {
    return val.reason || val.failure_category || val.status || val.error || JSON.stringify(val);
  }
  return String(val);
}

export default function HoiDeviceIntelligencePage() {
  const {
    academicApi,
    hostelApi,
    hostelEnabled,
    refreshNonce,
    deviceSyncNonce,
    attendanceSyncNonce,
    hostelDeviceSyncNonce,
    hostelAttendanceSyncNonce,
  } = useHoiAuth();

  const [sourceMode, setSourceMode] = useState(hostelEnabled ? 'hostel' : 'academic'); // hostel | academic
  const [devicesData, setDevicesData] = useState(null);
  const [impactData, setImpactData] = useState(null);
  const [hostelDevicesData, setHostelDevicesData] = useState(null);
  const [hostelImpactData, setHostelImpactData] = useState(null);
  const [hostelAutoData, setHostelAutoData] = useState(null);

  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [selectedDev, setSelectedDev] = useState(null);
  const [loading, setLoading] = useState(true);
  const [acadError, setAcadError] = useState(null);
  const [hostelError, setHostelError] = useState(null);

  const lastSyncRef = useRef({
    dev: deviceSyncNonce,
    att: attendanceSyncNonce,
    hdev: hostelDeviceSyncNonce,
    hatt: hostelAttendanceSyncNonce,
  });

  const loadData = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setAcadError(null);
    setHostelError(null);

    const tasks = [
      Promise.all([
        academicApi.get('/api/hoi/v1/devices', { signal }),
        academicApi.get('/api/hoi/v1/devices/impact', { signal }),
      ])
        .then(([dRes, iRes]) => {
          if (signal?.aborted) return;
          setDevicesData(dRes);
          setImpactData(iRes);
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') setAcadError(err);
        }),
    ];

    if (hostelEnabled) {
      tasks.push(
        Promise.all([
          hostelApi.get('/api/hoi/v1/devices', { signal }),
          hostelApi.get('/api/hoi/v1/devices/impact', { signal }),
          hostelApi.get('/api/hoi/v1/automation/status', { signal }).catch(() => null),
        ])
          .then(([hdRes, hiRes, haRes]) => {
            if (signal?.aborted) return;
            setHostelDevicesData(hdRes);
            setHostelImpactData(hiRes);
            setHostelAutoData(haRes);
          })
          .catch((err) => {
            if (err?.name !== 'AbortError') setHostelError(err);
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
      lastSyncRef.current.dev !== deviceSyncNonce ||
      lastSyncRef.current.att !== attendanceSyncNonce ||
      lastSyncRef.current.hdev !== hostelDeviceSyncNonce ||
      lastSyncRef.current.hatt !== hostelAttendanceSyncNonce;
    lastSyncRef.current = {
      dev: deviceSyncNonce,
      att: attendanceSyncNonce,
      hdev: hostelDeviceSyncNonce,
      hatt: hostelAttendanceSyncNonce,
    };
    loadData({ signal: controller.signal, silent: isAutoOnly && Boolean(devicesData || hostelDevicesData) });
    return () => controller.abort();
  }, [loadData, refreshNonce, deviceSyncNonce, attendanceSyncNonce, hostelDeviceSyncNonce, hostelAttendanceSyncNonce]);

  const inspectDevice = async (devId, isHostelDev) => {
    try {
      const client = isHostelDev ? hostelApi : academicApi;
      const res = await client.get(`/api/hoi/v1/devices/${encodeURIComponent(devId)}`);
      setSelectedDev({ ...res, _source: isHostelDev ? 'hostel' : 'academic' });
    } catch (err) {
      if (isHostelDev) setHostelError(err);
      else setAcadError(err);
    }
  };

  if (loading && !devicesData && !hostelDevicesData) {
    return <HoiLoadingState label="Loading Biometric Device Intelligence..." />;
  }

  const isHostel = sourceMode === 'hostel' && hostelEnabled;
  const activeBundle = isHostel ? hostelDevicesData : devicesData;
  const activeImpact = isHostel ? hostelImpactData : impactData;
  const activeError = isHostel ? hostelError : acadError;
  const devices = activeBundle?.devices || [];

  const counts = devices.reduce((acc, d) => {
    acc[d.connectivity_state] = (acc[d.connectivity_state] || 0) + 1;
    return acc;
  }, {});

  const authorizedCount = devices.filter((d) => d.authorized !== false).length;
  const unauthorizedCount = devices.filter((d) => d.authorized === false).length;
  const enabledCount = devices.filter((d) => d.enabled !== false).length;
  const disabledCount = devices.filter((d) => d.enabled === false).length;

  const filtered = devices.filter((d) => {
    if (stateFilter && d.connectivity_state !== stateFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return `${d.device_name} ${d.hostel_group || ''} ${d.department || ''} ${d.ip || ''} ${(d.mapped_sheets || []).join(' ')}`.toLowerCase().includes(q);
    }
    return true;
  });

  const hist = activeBundle?.availability_history || [];
  const impactRows = (isHostel ? activeImpact?.affected_worksheets : activeImpact?.affected_classes) || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
        <div className="hoi-tabs">
          {hostelEnabled && (
            <button
              type="button"
              className={`hoi-tab ${isHostel ? 'active' : ''}`}
              onClick={() => { setSourceMode('hostel'); setSelectedDev(null); }}
            >
              Hostel Devices ({hostelDevicesData?.devices?.length ?? '—'})
            </button>
          )}
          <button
            type="button"
            className={`hoi-tab ${!isHostel ? 'active' : ''}`}
            onClick={() => { setSourceMode('academic'); setSelectedDev(null); }}
          >
            Academic Devices ({devicesData?.devices?.length ?? '—'})
          </button>
        </div>

        {isHostel && hostelAutoData && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.73rem', color: '#bbb' }}>
            <span>Automation Operational State: <strong style={{ color: '#fff' }}>{hostelAutoData.current_state}</strong></span>
            <span>· Last Automation Run: <strong style={{ color: '#fff' }}>{formatIstTimestamp(hostelAutoData.last_run_at)}</strong></span>
            <span>· Recovery Pending: <strong style={{ color: hostelAutoData.pending_recovery_count > 0 ? '#fbbf24' : '#4ade80' }}>{hostelAutoData.pending_recovery_count ?? 0}</strong></span>
          </div>
        )}
      </div>

      <HoiErrorBanner error={activeError} onRetry={() => loadData()} />

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.65rem 0.9rem', background: '#111', border: '1px solid #262626', borderRadius: '4px', fontSize: '0.75rem', color: '#bbb' }}>
        <ShieldCheck size={16} style={{ color: '#4ade80', flexShrink: 0 }} />
        <span>
          Strict Hardware Protection Active: {isHostel ? 'Hostel' : 'Academic'} Device Intelligence reads passive backend telemetry only (last SDK run: <strong>{formatIstTimestamp(activeBundle?.last_sdk_run_ist)}</strong>). Viewing this screen never opens TCP/SDK connections or enables unauthorized devices.
        </span>
      </div>

      <div className="hoi-kpi-grid">
        <HoiKpiCard
          label={isHostel ? 'Registered Hostel Devices' : 'Registered Academic Devices'}
          value={devices.length}
          subtext={isHostel ? `Auth: ${authorizedCount} · Unauth: ${unauthorizedCount} · Enabled: ${enabledCount}/${devices.length}` : undefined}
        />
        <HoiKpiCard label="Online (Verified)" value={counts.online_recently_verified || 0} tone="success" />
        <HoiKpiCard label="Offline (Verified)" value={counts.offline_recently_verified || 0} tone={(counts.offline_recently_verified || 0) > 0 ? 'danger' : 'default'} />
        <HoiKpiCard
          label={isHostel ? 'Excluded / Unauth / Disabled' : 'Maintenance / Excluded'}
          value={
            isHostel
              ? (counts.administratively_excluded || 0) + (counts.under_maintenance || 0) + unauthorizedCount
              : (counts.under_maintenance || 0) + (counts.administratively_excluded || 0) + disabledCount
          }
          subtext={`Disabled: ${disabledCount} · Stale/Unknown: ${(counts.stale_telemetry || 0) + (counts.unknown || 0)}`}
          tone="muted"
        />
        <HoiKpiCard
          label={isHostel ? 'Affected Residents (Dedup)' : 'Affected Students (Dedup)'}
          value={(isHostel ? activeImpact?.deduplicated_affected_residents : activeImpact?.deduplicated_affected_students) ?? 0}
          subtext={isHostel ? `${activeImpact?.affected_worksheets_count ?? 0} worksheets impacted` : `${activeImpact?.affected_classes_count ?? 0} classes impacted`}
          tone={(impactRows.length || 0) > 0 ? 'warning' : 'success'}
        />
        <HoiKpiCard
          label="Pending Verification"
          value={(isHostel ? activeImpact?.pending_verification_residents : activeImpact?.pending_verification_students) ?? 0}
          subtext="Not classified as confirmed absent"
          tone="warning"
        />
      </div>

      <div className="hoi-grid-2">
        <HoiCard title={`${isHostel ? 'Hostel' : 'Academic'} Connectivity Distribution`} subtitle="Authorization and connectivity tracked independently">
          <HoiDoughnutChart
            labels={['Online', 'Offline', 'Excluded/Maint.', 'Disabled/Unauth', 'Stale/Unknown']}
            data={[
              counts.online_recently_verified || 0,
              counts.offline_recently_verified || 0,
              (counts.under_maintenance || 0) + (counts.administratively_excluded || 0),
              (counts.disabled || 0) + (counts.unauthorized || 0),
              (counts.stale_telemetry || 0) + (counts.unknown || 0),
            ]}
            colors={['#4ade80', '#f87171', '#60a5fa', '#6b7280', '#fbbf24']}
          />
        </HoiCard>

        <HoiCard title="Historical Device Availability Trend" subtitle="Passive daily snapshots from backend telemetry">
          <HoiLineChart
            labels={hist.map((h) => h.date)}
            datasets={[
              { label: 'Online', data: hist.map((h) => h.online), borderColor: '#4ade80', tension: 0.2 },
              { label: 'Offline', data: hist.map((h) => h.offline), borderColor: '#f87171', tension: 0.2 },
            ]}
          />
        </HoiCard>
      </div>

      <HoiCard
        title={isHostel ? `Offline / Pending Hostel Coverage (${impactRows.length} worksheets)` : `Offline / Stale Coverage Impact (${impactRows.length} classes)`}
        subtitle="Alternative device coverage & pending verification population"
      >
        {!impactRows.length ? (
          <HoiEmptyState title="Zero Coverage Impact" message="All active mapped worksheets/classes have verified online device coverage." />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead>
                <tr>
                  <th>{isHostel ? 'Worksheet' : 'Class Sheet'}</th>
                  <th>{isHostel ? 'Group / Dept' : 'Department'}</th>
                  <th>{isHostel ? 'Residents' : 'Students'}</th>
                  <th>Pending Ver.</th>
                  <th>Coverage</th>
                  <th>Alt. Device</th>
                  <th>Offline / Unretrieved Devices</th>
                </tr>
              </thead>
              <tbody>
                {impactRows.map((c) => {
                  const key = isHostel ? c.worksheet_name : c.sheet_name;
                  const offlineDevs = (isHostel ? c.offline_or_stale_devices : c.offline_or_stale_devices) || [];
                  return (
                    <tr key={key}>
                      <td><strong>{key}</strong></td>
                      <td>{isHostel ? `${c.hostel_group} · ${c.department}` : c.department}</td>
                      <td>{isHostel ? c.total_residents : c.total_students}</td>
                      <td>{isHostel ? c.pending_verification_residents : c.pending_verification_students}</td>
                      <td><HoiBadge label={c.coverage_status} color={c.coverage_status === 'offline' ? '#f87171' : '#fbbf24'} /></td>
                      <td>{c.has_alternate_device_coverage ? 'Yes' : 'No'}</td>
                      <td>{offlineDevs.join(', ') || 'Unmapped'}</td>
                    </tr>
                  );
                })}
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
          <div style={{ fontSize: '0.78rem', color: '#ccc', display: 'flex', flexWrap: 'wrap', gap: '1.1rem' }}>
            <span>IP: <strong>{selectedDev.device.ip}:{selectedDev.device.port}</strong></span>
            <span>Authorized: <strong>{selectedDev.device.authorized !== false ? 'Yes' : 'No (Unauthorized)'}</strong></span>
            <span>Enabled: <strong>{selectedDev.device.enabled !== false ? 'Yes' : 'No'}</strong></span>
            <span>Mapped Sheets: <strong>{(selectedDev.device.mapped_sheets || []).join(', ') || 'None'}</strong></span>
            {selectedDev.device.offline_duration_human && (
              <span>Verified Offline Duration: <strong style={{ color: '#f87171' }}>{selectedDev.device.offline_duration_human}</strong></span>
            )}
            <span>Recovery Status: <strong>{selectedDev.device.recovery_status || 'None'}</strong></span>
            <span>Failure Reason: <strong>{normalizeTelemetryText(selectedDev.device.failure_reason) || 'None'}</strong></span>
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
        title={`${isHostel ? 'Hostel' : 'Academic'} Biometric Device Registry (${filtered.length})`}
        right={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <input className="hoi-input-sm" placeholder="Search device, group, sheet..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="hoi-input-sm" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
              <option value="">All States</option>
              <option value="online_recently_verified">Online (Verified)</option>
              <option value="offline_recently_verified">Offline (Verified)</option>
              <option value="administratively_excluded">Excluded</option>
              <option value="under_maintenance">Maintenance</option>
              <option value="unauthorized">Unauthorized</option>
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
              <tr>
                <th>Device</th>
                <th>{isHostel ? 'Hostel Group' : 'Dept'}</th>
                <th>Auth / Enabled</th>
                <th>Mapped Sheets</th>
                <th>Pop.</th>
                <th>Connectivity</th>
                <th>SDK Outcome</th>
                <th>Last Success / Fail</th>
                <th>Failure / Offline Duration</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => {
                const sm = deviceStateMeta(d.connectivity_state);
                const failText = normalizeTelemetryText(d.failure_reason);
                const outcomeText = normalizeTelemetryText(d.sdk_outcome);
                const pop = isHostel ? d.mapped_resident_population : d.mapped_student_population;
                return (
                  <tr key={d.device_id} style={{ cursor: 'pointer' }} onClick={() => inspectDevice(d.device_id, isHostel)}>
                    <td><strong style={{ color: '#60a5fa' }}>{d.device_name}</strong></td>
                    <td>{isHostel ? (d.hostel_group || '—') : d.department}</td>
                    <td>{d.authorized !== false ? 'Auth' : 'Unauth'} / {d.enabled !== false ? 'En' : 'Dis'}</td>
                    <td>{(d.mapped_sheets || []).join(', ') || '—'}</td>
                    <td>{pop ?? 0}</td>
                    <td><HoiBadge label={sm.label} color={sm.color} bg={sm.bg} border={sm.border} /></td>
                    <td>{outcomeText || '—'}</td>
                    <td>
                      <div style={{ fontSize: '0.7rem' }}>
                        <div>OK: {formatIstTimestamp(d.last_successful_retrieval)}</div>
                        {d.last_failed_retrieval && <div style={{ color: '#f87171' }}>Fail: {formatIstTimestamp(d.last_failed_retrieval)}</div>}
                      </div>
                    </td>
                    <td>
                      {failText || '—'}
                      {d.offline_duration_human ? ` (${d.offline_duration_human})` : ''}
                    </td>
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
