import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RefreshCw, Save, StopCircle } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import { useHostelRealtime } from '../../utils/HostelRealtimeContext';
import { useAdaptivePolling } from '../../utils/useAdaptivePolling';
import {
  HostelAlert,
  HostelBadge,
  HostelEmpty,
  HostelLoading,
  HostelPageHeader,
  HostelSafetyBanner,
} from '../../components/HostelShared';

export default function HostelSyncPage() {
  const { hostelApi } = useHostelAuth();
  const realtime = useHostelRealtime();
  const [trackedJobId, setTrackedJobId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const [config, setConfig] = useState(null);
  const [devices, setDevices] = useState([]);
  const [syncStatus, setSyncStatus] = useState(null);
  const [history, setHistory] = useState({ items: [], total: 0 });
  const [failedDevices, setFailedDevices] = useState({ items: [], latest_job_id: null });

  const loadSyncState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, devList, st, hist, failed] = await Promise.all([
        hostelApi.get('/api/dashboard/config'),
        hostelApi.get('/api/devices'),
        hostelApi.get('/api/sync/status?compact=true'),
        hostelApi.get('/api/sync/history?limit=15&offset=0&compact=true'),
        hostelApi.get('/api/sync/failed-devices'),
      ]);
      setConfig(cfg);
      setDevices(devList.items || []);
      setSyncStatus(st);
      setHistory(hist);
      setFailedDevices(failed);
      if (st?.active_job && ['QUEUED', 'RUNNING', 'CANCELLATION_REQUESTED'].includes(st.active_job.status)) {
        setTrackedJobId(st.active_job.id);
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi]);

  const fetchTrackedSyncJob = useCallback(
    async ({ signal } = {}) => {
      if (!trackedJobId) return null;
      const job = await hostelApi.get(`/api/sync/status/${encodeURIComponent(trackedJobId)}`, { signal });
      if (!job) return job;
      setSyncStatus((prev) => ({
        ...(prev || {}),
        active_job: job,
        latest_job: job,
        is_running: job.status === 'RUNNING' || job.status === 'QUEUED',
      }));
      if (!['QUEUED', 'RUNNING', 'CANCELLATION_REQUESTED'].includes(job.status)) {
        setTrackedJobId(null);
        loadSyncState();
      }
      return job;
    },
    [hostelApi, trackedJobId, loadSyncState]
  );

  useAdaptivePolling({
    fetcher: fetchTrackedSyncJob,
    getIntervalMs: () => (realtime?.connectionMode === 'SSE_LIVE' ? 15000 : 3500),
    enabled: Boolean(trackedJobId),
    runImmediately: false,
    pauseWhenHidden: true,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
  });

  useEffect(() => {
    if (!trackedJobId || !realtime?.subscribe) return undefined;
    return realtime.subscribe(['SDK_JOB_UPDATED'], ({ payload }) => {
      if (!payload?.job_id || payload.job_id === trackedJobId) {
        fetchTrackedSyncJob();
      }
    });
  }, [trackedJobId, realtime, fetchTrackedSyncJob]);

  useEffect(() => {
    loadSyncState();
  }, [loadSyncState]);

  const pollJob = useCallback((jobId) => {
    setTrackedJobId(jobId);
  }, []);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setError(null);
    setNotice('');
    try {
      const updated = await hostelApi.put('/api/dashboard/config', {
        expected_revision: config.revision,
        selection_mode: config.selection_mode,
        selected_device_ids: config.selected_device_ids,
        fetch_mode: config.fetch_mode,
        target_date: config.fetch_mode === 'HISTORICAL_DATE' ? config.target_date : null,
        connection_timeout_seconds: Number(config.connection_timeout_seconds),
        worker_concurrency: Number(config.worker_concurrency),
        auto_purge_logs: false,
      });
      setConfig(updated);
      setNotice(`Saved sync configuration at revision ${updated.revision}.`);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleRunSync = async () => {
    setRunning(true);
    setError(null);
    setNotice('');
    try {
      const job = await hostelApi.post('/api/sync/run', {
        fetch_mode: config?.fetch_mode || 'CURRENT_DATE',
        target_date: config?.fetch_mode === 'HISTORICAL_DATE' ? config?.target_date : null,
        selection_mode: config?.selection_mode || 'ALL_ENABLED',
        selected_device_ids: config?.selected_device_ids || [],
        connection_timeout_seconds: Number(config?.connection_timeout_seconds || 10),
        worker_concurrency: Number(config?.worker_concurrency || 4),
      });
      setNotice(`Queued SDK sync job ${job.id}.`);
      pollJob(job.id);
    } catch (err) {
      setError(err);
    } finally {
      setRunning(false);
    }
  };

  const handleCancelJob = async (jobId) => {
    setError(null);
    try {
      const res = await hostelApi.post(`/api/sync/cancel/${encodeURIComponent(jobId)}`);
      setNotice(`Cancellation requested for job ${res.id} (${res.status}).`);
      loadSyncState();
    } catch (err) {
      setError(err);
    }
  };

  const handleRetryJob = async (jobId) => {
    setError(null);
    try {
      const res = await hostelApi.post(`/api/sync/retry/${encodeURIComponent(jobId)}`, { reconcile_config_drift: false });
      setNotice(`Started retry job ${res.id}.`);
      pollJob(res.id);
    } catch (err) {
      setError(err);
    }
  };

  const toggleSelectedDevice = (devId) => {
    setConfig((prev) => {
      const cur = new Set(prev.selected_device_ids || []);
      if (cur.has(devId)) cur.delete(devId);
      else cur.add(devId);
      return { ...prev, selected_device_ids: Array.from(cur) };
    });
  };

  const livePermitted = Boolean(syncStatus?.live_processing_enabled);

  return (
    <div>
      <HostelPageHeader
        title="SDK Attendance Sync Control"
        subtitle="Configure read-only ZKTeco Option A attendance-buffer retrieval parameters, monitor sync jobs, and inspect device execution outcomes."
        actions={
          <button type="button" className="btn-solid" onClick={loadSyncState} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      {!livePermitted && (
        <HostelSafetyBanner
          flags={['LIVE_PROCESSING_ENABLED=false', 'HARDWARE_EXECUTION_AUTHORIZED=false']}
          title="Live Hardware Sync Execution Disabled in Backend Configuration"
        />
      )}

      {loading && !config ? (
        <HostelLoading />
      ) : config ? (
        <>
          <div className="hostel-two-col">
            <form className="ud-card" style={{ padding: '1.25rem' }} onSubmit={handleSaveConfig}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h3 style={{ margin: 0, fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Retrieval Configuration
                </h3>
                <HostelBadge tone="info">Revision {config.revision}</HostelBadge>
              </div>

              <div className="responsive-form-grid">
                <div>
                  <label className="input-label" htmlFor="fetch-mode">Fetch Mode</label>
                  <select
                    id="fetch-mode"
                    className="input-tech"
                    value={config.fetch_mode}
                    onChange={(e) => setConfig({ ...config, fetch_mode: e.target.value })}
                  >
                    <option value="CURRENT_DATE">CURRENT_DATE</option>
                    <option value="HISTORICAL_DATE">HISTORICAL_DATE</option>
                  </select>
                </div>

                <div>
                  <label className="input-label" htmlFor="selection-mode">Selection Mode</label>
                  <select
                    id="selection-mode"
                    className="input-tech"
                    value={config.selection_mode}
                    onChange={(e) => setConfig({ ...config, selection_mode: e.target.value })}
                  >
                    <option value="ALL_ENABLED">ALL_ENABLED</option>
                    <option value="SELECTED_DEVICES">SELECTED_DEVICES</option>
                  </select>
                </div>

                {config.fetch_mode === 'HISTORICAL_DATE' && (
                  <div>
                    <label className="input-label" htmlFor="sync-target-date">Target Date</label>
                    <input
                      id="sync-target-date"
                      type="date"
                      className="input-tech"
                      value={config.target_date || ''}
                      onChange={(e) => setConfig({ ...config, target_date: e.target.value })}
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="input-label" htmlFor="sdk-timeout">Socket Timeout (s)</label>
                  <input
                    id="sdk-timeout"
                    type="number"
                    min={1}
                    max={60}
                    className="input-tech"
                    value={config.connection_timeout_seconds}
                    onChange={(e) => setConfig({ ...config, connection_timeout_seconds: e.target.value })}
                  />
                </div>

                <div>
                  <label className="input-label" htmlFor="sdk-workers">Worker Concurrency</label>
                  <input
                    id="sdk-workers"
                    type="number"
                    min={1}
                    max={16}
                    className="input-tech"
                    value={config.worker_concurrency}
                    onChange={(e) => setConfig({ ...config, worker_concurrency: e.target.value })}
                  />
                </div>
              </div>

              {config.selection_mode === 'SELECTED_DEVICES' && (
                <div style={{ marginTop: '1rem' }}>
                  <div className="input-label">Selected Devices</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', maxHeight: '140px', overflowY: 'auto', padding: '0.5rem', background: '#141414', border: '1px solid #2b2b2b', borderRadius: '4px' }}>
                    {devices.map((d) => {
                      const checked = (config.selected_device_ids || []).includes(d.id);
                      return (
                        <label
                          key={d.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.3rem 0.55rem',
                            background: checked ? '#262626' : '#181818',
                            border: `1px solid ${checked ? '#666' : '#2c2c2c'}`,
                            borderRadius: '3px',
                            fontSize: '0.76rem',
                            cursor: 'pointer',
                          }}
                        >
                          <input type="checkbox" checked={checked} onChange={() => toggleSelectedDevice(d.id)} />
                          <span>{d.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button type="submit" className="btn-solid" disabled={saving}>
                  <Save size={15} />
                  <span>{saving ? 'Saving...' : 'Save Config'}</span>
                </button>
                <button
                  type="button"
                  className="btn-solid"
                  onClick={handleRunSync}
                  disabled={running}
                  title={!livePermitted ? 'Backend will enforce LIVE_PROCESSING_ENABLED=false gate' : 'Execute SDK sync job'}
                  style={{
                    background: livePermitted ? '#fff' : '#272217',
                    color: livePermitted ? '#000' : '#fbbf24',
                    borderColor: livePermitted ? '#fff' : '#4d3b14',
                  }}
                >
                  <Play size={15} />
                  <span>{running ? 'Starting...' : livePermitted ? 'Run SDK Sync' : 'Run SDK Sync (Gate Restricted)'}</span>
                </button>
              </div>
            </form>

            <div className="ud-card" style={{ padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Execution Telemetry & Failed Devices
              </h3>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                <HostelBadge tone={syncStatus?.is_running ? 'warning' : 'neutral'}>
                  {syncStatus?.is_running ? 'JOB RUNNING' : 'IDLE'}
                </HostelBadge>
                <HostelBadge tone={livePermitted ? 'success' : 'error'}>
                  Live Processing: {livePermitted ? 'ENABLED' : 'DISABLED'}
                </HostelBadge>
              </div>

              {syncStatus?.active_job ? (
                <div style={{ padding: '0.85rem', background: '#161616', border: '1px solid #2e2e2e', borderRadius: '4px', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>Active Job: <code>{syncStatus.active_job.id}</code></strong>
                    <button type="button" className="btn-solid" style={{ padding: '0.35rem 0.7rem', fontSize: '0.72rem' }} onClick={() => handleCancelJob(syncStatus.active_job.id)}>
                      <StopCircle size={13} /> Cancel
                    </button>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#bdbdbd', marginTop: '0.4rem' }}>
                    Completed {syncStatus.active_job.completed_devices} / {syncStatus.active_job.total_devices} devices • Date: {syncStatus.active_job.attendance_date}
                  </div>
                </div>
              ) : (
                <HostelEmpty
                  title="No active SDK retrieval job"
                  detail={syncStatus?.latest_job ? `Latest job ${syncStatus.latest_job.id} ended ${syncStatus.latest_job.status}` : 'No operational SDK sync jobs executed yet.'}
                />
              )}

              {failedDevices.items?.length > 0 && (
                <div style={{ marginTop: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span className="input-label" style={{ margin: 0 }}>Latest Failed Devices ({failedDevices.items.length})</span>
                    {failedDevices.latest_job_id && (
                      <button type="button" className="btn-solid" style={{ padding: '0.3rem 0.65rem', fontSize: '0.72rem' }} onClick={() => handleRetryJob(failedDevices.latest_job_id)}>
                        Retry Failed
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="ud-card" style={{ padding: '1.25rem' }}>
            <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              SDK Sync Execution History ({history.total})
            </h3>
            {history.items?.length === 0 ? (
              <HostelEmpty
                title="No operational sync jobs recorded"
                detail="All hardware pilot retrievals ran safely against isolated clone databases leaving operational job history clean."
              />
            ) : (
              <div className="table-responsive-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Devices</th>
                      <th>Matched / Unmatched</th>
                      <th>Duration</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.items.map((j) => (
                      <tr key={j.id}>
                        <td><code>{j.id}</code></td>
                        <td>{j.attendance_date}</td>
                        <td><HostelBadge tone={j.status === 'COMPLETED' ? 'success' : 'warning'}>{j.status}</HostelBadge></td>
                        <td>{j.completed_devices}/{j.total_devices}</td>
                        <td>{j.matched_resident_count} / {j.unmatched_record_count}</td>
                        <td>{j.duration_ms ? `${j.duration_ms} ms` : '—'}</td>
                        <td>
                          {['QUEUED', 'RUNNING'].includes(j.status) ? (
                            <button type="button" className="btn-solid" style={{ padding: '0.3rem 0.6rem', fontSize: '0.72rem' }} onClick={() => handleCancelJob(j.id)}>Cancel</button>
                          ) : j.offline_count + j.timeout_count + j.sdk_error_count > 0 ? (
                            <button type="button" className="btn-solid" style={{ padding: '0.3rem 0.6rem', fontSize: '0.72rem' }} onClick={() => handleRetryJob(j.id)}>Retry</button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
