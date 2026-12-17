import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Edit2,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import HostelAutomationDeviceSelection from '../../components/HostelAutomationDeviceSelection';
import HostelAutomationStatusPanel from '../../components/HostelAutomationStatusPanel';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import { useHostelRealtime } from '../../utils/HostelRealtimeContext';
import {
  HOUR_12_OPTIONS,
  MINUTE_OPTIONS,
  amPmPartsToHhmm,
  computeNextScheduledPreview,
  formatHhmmAmPm,
  hhmmToAmPmParts,
  normalizeSlotsFromConfig,
} from '../../utils/hostelTimeUtils';
import { useAdaptivePolling } from '../../utils/useAdaptivePolling';
import { useHostelSyncMonitor } from '../../utils/useHostelSyncMonitor';

const DAY_BUTTONS = [
  { id: 0, label: 'MON' },
  { id: 1, label: 'TUE' },
  { id: 2, label: 'WED' },
  { id: 3, label: 'THU' },
  { id: 4, label: 'FRI' },
  { id: 5, label: 'SAT' },
  { id: 6, label: 'SUN' },
];

const ACTIVE_STATES = new Set([
  'QUEUED',
  'RUNNING',
  'RECOVERY_RETRY',
  'STOP_REQUESTED',
  'STOPPING',
]);

const IST_WEEKDAY_TO_INDEX = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

const parseBackendTimestampMs = (value) => {
  if (!value) return null;
  const normalized = String(value).trim().replace(' ', 'T');
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
};

const getIstClockInfo = (nowMs = Date.now()) => {
  try {
    const dt = new Date(nowMs);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const dayIdx = IST_WEEKDAY_TO_INDEX[map.weekday] ?? ((dt.getDay() + 6) % 7);
    const secsOfDay =
      (Number(map.hour) % 24) * 3600 + Number(map.minute) * 60 + Number(map.second);
    return { dayIdx, secsOfDay };
  } catch {
    const dt = new Date(nowMs);
    return {
      dayIdx: (dt.getDay() + 6) % 7,
      secsOfDay: dt.getHours() * 3600 + dt.getMinutes() * 60 + dt.getSeconds(),
    };
  }
};

const computeHostelAutomationPollIntervalMs = (telemetryData, savedConfig, nowMs = Date.now()) => {
  const state = String(telemetryData?.state || 'IDLE').toUpperCase();
  if (telemetryData?.active_cycle || ACTIVE_STATES.has(state)) {
    return 5000;
  }

  const catchupMs = parseBackendTimestampMs(telemetryData?.catchup_due_at);
  if (catchupMs !== null) {
    const diff = catchupMs - nowMs;
    if (diff > 0 && diff <= 180000) {
      return Math.max(5000, Math.min(180000, diff + 1500));
    }
    if (diff <= 0 && diff >= -20000) {
      return 5000;
    }
  }

  if (state === 'RECOVERY_WAIT') {
    const nextCheckMs = parseBackendTimestampMs(telemetryData?.next_check_at);
    if (nextCheckMs !== null) {
      const diff = nextCheckMs - nowMs;
      if (diff > 0 && diff <= 60000) {
        return Math.max(5000, Math.min(60000, diff + 1500));
      }
      if (diff <= 0 && diff >= -20000) {
        return 5000;
      }
    }
    return 60000;
  }

  if (
    savedConfig?.requested_enabled &&
    Array.isArray(savedConfig.retrieval_times) &&
    savedConfig.retrieval_times.length > 0
  ) {
    const allowedDays = new Set(Array.isArray(savedConfig.active_days) ? savedConfig.active_days : []);
    const { dayIdx, secsOfDay } = getIstClockInfo(nowMs);
    let nearestFutureMs = null;

    for (let dayOffset = 0; dayOffset <= 1; dayOffset += 1) {
      const checkDay = (dayIdx + dayOffset) % 7;
      if (!allowedDays.has(checkDay)) continue;

      for (const slot of savedConfig.retrieval_times) {
        const m = /^(\d{2}):(\d{2})$/.exec(String(slot || '').trim());
        if (!m) continue;
        const slotSecs = Number(m[1]) * 3600 + Number(m[2]) * 60;
        const diffMs = (dayOffset * 86400 + slotSecs - secsOfDay) * 1000;

        if (dayOffset === 0 && diffMs <= 0 && diffMs >= -20000 && telemetryData?.latest_schedule_slot !== slot) {
          return 5000;
        }
        if (diffMs > 0 && (nearestFutureMs === null || diffMs < nearestFutureMs)) {
          nearestFutureMs = diffMs;
        }
      }
    }

    if (nearestFutureMs !== null && nearestFutureMs <= 180000) {
      return Math.max(5000, Math.min(180000, nearestFutureMs + 1500));
    }
  }

  return 180000;
};

function formatIstTimestamp(iso) {
  if (!iso) return 'NEVER';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return String(iso);
    return dt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return String(iso);
  }
}

function getBadgeStyle(tone) {
  if (tone === 'healthy') {
    return { background: '#171717', border: '1px solid #3f3f46', color: '#fff' };
  }
  if (tone === 'running') {
    return { background: '#fff', border: '1px solid #fff', color: '#000' };
  }
  if (tone === 'degraded' || tone === 'stopped') {
    return { background: '#261414', border: '1px solid #7f1d1d', color: '#fca5a5' };
  }
  return { background: '#1a1a1a', border: '1px solid #333', color: '#d1d5db' };
}

