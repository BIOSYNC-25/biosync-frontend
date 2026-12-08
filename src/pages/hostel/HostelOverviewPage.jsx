import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  RefreshCw,
  RotateCcw,
  Save,
  StopCircle,
  Terminal,
  X,
} from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import { HostelLoading, HostelModal } from '../../components/HostelShared';

const ACTIVE_JOB_STATUSES = new Set(['QUEUED', 'RUNNING', 'CANCELLATION_REQUESTED']);

function getTodayIstIso() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function normalizeNameKey(name) {
  return String(name || '').trim().toUpperCase();
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export default function HostelOverviewPage() {
  const { hostelApi } = useHostelAuth();
  const pollTimerRef = useRef(null);
  const prevManualDevicesRef = useRef('[]');

  const [loading, setLoading] = useState(true);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const [alert, setAlert] = useState(null); // { type: 'success' | 'error' | 'warning', text: string }
  const [devices, setDevices] = useState([]);
  const [overview, setOverview] = useState(null);
  const [savedConfig, setSavedConfig] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [failedDevices, setFailedDevices] = useState({ latest_job_id: null, items: [], total: 0 });

  // Editable form state
  const [allDevicesMode, setAllDevicesMode] = useState(true);
  const [targetDevicesText, setTargetDevicesText] = useState('null');
  const [targetDate, setTargetDate] = useState('');
  const [autoPurgeRequested, setAutoPurgeRequested] = useState(false);

  // Confirmations
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const [showUncommittedConfirm, setShowUncommittedConfirm] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const enabledDevices = useMemo(
    () => devices.filter((d) => Boolean(d.is_enabled) && !d.is_deleted),
    [devices]
  );

  const devicesById = useMemo(() => {
    const map = new Map();
    for (const dev of devices) {
      map.set(dev.id, dev);
    }
    return map;
  }, [devices]);

  const devicesByNameKey = useMemo(() => {
    const map = new Map();
    for (const dev of devices) {
      map.set(normalizeNameKey(dev.name), dev);
    }
    return map;
  }, [devices]);

  const syncFormFromConfig = useCallback((cfg, devList) => {
    if (!cfg) return;
    const byId = new Map((devList || []).map((d) => [d.id, d]));
    const isAll = cfg.selection_mode === 'ALL_ENABLED';
    setAllDevicesMode(isAll);
    if (isAll) {
      setTargetDevicesText('null');
    } else {
      const names = (cfg.selected_device_ids || []).map((id) => byId.get(id)?.name || id);
      const formatted = JSON.stringify(names);
      prevManualDevicesRef.current = formatted;
      setTargetDevicesText(formatted);
    }
    setTargetDate(cfg.fetch_mode === 'HISTORICAL_DATE' && cfg.target_date ? cfg.target_date : '');
    setAutoPurgeRequested(Boolean(cfg.auto_purge_logs));
  }, []);

  const loadAll = useCallback(
    async ({ preserveForm = false, silent = false } = {}) => {
      if (!silent) setLoading(true);
      setRefreshingStatus(true);
      try {
        const [ov, cfg, devResp, st, failed] = await Promise.all([
          hostelApi.get('/api/dashboard/overview'),
          hostelApi.get('/api/dashboard/config'),
          hostelApi.get('/api/devices'),
          hostelApi.get('/api/sync/status'),
          hostelApi.get('/api/sync/failed-devices'),
        ]);
        const devList = devResp?.items || [];
        setOverview(ov);
        setSavedConfig(cfg);
        setDevices(devList);
        setSyncStatus(st);
        setFailedDevices(failed || { latest_job_id: null, items: [], total: 0 });
        if (!preserveForm) {
          syncFormFromConfig(cfg, devList);
        }
        return { ov, cfg, devList, st, failed };
      } catch (err) {
        setAlert({ type: 'error', text: err?.message || 'FAILED TO LOAD SDK PULL CONTROL STATE' });
        return null;
      } finally {
        if (!silent) setLoading(false);
        setRefreshingStatus(false);
      }
    },
    [hostelApi, syncFormFromConfig]
  );

  const pollJobUntilDone = useCallback(
    (jobId) => {
      stopPolling();
      setRunning(true);
      pollTimerRef.current = setInterval(async () => {
        try {
          const job = await hostelApi.get(`/api/sync/status/${encodeURIComponent(jobId)}`);
          setSyncStatus((prev) => ({
            ...(prev || {}),
            is_running: ACTIVE_JOB_STATUSES.has(job.status),
            active_job: ACTIVE_JOB_STATUSES.has(job.status) ? job : null,
            latest_job: job,
          }));
          if (!ACTIVE_JOB_STATUSES.has(job.status)) {
            stopPolling();
            setRunning(false);
            const refreshed = await loadAll({ preserveForm: true, silent: true });
            const issueCount = refreshed?.failed?.total ?? 0;
            if (job.status === 'COMPLETED') {
              setAlert({
                type: 'success',
                text: `SDK PULL COMPLETED (${job.attendance_date}): ${job.matched_resident_count} MATCHED, ${job.unmatched_record_count} QUARANTINED`,
              });
            } else if (job.status === 'PARTIALLY_COMPLETED') {
              setAlert({
                type: 'warning',
                text: `SDK PULL PARTIALLY COMPLETED (${job.attendance_date}): ${issueCount} ISSUE DEVICE(S) RECORDED`,
              });
            } else {
              setAlert({
                type: 'error',
                text: `SDK PULL ENDED WITH STATUS ${job.status}${job.error_summary ? `: ${job.error_summary}` : ''}`,
              });
            }
          }
        } catch (err) {
          stopPolling();
          setRunning(false);
          setAlert({ type: 'error', text: err?.message || 'FAILED TO POLL ACTIVE SDK JOB' });
        }
      }, 2000);
    },
    [hostelApi, loadAll, stopPolling]
  );

  useEffect(() => {
    let mounted = true;
    loadAll({ preserveForm: false }).then((res) => {
      if (mounted && res?.st?.active_job && ACTIVE_JOB_STATUSES.has(res.st.active_job.status)) {
        pollJobUntilDone(res.st.active_job.id);
      }
    });
    return () => {
      mounted = false;
      stopPolling();
    };
  }, [loadAll, pollJobUntilDone, stopPolling]);

  // Live validation of TARGET_DEVICES_ARRAY & TARGET_FETCH_PERIOD
  const deviceValidation = useMemo(() => {
    const trimmed = targetDevicesText.trim();
    if (allDevicesMode || trimmed.toLowerCase() === 'null') {
      if (enabledDevices.length === 0) {
        return {
          valid: false,
          selectionMode: 'ALL_ENABLED',
          resolvedIds: [],
          resolvedNames: [],
          error: 'NO ENABLED HOSTEL DEVICES ARE CURRENTLY REGISTERED IN DEVICE MANAGEMENT.',
        };
      }
      return {
        valid: true,
        selectionMode: 'ALL_ENABLED',
        resolvedIds: [],
        resolvedNames: enabledDevices.map((d) => d.name),
        error: '',
      };
    }

    if (!trimmed) {
      return {
        valid: false,
        selectionMode: 'SELECTED_DEVICES',
        resolvedIds: [],
        resolvedNames: [],
        error: 'ENTER A JSON ARRAY OF REGISTERED HOSTEL DEVICE NAMES OR ENABLE ALL DEVICES.',
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        valid: false,
        selectionMode: 'SELECTED_DEVICES',
        resolvedIds: [],
        resolvedNames: [],
        error: 'INVALID JSON SYNTAX IN TARGET_DEVICES_ARRAY (EXAMPLE: ["BH1 GF", "BH1 SF"]).',
      };
    }

    if (!Array.isArray(parsed)) {
      return {
        valid: false,
        selectionMode: 'SELECTED_DEVICES',
        resolvedIds: [],
        resolvedNames: [],
        error: 'TARGET_DEVICES_ARRAY MUST BE A JSON ARRAY OF DEVICE NAMES OR null.',
      };
    }

    if (parsed.length === 0) {
      return {
        valid: false,
        selectionMode: 'SELECTED_DEVICES',
        resolvedIds: [],
        resolvedNames: [],
        error: 'SELECT AT LEAST ONE ENABLED HOSTEL DEVICE OR TOGGLE ALL DEVICES.',
      };
    }

    const seenIds = new Set();
    const resolvedIds = [];
    const resolvedNames = [];

    for (const rawEntry of parsed) {
      if (typeof rawEntry !== 'string' || !rawEntry.trim()) {
        return {
          valid: false,
          selectionMode: 'SELECTED_DEVICES',
          resolvedIds: [],
          resolvedNames: [],
          error: 'EVERY ENTRY IN TARGET_DEVICES_ARRAY MUST BE A NON-EMPTY HOSTEL DEVICE NAME STRING.',
        };
      }
      const cleaned = rawEntry.trim();
      const matched = devicesById.get(cleaned) || devicesByNameKey.get(normalizeNameKey(cleaned));
      if (!matched) {
        return {
          valid: false,
          selectionMode: 'SELECTED_DEVICES',
          resolvedIds: [],
          resolvedNames: [],
          error: `UNKNOWN DEVICE "${cleaned}" — NOT FOUND IN HOSTEL BIOMETRIC REGISTRY.`,
        };
      }
      if (!matched.is_enabled || matched.is_deleted) {
        return {
          valid: false,
          selectionMode: 'SELECTED_DEVICES',
          resolvedIds: [],
          resolvedNames: [],
          error: `DEVICE "${matched.name}" IS DISABLED OR DELETED AND CANNOT BE TARGETED.`,
        };
      }
      if (seenIds.has(matched.id)) {
        return {
          valid: false,
          selectionMode: 'SELECTED_DEVICES',
          resolvedIds: [],
          resolvedNames: [],
          error: `DUPLICATE DEVICE SELECTION "${matched.name}" IS NOT ALLOWED.`,
        };
      }
      seenIds.add(matched.id);
      resolvedIds.push(matched.id);
      resolvedNames.push(matched.name);
    }

    return {
      valid: true,
      selectionMode: 'SELECTED_DEVICES',
      resolvedIds,
      resolvedNames,
      error: '',
    };
  }, [allDevicesMode, devicesById, devicesByNameKey, enabledDevices, targetDevicesText]);

  const dateValidation = useMemo(() => {
    if (!targetDate) {
      return { valid: true, fetchMode: 'CURRENT_DATE', targetDate: null, error: '' };
    }
    const todayIst = getTodayIstIso();
    if (targetDate > todayIst) {
      return {
        valid: false,
        fetchMode: 'HISTORICAL_DATE',
        targetDate,
        error: `FUTURE DATE "${targetDate}" IS NOT PERMITTED (TODAY IST: ${todayIst}).`,
      };
    }
    return { valid: true, fetchMode: 'HISTORICAL_DATE', targetDate, error: '' };
  }, [targetDate]);

  // Detect whether editable parameters differ from persisted savedConfig
  const hasUnsavedChanges = useMemo(() => {
    if (!savedConfig) return false;
    const savedMode = savedConfig.selection_mode;
    const curMode = deviceValidation.selectionMode;
    if (savedMode !== curMode) return true;
    if (curMode === 'SELECTED_DEVICES') {
      if (!deviceValidation.valid) return true;
      if (!arraysEqual(savedConfig.selected_device_ids || [], deviceValidation.resolvedIds)) {
        return true;
      }
    }
    const savedDate = savedConfig.fetch_mode === 'HISTORICAL_DATE' && savedConfig.target_date ? savedConfig.target_date : '';
    if (savedDate !== targetDate) return true;
    if (Boolean(savedConfig.auto_purge_logs) !== Boolean(autoPurgeRequested)) return true;
    return false;
  }, [autoPurgeRequested, deviceValidation, savedConfig, targetDate]);

  const handleToggleAllDevices = () => {
    setAlert(null);
    if (allDevicesMode) {
      setAllDevicesMode(false);
      const restored = prevManualDevicesRef.current && prevManualDevicesRef.current.toLowerCase() !== 'null'
        ? prevManualDevicesRef.current
        : '[]';
      setTargetDevicesText(restored);
    } else {
      const cur = targetDevicesText.trim();
      if (cur && cur.toLowerCase() !== 'null') {
        prevManualDevicesRef.current = targetDevicesText;
      }
      setAllDevicesMode(true);
      setTargetDevicesText('null');
    }
  };

  const handleDevicesTextChange = (val) => {
    setTargetDevicesText(val);
    const trimmed = val.trim().toLowerCase();
    if (trimmed === 'null') {
      setAllDevicesMode(true);
    } else {
      if (allDevicesMode) setAllDevicesMode(false);
      prevManualDevicesRef.current = val;
    }
  };

  const handleToggleAutoPurgeClick = () => {
    if (!autoPurgeRequested) {
      setShowPurgeConfirm(true);
    } else {
      setAutoPurgeRequested(false);
      setAlert(null);
    }
  };

  const handleCommitParameters = async () => {
    if (!savedConfig) return false;
    setAlert(null);

    if (!deviceValidation.valid) {
      setAlert({ type: 'error', text: deviceValidation.error });
      return false;
    }
    if (!dateValidation.valid) {
      setAlert({ type: 'error', text: dateValidation.error });
      return false;
    }

    setSaving(true);
    try {
      const payload = {
        expected_revision: savedConfig.revision,
        selection_mode: deviceValidation.selectionMode,
        selected_device_ids:
          deviceValidation.selectionMode === 'ALL_ENABLED' ? null : deviceValidation.resolvedIds,
        fetch_mode: dateValidation.fetchMode,
        target_date: dateValidation.targetDate,
        connection_timeout_seconds: savedConfig.connection_timeout_seconds || 10,
        worker_concurrency: savedConfig.worker_concurrency || 4,
        auto_purge_logs: Boolean(autoPurgeRequested),
      };
      const updated = await hostelApi.put('/api/dashboard/config', payload);
      setSavedConfig(updated);
      syncFormFromConfig(updated, devices);
      setAlert({
        type: 'success',
        text: `CONFIGURATION PARAMETERS COMMITTED (REVISION ${updated.revision}) — READY FOR EXECUTION`,
      });
      return true;
    } catch (err) {
      if (err?.isRevisionConflict) {
        setAlert({
          type: 'error',
          text: 'REVISION CONFLICT: CONFIGURATION CHANGED BY ANOTHER SESSION. CLICK SYNC TO RELOAD LATEST PARAMETERS.',
        });
      } else {
        setAlert({
          type: 'error',
          text: err?.message || 'FAILED TO COMMIT PARAMETERS',
        });
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  const executePullWithSavedConfig = async (cfgToRun = savedConfig) => {
    if (!cfgToRun) return;
    if (running || ACTIVE_JOB_STATUSES.has(syncStatus?.active_job?.status)) {
      return;
    }

    setRunning(true);
    setAlert(null);
    try {
      const job = await hostelApi.post('/api/sync/run', {
        fetch_mode: cfgToRun.fetch_mode,
        target_date: cfgToRun.fetch_mode === 'HISTORICAL_DATE' ? cfgToRun.target_date : null,
        selection_mode: cfgToRun.selection_mode,
        selected_device_ids:
          cfgToRun.selection_mode === 'ALL_ENABLED' ? null : cfgToRun.selected_device_ids || [],
        connection_timeout_seconds: cfgToRun.connection_timeout_seconds || 10,
        worker_concurrency: cfgToRun.worker_concurrency || 4,
        auto_purge_logs: Boolean(autoPurgeRequested),
      });
      setSyncStatus((prev) => ({
        ...(prev || {}),
        is_running: true,
        active_job: job,
        latest_job: job,
      }));
      setAlert({
        type: 'success',
        text: `SDK PULL INITIALIZED (${job.id} • TARGET DATE ${job.attendance_date})`,
      });
      pollJobUntilDone(job.id);
    } catch (err) {
      setRunning(false);
      setAlert({
        type: 'error',
        text: err?.message || 'FAILED TO EXECUTE SDK PULL',
      });
      await loadAll({ preserveForm: true, silent: true });
    }
  };

  const handleExecutePullClick = () => {
    if (autoPurgeRequested) {
      setAlert({
        type: 'error',
        text: 'AUTO_PURGE_LOGS CANNOT BE ENABLED UNTIL MULTI-DATE BUFFER PRESERVATION AND PURGE GATES ARE AUTHORIZED. RESET AUTO_PURGE_LOGS TO FALSE.',
      });
      return;
    }
    if (!deviceValidation.valid) {
      setAlert({ type: 'error', text: deviceValidation.error });
      return;
    }
    if (!dateValidation.valid) {
      setAlert({ type: 'error', text: dateValidation.error });
      return;
    }
    if (hasUnsavedChanges) {
      setShowUncommittedConfirm(true);
      return;
    }
    executePullWithSavedConfig();
  };

  const handleCancelActiveJob = async () => {
    const jobId = syncStatus?.active_job?.id;
    if (!jobId) return;
    try {
      const updated = await hostelApi.post(`/api/sync/cancel/${encodeURIComponent(jobId)}`);
      setSyncStatus((prev) => ({ ...(prev || {}), active_job: updated, latest_job: updated }));
      setAlert({ type: 'warning', text: `CANCELLATION REQUESTED FOR JOB ${updated.id}` });
    } catch (err) {
      setAlert({ type: 'error', text: err?.message || 'FAILED TO REQUEST CANCELLATION' });
    }
  };

  const failedItems = failedDevices?.items || [];
  const failedDeviceNames = useMemo(() => failedItems.map((d) => d.device_name), [failedItems]);
  const failedJsonArrayText = useMemo(() => JSON.stringify(failedDeviceNames), [failedDeviceNames]);
  const lastRunTimestamp =
    syncStatus?.latest_job?.completed_at ||
    overview?.last_completed_job?.completed_at ||
    failedItems[0]?.completed_at ||
    null;

  const handleCopyIssueDevices = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(failedJsonArrayText);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = failedJsonArrayText;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      setAlert({
        type: 'success',
        text: `COPIED ${failedDeviceNames.length} ISSUE DEVICE(S) TO CLIPBOARD: ${failedJsonArrayText}`,
      });
    } catch {
      setAlert({ type: 'error', text: 'CLIPBOARD COPY FAILED IN CURRENT BROWSER CONTEXT' });
    }
  };

  const handleUseIssueDevices = () => {
    if (failedDeviceNames.length === 0) return;
    setAllDevicesMode(false);
    prevManualDevicesRef.current = failedJsonArrayText;
    setTargetDevicesText(failedJsonArrayText);
    setAlert({
      type: 'warning',
      text: `POPULATED TARGET_DEVICES_ARRAY WITH ${failedDeviceNames.length} FAILED DEVICE(S). REVIEW AND COMMIT PARAMETERS BEFORE EXECUTING RETRY.`,
    });
  };

  if (loading && !savedConfig) {
    return <HostelLoading label="SYNCING HOSTEL SDK CONFIGURATION..." />;
  }

  const livePermitted = Boolean(syncStatus?.live_processing_enabled ?? overview?.live_processing_authorized);
  const activeJob = syncStatus?.active_job && ACTIVE_JOB_STATUSES.has(syncStatus.active_job.status)
    ? syncStatus.active_job
    : null;
  const activeOrLatestJob = activeJob || syncStatus?.latest_job || overview?.last_completed_job || null;

  return (
    <div className="hostel-sdk-container">
      {/* Status Alert Banner (monochrome matching Academic SdkControlPage) */}
      {alert?.text && (
        <div
          role="alert"
          style={{
            padding: '1rem 1.35rem',
            marginBottom: '1.5rem',
            background: alert.type === 'success' ? '#111' : alert.type === 'warning' ? '#1b1710' : '#221111',
            borderLeft: `2px solid ${alert.type === 'success' ? '#fff' : alert.type === 'warning' ? '#fbbf24' : '#f87171'}`,
            color: alert.type === 'success' ? '#fff' : alert.type === 'warning' ? '#fbbf24' : '#f87171',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: alert.type === 'success' ? '#fff' : alert.type === 'warning' ? '#fbbf24' : '#f87171',
                flexShrink: 0,
              }}
            />
            <span>{alert.text}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setAlert(null)}
            style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '0.2rem' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Primary SDK CORE CONFIGURATION Panel */}
      <div className="ud-card" style={{ padding: 0, border: '1px solid #222', borderRadius: '2px', background: '#141414' }}>
        <div
          style={{
            padding: '1.25rem 2rem',
            borderBottom: '1px solid #222',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
            background: '#1a1a1a',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Cpu size={18} color="#fff" />
            <h2
              style={{
                fontSize: '0.875rem',
                fontWeight: 900,
                letterSpacing: '0.1em',
                margin: 0,
                textTransform: 'uppercase',
                color: '#fff',
              }}
            >
              SDK CORE CONFIGURATION
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.65rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: hasUnsavedChanges ? '#fbbf24' : '#9ca3af',
                textTransform: 'uppercase',
              }}
            >
              REV {savedConfig?.revision ?? 1} • {hasUnsavedChanges ? 'UNSAVED CHANGES' : 'SAVED'}
            </span>
            <span
              style={{
                fontSize: '0.65rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: livePermitted ? '#86efac' : '#737373',
                textTransform: 'uppercase',
              }}
            >
              {livePermitted ? 'LIVE_SYNC: ENABLED' : 'GATE: LIVE_PROCESSING_ENABLED=FALSE'}
            </span>
            <button
              type="button"
              onClick={() => loadAll({ preserveForm: false, silent: true })}
              disabled={refreshingStatus}
              title="Refresh saved config and device registry"
              style={{
                background: '#222',
                border: '1px solid #333',
                borderRadius: '2px',
                color: '#d1d5db',
                padding: '0.32rem 0.55rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.65rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              <RefreshCw size={12} className={refreshingStatus ? 'hostel-spin' : ''} />
              <span>SYNC</span>
            </button>
          </div>
        </div>

        <div style={{ padding: '2.25rem 2rem', display: 'flex', flexDirection: 'column', gap: '2rem', background: '#141414' }}>
          <div className="hostel-sdk-grid">
            {/* TARGET_DEVICES_ARRAY */}
            <div className="hostel-sdk-span-2">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  marginBottom: '0.55rem',
                  flexWrap: 'wrap',
                }}
              >
                <label className="input-label" htmlFor="targetDevicesText" style={{ margin: 0 }}>
                  TARGET_DEVICES_ARRAY
                </label>
                <button
                  type="button"
                  onClick={handleToggleAllDevices}
                  aria-pressed={allDevicesMode}
                  style={{
                    background: allDevicesMode ? '#fff' : '#1a1a1a',
                    color: allDevicesMode ? '#000' : '#d1d5db',
                    border: `1px solid ${allDevicesMode ? '#fff' : '#333'}`,
                    borderRadius: '2px',
                    padding: '0.35rem 0.85rem',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  {allDevicesMode ? `ALL DEVICES (ON • ${enabledDevices.length})` : 'ALL DEVICES'}
                </button>
              </div>

              <textarea
                id="targetDevicesText"
                className="input-tech"
                value={targetDevicesText}
                onChange={(e) => handleDevicesTextChange(e.target.value)}
                placeholder='null (ALL ENABLED) | ["BH1 GF", "BH1 SF", "GH2 FF"]'
                rows={5}
                style={{
                  resize: 'none',
                  backgroundColor: '#0a0a0a',
                  border: `1px solid ${!deviceValidation.valid ? '#7f1d1d' : '#222'}`,
                  fontSize: '0.875rem',
                  fontFamily: 'monospace',
                  padding: '1rem',
                  width: '100%',
                }}
              />

              <div
                style={{
                  fontSize: '0.7rem',
                  color: deviceValidation.valid ? '#737373' : '#f87171',
                  marginTop: '0.65rem',
                  fontWeight: 600,
                  lineHeight: 1.45,
                }}
              >
                {!deviceValidation.valid ? (
                  deviceValidation.error
                ) : allDevicesMode ? (
                  <>
                    INFO: ALL DEVICES ACTIVE (<code style={{ color: '#fff' }}>null</code> / <code style={{ color: '#fff' }}>ALL_ENABLED</code>) — TARGETING ALL{' '}
                    <span style={{ color: '#fff' }}>{enabledDevices.length}</span> REGISTERED ENABLED HOSTEL DEVICES DYNAMICALLY.
                  </>
                ) : (
                  <>
                    INFO: TARGETING <span style={{ color: '#fff' }}>{deviceValidation.resolvedIds.length}</span> VALIDATED HOSTEL DEVICE(S):{' '}
                    <code style={{ color: '#d1d5db' }}>{JSON.stringify(deviceValidation.resolvedNames)}</code>
                  </>
                )}
              </div>
            </div>

            {/* TARGET_FETCH_PERIOD */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <label className="input-label" htmlFor="fetchDate" style={{ margin: 0 }}>
                  TARGET_FETCH_PERIOD
                </label>
                {targetDate && (
                  <button
                    type="button"
                    onClick={() => setTargetDate('')}
                    style={{
                      background: '#1a1a1a',
                      color: '#d1d5db',
                      border: '1px solid #333',
                      borderRadius: '2px',
                      padding: '0.2rem 0.55rem',
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                    }}
                  >
                    <RotateCcw size={11} />
                    <span>CLEAR</span>
                  </button>
                )}
              </div>
              <input
                type="date"
                id="fetchDate"
                className="input-tech"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                style={{
                  backgroundColor: '#0a0a0a',
                  border: `1px solid ${!dateValidation.valid ? '#7f1d1d' : '#222'}`,
                }}
              />
              <div
                style={{
                  fontSize: '0.65rem',
                  color: dateValidation.valid ? '#6b7280' : '#f87171',
                  marginTop: '0.5rem',
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                }}
              >
                {!dateValidation.valid
                  ? dateValidation.error
                  : targetDate
                    ? `HISTORICAL (${targetDate}) -> DATE-SPECIFIC EXCEL ARCHIVE ONLY`
                    : 'EMPTY DATE (dd-mm-yyyy) -> CURRENT DAY IN ASIA/KOLKATA (ACTIVE WORKBOOK)'}
              </div>
            </div>

            {/* AUTO_PURGE_LOGS */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '1rem 1.25rem',
                  background: '#0a0a0a',
                  border: `1px solid ${autoPurgeRequested ? '#7f1d1d' : '#222'}`,
                  borderRadius: '2px',
                }}
              >
                <div style={{ paddingRight: '0.75rem' }}>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: '#fff',
                      marginBottom: '0.2rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                    }}
                  >
                    AUTO_PURGE_LOGS
                  </div>
                  <div style={{ fontSize: '0.6rem', color: autoPurgeRequested ? '#f87171' : '#6b7280', fontWeight: 700 }}>
                    {autoPurgeRequested
                      ? 'RESTRICTED BY BACKEND (AUTO_PURGE_PROHIBITED)'
                      : 'FULL BUFFER DELETION RESTRICTED (FALSE)'}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={autoPurgeRequested}
                  aria-label="Toggle AUTO_PURGE_LOGS"
                  onClick={handleToggleAutoPurgeClick}
                  style={{
                    width: '40px',
                    height: '20px',
                    borderRadius: '2px',
                    background: autoPurgeRequested ? '#fff' : '#222',
                    border: 'none',
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'all 0.2s ease',
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '1px',
                      background: autoPurgeRequested ? '#000' : '#444',
                      position: 'absolute',
                      top: '4px',
                      left: autoPurgeRequested ? '24px' : '4px',
                      transition: 'all 0.2s ease',
                    }}
                  />
                </button>
              </div>
              <div style={{ fontSize: '0.63rem', color: '#6b7280', marginTop: '0.5rem', fontWeight: 700 }}>
                IRREVERSIBLE FULL TERMINAL BUFFER CLEAR — REMAINS BLOCKED UNTIL MULTI-DATE PRESERVATION & AUDIT GATES PASS.
              </div>
            </div>
          </div>

          {/* Live / Latest Execution Inline Progress Strip (only when an execution exists) */}
          {activeOrLatestJob && (
            <div
              style={{
                background: '#0a0a0a',
                border: '1px solid #222',
                borderRadius: '2px',
                padding: '1rem 1.25rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  marginBottom: activeOrLatestJob.device_results?.length ? '0.75rem' : 0,
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#e5e7eb', letterSpacing: '0.05em' }}>
                  {activeJob ? 'ACTIVE JOB' : 'LATEST EXECUTION'}:{' '}
                  <code style={{ color: '#fff' }}>{activeOrLatestJob.id}</code> • DATE:{' '}
                  <span style={{ color: '#fff' }}>{activeOrLatestJob.attendance_date}</span> • STATUS:{' '}
                  <span style={{ color: activeOrLatestJob.status === 'COMPLETED' ? '#fff' : '#f87171' }}>
                    {activeOrLatestJob.status}
                  </span>{' '}
                  • DEVICES: {activeOrLatestJob.completed_devices}/{activeOrLatestJob.total_devices}
                </div>
                {activeJob && (
                  <button
                    type="button"
                    className="btn-solid"
                    onClick={handleCancelActiveJob}
                    style={{ padding: '0.3rem 0.7rem', fontSize: '0.68rem', background: '#222', border: '1px solid #333' }}
                  >
                    <StopCircle size={13} />
                    <span>CANCEL JOB</span>
                  </button>
                )}
              </div>

              {activeOrLatestJob.device_results?.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {activeOrLatestJob.device_results.map((dr) => {
                    const isOk = dr.outcome === 'SUCCESS_WITH_RECORDS' || dr.outcome === 'SUCCESS_NO_RECORDS';
                    return (
                      <span
                        key={dr.device_id}
                        style={{
                          fontFamily: 'monospace',
                          fontSize: '0.72rem',
                          padding: '0.25rem 0.55rem',
                          background: '#141414',
                          border: `1px solid ${isOk ? '#333' : '#7f1d1d'}`,
                          color: isOk ? '#d1d5db' : '#f87171',
                        }}
                      >
                        {dr.device_name}: {dr.outcome}
                        {dr.error_classification ? ` (${dr.error_classification})` : ''}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Action Buttons (matching Academic layout) */}
          <div className="hostel-sdk-actions">
            <button
              type="button"
              className="btn-solid"
              onClick={handleCommitParameters}
              disabled={saving || running || Boolean(activeJob)}
              style={{
                flex: 1,
                backgroundColor: '#222',
                color: '#fff',
                height: '50px',
                border: `1px solid ${hasUnsavedChanges ? '#fff' : '#333'}`,
                justifyContent: 'center',
              }}
            >
              {saving ? <RefreshCw className="hostel-spin" size={16} /> : <Save size={16} />}
              <span>{saving ? 'COMMITTING...' : 'COMMIT PARAMETERS'}</span>
            </button>

            <button
              type="button"
              className="btn-solid"
              onClick={handleExecutePullClick}
              disabled={running || saving || Boolean(activeJob)}
              style={{
                flex: 1,
                backgroundColor: '#fff',
                color: '#000',
                height: '50px',
                border: 'none',
                fontWeight: 900,
                justifyContent: 'center',
              }}
            >
              {running || activeJob ? <RefreshCw className="hostel-spin" size={16} /> : <Terminal size={16} />}
              <span>{running || activeJob ? 'PULL IN PROGRESS...' : 'EXECUTE SDK PULL'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ISSUE DEVICES Section */}
      <div className="ud-card" style={{ padding: 0, border: '1px solid #222', borderRadius: '2px', background: '#141414', marginTop: '2rem' }}>
        <div
          style={{
            padding: '1.25rem 2rem',
            borderBottom: '1px solid #222',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            background: '#1a1a1a',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Terminal size={18} color="#f87171" />
            <h2
              style={{
                fontSize: '0.875rem',
                fontWeight: 900,
                letterSpacing: '0.1em',
                margin: 0,
                textTransform: 'uppercase',
                color: '#fff',
              }}
            >
              ISSUE DEVICES
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-solid"
              onClick={handleCopyIssueDevices}
              style={{
                backgroundColor: '#222',
                color: '#fff',
                border: '1px solid #333',
                padding: '0.45rem 0.9rem',
                fontSize: '0.7rem',
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'COPIED' : 'COPY DEVICES'}</span>
            </button>

            <button
              type="button"
              className="btn-solid"
              onClick={handleUseIssueDevices}
              disabled={failedDeviceNames.length === 0}
              style={{
                backgroundColor: failedDeviceNames.length > 0 ? '#fff' : '#1a1a1a',
                color: failedDeviceNames.length > 0 ? '#000' : '#525252',
                border: '1px solid #333',
                padding: '0.45rem 0.9rem',
                fontSize: '0.7rem',
                fontWeight: 800,
              }}
            >
              <RotateCcw size={14} />
              <span>USE ISSUE DEVICES</span>
            </button>
          </div>
        </div>

        <div style={{ padding: '2rem', background: '#141414' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div
              data-testid="issue-devices-json"
              style={{
                background: '#0a0a0a',
                padding: '1.25rem',
                border: '1px solid #222',
                borderRadius: '4px',
                fontFamily: 'monospace',
                fontSize: '0.875rem',
                color: '#f87171',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight: '320px',
                overflowY: 'auto',
                lineHeight: 1.5,
              }}
            >
              {failedJsonArrayText}
            </div>

            {failedItems.length === 0 ? (
              <div style={{ fontSize: '0.72rem', color: '#737373', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {failedDevices?.latest_job_id
                  ? `NO FAILED DEVICES IN LATEST EXECUTION (${failedDevices.latest_job_id}).`
                  : 'NO SDK EXECUTION RECORDED YET — FAILED DEVICES FROM COMPLETED JOBS WILL APPEAR HERE.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontSize: '0.68rem', color: '#9ca3af', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  FAILURE CLASSIFICATION DETAILS ({failedItems.length} • JOB {failedDevices.latest_job_id})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {failedItems.map((item) => (
                    <div
                      key={`${item.device_id}-${item.outcome}`}
                      style={{
                        background: '#0a0a0a',
                        border: '1px solid #222',
                        padding: '0.55rem 0.85rem',
                        fontSize: '0.74rem',
                        fontFamily: 'monospace',
                        color: '#e5e7eb',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        <strong style={{ color: '#f87171' }}>{item.device_name}</strong> [{item.outcome}
                        {item.error_classification ? ` / ${item.error_classification}` : ''}]
                      </span>
                      <span style={{ color: '#9ca3af' }}>{item.error_message || 'Execution did not complete'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ fontSize: '0.7rem', color: '#666', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              LAST RUN: {lastRunTimestamp || 'NONE'}
            </div>
          </div>
        </div>
      </div>

      {/* AUTO_PURGE_LOGS Warning & Confirmation Modal */}
      <HostelModal open={showPurgeConfirm} title="AUTO_PURGE_LOGS — Irreversible Operation Warning" onClose={() => setShowPurgeConfirm(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.84rem', color: '#d1d5db', lineHeight: 1.5 }}>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', padding: '0.85rem', background: '#221111', border: '1px solid #7f1d1d' }}>
              <AlertTriangle size={18} color="#f87171" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: '#f87171', display: 'block', marginBottom: '0.25rem' }}>
                  FULL TERMINAL BUFFER DELETION WARNING
                </strong>
                <span>
                  Enabling <code>AUTO_PURGE_LOGS</code> requests deleting the <strong>entire multi-date attendance buffer</strong> on each
                  successfully processed terminal — not just records matching <code>TARGET_FETCH_PERIOD</code>.
                </span>
              </div>
            </div>
            <p style={{ margin: 0 }}>
              The Option A direct-buffer retrieval adapter currently filters punches to the target attendance date and discards records
              outside that date, so single-date sync does not durably preserve all terminal history. Accordingly, the backend enforces{' '}
              <code>AUTO_PURGE_LOGS=false</code>, SQLite <code>CHECK (auto_purge_logs = 0)</code>, and read-only terminal access (
              <code>AutoPurgeProhibitedError</code>). Devices that fail retrieval, processing, persistence, or verification are never purged.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn-solid"
                onClick={() => {
                  setAutoPurgeRequested(false);
                  setShowPurgeConfirm(false);
                }}
                style={{ background: '#fff', color: '#000', fontWeight: 800 }}
              >
                Keep Disabled (False)
              </button>
              <button
                type="button"
                className="btn-solid"
                onClick={() => {
                  setAutoPurgeRequested(true);
                  setShowPurgeConfirm(false);
                  setAlert({
                    type: 'warning',
                    text: 'AUTO_PURGE_LOGS TOGGLED FOR GATE INSPECTION — BACKEND WILL REJECT COMMIT/EXECUTION WHILE UNSUPPORTED.',
                  });
                }}
                style={{ background: '#222', color: '#f87171', border: '1px solid #7f1d1d' }}
              >
                Inspect Restriction (Surface Backend Error)
              </button>
            </div>
          </div>
      </HostelModal>

      {/* Uncommitted Parameter Guard Modal before EXECUTE SDK PULL */}
      <HostelModal open={showUncommittedConfirm} title="Uncommitted Configuration Parameters" onClose={() => setShowUncommittedConfirm(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.84rem', color: '#d1d5db', lineHeight: 1.5 }}>
            <p style={{ margin: 0 }}>
              You modified <code>TARGET_DEVICES_ARRAY</code>, <code>TARGET_FETCH_PERIOD</code>, or <code>AUTO_PURGE_LOGS</code> without
              committing them to the backend configuration.
            </p>
            <p style={{ margin: 0, color: '#9ca3af' }}>
              SDK execution runs against the validated committed parameters. Commit the edited parameters first to continue with execution.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-solid"
                onClick={() => setShowUncommittedConfirm(false)}
                style={{ background: '#222', border: '1px solid #333' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-solid"
                onClick={async () => {
                  setShowUncommittedConfirm(false);
                  const ok = await handleCommitParameters();
                  if (ok) {
                    const freshCfg = await hostelApi.get('/api/dashboard/config');
                    setSavedConfig(freshCfg);
                    await executePullWithSavedConfig(freshCfg);
                  }
                }}
                style={{ background: '#fff', color: '#000', fontWeight: 800 }}
              >
                Commit & Execute Pull
              </button>
            </div>
          </div>
      </HostelModal>
    </div>
  );
}
