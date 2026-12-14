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
import { useHostelRealtime } from '../../utils/HostelRealtimeContext';
import { HostelLoading, HostelModal } from '../../components/HostelShared';
import { useAdaptivePolling } from '../../utils/useAdaptivePolling';
import { useHostelSyncMonitor } from '../../utils/useHostelSyncMonitor';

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
  const prevManualDevicesRef = useRef('[]');
  const mountedRef = useRef(true);

  const [loading, setLoading] = useState(true);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [trackedJobId, setTrackedJobId] = useState(null);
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
    setTrackedJobId(null);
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
    async ({ preserveForm = false, silent = false, dateOverride = null } = {}) => {
      if (!silent) setLoading(true);
      setRefreshingStatus(true);
      try {
        const [ov, cfg, devResp, st] = await Promise.all([
          hostelApi.get('/api/dashboard/overview?compact=true'),
          hostelApi.get('/api/dashboard/config'),
          hostelApi.get('/api/devices'),
          hostelApi.get('/api/sync/status'),
        ]);
        const effectiveIssueDate =
          dateOverride !== null
            ? dateOverride
            : preserveForm
              ? (targetDate || null)
              : (cfg?.fetch_mode === 'HISTORICAL_DATE' && cfg?.target_date ? cfg.target_date : null);
        const failedUrl = effectiveIssueDate
          ? `/api/sync/failed-devices?attendance_date=${encodeURIComponent(effectiveIssueDate)}`
          : '/api/sync/failed-devices';
        const failed = await hostelApi.get(failedUrl);
        const devList = devResp?.items || [];
        setOverview(ov);
        setSavedConfig(cfg);
        setDevices(devList);
        setSyncStatus(st);
        setFailedDevices(failed || { latest_job_id: null, attendance_date: effectiveIssueDate, items: [], review_items: [], total: 0 });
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
    [hostelApi, syncFormFromConfig, targetDate]
  );

  const pollActiveJobOnce = useCallback(
    async ({ signal } = {}) => {
      if (!trackedJobId) return null;
      const job = await hostelApi.get(`/api/sync/status/${encodeURIComponent(trackedJobId)}?compact=true`, { signal });
      if (!mountedRef.current || !job) return job;
      setSyncStatus((prev) => ({
        ...(prev || {}),
        is_running: ACTIVE_JOB_STATUSES.has(job.status),
        active_job: ACTIVE_JOB_STATUSES.has(job.status) ? job : null,
        latest_job: job,
      }));
      if (!ACTIVE_JOB_STATUSES.has(job.status)) {
        setTrackedJobId(null);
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
      return job;
    },
    [hostelApi, loadAll, trackedJobId]
  );

  const realtime = useHostelRealtime();
  const isAnyExecutionRunning = Boolean(
    trackedJobId ||
      syncStatus?.is_running ||
      syncStatus?.latest_running_execution?.is_running
  );

  const { connectionState: sdkPollConnection } = useAdaptivePolling({
    fetcher: async ({ signal } = {}) => {
      if (trackedJobId) {
        return pollActiveJobOnce({ signal });
      }
      return loadAll({ preserveForm: true, silent: true });
    },
    getIntervalMs: () => (realtime?.connectionMode === 'SSE_LIVE' ? 15000 : 3500),
    enabled: isAnyExecutionRunning,
    runImmediately: false,
    pauseWhenHidden: true,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
  });

  useEffect(() => {
    if (!realtime?.subscribe) return undefined;
    return realtime.subscribe(
      ['SDK_JOB_UPDATED', 'AUTOMATION_UPDATED', 'REPORT_UPDATED'],
      ({ payload }) => {
        if (trackedJobId && (!payload?.job_id || payload.job_id === trackedJobId)) {
          pollActiveJobOnce();
        } else {
          loadAll({ preserveForm: true, silent: true });
        }
      }
    );
  }, [trackedJobId, realtime, pollActiveJobOnce, loadAll]);

  useHostelSyncMonitor({
    hostelApi,
    enabled: !trackedJobId,
    onRevisionChanged: () => {
      loadAll({ preserveForm: true, silent: true });
    },
  });

  const pollJobUntilDone = useCallback((jobId) => {
    setRunning(true);
    setTrackedJobId(jobId);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    loadAll({ preserveForm: false }).then((res) => {
      if (mountedRef.current && res?.st?.active_job && ACTIVE_JOB_STATUSES.has(res.st.active_job.status)) {
        pollJobUntilDone(res.st.active_job.id);
      }
    });
    return () => {
      mountedRef.current = false;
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
  const reviewItems = failedDevices?.review_items || [];
  const activeJob =
    syncStatus?.active_job && ACTIVE_JOB_STATUSES.has(syncStatus.active_job.status)
      ? syncStatus.active_job
      : null;
  const runningExecution = syncStatus?.latest_running_execution || null;
  const completedExecution = syncStatus?.latest_completed_execution || null;
  const currentDayExecution = syncStatus?.latest_current_day_execution || null;
  const historicalExecution = syncStatus?.latest_historical_execution || null;
  const activeOrLatestJob =
    activeJob || syncStatus?.latest_job || overview?.last_completed_job || null;
  const unifiedActiveOrLatest =
    (runningExecution?.is_running ? runningExecution : null) ||
    completedExecution ||
    currentDayExecution ||
    null;
  const executionSummary =
    failedDevices?.execution_summary ||
    activeOrLatestJob?.coverage_summary?.execution_summary ||
    null;
  const failedDeviceNames = useMemo(() => failedItems.map((d) => d.device_name), [failedItems]);
  const failedJsonArrayText = useMemo(() => JSON.stringify(failedDeviceNames), [failedDeviceNames]);
  const lastRunTimestamp =
    syncStatus?.latest_job?.completed_at ||
    overview?.last_completed_job?.completed_at ||
    failedItems[0]?.completed_at ||
    null;

  const refreshIssueDevicesForDate = useCallback(
    async (dateStr) => {
      try {
        const q = dateStr ? `?attendance_date=${encodeURIComponent(dateStr)}` : '';
        const failed = await hostelApi.get(`/api/sync/failed-devices${q}`);
        if (failed) setFailedDevices(failed);
      } catch {
        // Ignore transient lookup error while editing date
      }
    },
    [hostelApi]
  );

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

  return (
    <div className="hostel-sdk-container">
      {/* Connection Recovery Warning (preserves last verified data) */}
      {sdkPollConnection.isStale && trackedJobId && (
        <div
          role="status"
          style={{
            padding: '0.75rem 1.25rem',
            marginBottom: '1rem',
            background: '#1c180e',
            borderLeft: '2px solid #fbbf24',
            color: '#fde68a',
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}
        >
          CONNECTION UNSTABLE DURING SDK MONITORING — RETAINING LAST VERIFIED STATUS (NEXT RETRY ~
          {sdkPollConnection.nextRetryMs ? Math.round(sdkPollConnection.nextRetryMs / 1000) : 10}S)
        </div>
      )}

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
              {livePermitted ? 'LIVE_SYNC: READY' : 'LIVE_SYNC: DISABLED'}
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
                    onClick={() => {
                    setTargetDate('');
                    refreshIssueDevicesForDate('');
                  }}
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
                onChange={(e) => {
                  const val = e.target.value;
                  setTargetDate(val);
                  refreshIssueDevicesForDate(val || '');
                }}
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
                      ? 'DESTRUCTIVE BUFFER PURGE ARMED (REQUIRES VERIFIED FULL BACKUP)'
                      : 'FULL BUFFER DELETION DISABLED BY DEFAULT (SAFE MODE)'}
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
                IRREVERSIBLE FULL TERMINAL BUFFER CLEAR — REQUIRES FULL MULTI-DATE BACKUP, SHA256 & AUDIT VERIFICATION.
              </div>
            </div>
          </div>

          {/* Unified Live / Latest Execution Strip (Manual + Scheduled + Recovery) */}
          {(activeOrLatestJob || unifiedActiveOrLatest) && (() => {
            const dispTrigger =
              activeOrLatestJob?.trigger_source ||
              unifiedActiveOrLatest?.trigger_source ||
              'MANUAL';
            const dispCycleId =
              activeOrLatestJob?.cycle_id || unifiedActiveOrLatest?.cycle_id || null;
            const dispSlot =
              activeOrLatestJob?.slot_time_hhmm || unifiedActiveOrLatest?.slot_time_hhmm || null;
            const dispStage =
              activeOrLatestJob?.workflow_stage ||
              unifiedActiveOrLatest?.workflow_stage ||
              activeOrLatestJob?.status ||
              unifiedActiveOrLatest?.status ||
              'UNKNOWN';
            const dispExcel =
              activeOrLatestJob?.excel_verified ?? unifiedActiveOrLatest?.excel_verified ?? null;
            const dispCombineStatus =
              activeOrLatestJob?.combine_status ||
              unifiedActiveOrLatest?.combine_status ||
              null;
            const dispTextVerified = Boolean(
              activeOrLatestJob?.text_output_verified ??
                unifiedActiveOrLatest?.text_output_verified
            );
            const dispTextStatus =
              activeOrLatestJob?.text_output_status ||
              unifiedActiveOrLatest?.text_output_status ||
              null;
            const dispDate =
              activeOrLatestJob?.attendance_date ||
              unifiedActiveOrLatest?.attendance_date ||
              '—';
            const dispFetchMode =
              activeOrLatestJob?.fetch_mode || unifiedActiveOrLatest?.fetch_mode || 'CURRENT_DATE';
            const dispStarted =
              activeOrLatestJob?.started_at || unifiedActiveOrLatest?.started_at || null;
            const dispCompleted =
              activeOrLatestJob?.completed_at || unifiedActiveOrLatest?.completed_at || null;
            const dispIsRunning = Boolean(
              activeJob || runningExecution?.is_running
            );
            const dispId =
              activeOrLatestJob?.id || unifiedActiveOrLatest?.job_id || dispCycleId || 'N/A';
            const dispStatus =
              (runningExecution?.is_running ? runningExecution.status : null) ||
              activeOrLatestJob?.status ||
              unifiedActiveOrLatest?.status ||
              'IDLE';

            const fmtTime = (val) => {
              if (!val) return '—';
              try {
                const d = new Date(val);
                if (Number.isNaN(d.getTime())) return String(val);
                return `${d.toLocaleTimeString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                })} IST`;
              } catch {
                return String(val);
              }
            };

            return (
            <div
              data-testid="sdk-unified-execution-strip"
              style={{
                background: '#0a0a0a',
                border: dispCombineStatus === 'FAILED' ? '1px solid #7f1d1d' : '1px solid #222',
                borderRadius: '2px',
                padding: '1rem 1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#e5e7eb', letterSpacing: '0.05em', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                  <span>{dispIsRunning ? 'ACTIVE EXECUTION' : 'LATEST EXECUTION'}:</span>
                  <code style={{ color: '#fff' }}>{dispId}</code>
                  {dispCycleId && (
                    <span style={{ padding: '0.12rem 0.42rem', background: '#171717', border: '1px solid #333', color: '#93c5fd', fontSize: '0.65rem', fontFamily: 'monospace' }}>
                      CYCLE {dispCycleId}
                    </span>
                  )}
                  <span style={{ padding: '0.12rem 0.42rem', background: '#171717', border: '1px solid #333', color: dispTrigger === 'MANUAL' ? '#e5e7eb' : '#60a5fa', fontSize: '0.65rem', fontFamily: 'monospace' }}>
                    {dispTrigger}{dispSlot ? ` · ${dispSlot} IST` : ''}
                  </span>
                  <span style={{ color: '#9ca3af' }}>•</span>
                  <span>
                    DATE: <span style={{ color: '#fff' }}>{dispDate}</span>{' '}
                    <span style={{ fontSize: '0.63rem', color: dispFetchMode === 'HISTORICAL_DATE' ? '#fbbf24' : '#4ade80' }}>
                      [{dispFetchMode === 'HISTORICAL_DATE' ? 'HISTORICAL' : 'CURRENT DAY'}]
                    </span>
                  </span>
                  <span style={{ color: '#9ca3af' }}>•</span>
                  <span>
                    STATUS:{' '}
                    <span style={{ color: dispStatus === 'COMPLETED' ? '#4ade80' : dispIsRunning ? '#60a5fa' : '#f87171' }}>
                      {dispStatus}
                    </span>
                  </span>
                  <span style={{ color: '#9ca3af' }}>•</span>
                  <span>
                    STAGE: <span style={{ color: '#d1d5db' }}>{dispStage}</span>
                  </span>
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

              {/* Unified Pipeline & Count Strip */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.85rem',
                  fontSize: '0.68rem',
                  fontFamily: 'monospace',
                  color: '#9ca3af',
                  padding: '0.45rem 0.65rem',
                  background: '#111',
                  border: '1px solid #1e1e1e',
                }}
              >
                <span>DEVICES: <strong style={{ color: '#fff' }}>{activeOrLatestJob?.completed_devices ?? unifiedActiveOrLatest?.completed_devices ?? 0}/{activeOrLatestJob?.total_devices ?? unifiedActiveOrLatest?.total_devices ?? 0}</strong></span>
                <span>RAW/MATCHED: <strong style={{ color: '#fff' }}>{executionSummary?.raw_buffer_records ?? unifiedActiveOrLatest?.raw_buffer_records ?? 0}/{activeOrLatestJob?.matched_resident_count ?? unifiedActiveOrLatest?.matched_resident_count ?? 0}</strong></span>
                <span>STARTED: <strong style={{ color: '#d1d5db' }}>{fmtTime(dispStarted)}</strong></span>
                <span>COMPLETED: <strong style={{ color: '#d1d5db' }}>{fmtTime(dispCompleted)}</strong></span>
                <span>
                  EXCEL:{' '}
                  <strong style={{ color: dispExcel === true ? '#4ade80' : dispExcel === false ? '#f87171' : '#9ca3af' }}>
                    {dispExcel === true ? 'VERIFIED' : dispExcel === false ? 'FAILED' : 'N/A'}
                  </strong>
                </span>
                <span>
                  COMBINE:{' '}
                  <strong style={{ color: dispCombineStatus === 'COMPLETED' ? '#4ade80' : dispCombineStatus === 'FAILED' ? '#f87171' : dispCombineStatus === 'RUNNING' ? '#60a5fa' : '#9ca3af' }}>
                    {dispCombineStatus || 'PENDING'}
                  </strong>
                </span>
                <span>
                  TEXT REPORT:{' '}
                  <strong style={{ color: dispTextVerified ? '#4ade80' : dispTextStatus === 'FAILED' ? '#f87171' : '#9ca3af' }}>
                    {dispTextStatus || (dispTextVerified ? 'VERIFIED' : 'PENDING')}
                  </strong>
                </span>
              </div>

              {/* Current-Day vs Historical Separation Context */}
              {(currentDayExecution || historicalExecution) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.64rem', fontFamily: 'monospace', color: '#888' }}>
                  {currentDayExecution && (
                    <span>
                      CURRENT-DAY LATEST: <span style={{ color: '#d1d5db' }}>{currentDayExecution.attendance_date}</span> ({currentDayExecution.trigger_source} · {currentDayExecution.status} · Combine: {currentDayExecution.combine_status || 'N/A'})
                    </span>
                  )}
                  {historicalExecution && (
                    <span>
                      HISTORICAL LATEST: <span style={{ color: '#fbbf24' }}>{historicalExecution.attendance_date}</span> ({historicalExecution.trigger_source} · {historicalExecution.status} · Output Preserved)
                    </span>
                  )}
                </div>
              )}

              {activeOrLatestJob?.device_results?.length > 0 && (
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
            );
          })()}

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
                  ? `NO OUTSTANDING FAILED DEVICES FOR ${failedDevices.attendance_date || 'LATEST EXECUTION'} (${failedDevices.latest_job_id}).`
                  : 'NO SDK EXECUTION RECORDED YET — FAILED DEVICES FROM COMPLETED JOBS WILL APPEAR HERE.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontSize: '0.68rem', color: '#9ca3af', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  FAILURE CLASSIFICATION DETAILS ({failedItems.length} • DATE {failedDevices?.attendance_date || 'LATEST'} • JOB {failedDevices.latest_job_id})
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
                        <strong style={{ color: '#f87171' }}>{item.device_name}</strong> ({item.device_ip}:{item.device_port}) [{item.outcome}
                        {item.error_classification ? ` / ${item.error_classification}` : ''}] • {item.issue_category || 'RETRY_QUEUE'}
                      </span>
                      <span style={{ color: '#9ca3af' }}>{item.error_message || 'Execution did not complete'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {reviewItems.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontSize: '0.68rem', color: '#fbbf24', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  NO MATCHING RESIDENT RECORDS / ADMIN REVIEW REQUIRED ({reviewItems.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {reviewItems.map((item) => (
                    <div
                      key={`rev-${item.device_id}`}
                      style={{
                        background: '#0a0a0a',
                        border: '1px solid #332701',
                        padding: '0.55rem 0.85rem',
                        fontSize: '0.74rem',
                        fontFamily: 'monospace',
                        color: '#fde68a',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>
                        <strong>{item.device_name}</strong> ({item.device_ip}:{item.device_port}) [{item.error_classification || 'NO_MATCHING_RESIDENT_RECORDS'}]
                      </span>
                      <span style={{ color: '#d1d5db' }}>{item.error_message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {executionSummary && (
              <div
                style={{
                  background: '#0a0a0a',
                  border: '1px solid #222',
                  padding: '0.65rem 0.9rem',
                  fontSize: '0.7rem',
                  fontFamily: 'monospace',
                  color: '#9ca3af',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.85rem',
                }}
              >
                <span>SELECTED: {executionSummary.total_devices_selected ?? 0}</span>
                <span>UPDATED: {executionSummary.devices_updated_and_verified ?? 0}</span>
                <span>UP_TO_DATE: {executionSummary.devices_already_up_to_date ?? 0}</span>
                <span>NO_LOG: {executionSummary.devices_no_attendance_records ?? 0}</span>
                <span>OFFLINE: {executionSummary.devices_offline ?? 0}</span>
                <span>FAILED: {executionSummary.devices_failed ?? 0}</span>
                <span>NO_MATCH: {executionSummary.devices_no_matching_resident_records ?? 0}</span>
                <span>EXCEL: {executionSummary.excel_workbook_commit || 'N/A'}</span>
                <span>COMBINE: {activeOrLatestJob?.combine_status || unifiedActiveOrLatest?.combine_status || 'N/A'}</span>
                <span>TEXT: {activeOrLatestJob?.text_output_status || unifiedActiveOrLatest?.text_output_status || 'N/A'}</span>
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
              Full terminal log purge clears every date in the device buffer after a complete multi-date JSON backup (including unmatched
              records) is persisted, SHA256-verified, and SQLite/workbook commits succeed. Devices that fail retrieval, processing,
              persistence, or verification are never purged. When server-side <code>AUTO_PURGE_LOGS=false</code>, this remains blocked.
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
                    text: 'AUTO_PURGE_LOGS SELECTED — DESTRUCTIVE PURGE STILL REQUIRES SERVER AUTHORIZATION (AUTO_PURGE_LOGS=true) & VERIFIED FULL-BUFFER BACKUP.',
                  });
                }}
                style={{ background: '#222', color: '#f87171', border: '1px solid #7f1d1d' }}
              >
                Acknowledge Warning (Test Request)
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