export default function HostelAutomationPage() {
  const { hostelApi } = useHostelAuth();
  const realtime = useHostelRealtime();

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [scopeData, setScopeData] = useState(null);

  // Schedule form state (12-hour AM/PM multi-slot)
  const [requestedEnabled, setRequestedEnabled] = useState(false);
  const [scheduleSlots, setScheduleSlots] = useState([
    { time_hhmm: '09:00', enabled: true },
    { time_hhmm: '21:30', enabled: true },
  ]);
  const [pickerHour, setPickerHour] = useState('09');
  const [pickerMinute, setPickerMinute] = useState('15');
  const [pickerPeriod, setPickerPeriod] = useState('PM');
  const [editingSlotTime, setEditingSlotTime] = useState(null);
  const [editHour, setEditHour] = useState('09');
  const [editMinute, setEditMinute] = useState('00');
  const [editPeriod, setEditPeriod] = useState('AM');
  const [leadMinutes, setLeadMinutes] = useState(5);
  const [slotError, setSlotError] = useState(null);
  const [activeDays, setActiveDays] = useState([0, 1, 2, 3, 4, 5, 6]);

  // Offline recovery form state
  const [offlineRecoveryEnabled, setOfflineRecoveryEnabled] = useState(true);
  const [recoveryIntervalMinutes, setRecoveryIntervalMinutes] = useState(5);
  const [recoveryMode, setRecoveryMode] = useState('retry_attempts');
  const [maxRetryAttempts, setMaxRetryAttempts] = useState(80);
  const [retryWindowMinutes, setRetryWindowMinutes] = useState(60);

  // Action & feedback states
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savingRecovery, setSavingRecovery] = useState(false);
  const [savingScope, setSavingScope] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [stoppingNow, setStoppingNow] = useState(false);
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);

  const [banner, setBanner] = useState(null); // { type, text, conflict?: boolean }
  const [scopeFeedback, setScopeFeedback] = useState(null);
  const [staleTelemetry, setStaleTelemetry] = useState(false);
  const [refreshingTelemetry, setRefreshingTelemetry] = useState(false);
  const [lastRefreshedLabel, setLastRefreshedLabel] = useState(null);
  const [bootstrapConfirmed, setBootstrapConfirmed] = useState(false);

  const isMountedRef = useRef(true);
  const configRef = useRef(null);
  const telemetryRef = useRef(null);

  const applyServerConfig = useCallback((cfg) => {
    if (!cfg) return;
    configRef.current = cfg;
    setConfig(cfg);
    setRequestedEnabled(Boolean(cfg.requested_enabled));
    setScheduleSlots(normalizeSlotsFromConfig(cfg));
    setActiveDays(Array.isArray(cfg.active_days) ? [...cfg.active_days] : []);
    setLeadMinutes(cfg.morning_rollover_lead_minutes ?? 5);
    setEditingSlotTime(null);
    setSlotError(null);
    setOfflineRecoveryEnabled(
      cfg.offline_recovery_enabled !== undefined ? Boolean(cfg.offline_recovery_enabled) : true
    );
    setRecoveryIntervalMinutes(cfg.recovery_interval_minutes ?? 5);
    setRecoveryMode(cfg.recovery_mode || 'retry_attempts');
    setMaxRetryAttempts(cfg.max_retry_attempts ?? 80);
    setRetryWindowMinutes(cfg.retry_window_minutes ?? 60);
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await hostelApi.get('/api/automation/bootstrap');
      if (!isMountedRef.current) return;
      applyServerConfig(data.config);
      telemetryRef.current = data.telemetry;
      setTelemetry(data.telemetry);
      setScopeData(data.device_scope);
      setStaleTelemetry(false);
      setBootstrapConfirmed(true);
      setLoading(false);
    } catch (err) {
      if (!isMountedRef.current) return;
      if (telemetryRef.current || configRef.current) {
        setStaleTelemetry(true);
      }
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to load automation control configuration.',
      });
      setLoading(false);
    }
  }, [hostelApi, applyServerConfig]);

  const fetchAutomationStatus = useCallback(
    async ({ signal, bypassEtag = false } = {}) => {
      const nextTelemetry = await hostelApi.get('/api/automation/status', { signal, bypassEtag });
      if (!isMountedRef.current) return nextTelemetry;
      telemetryRef.current = nextTelemetry;
      setTelemetry(nextTelemetry);
      setStaleTelemetry(false);
      return nextTelemetry;
    },
    [hostelApi]
  );

  const {
    connectionState: pollConnectionState,
    refreshNow: refreshTelemetryNow,
    reschedule: rescheduleTelemetryPoll,
  } = useAdaptivePolling({
    fetcher: fetchAutomationStatus,
    getIntervalMs: () => {
      const tel = telemetryRef.current;
      const st = String(tel?.state || '').toUpperCase();
      const activeOrRecovering =
        ACTIVE_STATES.has(st) || st === 'RECOVERY_WAIT' || Boolean(tel?.active_cycle);
      if (realtime?.connectionMode === 'SSE_LIVE' && !activeOrRecovering) {
        return null; // Idle status updates delivered via SSE AUTOMATION_UPDATED
      }
      return computeHostelAutomationPollIntervalMs(tel, configRef.current);
    },
    enabled: bootstrapConfirmed,
    runImmediately: false,
    pauseWhenHidden: true,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
  });

  useEffect(() => {
    if (!bootstrapConfirmed || !realtime?.subscribe) return undefined;
    return realtime.subscribe(['AUTOMATION_UPDATED', 'SDK_JOB_UPDATED', 'REPORT_UPDATED'], () => {
      refreshTelemetryNow();
    });
  }, [bootstrapConfirmed, realtime, refreshTelemetryNow]);

  const refreshTelemetryOnly = useCallback(async () => {
    try {
      await refreshTelemetryNow();
    } catch {
      if (isMountedRef.current) setStaleTelemetry(true);
    }
  }, [refreshTelemetryNow]);

  const refreshScope = useCallback(async () => {
    try {
      const nextScope = await hostelApi.get('/api/automation/device-scope/devices');
      if (!isMountedRef.current) return;
      setScopeData(nextScope);
      setScopeFeedback({ type: 'success', text: 'Device scope refreshed from backend registry.' });
    } catch (err) {
      if (!isMountedRef.current) return;
      setScopeFeedback({ type: 'error', text: err?.message || 'Failed to refresh device scope.' });
    }
  }, [hostelApi]);

  useHostelSyncMonitor({
    hostelApi,
    enabled: bootstrapConfirmed,
    onDeviceRegistryChanged: () => {
      refreshScope();
      refreshTelemetryNow();
    },
    onRevisionChanged: () => {
      refreshTelemetryNow();
    },
  });

  const isCycleActive = useMemo(() => {
    if (telemetry?.active_cycle) return true;
    const st = (telemetry?.state || '').toUpperCase();
    return ACTIVE_STATES.has(st) || st === 'RECOVERY_WAIT';
  }, [telemetry]);

  useEffect(() => {
    isMountedRef.current = true;
    loadBootstrap();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadBootstrap]);

  useEffect(() => {
    if (bootstrapConfirmed) {
      rescheduleTelemetryPoll();
    }
  }, [bootstrapConfirmed, telemetry?.state, config?.revision, realtime?.connectionMode, rescheduleTelemetryPoll]);

  const scheduleDirty = useMemo(() => {
    if (!config) return false;
    if (Boolean(requestedEnabled) !== Boolean(config.requested_enabled)) return true;
    const serverSlots = normalizeSlotsFromConfig(config)
      .map((s) => `${s.time_hhmm}:${s.enabled ? 1 : 0}`)
      .join(',');
    const formSlots = [...scheduleSlots]
      .sort((x, y) => x.time_hhmm.localeCompare(y.time_hhmm))
      .map((s) => `${s.time_hhmm}:${s.enabled ? 1 : 0}`)
      .join(',');
    if (serverSlots !== formSlots) return true;
    if (Number(leadMinutes) !== Number(config.morning_rollover_lead_minutes ?? 5)) return true;
    const da = [...(config.active_days || [])].sort((x, y) => x - y).join(',');
    const db = [...activeDays].sort((x, y) => x - y).join(',');
    return da !== db;
  }, [config, requestedEnabled, scheduleSlots, activeDays, leadMinutes]);

  const schedulePreview = useMemo(
    () =>
      computeNextScheduledPreview({
        slots: scheduleSlots,
        activeDays,
        leadMinutes,
        requestedEnabled,
      }),
    [scheduleSlots, activeDays, leadMinutes, requestedEnabled]
  );

  const recoveryDirty = useMemo(() => {
    if (!config) return false;
    if (Boolean(offlineRecoveryEnabled) !== Boolean(config.offline_recovery_enabled)) return true;
    if (Number(recoveryIntervalMinutes) !== Number(config.recovery_interval_minutes)) return true;
    if (recoveryMode !== (config.recovery_mode || 'retry_attempts')) return true;
    if (Number(maxRetryAttempts) !== Number(config.max_retry_attempts)) return true;
    if (Number(retryWindowMinutes) !== Number(config.retry_window_minutes)) return true;
    return false;
  }, [
    config,
    offlineRecoveryEnabled,
    recoveryIntervalMinutes,
    recoveryMode,
    maxRetryAttempts,
    retryWindowMinutes,
  ]);

  const buildConfigUpdatePayload = (overrides = {}) => {
    if (!config) return null;
    const sortedSlots = [...scheduleSlots].sort((x, y) => x.time_hhmm.localeCompare(y.time_hhmm));
    const enabledTimes = sortedSlots.filter((s) => s.enabled !== false).map((s) => s.time_hhmm);
    const disabledTimes = sortedSlots.filter((s) => s.enabled === false).map((s) => s.time_hhmm);
    const effectiveLead = Math.max(5, Math.min(240, Number(leadMinutes) || 5));
    return {
      expected_revision: config.revision,
      requested_enabled: requestedEnabled,
      retrieval_times: enabledTimes,
      disabled_retrieval_times: disabledTimes,
      slots: sortedSlots,
      active_days: [...activeDays].sort((x, y) => x - y),
      timezone: config.timezone || 'Asia/Kolkata',
      selection_mode: config.selection_mode,
      selected_device_ids: config.selected_device_ids || [],
      connection_timeout_seconds: config.connection_timeout_seconds,
      worker_concurrency: config.worker_concurrency,
      auto_report_compilation: config.auto_report_compilation,
      data_integrity_enabled: config.data_integrity_enabled,
      offline_recovery_enabled: offlineRecoveryEnabled,
      recovery_mode: recoveryMode,
      recovery_interval_minutes: Math.max(1, Math.min(720, Number(recoveryIntervalMinutes) || 5)),
      max_retry_attempts: Math.max(0, Math.min(1000, Number(maxRetryAttempts) || 0)),
      retry_window_minutes: Math.max(5, Math.min(1440, Number(retryWindowMinutes) || 60)),
      retry_backoff_multiplier: config.retry_backoff_multiplier,
      historical_recovery_lookback_days: config.historical_recovery_lookback_days,
      auto_report_regeneration: config.auto_report_regeneration,
      archival_enabled: config.archival_enabled,
      archival_time: config.archival_time,
      morning_rollover_mode: config.morning_rollover_mode,
      morning_rollover_lead_minutes: effectiveLead,
      fixed_rollover_time: config.fixed_rollover_time,
      startup_catchup_enabled: config.startup_catchup_enabled,
      catchup_max_hours: config.catchup_max_hours,
      refresh_archives_on_late_recovery: config.refresh_archives_on_late_recovery,
      ...overrides,
    };
  };

  const handleSaveSchedule = async () => {
    const enabledCount = scheduleSlots.filter((s) => s.enabled !== false).length;
    if (scheduleSlots.length === 0 || enabledCount === 0) {
      setBanner({
        type: 'error',
        text: 'Configure and enable at least one AM/PM execution time slot before saving.',
      });
      return;
    }
    if (activeDays.length === 0) {
      setBanner({ type: 'error', text: 'Select at least one run day for scheduled execution.' });
      return;
    }
    const leadNum = Number(leadMinutes);
    if (!Number.isFinite(leadNum) || leadNum < 5 || leadNum > 240) {
      setBanner({
        type: 'error',
        text: 'Daily preparation lead time must be between 5 and 240 minutes.',
      });
      return;
    }
    const payload = buildConfigUpdatePayload();
    if (!payload) return;
    setSavingSchedule(true);
    setBanner(null);
    setSlotError(null);
    try {
      const updated = await hostelApi.put('/api/automation/config', payload);
      applyServerConfig(updated);
      await refreshTelemetryOnly();
      setBanner({
        type: 'success',
        text: `Automation schedule saved (REV ${updated.revision}). ${
          updated.requested_enabled
            ? `Next execution: ${schedulePreview.nextRunAmPm}`
            : 'Scheduler saved in DISABLED state.'
        }`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to save automation settings.',
        conflict: err?.status === 409,
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDiscardScheduleChanges = () => {
    if (config) {
      applyServerConfig(config);
    }
    setBanner(null);
  };

  const handleSaveRecovery = async () => {
    const payload = buildConfigUpdatePayload();
    if (!payload) return;
    setSavingRecovery(true);
    setBanner(null);
    try {
      const updated = await hostelApi.put('/api/automation/config', payload);
      applyServerConfig(updated);
      await refreshTelemetryOnly();
      setBanner({ type: 'success', text: 'Offline device recovery settings saved.' });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to save offline recovery settings.',
        conflict: err?.status === 409,
      });
    } finally {
      setSavingRecovery(false);
    }
  };

  const handleSaveDeviceScope = async (scopePayload) => {
    setSavingScope(true);
    setScopeFeedback(null);
    setBanner(null);
    try {
      const updatedScope = await hostelApi.put('/api/automation/device-scope', scopePayload);
      setScopeData(updatedScope);
      const nextCfg = await hostelApi.get('/api/automation/config');
      applyServerConfig(nextCfg);
      await refreshTelemetryOnly();
      setScopeFeedback({
        type: 'success',
        text: updatedScope?.message || 'Automation device selection saved.',
      });
    } catch (err) {
      const isConflict = err?.status === 409;
      setScopeFeedback({
        type: 'error',
        text: err?.message || 'Failed to save automation device selection.',
      });
      if (isConflict) {
        setBanner({
          type: 'error',
          text: err?.message || 'Scope/registry changed externally. Refresh configuration to continue.',
          conflict: true,
        });
      }
    } finally {
      setSavingScope(false);
    }
  };

  const handleRunNow = async () => {
    setRunningNow(true);
    setBanner(null);
    setConfirmStopOpen(false);
    try {
      await hostelApi.post('/api/automation/run-now', {});
      await refreshTelemetryOnly();
      setBanner({
        type: 'success',
        text: 'Automation cycle triggered immediately. Monitoring live status...',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err?.message || 'Unable to start automation cycle.',
      });
    } finally {
      setRunningNow(false);
    }
  };

  const handleConfirmSafeStop = async () => {
    setStoppingNow(true);
    setBanner(null);
    try {
      const res = await hostelApi.post('/api/automation/stop', {});
      setConfirmStopOpen(false);
      await refreshTelemetryOnly();
      setBanner({
        type: 'success',
        text:
          res?.status === 'idle'
            ? 'No active automation cycle is currently running.'
            : `Safe-stop acknowledged (${res?.ack_latency_ms ?? '<1000'}ms). Active operations winding down cleanly.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to issue safe-stop request.',
      });
    } finally {
      setStoppingNow(false);
    }
  };

  const addRunTimeSlot = () => {
    const converted = amPmPartsToHhmm(pickerHour, pickerMinute, pickerPeriod);
    if (!converted) {
      setSlotError('Select a valid Hour (01-12), Minute (00-59), and AM/PM period.');
      return;
    }
    if (scheduleSlots.some((s) => s.time_hhmm === converted)) {
      setSlotError(`Duplicate slot: ${formatHhmmAmPm(converted)} IST is already configured.`);
      return;
    }
    setScheduleSlots((prev) =>
      [...prev, { time_hhmm: converted, enabled: true }].sort((a, b) =>
        a.time_hhmm.localeCompare(b.time_hhmm)
      )
    );
    setSlotError(null);
    setBanner(null);
  };

  const toggleSlotEnabled = (targetTime) => {
    setScheduleSlots((prev) =>
      prev.map((s) => (s.time_hhmm === targetTime ? { ...s, enabled: !s.enabled } : s))
    );
    setSlotError(null);
  };

  const startEditSlot = (targetTime) => {
    const parts = hhmmToAmPmParts(targetTime) || { hour12: '09', minute: '00', period: 'AM' };
    setEditingSlotTime(targetTime);
    setEditHour(parts.hour12);
    setEditMinute(parts.minute);
    setEditPeriod(parts.period);
    setSlotError(null);
  };

  const confirmEditSlot = (originalTime) => {
    const converted = amPmPartsToHhmm(editHour, editMinute, editPeriod);
    if (!converted) {
      setSlotError('Select a valid Hour, Minute, and AM/PM period.');
      return;
    }
    if (converted !== originalTime && scheduleSlots.some((s) => s.time_hhmm === converted)) {
      setSlotError(`Duplicate slot: ${formatHhmmAmPm(converted)} IST already exists.`);
      return;
    }
    setScheduleSlots((prev) =>
      prev
        .map((s) => (s.time_hhmm === originalTime ? { ...s, time_hhmm: converted } : s))
        .sort((a, b) => a.time_hhmm.localeCompare(b.time_hhmm))
    );
    setEditingSlotTime(null);
    setSlotError(null);
  };

  const removeRunTimeSlot = (slotTime) => {
    setScheduleSlots((prev) => prev.filter((item) => item.time_hhmm !== slotTime));
    if (editingSlotTime === slotTime) setEditingSlotTime(null);
    setSlotError(null);
  };

  const toggleDay = (dayId) => {
    setActiveDays((prev) =>
      prev.includes(dayId)
        ? prev.filter((d) => d !== dayId)
        : [...prev, dayId].sort((a, b) => a - b)
    );
  };

  const handleManualStatusRefresh = async () => {
    setRefreshingTelemetry(true);
    try {
      await fetchAutomationStatus({ bypassEtag: true });
      if (isMountedRef.current) {
        setLastRefreshedLabel(
          new Date().toLocaleTimeString('en-US', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          })
        );
      }
    } catch {
      if (isMountedRef.current) setStaleTelemetry(true);
    } finally {
      if (isMountedRef.current) setRefreshingTelemetry(false);
    }
  };

  const healthTone = (telemetry?.health_state || 'healthy').toLowerCase();
  const stateLabel = telemetry?.state || 'IDLE';
  const retryTargetText =
    (telemetry?.recovery_mode || 'retry_attempts') === 'retry_window'
      ? `${telemetry?.retry_window_minutes ?? retryWindowMinutes}m window`
      : `/ ${telemetry?.max_retry_attempts ?? maxRetryAttempts}`;

  if (loading && !telemetry) {
    return (
      <div style={{ maxWidth: '960px', margin: '0 auto', padding: '2rem 0', color: '#888', fontSize: '0.85rem' }}>
        LOADING AUTOMATION CONTROL & RECOVERY...
      </div>
    );
  }

  return (
    <div
      style={{
        maxWidth: '960px',
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
        paddingBottom: '2.5rem',
      }}
    >
      {/* Page Heading */}
      <div style={{ borderBottom: '1px solid #222', paddingBottom: '1rem' }}>
        <h1
          style={{
            margin: 0,
            fontSize: '1.15rem',
            fontWeight: 900,
            letterSpacing: '0.11em',
            textTransform: 'uppercase',
            color: '#fff',
          }}
        >
          AUTOMATION CONTROL & RECOVERY
        </h1>
        <p
          style={{
            margin: '0.4rem 0 0 0',
            fontSize: '0.73rem',
            fontWeight: 600,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: '#888',
          }}
        >
          CONFIGURE SCHEDULED BIOMETRIC SYNCHRONIZATION, OFFLINE DEVICE RECOVERY & LIVE STATUS TELEMETRY
        </p>
      </div>

      {/* Action / Conflict Alert Banner */}
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '0.85rem 1.1rem',
            borderRadius: '2px',
            background: banner.type === 'error' ? '#221111' : '#161616',
            border: `1px solid ${banner.type === 'error' ? '#5c1d1d' : '#2f2f2f'}`,
            borderLeft: `3px solid ${banner.type === 'error' ? '#f87171' : '#fff'}`,
            color: banner.type === 'error' ? '#fca5a5' : '#e5e7eb',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            {banner.type === 'error' && <AlertTriangle size={15} />}
            <span>{banner.text}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {banner.conflict && (
              <button
                type="button"
                onClick={loadBootstrap}
                style={{
                  background: '#fff',
                  color: '#000',
                  border: 'none',
                  borderRadius: '2px',
                  padding: '0.35rem 0.7rem',
                  fontSize: '0.7rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  textTransform: 'uppercase',
                }}
              >
                REFRESH CONFIGURATION
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setBanner(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#888',
                cursor: 'pointer',
                padding: '0.2rem',
              }}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* 1. DIRECT RUNTIME CONTROLS */}
      <section
        aria-label="Direct Runtime Controls"
        style={{
          border: '1px solid #222',
          borderRadius: '2px',
          background: '#141414',
        }}
      >
        <div
          style={{
            padding: '1.05rem 1.5rem',
            borderBottom: '1px solid #222',
            background: '#1a1a1a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Activity size={16} color="#fff" />
            <h2
              style={{
                margin: 0,
                fontSize: '0.82rem',
                fontWeight: 900,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#fff',
              }}
            >
              DIRECT RUNTIME CONTROLS
            </h2>
          </div>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.09em',
              padding: '0.22rem 0.55rem',
              borderRadius: '2px',
              ...getBadgeStyle(isCycleActive ? 'running' : 'neutral'),
            }}
          >
            {isCycleActive ? stateLabel : 'STANDBY'}
          </span>
        </div>

        <div style={{ padding: '1.35rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.85rem' }}>
            <button
              type="button"
              onClick={handleRunNow}
              disabled={runningNow || isCycleActive}
              style={{
                background: runningNow || isCycleActive ? '#2a2a2a' : '#fff',
                color: runningNow || isCycleActive ? '#777' : '#000',
                border: 'none',
                borderRadius: '2px',
                padding: '0.72rem 1.4rem',
                fontSize: '0.76rem',
                fontWeight: 900,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: runningNow || isCycleActive ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Play size={14} />
              {runningNow ? 'STARTING CYCLE...' : 'RUN AUTOMATION NOW'}
            </button>

            <button
              type="button"
              onClick={() => setConfirmStopOpen(true)}
              disabled={stoppingNow}
              style={{
                background: '#221111',
                color: '#fca5a5',
                border: '1px solid #7f1d1d',
                borderRadius: '2px',
                padding: '0.72rem 1.35rem',
                fontSize: '0.76rem',
                fontWeight: 900,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: stoppingNow ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Square size={13} />
              {stoppingNow ? 'STOPPING...' : 'SAFE STOP'}
            </button>
          </div>

          {confirmStopOpen && (
            <div
              style={{
                padding: '0.9rem 1rem',
                background: '#1c1010',
                border: '1px solid #7f1d1d',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div style={{ fontSize: '0.78rem', color: '#fca5a5' }}>
                Confirm safe stop: active device workers and any offline recovery wait will cancel cleanly while preserving committed attendance data.
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleConfirmSafeStop}
                  disabled={stoppingNow}
                  style={{
                    background: '#b91c1c',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '2px',
                    padding: '0.45rem 0.9rem',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    letterSpacing: '0.08em',
                    cursor: 'pointer',
                    textTransform: 'uppercase',
                  }}
                >
                  CONFIRM SAFE STOP NOW
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmStopOpen(false)}
                  style={{
                    background: '#1a1a1a',
                    color: '#d1d5db',
                    border: '1px solid #333',
                    borderRadius: '2px',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    textTransform: 'uppercase',
                  }}
                >
                  CANCEL
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. AUTOMATION CONTROL */}
      <section
        aria-label="Automation Control"
        style={{
          border: '1px solid #222',
          borderRadius: '2px',
          background: '#141414',
        }}
      >
        <div
          style={{
            padding: '1.05rem 1.5rem',
            borderBottom: '1px solid #222',
            background: '#1a1a1a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Calendar size={16} color="#fff" />
            <h2
              style={{
                margin: 0,
                fontSize: '0.82rem',
                fontWeight: 900,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#fff',
              }}
            >
              AUTOMATION CONTROL
            </h2>
          </div>
          {config && (
            <span style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#777' }}>
              TIMEZONE: {config.timezone || 'Asia/Kolkata'} · REV {config.revision}
            </span>
          )}
        </div>

        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
          {/* Status Toggle */}
          <div>
            <div
              style={{
                fontSize: '0.68rem',
                fontWeight: 800,
                letterSpacing: '0.11em',
                color: '#9ca3af',
                textTransform: 'uppercase',
                marginBottom: '0.55rem',
              }}
            >
              AUTOMATION SCHEDULER STATUS
            </div>
            <div style={{ display: 'inline-flex', border: '1px solid #2c2c2c', borderRadius: '2px' }}>
              {[
                { val: true, label: 'ENABLED' },
                { val: false, label: 'DISABLED' },
              ].map((opt) => {
                const active = requestedEnabled === opt.val;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setRequestedEnabled(opt.val)}
                    style={{
                      padding: '0.52rem 1.15rem',
                      fontSize: '0.73rem',
                      fontWeight: 900,
                      letterSpacing: '0.09em',
                      border: 'none',
                      cursor: 'pointer',
                      background: active ? '#fff' : '#0a0a0a',
                      color: active ? '#000' : '#888',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-slot AM/PM Run Times */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.55rem',
              }}
            >
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: '0.11em',
                  color: '#9ca3af',
                  textTransform: 'uppercase',
                }}
              >
                AUTOMATIC EXECUTION SLOTS (IST · AM / PM)
              </span>
              <span style={{ fontSize: '0.67rem', fontFamily: 'monospace', color: '#777' }}>
                {scheduleSlots.filter((s) => s.enabled !== false).length} ENABLED / {scheduleSlots.length} CONFIGURED
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', marginBottom: '0.85rem' }}>
              {scheduleSlots.map((slot) => {
                const isEditing = editingSlotTime === slot.time_hhmm;
                const amPmLabel = formatHhmmAmPm(slot.time_hhmm);
                if (isEditing) {
                  return (
                    <div
                      key={slot.time_hhmm}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.35rem',
                        padding: '0.35rem 0.55rem',
                        background: '#0a0a0a',
                        border: '1px solid #fff',
                        borderRadius: '2px',
                      }}
                    >
                      <select
                        aria-label={`Edit hour for ${amPmLabel}`}
                        value={editHour}
                        onChange={(e) => setEditHour(e.target.value)}
                        style={{ background: '#141414', color: '#fff', border: '1px solid #333', borderRadius: '2px', padding: '0.25rem 0.35rem', fontFamily: 'monospace', fontSize: '0.78rem' }}
                      >
                        {HOUR_12_OPTIONS.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                      <span style={{ color: '#666', fontWeight: 900 }}>:</span>
                      <select
                        aria-label={`Edit minute for ${amPmLabel}`}
                        value={editMinute}
                        onChange={(e) => setEditMinute(e.target.value)}
                        style={{ background: '#141414', color: '#fff', border: '1px solid #333', borderRadius: '2px', padding: '0.25rem 0.35rem', fontFamily: 'monospace', fontSize: '0.78rem' }}
                      >
                        {MINUTE_OPTIONS.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                      <select
                        aria-label={`Edit period for ${amPmLabel}`}
                        value={editPeriod}
                        onChange={(e) => setEditPeriod(e.target.value)}
                        style={{ background: '#141414', color: '#fff', border: '1px solid #333', borderRadius: '2px', padding: '0.25rem 0.35rem', fontFamily: 'monospace', fontSize: '0.78rem' }}
                      >
                        <option value="AM">AM</option>
                        <option value="PM">PM</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Save edited slot ${amPmLabel}`}
                        onClick={() => confirmEditSlot(slot.time_hhmm)}
                        style={{ background: '#fff', color: '#000', border: 'none', borderRadius: '2px', padding: '0.26rem 0.45rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel slot edit"
                        onClick={() => { setEditingSlotTime(null); setSlotError(null); }}
                        style={{ background: '#1a1a1a', color: '#aaa', border: '1px solid #333', borderRadius: '2px', padding: '0.26rem 0.4rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                }
                return (
                  <div
                    key={slot.time_hhmm}
                    data-slot-time={slot.time_hhmm}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.42rem 0.65rem',
                      background: slot.enabled ? '#0a0a0a' : '#111',
                      border: slot.enabled ? '1px solid #3a3a3a' : '1px dashed #2c2c2c',
                      borderRadius: '2px',
                      fontFamily: 'monospace',
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      color: slot.enabled ? '#fff' : '#6b7280',
                    }}
                  >
                    <span>{amPmLabel} IST</span>
                    <button
                      type="button"
                      aria-label={`${slot.enabled ? 'Disable' : 'Enable'} schedule slot ${amPmLabel}`}
                      title={slot.enabled ? 'Enabled (click to disable)' : 'Disabled (click to enable)'}
                      onClick={() => toggleSlotEnabled(slot.time_hhmm)}
                      style={{
                        background: slot.enabled ? 'rgba(74,222,128,0.12)' : '#1a1a1a',
                        border: slot.enabled ? '1px solid rgba(34,197,94,0.45)' : '1px solid #333',
                        borderRadius: '2px',
                        color: slot.enabled ? '#4ade80' : '#9ca3af',
                        fontSize: '0.62rem',
                        fontWeight: 900,
                        padding: '0.12rem 0.35rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.2rem',
                      }}
                    >
                      <Power size={10} />
                      {slot.enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit schedule slot ${amPmLabel}`}
                      onClick={() => startEditSlot(slot.time_hhmm)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#9ca3af',
                        cursor: 'pointer',
                        padding: '0.1rem',
                        display: 'inline-flex',
                      }}
                    >
                      <Edit2 size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove schedule slot ${amPmLabel}`}
                      onClick={() => removeRunTimeSlot(slot.time_hhmm)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#888',
                        cursor: 'pointer',
                        padding: '0.1rem',
                        display: 'inline-flex',
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <select
                aria-label="Scheduled hour"
                value={pickerHour}
                onChange={(e) => { setPickerHour(e.target.value); setSlotError(null); }}
                style={{
                  background: '#0a0a0a',
                  border: '1px solid #2f2f2f',
                  borderRadius: '2px',
                  color: '#fff',
                  padding: '0.48rem 0.55rem',
                  fontFamily: 'monospace',
                  fontSize: '0.82rem',
                }}
              >
                {HOUR_12_OPTIONS.map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
              <span style={{ color: '#666', fontWeight: 900 }}>:</span>
              <select
                aria-label="Scheduled minute"
                value={pickerMinute}
                onChange={(e) => { setPickerMinute(e.target.value); setSlotError(null); }}
                style={{
                  background: '#0a0a0a',
                  border: '1px solid #2f2f2f',
                  borderRadius: '2px',
                  color: '#fff',
                  padding: '0.48rem 0.55rem',
                  fontFamily: 'monospace',
                  fontSize: '0.82rem',
                }}
              >
                {MINUTE_OPTIONS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <select
                aria-label="Scheduled period"
                value={pickerPeriod}
                onChange={(e) => { setPickerPeriod(e.target.value); setSlotError(null); }}
                style={{
                  background: '#0a0a0a',
                  border: '1px solid #2f2f2f',
                  borderRadius: '2px',
                  color: '#fff',
                  padding: '0.48rem 0.55rem',
                  fontFamily: 'monospace',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                }}
              >
                <option value="AM">AM</option>
                <option value="PM">PM</option>
              </select>
              <button
                type="button"
                onClick={addRunTimeSlot}
                style={{
                  background: '#1a1a1a',
                  border: '1px solid #333',
                  borderRadius: '2px',
                  color: '#fff',
                  padding: '0.48rem 0.85rem',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  textTransform: 'uppercase',
                }}
              >
                <Plus size={13} />
                ADD TIME
              </button>
            </div>

            {slotError && (
              <div
                role="alert"
                style={{
                  marginTop: '0.55rem',
                  padding: '0.45rem 0.7rem',
                  background: '#221111',
                  border: '1px solid #7f1d1d',
                  color: '#fca5a5',
                  fontSize: '0.74rem',
                  borderRadius: '2px',
                }}
              >
                {slotError}
              </div>
            )}
          </div>

          {/* Daily Preparation Lead & Live Schedule Preview */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.85rem',
              padding: '0.85rem 1rem',
              background: '#0a0a0a',
              border: '1px solid #222',
              borderRadius: '2px',
              alignItems: 'center',
            }}
          >
            <div>
              <label
                htmlFor="prep-lead-minutes"
                style={{
                  display: 'block',
                  fontSize: '0.63rem',
                  fontWeight: 800,
                  letterSpacing: '0.09em',
                  color: '#9ca3af',
                  textTransform: 'uppercase',
                  marginBottom: '0.35rem',
                }}
              >
                DAILY PREPARATION LEAD (MIN)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  id="prep-lead-minutes"
                  type="number"
                  min={5}
                  max={240}
                  value={leadMinutes}
                  onChange={(e) => setLeadMinutes(e.target.value)}
                  style={{
                    width: '86px',
                    background: '#141414',
                    border: '1px solid #2f2f2f',
                    borderRadius: '2px',
                    color: '#fff',
                    padding: '0.38rem 0.55rem',
                    fontFamily: 'monospace',
                    fontSize: '0.82rem',
                  }}
                />
                <span style={{ fontSize: '0.69rem', color: '#777' }}>
                  min before first slot (default 5m)
                </span>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.63rem', fontWeight: 800, letterSpacing: '0.09em', color: '#777', textTransform: 'uppercase' }}>
                NEXT SCHEDULED EXECUTION
              </div>
              <div
                data-testid="next-scheduled-preview"
                style={{ fontSize: '0.86rem', fontWeight: 900, fontFamily: 'monospace', color: '#60a5fa', marginTop: '0.2rem' }}
              >
                {schedulePreview.nextRunAmPm}
              </div>
              <div style={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#777' }}>
                {schedulePreview.nextRunDateIso || 'No active schedule date'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.63rem', fontWeight: 800, letterSpacing: '0.09em', color: '#777', textTransform: 'uppercase' }}>
                DAILY WORKBOOK PREPARATION ({Math.max(5, Math.min(240, Number(leadMinutes) || 5))}M LEAD)
              </div>
              <div
                data-testid="next-preparation-preview"
                style={{ fontSize: '0.86rem', fontWeight: 900, fontFamily: 'monospace', color: '#4ade80', marginTop: '0.2rem' }}
              >
                {schedulePreview.nextPrepAmPm}
              </div>
              <div style={{ fontSize: '0.66rem', fontFamily: 'monospace', color: '#777' }}>
                {schedulePreview.nextPrepDateIso
                  ? `${schedulePreview.nextPrepDateIso}${schedulePreview.prepCrossesMidnight ? ' (pre-midnight stage)' : ''}`
                  : 'Clear & archive previous day before first run'}
              </div>
            </div>
          </div>

          {/* Run Days */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.55rem',
              }}
            >
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: '0.11em',
                  color: '#9ca3af',
                  textTransform: 'uppercase',
                }}
              >
                RUN DAYS
              </span>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <button
                  type="button"
                  onClick={() => setActiveDays([0, 1, 2, 3, 4])}
                  style={{
                    background: '#1a1a1a',
                    border: '1px solid #333',
                    borderRadius: '2px',
                    color: '#d1d5db',
                    padding: '0.28rem 0.65rem',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  WEEKDAYS
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDays([0, 1, 2, 3, 4, 5, 6])}
                  style={{
                    background: '#1a1a1a',
                    border: '1px solid #333',
                    borderRadius: '2px',
                    color: '#d1d5db',
                    padding: '0.28rem 0.65rem',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ALL DAYS
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {DAY_BUTTONS.map((day) => {
                const selected = activeDays.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => toggleDay(day.id)}
                    style={{
                      padding: '0.48rem 0.85rem',
                      borderRadius: '2px',
                      border: selected ? '1px solid #fff' : '1px solid #2b2b2b',
                      background: selected ? '#fff' : '#0a0a0a',
                      color: selected ? '#000' : '#888',
                      fontSize: '0.73rem',
                      fontWeight: 900,
                      letterSpacing: '0.07em',
                      cursor: 'pointer',
                    }}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid #222',
            }}
          >
            <div style={{ fontSize: '0.74rem', color: scheduleDirty ? '#fbbf24' : '#777' }}>
              {scheduleDirty ? 'Unsaved automation schedule changes pending save.' : 'Schedule settings synced with server.'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              {scheduleDirty && (
                <button
                  type="button"
                  onClick={handleDiscardScheduleChanges}
                  disabled={savingSchedule}
                  style={{
                    background: '#141414',
                    color: '#d1d5db',
                    border: '1px solid #333',
                    borderRadius: '2px',
                    padding: '0.62rem 1rem',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <RotateCcw size={12} />
                  DISCARD UNSAVED CHANGES
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveSchedule}
                disabled={savingSchedule || !scheduleDirty}
                style={{
                  background: !scheduleDirty || savingSchedule ? '#2a2a2a' : '#fff',
                  color: !scheduleDirty || savingSchedule ? '#777' : '#000',
                  border: 'none',
                  borderRadius: '2px',
                  padding: '0.65rem 1.35rem',
                  fontSize: '0.75rem',
                  fontWeight: 900,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  cursor: !scheduleDirty || savingSchedule ? 'not-allowed' : 'pointer',
                }}
              >
                {savingSchedule ? 'SAVING...' : 'SAVE SETTINGS'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. OFFLINE DEVICE RECOVERY */}
      <section
        aria-label="Offline Device Recovery"
        style={{
          border: '1px solid #222',
          borderRadius: '2px',
          background: '#141414',
        }}
      >
        <div
          style={{
            padding: '1.05rem 1.5rem',
            borderBottom: '1px solid #222',
            background: '#1a1a1a',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
          }}
        >
          <Clock size={16} color="#fff" />
          <h2
            style={{
              margin: 0,
              fontSize: '0.82rem',
              fontWeight: 900,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#fff',
            }}
          >
            OFFLINE DEVICE RECOVERY
          </h2>
        </div>

        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'flex-end' }}>
            <div>
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: '0.11em',
                  color: '#9ca3af',
                  textTransform: 'uppercase',
                  marginBottom: '0.5rem',
                }}
              >
                RECOVERY LOOP STATUS
              </div>
              <div style={{ display: 'inline-flex', border: '1px solid #2c2c2c', borderRadius: '2px' }}>
                {[
                  { val: true, label: 'ENABLED' },
                  { val: false, label: 'DISABLED' },
                ].map((opt) => {
                  const active = offlineRecoveryEnabled === opt.val;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setOfflineRecoveryEnabled(opt.val)}
                      style={{
                        padding: '0.5rem 1.05rem',
                        fontSize: '0.72rem',
                        fontWeight: 900,
                        letterSpacing: '0.09em',
                        border: 'none',
                        cursor: 'pointer',
                        background: active ? '#fff' : '#0a0a0a',
                        color: active ? '#000' : '#888',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="recovery-interval-input"
                style={{
                  display: 'block',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: '0.11em',
                  color: '#9ca3af',
                  textTransform: 'uppercase',
                  marginBottom: '0.5rem',
                }}
              >
                CHECK OFFLINE DEVICES EVERY (MIN)
              </label>
              <input
                id="recovery-interval-input"
                type="number"
                min={1}
                max={720}
                value={recoveryIntervalMinutes}
                onChange={(e) => setRecoveryIntervalMinutes(e.target.value)}
                style={{
                  width: '120px',
                  background: '#0a0a0a',
                  border: '1px solid #2f2f2f',
                  borderRadius: '2px',
                  color: '#fff',
                  padding: '0.5rem 0.7rem',
                  fontFamily: 'monospace',
                  fontSize: '0.85rem',
                }}
              />
            </div>

            <div>
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: '0.11em',
                  color: '#9ca3af',
                  textTransform: 'uppercase',
                  marginBottom: '0.5rem',
                }}
              >
                RETRY BUDGET MODE
              </div>
              <div style={{ display: 'inline-flex', border: '1px solid #2c2c2c', borderRadius: '2px' }}>
                {[
                  { val: 'retry_attempts', label: 'RETRY ATTEMPTS' },
                  { val: 'retry_window', label: 'RETRY WINDOW' },
                ].map((opt) => {
                  const active = recoveryMode === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setRecoveryMode(opt.val)}
                      style={{
                        padding: '0.5rem 0.95rem',
                        fontSize: '0.7rem',
                        fontWeight: 900,
                        letterSpacing: '0.08em',
                        border: 'none',
                        cursor: 'pointer',
                        background: active ? '#fff' : '#0a0a0a',
                        color: active ? '#000' : '#888',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {recoveryMode === 'retry_attempts' ? (
              <div>
                <label
                  htmlFor="max-retry-attempts-input"
                  style={{
                    display: 'block',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.11em',
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    marginBottom: '0.5rem',
                  }}
                >
                  MAX RETRY CYCLES (0-1000)
                </label>
                <input
                  id="max-retry-attempts-input"
                  type="number"
                  min={0}
                  max={1000}
                  value={maxRetryAttempts}
                  onChange={(e) => setMaxRetryAttempts(e.target.value)}
                  style={{
                    width: '130px',
                    background: '#0a0a0a',
                    border: '1px solid #2f2f2f',
                    borderRadius: '2px',
                    color: '#fff',
                    padding: '0.5rem 0.7rem',
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="retry-window-input"
                  style={{
                    display: 'block',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.11em',
                    color: '#9ca3af',
                    textTransform: 'uppercase',
                    marginBottom: '0.5rem',
                  }}
                >
                  RETRY WINDOW (MINUTES)
                </label>
                <input
                  id="retry-window-input"
                  type="number"
                  min={5}
                  max={1440}
                  value={retryWindowMinutes}
                  onChange={(e) => setRetryWindowMinutes(e.target.value)}
                  style={{
                    width: '130px',
                    background: '#0a0a0a',
                    border: '1px solid #2f2f2f',
                    borderRadius: '2px',
                    color: '#fff',
                    padding: '0.5rem 0.7rem',
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
            )}
          </div>

          <div style={{ fontSize: '0.73rem', color: '#777' }}>
            Initial scheduled or manual retrieval does not consume recovery budget. Only still-pending offline/retryable devices are re-queried each interval.
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid #222',
            }}
          >
            <div style={{ fontSize: '0.74rem', color: recoveryDirty ? '#fff' : '#777' }}>
              {recoveryDirty ? 'Unsaved offline recovery changes.' : 'Offline recovery configuration synced.'}
            </div>
            <button
              type="button"
              onClick={handleSaveRecovery}
              disabled={savingRecovery || !recoveryDirty}
              style={{
                background: !recoveryDirty || savingRecovery ? '#2a2a2a' : '#fff',
                color: !recoveryDirty || savingRecovery ? '#777' : '#000',
                border: 'none',
                borderRadius: '2px',
                padding: '0.65rem 1.35rem',
                fontSize: '0.75rem',
                fontWeight: 900,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: !recoveryDirty || savingRecovery ? 'not-allowed' : 'pointer',
              }}
            >
              {savingRecovery ? 'SAVING...' : 'SAVE SETTINGS'}
            </button>
          </div>
        </div>
      </section>

      {/* 4. AUTOMATION DEVICE SELECTION */}
      <HostelAutomationDeviceSelection
        scopeData={scopeData}
        telemetry={telemetry}
        onSaveScope={handleSaveDeviceScope}
        onRefresh={refreshScope}
        saving={savingScope}
        saveFeedback={scopeFeedback}
      />

      {/* 5. AUTOMATION STATUS */}
      <section
        aria-label="Automation Status"
        style={{
          border: '1px solid #222',
          borderRadius: '2px',
          background: '#141414',
        }}
      >
        <div
          style={{
            padding: '1.05rem 1.5rem',
            borderBottom: '1px solid #222',
            background: '#1a1a1a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Activity size={16} color="#fff" />
            <h2
              style={{
                margin: 0,
                fontSize: '0.82rem',
                fontWeight: 900,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#fff',
              }}
            >
              AUTOMATION STATUS
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {(staleTelemetry || pollConnectionState.isStale) && (
              <span
                style={{
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  padding: '0.24rem 0.55rem',
                  borderRadius: '2px',
                  background: '#2a180d',
                  border: '1px solid #92400e',
                  color: '#fcd34d',
                }}
                title={pollConnectionState.lastError || 'Backend unreachable; retaining last verified telemetry'}
              >
                STALE TELEMETRY
                {pollConnectionState.nextRetryMs
                  ? ` (RETRY ~${Math.round(pollConnectionState.nextRetryMs / 1000)}S)`
                  : ''}
              </span>
            )}
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 900,
                letterSpacing: '0.09em',
                padding: '0.24rem 0.6rem',
                borderRadius: '2px',
                textTransform: 'uppercase',
                ...getBadgeStyle(healthTone),
              }}
            >
              HEALTH: {(telemetry?.health_state || 'HEALTHY').toUpperCase()}
            </span>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 900,
                letterSpacing: '0.09em',
                padding: '0.24rem 0.6rem',
                borderRadius: '2px',
                textTransform: 'uppercase',
                ...getBadgeStyle(isCycleActive ? 'running' : 'neutral'),
              }}
            >
              STATE: {stateLabel}
            </span>
            <button
              type="button"
              onClick={handleManualStatusRefresh}
              disabled={refreshingTelemetry}
              style={{
                background: '#0a0a0a',
                border: '1px solid #333',
                borderRadius: '2px',
                color: '#fff',
                fontSize: '0.68rem',
                fontWeight: 800,
                padding: '0.28rem 0.65rem',
                cursor: refreshingTelemetry ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                minWidth: '92px',
                justifyContent: 'center',
              }}
              title={lastRefreshedLabel ? `Last refreshed ${lastRefreshedLabel} IST` : 'Refresh automation telemetry'}
            >
              <RefreshCw
                size={12}
                style={refreshingTelemetry ? { animation: 'spin 0.9s linear infinite' } : undefined}
              />
              {refreshingTelemetry ? 'REFRESHING' : lastRefreshedLabel ? 'REFRESHED' : 'REFRESH'}
            </button>
          </div>
        </div>

        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* CURRENT MESSAGE */}
          <div
            style={{
              padding: '0.9rem 1.05rem',
              background: '#0a0a0a',
              border: '1px solid #222',
              borderLeft: `3px solid ${healthTone === 'degraded' || healthTone === 'stopped' ? '#f87171' : '#fff'}`,
              borderRadius: '2px',
            }}
          >
            <div
              style={{
                fontSize: '0.63rem',
                fontWeight: 800,
                letterSpacing: '0.11em',
                color: '#777',
                textTransform: 'uppercase',
                marginBottom: '0.3rem',
              }}
            >
              CURRENT MESSAGE
            </div>
            <div style={{ fontSize: '0.82rem', color: '#e5e7eb', fontWeight: 600 }}>
              {telemetry?.message || 'Automation idle.'}
            </div>
          </div>

          {/* CATCHUP BANNER */}
          {telemetry?.catchup_for_times?.length > 0 && (
            <div
              style={{
                padding: '0.85rem 1rem',
                background: '#19140c',
                border: '1px solid #4d3b14',
                borderLeft: '3px solid #f59e0b',
                color: '#fde68a',
                fontSize: '0.78rem',
              }}
            >
              PENDING BOUNDED CATCH-UP QUEUE ({telemetry.pending_schedule_count}):{' '}
              <code>{telemetry.catchup_for_times.join(', ')}</code>
            </div>
          )}

          {/* Academic-style Rich Automation Status & Daily Preparation Dashboard */}
          <HostelAutomationStatusPanel telemetry={telemetry} config={config} />
        </div>
      </section>
    </div>
  );
}
