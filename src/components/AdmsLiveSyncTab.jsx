import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '../utils/api';
import { useAdaptivePolling } from '../utils/useAdaptivePolling';
import {
  Radio,
  Power,
  Activity,
  Server,
  AlertTriangle,
  Clock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Eye,
  Zap,
  MessageSquare,
  Play,
  Square,
  Search,
  KeyRound,
  X
} from 'lucide-react';

const STATUS_BADGE_COLORS = {
  'CONNECTED RECENTLY': { bg: '#112a1a', border: '#2f855a', text: '#68d391' },
  'NOT YET CONNECTED': { bg: '#1a2736', border: '#3182ce', text: '#63b3ed' },
  'AWAITING ADMS CONFIGURATION': { bg: '#2d2310', border: '#b7791f', text: '#f6e05e' },
  'NO RECENT COMMUNICATION': { bg: '#2b1b12', border: '#c05621', text: '#fbd38d' },
  'DISABLED': { bg: '#1a1a1a', border: '#444', text: '#888' },
};

const formatUtc = (ts) => {
  if (!ts) return 'Never';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return ts;
  }
};

export default function AdmsLiveSyncTab({ showNotification }) {
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [receiverBusy, setReceiverBusy] = useState(false);

  // Device table search & filters
  const [deviceSearch, setDeviceSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [connStatusFilter, setConnStatusFilter] = useState('');
  const [uploadFilter, setUploadFilter] = useState('');

  // Safe serial verification modal & pending enrollment bindings
  const [verifyModal, setVerifyModal] = useState({ open: false, device: null, serial: '', pinIp: false });
  const [enrollmentTargets, setEnrollmentTargets] = useState({});
  const [enrolling, setEnrolling] = useState(false);

  const [subView, setSubView] = useState('events'); // events | exceptions | errors | backlog | whatsapp
  const [events, setEvents] = useState([]);
  const [exceptions, setExceptions] = useState([]);
  const [errorsData, setErrorsData] = useState({ receipt_errors: [], excel_errors: [] });
  const [backlogData, setBacklogData] = useState({ pending_processing: [], pending_excel: [] });
  const [eventDeviceFilter, setEventDeviceFilter] = useState('');

  // WhatsApp isolated test read
  const [waTestClass, setWaTestClass] = useState('');
  const [waTestResult, setWaTestResult] = useState(null);
  const [waTesting, setWaTesting] = useState(false);

  const statusDataRef = useRef(null);
  const lastSubViewKeyRef = useRef('');

  const loadAll = useCallback(async (silent = false, { signal, forceSubView = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const statusMeta = await api.getWithMeta('/data-management/adms/status', { signal });
      const st = statusMeta?.data;
      if (st) {
        statusDataRef.current = st;
        setStatusData(st);
      }

      const subViewKey = `${subView}|${eventDeviceFilter}`;
      const subViewChanged = subViewKey !== lastSubViewKeyRef.current;
      // Skip re-fetching list endpoints ONLY when backend guaranteed subview parity via telemetry.subview_digest
      // and status returned 304 Not Modified without filter/tab changes.
      const hasSubviewDigest = Boolean(st?.telemetry?.subview_digest);
      if (silent && !forceSubView && statusMeta?.notModified && hasSubviewDigest && !subViewChanged) {
        return;
      }
      lastSubViewKeyRef.current = subViewKey;

      if (subView === 'events') {
        const qs = eventDeviceFilter ? `&device_serial=${encodeURIComponent(eventDeviceFilter)}` : '';
        const res = await api.get(`/data-management/adms/events?limit=50${qs}`, { signal });
        setEvents(res?.events || []);
      } else if (subView === 'exceptions') {
        const res = await api.get('/data-management/adms/exceptions?limit=50', { signal });
        setExceptions(res?.exceptions || []);
      } else if (subView === 'errors') {
        const res = await api.get('/data-management/adms/errors?limit=50', { signal });
        setErrorsData(res || { receipt_errors: [], excel_errors: [] });
      } else if (subView === 'backlog') {
        const res = await api.get('/data-management/adms/backlog?limit=50', { signal });
        setBacklogData(res || { pending_processing: [], pending_excel: [] });
      }
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw err;
      }
      if (!silent) showNotification('error', `Failed to load ADMS status: ${err.message}`);
      throw err;
    } finally {
      if (!silent) setLoading(false);
    }
  }, [subView, eventDeviceFilter, showNotification]);

  const computeAdmsPollMs = useCallback(() => {
    const st = statusDataRef.current;
    if (!st) return 15000;
    const recRunning = Boolean(st?.receiver_status?.running);
    const enabled = Boolean(st?.config?.enabled);
    const t = st?.telemetry || {};
    const hasActivity =
      Number(t.processing_queue || 0) > 0 ||
      Number(t.pending_excel_updates || 0) > 0 ||
      Number(t.events_received_last_60s || 0) > 0;

    if ((recRunning || enabled) && hasActivity) {
      return 5000;
    }
    if (recRunning || enabled) {
      return 15000;
    }
    return 180000;
  }, []);

  const admsPollFetcher = useCallback(
    ({ signal }) => loadAll(true, { signal }),
    [loadAll]
  );

  const { refreshNow: refreshAdmsNow, reschedule: rescheduleAdmsPoll } = useAdaptivePolling({
    fetcher: admsPollFetcher,
    getIntervalMs: computeAdmsPollMs,
    enabled: true,
    runImmediately: false,
    pauseWhenHidden: true,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
  });

  useEffect(() => {
    loadAll(false, { forceSubView: true }).catch(() => {});
  }, [loadAll]);

  useEffect(() => {
    rescheduleAdmsPoll();
  }, [statusData?.engine_state, statusData?.receiver_status?.running, statusData?.telemetry?.processing_queue, rescheduleAdmsPoll]);

  const devices = useMemo(() => statusData?.devices || [], [statusData]);
  const coverage = statusData?.coverage || {};
  const pendingEnrollments = useMemo(() => statusData?.pending_enrollments || [], [statusData]);

  // Collect all selectable sheet names dynamically from registered devices
  const dynamicClassSheets = useMemo(() => {
    const sheets = [];
    for (const d of devices) {
      const parts = String(d.sheet_name || '').split(',').map((s) => s.trim()).filter(Boolean);
      for (const p of parts) {
        if (!sheets.includes(p)) sheets.push(p);
      }
    }
    return sheets.sort();
  }, [devices]);

  useEffect(() => {
    if (!waTestClass && dynamicClassSheets.length > 0) {
      setWaTestClass(dynamicClassSheets[0]);
    }
  }, [waTestClass, dynamicClassSheets]);

  const filteredDevices = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    return devices.filter((dev) => {
      if (deptFilter && dev.department !== deptFilter) return false;
      if (connStatusFilter && dev.communication_status !== connStatusFilter) return false;
      if (uploadFilter === 'HAS_UPLOAD' && !dev.last_attendance_upload) return false;
      if (uploadFilter === 'NO_UPLOAD' && dev.last_attendance_upload) return false;
      if (!q) return true;
      return (
        String(dev.device_name || '').toLowerCase().includes(q) ||
        String(dev.biosync_device_id || '').toLowerCase().includes(q) ||
        String(dev.configured_ip || '').toLowerCase().includes(q) ||
        String(dev.verified_serial || '').toLowerCase().includes(q) ||
        String(dev.sheet_name || '').toLowerCase().includes(q)
      );
    });
  }, [devices, deviceSearch, deptFilter, connStatusFilter, uploadFilter]);

  const updateConfig = async (patch, successMsg) => {
    setSaving(true);
    try {
      const res = await api.put('/data-management/adms/config', patch);
      if (res?.status) {
        statusDataRef.current = res.status;
        setStatusData(res.status);
      }
      showNotification('success', successMsg);
      await refreshAdmsNow();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReceiverControl = async (action) => {
    setReceiverBusy(true);
    try {
      await api.post(`/data-management/adms/receiver/${action}`);
      showNotification('success', action === 'start' ? 'ADMS receiver process started.' : 'ADMS receiver process stopped.');
      await loadAll(true);
    } catch (err) {
      showNotification('error', `Receiver ${action} failed: ${err.message}`);
    } finally {
      setReceiverBusy(false);
    }
  };

  const handleVerifySerialSubmit = async (e) => {
    e.preventDefault();
    if (!verifyModal.device || !verifyModal.serial.trim()) return;
    setEnrolling(true);
    try {
      await api.post(`/data-management/adms/devices/${encodeURIComponent(verifyModal.device.biosync_device_id)}/verify-serial`, {
        serial: verifyModal.serial.trim(),
        pin_source_ip: verifyModal.pinIp ? verifyModal.device.configured_ip : null,
        verified_by: 'ADMIN',
      });
      showNotification('success', `Serial '${verifyModal.serial.trim()}' verified and bound to ${verifyModal.device.device_name}.`);
      setVerifyModal({ open: false, device: null, serial: '', pinIp: false });
      await loadAll(true);
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setEnrolling(false);
    }
  };

  const handleApprovePendingEnrollment = async (pe) => {
    const targetId = enrollmentTargets[pe.serial] || pe.suggested_device_id;
    if (!targetId) {
      showNotification('error', 'Select a registered BIOSYNC device before verifying.');
      return;
    }
    setEnrolling(true);
    try {
      await api.post(`/data-management/adms/devices/${encodeURIComponent(targetId)}/verify-serial`, {
        serial: pe.serial,
        pin_source_ip: pe.ip_exact_match ? pe.source_ip : null,
        verified_by: 'ADMIN',
      });
      showNotification('success', `Enrolled serial ${pe.serial}.`);
      await loadAll(true);
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setEnrolling(false);
    }
  };

  const handleRejectPendingEnrollment = async (serial) => {
    setEnrolling(true);
    try {
      await api.post(`/data-management/adms/enrollments/${encodeURIComponent(serial)}/reject`);
      showNotification('success', `Rejected pending serial ${serial}.`);
      await loadAll(true);
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setEnrolling(false);
    }
  };

  const handleRunWhatsappTest = async () => {
    if (!waTestClass) return;
    setWaTesting(true);
    try {
      const res = await api.post('/data-management/adms/whatsapp-test-report', {
        class_name: waTestClass,
      });
      setWaTestResult(res);
    } catch (err) {
      showNotification('error', `WhatsApp test read failed: ${err.message}`);
    } finally {
      setWaTesting(false);
    }
  };

  const cfg = statusData?.config || {};
  const recStatus = statusData?.receiver_status || {};
  const procStatus = statusData?.processing_status || {};
  const telemetry = statusData?.telemetry || {};
  const engineState = statusData?.engine_state || 'DISABLED';

  const isEnabled = Boolean(cfg.enabled);
  const isObserveOnly = (cfg.mode || 'observe_only') === 'observe_only';

  return (
    <div>
      {/* Top Status & Master Control Banner */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        {/* Task 4 Master Control */}
        <div style={{ background: '#161616', border: '1px solid #2a2a2a', borderRadius: '6px', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Radio size={18} color={isEnabled ? '#48bb78' : '#888'} />
              <span style={{ fontSize: '0.85rem', fontWeight: '800', letterSpacing: '0.08em' }}>
                TASK 4 — ADMS LIVE SYNC
              </span>
            </div>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: '800',
                padding: '0.25rem 0.6rem',
                borderRadius: '4px',
                background: engineState === 'CONTROLLED_LIVE' ? '#112a1a' : engineState === 'OBSERVE_ONLY' ? '#1a2736' : engineState === 'RECEIVING_QUEUED_ONLY' ? '#2d2310' : '#222',
                border: `1px solid ${engineState === 'CONTROLLED_LIVE' ? '#2f855a' : engineState === 'OBSERVE_ONLY' ? '#3182ce' : engineState === 'RECEIVING_QUEUED_ONLY' ? '#b7791f' : '#444'}`,
                color: engineState === 'CONTROLLED_LIVE' ? '#68d391' : engineState === 'OBSERVE_ONLY' ? '#63b3ed' : engineState === 'RECEIVING_QUEUED_ONLY' ? '#f6e05e' : '#aaa',
              }}
            >
              {engineState}
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginBottom: '1rem' }}>
            <button
              disabled={saving}
              onClick={() =>
                updateConfig(
                  { enabled: !isEnabled },
                  !isEnabled ? 'Task 4 ADMS Live Sync enabled.' : 'Task 4 processing paused safely (accepted events preserved).'
                )
              }
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1rem',
                borderRadius: '4px',
                border: '1px solid',
                borderColor: isEnabled ? '#e53e3e' : '#38a169',
                background: isEnabled ? '#2a1111' : '#112a1a',
                color: '#fff',
                fontSize: '0.75rem',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              <Power size={14} />
              {isEnabled ? 'DISABLE TASK 4' : 'ENABLE TASK 4'}
            </button>

            <button
              disabled={saving}
              onClick={() =>
                updateConfig(
                  { mode: isObserveOnly ? 'controlled_live' : 'observe_only' },
                  isObserveOnly
                    ? 'Switched to Mode B: Controlled Live Synchronization.'
                    : 'Switched to Mode A: Observe Only (Excel & WhatsApp untouched).'
                )
              }
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1rem',
                borderRadius: '4px',
                border: '1px solid #333',
                background: isObserveOnly ? '#1a2736' : '#252525',
                color: '#fff',
                fontSize: '0.75rem',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              {isObserveOnly ? <Eye size={14} color="#63b3ed" /> : <Zap size={14} color="#ecc94b" />}
              {isObserveOnly ? 'MODE A: OBSERVE ONLY' : 'MODE B: CONTROLLED LIVE'}
            </button>

            <button
              onClick={() => loadAll(false)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 0.9rem',
                borderRadius: '4px',
                border: '1px solid #333',
                background: '#1a1a1a',
                color: '#ccc',
                fontSize: '0.75rem',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              REFRESH
            </button>
          </div>

          <div style={{ fontSize: '0.75rem', color: '#999', display: 'grid', gap: '0.35rem' }}>
            <div>
              <strong style={{ color: '#ccc' }}>Processing Workers:</strong>{' '}
              Batcher {procStatus.batch_worker_running ? 'RUNNING' : 'STOPPED'} · Excel Worker{' '}
              {procStatus.excel_worker_running ? (isEnabled && !isObserveOnly ? 'ACTIVE' : 'STANDBY') : 'STOPPED'}
            </div>
            <div>
              <strong style={{ color: '#ccc' }}>Latest Attendance Received:</strong>{' '}
              {coverage.latest_attendance_received
                ? `${coverage.latest_attendance_received.device_name} | Emp ${coverage.latest_attendance_received.emp_code_norm} @ ${coverage.latest_attendance_received.punch_time_device}`
                : 'None recorded yet'}
            </div>
            {procStatus.last_processing_error && (
              <div style={{ color: '#fc8181' }}>
                <strong>Last Error:</strong> {procStatus.last_processing_error}
              </div>
            )}
          </div>
        </div>

        {/* Dedicated Receiver Endpoint & Dynamic Coverage Summary */}
        <div style={{ background: '#161616', border: '1px solid #2a2a2a', borderRadius: '6px', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Server size={18} color={recStatus.running ? '#63b3ed' : '#888'} />
              <span style={{ fontSize: '0.85rem', fontWeight: '800', letterSpacing: '0.08em' }}>
                DEDICATED ADMS RECEIVER
              </span>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: '700',
                padding: '0.22rem 0.55rem',
                borderRadius: '4px',
                background: recStatus.running ? '#112a1a' : '#222',
                border: `1px solid ${recStatus.running ? '#2f855a' : '#444'}`,
                color: recStatus.running ? '#68d391' : '#aaa',
              }}
            >
              {recStatus.label || 'STOPPED'}
            </span>
          </div>

          <div style={{ fontSize: '0.75rem', color: '#999', display: 'grid', gap: '0.35rem', marginBottom: '0.9rem' }}>
            <div>
              <strong style={{ color: '#ccc' }}>Endpoint:</strong>{' '}
              <code style={{ color: '#63b3ed' }}>{recStatus.adms_url || 'http://172.16.23.152:8090/iclock/cdata'}</code>
            </div>
            <div>
              <strong style={{ color: '#ccc' }}>Process:</strong>{' '}
              {recStatus.running ? `PID ${recStatus.pid} (Isolated from admin port 8000)` : 'Not running'}
            </div>
            <div>
              <strong style={{ color: '#ccc' }}>Allowed CIDRs:</strong> {(cfg.allowed_cidrs || []).join(', ')}
            </div>
            <div>
              <strong style={{ color: '#ccc' }}>Authoritative Registry:</strong>{' '}
              Dynamic sync from Device Management ({coverage.total_registered_devices ?? devices.length} registered · {coverage.verified_devices ?? 0} serial-verified)
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            {!recStatus.running ? (
              <button
                disabled={receiverBusy}
                onClick={() => handleReceiverControl('start')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.55rem 0.9rem',
                  background: '#1a2736',
                  border: '1px solid #3182ce',
                  color: '#fff',
                  borderRadius: '4px',
                  fontSize: '0.73rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                <Play size={13} />
                START RECEIVER (:{cfg.receiver_port || 8090})
              </button>
            ) : (
              <button
                disabled={receiverBusy}
                onClick={() => handleReceiverControl('stop')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.55rem 0.9rem',
                  background: '#2a1111',
                  border: '1px solid #e53e3e',
                  color: '#fff',
                  borderRadius: '4px',
                  fontSize: '0.73rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                <Square size={13} />
                STOP RECEIVER
              </button>
            )}

            <button
              disabled={saving}
              onClick={() =>
                updateConfig(
                  { accept_while_disabled: !cfg.accept_while_disabled },
                  `Receiver queuing while Task 4 OFF ${!cfg.accept_while_disabled ? 'enabled' : 'disabled'}.`
                )
              }
              style={{
                padding: '0.55rem 0.85rem',
                background: '#1c1c1c',
                border: '1px solid #333',
                color: '#bbb',
                borderRadius: '4px',
                fontSize: '0.72rem',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Queue When OFF: {cfg.accept_while_disabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Dynamic Device Management Coverage Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.8rem', marginBottom: '1.25rem' }}>
        {[
          { label: 'REGISTERED DEVICES', value: coverage.total_registered_devices ?? 0, sub: `${coverage.verified_devices ?? 0} verified serials` },
          { label: 'ADMS-CONNECTED', value: coverage.adms_connected_devices ?? 0, sub: `${coverage.connected_recently ?? 0} connected recently`, accent: '#68d391' },
          { label: 'AWAITING ADMS CONFIG', value: coverage.awaiting_adms_configuration ?? 0, sub: `${coverage.not_yet_connected ?? 0} verified not yet connected`, accent: '#f6e05e' },
          { label: 'NO RECENT COMM', value: coverage.no_recent_communication ?? 0, sub: 'Connected earlier, silent now' },
          { label: 'ACTIVELY SENDING', value: coverage.actively_sending_attendance ?? 0, sub: 'Recent ATTLOG uploads', accent: '#63b3ed' },
          { label: 'PENDING SYNC EVENTS', value: coverage.pending_synchronization_events ?? 0, sub: `Queue ${telemetry.processing_queue ?? 0} · Excel ${telemetry.pending_excel_updates ?? 0}`, warn: (coverage.pending_synchronization_events || 0) > 100 },
          { label: 'BATCH LATENCY', value: telemetry.batch_latency_ms != null ? `${telemetry.batch_latency_ms} ms` : '—', sub: `p50: ${telemetry.batch_latency_p50_ms ?? '—'} · p95: ${telemetry.batch_latency_p95_ms ?? '—'}` },
          { label: 'REJECTED UPLOADS', value: telemetry.rejected_or_malformed_uploads ?? 0, sub: `${telemetry.events_committed ?? 0} committed`, warn: (telemetry.rejected_or_malformed_uploads || 0) > 0 },
        ].map((card) => (
          <div key={card.label} style={{ background: '#141414', border: `1px solid ${card.warn ? '#b7791f' : '#222'}`, borderRadius: '6px', padding: '0.9rem' }}>
            <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700', letterSpacing: '0.07em' }}>{card.label}</div>
            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: card.warn ? '#f6e05e' : (card.accent || '#fff'), margin: '0.3rem 0 0.15rem 0' }}>
              {card.value}
            </div>
            <div style={{ fontSize: '0.66rem', color: '#666' }}>{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Pending Device Enrollment & Verification Queue (Unknown/Unverified Hardware Serials) */}
      {pendingEnrollments.length > 0 && (
        <div style={{ background: '#1f1910', border: '1px solid #b7791f', borderRadius: '6px', padding: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', color: '#f6e05e', fontSize: '0.8rem', fontWeight: '800' }}>
            <KeyRound size={16} />
            PENDING ADMS ENROLLMENT & VERIFICATION ({pendingEnrollments.length}) — UNKNOWN DEVICES BLOCKED FROM PRODUCTION
          </div>
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            {pendingEnrollments.map((pe) => (
              <div
                key={pe.serial}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  background: '#141414',
                  border: '1px solid #332914',
                  borderRadius: '4px',
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.75rem',
                }}
              >
                <div>
                  <strong style={{ color: '#fff', fontFamily: 'monospace' }}>{pe.serial}</strong>{' '}
                  <span style={{ color: '#aaa' }}>from IP {pe.source_ip}</span>{' '}
                  {pe.ip_exact_match ? (
                    <span style={{ color: '#68d391', fontWeight: '700' }}>· Exact IP match: {pe.suggested_device_name}</span>
                  ) : (
                    <span style={{ color: '#f6e05e' }}>· Manual device selection required</span>
                  )}
                  <div style={{ fontSize: '0.68rem', color: '#777' }}>
                    Last seen: {formatUtc(pe.last_seen_utc)} · Attempts: {pe.request_count}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    value={enrollmentTargets[pe.serial] ?? pe.suggested_device_id ?? ''}
                    onChange={(e) => setEnrollmentTargets({ ...enrollmentTargets, [pe.serial]: e.target.value })}
                    style={{ padding: '0.45rem 0.65rem', background: '#1b1b1b', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.73rem' }}
                  >
                    <option value="">Select BIOSYNC Device...</option>
                    {devices.filter((d) => d.registration_status === 'active').map((d) => (
                      <option key={d.biosync_device_id} value={d.biosync_device_id}>
                        {d.device_name} ({d.configured_ip})
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={enrolling}
                    onClick={() => handleApprovePendingEnrollment(pe)}
                    style={{ padding: '0.45rem 0.8rem', background: '#112a1a', border: '1px solid #2f855a', color: '#68d391', borderRadius: '4px', fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer' }}
                  >
                    Verify & Bind
                  </button>
                  <button
                    disabled={enrolling}
                    onClick={() => handleRejectPendingEnrollment(pe.serial)}
                    style={{ padding: '0.45rem 0.7rem', background: '#2a1111', border: '1px solid #e53e3e', color: '#fc8181', borderRadius: '4px', fontSize: '0.72rem', fontWeight: '700', cursor: 'pointer' }}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Searchable & Filterable Registered Biometric Devices Table */}
      <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', padding: '1.15rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.9rem' }}>
          <h3 style={{ margin: 0, fontSize: '0.82rem', fontWeight: '800', letterSpacing: '0.09em', color: '#ccc' }}>
            REGISTERED BIOMETRIC DEVICES ({filteredDevices.length} / {devices.length})
          </h3>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="#666" style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                placeholder="Search name, IP, serial, sheet..."
                value={deviceSearch}
                onChange={(e) => setDeviceSearch(e.target.value)}
                style={{ padding: '0.48rem 0.7rem 0.48rem 2rem', background: '#1b1b1b', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.74rem', minWidth: '210px' }}
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              style={{ padding: '0.48rem 0.7rem', background: '#1b1b1b', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.74rem' }}
            >
              <option value="">All Departments</option>
              {(coverage.departments || []).map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>

            <select
              value={connStatusFilter}
              onChange={(e) => setConnStatusFilter(e.target.value)}
              style={{ padding: '0.48rem 0.7rem', background: '#1b1b1b', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.74rem' }}
            >
              <option value="">All Connection States</option>
              <option value="CONNECTED RECENTLY">CONNECTED RECENTLY</option>
              <option value="NOT YET CONNECTED">NOT YET CONNECTED</option>
              <option value="AWAITING ADMS CONFIGURATION">AWAITING ADMS CONFIGURATION</option>
              <option value="NO RECENT COMMUNICATION">NO RECENT COMMUNICATION</option>
              <option value="DISABLED">DISABLED</option>
            </select>

            <select
              value={uploadFilter}
              onChange={(e) => setUploadFilter(e.target.value)}
              style={{ padding: '0.48rem 0.7rem', background: '#1b1b1b', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.74rem' }}
            >
              <option value="">All Upload States</option>
              <option value="HAS_UPLOAD">Has Attendance Upload</option>
              <option value="NO_UPLOAD">No Upload Yet</option>
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto', maxHeight: '420px', overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.73rem' }}>
            <thead style={{ position: 'sticky', top: 0, background: '#181818', zIndex: 1 }}>
              <tr style={{ borderBottom: '1px solid #2b2b2b', color: '#888', textAlign: 'left' }}>
                <th style={{ padding: '0.6rem' }}>Device / Sheet</th>
                <th style={{ padding: '0.6rem' }}>Dept</th>
                <th style={{ padding: '0.6rem' }}>IP Address</th>
                <th style={{ padding: '0.6rem' }}>Verified Serial</th>
                <th style={{ padding: '0.6rem' }}>ADMS Status</th>
                <th style={{ padding: '0.6rem' }}>Last Comm</th>
                <th style={{ padding: '0.6rem' }}>Last Upload</th>
                <th style={{ padding: '0.6rem' }}>Counts (Rx/Unq/Dup/Unm)</th>
                <th style={{ padding: '0.6rem' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '1.5rem', textAlign: 'center', color: '#666' }}>
                    No registered devices match the current filters.
                  </td>
                </tr>
              ) : (
                filteredDevices.map((dev) => {
                  const badge = STATUS_BADGE_COLORS[dev.communication_status] || STATUS_BADGE_COLORS['AWAITING ADMS CONFIGURATION'];
                  return (
                    <tr key={dev.biosync_device_id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                      <td style={{ padding: '0.55rem 0.6rem' }}>
                        <div style={{ fontWeight: '700', color: '#fff' }}>{dev.device_name}</div>
                        <div style={{ fontSize: '0.65rem', color: '#666' }}>{dev.sheet_name}</div>
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#bbb' }}>{dev.department}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace', color: '#ccc' }}>{dev.configured_ip}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace' }}>
                        {dev.verified_serial ? (
                          <div>
                            <span style={{ color: '#68d391' }}>{dev.verified_serial}</span>
                            <div style={{ fontSize: '0.62rem', color: '#666' }}>{dev.serial_verified_source || 'Verified'}</div>
                          </div>
                        ) : (
                          <span style={{ color: '#f6e05e' }}>Unverified</span>
                        )}
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem' }}>
                        <span
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: '800',
                            padding: '0.2rem 0.45rem',
                            borderRadius: '4px',
                            background: badge.bg,
                            border: `1px solid ${badge.border}`,
                            color: badge.text,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {dev.communication_status}
                        </span>
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#aaa' }}>{formatUtc(dev.last_adms_communication)}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#aaa' }}>{formatUtc(dev.last_attendance_upload)}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace', color: '#ccc' }}>
                        {dev.events_received} / <span style={{ color: '#68d391' }}>{dev.unique_events}</span> /{' '}
                        <span style={{ color: '#f6e05e' }}>{dev.duplicate_count}</span> /{' '}
                        <span style={{ color: dev.unmapped_count > 0 ? '#fc8181' : '#888' }}>{dev.unmapped_count}</span>
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem' }}>
                        <button
                          onClick={() =>
                            setVerifyModal({
                              open: true,
                              device: dev,
                              serial: dev.verified_serial || '',
                              pinIp: false,
                            })
                          }
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            padding: '0.32rem 0.55rem',
                            background: '#1e1e1e',
                            border: '1px solid #333',
                            color: '#ccc',
                            borderRadius: '4px',
                            fontSize: '0.67rem',
                            cursor: 'pointer',
                          }}
                        >
                          <ShieldCheck size={12} />
                          {dev.verified_serial ? 'Re-verify' : 'Enroll Serial'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Diagnostic Sub-Views & Safe Pilot Controls */}
      <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', padding: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', borderBottom: '1px solid #222', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {[
              { id: 'events', label: 'RECENT EVENTS', icon: <Activity size={13} /> },
              { id: 'exceptions', label: 'MAPPING EXCEPTIONS', icon: <ShieldAlert size={13} /> },
              { id: 'errors', label: 'SYNC ERRORS', icon: <AlertTriangle size={13} /> },
              { id: 'backlog', label: 'PROCESSING BACKLOG', icon: <Clock size={13} /> },
              { id: 'whatsapp', label: 'WHATSAPP TEST READ', icon: <MessageSquare size={13} /> },
            ].map((v) => (
              <button
                key={v.id}
                onClick={() => setSubView(v.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.5rem 0.85rem',
                  background: subView === v.id ? '#242424' : 'transparent',
                  border: `1px solid ${subView === v.id ? '#555' : '#2a2a2a'}`,
                  color: subView === v.id ? '#fff' : '#888',
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                {v.icon}
                {v.label}
              </button>
            ))}
          </div>

          {subView === 'events' && (
            <select
              value={eventDeviceFilter}
              onChange={(e) => setEventDeviceFilter(e.target.value)}
              style={{ padding: '0.45rem 0.75rem', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.75rem' }}
            >
              <option value="">All Registered Devices</option>
              {devices.filter((d) => d.verified_serial).map((d) => (
                <option key={d.verified_serial} value={d.verified_serial}>
                  {d.device_name} ({d.verified_serial})
                </option>
              ))}
            </select>
          )}
        </div>

        {subView === 'events' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #262626', color: '#888', textAlign: 'left' }}>
                  <th style={{ padding: '0.6rem' }}>Device</th>
                  <th style={{ padding: '0.6rem' }}>Emp ID</th>
                  <th style={{ padding: '0.6rem' }}>Student</th>
                  <th style={{ padding: '0.6rem' }}>Punch Time</th>
                  <th style={{ padding: '0.6rem' }}>Validation</th>
                  <th style={{ padding: '0.6rem' }}>Mapping</th>
                  <th style={{ padding: '0.6rem' }}>Processing</th>
                  <th style={{ padding: '0.6rem' }}>Excel Sync</th>
                </tr>
              </thead>
              <tbody>
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: '#666' }}>
                      No ADMS attendance events received yet.
                    </td>
                  </tr>
                ) : (
                  events.map((ev) => (
                    <tr key={ev.id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: '700' }}>{ev.device_name}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace' }}>{ev.emp_code_norm || '—'}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#ccc' }}>{ev.mapped_student_name || '—'}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace' }}>{ev.punch_time_device}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: ev.validation_status === 'valid' ? '#68d391' : '#fc8181' }}>
                        {ev.validation_status}
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', color: ev.mapping_status === 'mapped' ? '#68d391' : '#f6e05e' }}>
                        {ev.mapping_status}
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#bbb' }}>{ev.processing_status}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: ev.excel_sync_status === 'synced' ? '#68d391' : '#888' }}>
                        {ev.excel_sync_status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {subView === 'exceptions' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #262626', color: '#888', textAlign: 'left' }}>
                  <th style={{ padding: '0.6rem' }}>Device</th>
                  <th style={{ padding: '0.6rem' }}>Raw Emp ID</th>
                  <th style={{ padding: '0.6rem' }}>Punch Time</th>
                  <th style={{ padding: '0.6rem' }}>Status</th>
                  <th style={{ padding: '0.6rem' }}>Reason</th>
                </tr>
              </thead>
              <tbody>
                {exceptions.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: '#666' }}>
                      No mapping or validation exceptions.
                    </td>
                  </tr>
                ) : (
                  exceptions.map((ex) => (
                    <tr key={ex.id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: '700' }}>{ex.device_name}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace' }}>{ex.emp_code_raw || '—'}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontFamily: 'monospace' }}>{ex.punch_time_device}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#fc8181' }}>{ex.mapping_status} / {ex.validation_status}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#bbb' }}>{ex.error_detail || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {subView === 'errors' && (
          <div style={{ display: 'grid', gap: '1rem', fontSize: '0.75rem' }}>
            <div>
              <div style={{ fontWeight: '700', color: '#ccc', marginBottom: '0.5rem' }}>
                Rejected / Failed ADMS Receipts ({errorsData.receipt_errors?.length || 0})
              </div>
              {(errorsData.receipt_errors || []).length === 0 ? (
                <div style={{ color: '#666' }}>None recorded.</div>
              ) : (
                errorsData.receipt_errors.map((r) => (
                  <div key={r.id} style={{ padding: '0.55rem', background: '#1a1111', border: '1px solid #442222', borderRadius: '4px', marginBottom: '0.4rem' }}>
                    <strong>{r.device_serial}</strong> ({r.source_ip}) · {r.request_path} · {r.status}: {r.error_detail}
                  </div>
                ))
              )}
            </div>
            <div>
              <div style={{ fontWeight: '700', color: '#ccc', marginBottom: '0.5rem' }}>
                Excel Sync Errors ({errorsData.excel_errors?.length || 0})
              </div>
              {(errorsData.excel_errors || []).length === 0 ? (
                <div style={{ color: '#666' }}>None recorded.</div>
              ) : (
                errorsData.excel_errors.map((e) => (
                  <div key={e.id} style={{ padding: '0.55rem', background: '#1a1111', border: '1px solid #442222', borderRadius: '4px', marginBottom: '0.4rem' }}>
                    {e.attendance_date} · {e.error_detail}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {subView === 'backlog' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.75rem' }}>
            <div>
              <div style={{ fontWeight: '700', color: '#ccc', marginBottom: '0.5rem' }}>
                Pending Micro-Batch Processing ({backlogData.pending_processing?.length || 0})
              </div>
              {(backlogData.pending_processing || []).length === 0 ? (
                <div style={{ color: '#666' }}>Queue empty.</div>
              ) : (
                backlogData.pending_processing.map((p) => (
                  <div key={p.id} style={{ padding: '0.45rem 0.6rem', background: '#1a1a1a', border: '1px solid #262626', borderRadius: '4px', marginBottom: '0.35rem' }}>
                    {p.device_name} · Emp {p.emp_code_norm} · {p.punch_time_device} ({p.processing_status})
                  </div>
                ))
              )}
            </div>
            <div>
              <div style={{ fontWeight: '700', color: '#ccc', marginBottom: '0.5rem' }}>
                Pending Excel Synchronization ({backlogData.pending_excel?.length || 0})
              </div>
              {(backlogData.pending_excel || []).length === 0 ? (
                <div style={{ color: '#666' }}>All live updates synchronized to Excel.</div>
              ) : (
                backlogData.pending_excel.map((x, idx) => (
                  <div key={idx} style={{ padding: '0.45rem 0.6rem', background: '#1a1a1a', border: '1px solid #262626', borderRadius: '4px', marginBottom: '0.35rem' }}>
                    {x.sheet_name} · {x.emp_code_norm} ({x.student_name}) · {x.last_punch_hhmm}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {subView === 'whatsapp' && (
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem' }}>
              <select
                value={waTestClass}
                onChange={(e) => setWaTestClass(e.target.value)}
                style={{ padding: '0.55rem 0.85rem', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.78rem' }}
              >
                {dynamicClassSheets.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <button
                disabled={waTesting || !waTestClass}
                onClick={handleRunWhatsappTest}
                style={{
                  padding: '0.55rem 1rem',
                  background: '#1a2736',
                  border: '1px solid #3182ce',
                  color: '#fff',
                  borderRadius: '4px',
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                {waTesting ? 'Generating Test Read...' : 'RUN ISOLATED WHATSAPP TEST READ'}
              </button>

              <button
                disabled={saving}
                onClick={() =>
                  updateConfig(
                    { whatsapp_live_enabled: !cfg.whatsapp_live_enabled },
                    `WhatsApp Live DB Read Flag set to ${!cfg.whatsapp_live_enabled ? 'ON' : 'OFF'}.`
                  )
                }
                style={{
                  padding: '0.55rem 0.9rem',
                  background: '#1c1c1c',
                  border: '1px solid #333',
                  color: cfg.whatsapp_live_enabled ? '#68d391' : '#aaa',
                  borderRadius: '4px',
                  fontSize: '0.73rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                Live Flag: {cfg.whatsapp_live_enabled ? 'ON' : 'OFF (Safe Default)'}
              </button>
            </div>

            {waTestResult && (
              <div style={{ background: '#101010', border: '1px solid #2b2b2b', borderRadius: '4px', padding: '1rem' }}>
                <div style={{ fontSize: '0.73rem', color: '#63b3ed', marginBottom: '0.5rem', fontWeight: '700' }}>
                  {waTestResult.sync_state} · Promoted from Live DB: {waTestResult.live_promoted_count}
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.75rem', color: '#ddd', fontFamily: 'monospace' }}>
                  {waTestResult.whatsapp_message}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Safe Serial Enrollment / Verification Modal */}
      {verifyModal.open && verifyModal.device && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '1.75rem', borderRadius: '8px', width: '100%', maxWidth: '440px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800' }}>Verify ADMS Hardware Serial</h3>
              <button onClick={() => setVerifyModal({ open: false, device: null, serial: '', pinIp: false })} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#aaa', marginBottom: '1rem' }}>
              Device: <strong style={{ color: '#fff' }}>{verifyModal.device.device_name}</strong> ({verifyModal.device.configured_ip}) · Sheet: {verifyModal.device.sheet_name}
            </div>
            <form onSubmit={handleVerifySerialSubmit}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Verified Hardware Serial (SN)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. EUF7253900306"
                  value={verifyModal.serial}
                  onChange={(e) => setVerifyModal({ ...verifyModal, serial: e.target.value })}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontFamily: 'monospace' }}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.73rem', color: '#ccc', marginBottom: '1.25rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={verifyModal.pinIp}
                  onChange={(e) => setVerifyModal({ ...verifyModal, pinIp: e.target.checked })}
                />
                Pin strict source IP match ({verifyModal.device.configured_ip})
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setVerifyModal({ open: false, device: null, serial: '', pinIp: false })}
                  style={{ padding: '0.55rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={enrolling}
                  style={{ padding: '0.55rem 1.2rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  {enrolling ? 'Verifying...' : 'Verify & Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
