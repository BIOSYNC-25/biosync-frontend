import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Info,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  computeClockSkewMs,
  computeRemainingSeconds,
  formatCountdownHhMmSs,
  formatCountdownReadable,
  formatHhmmAmPm,
  formatIstAmPm,
  formatIstDateTimeAmPm,
  formatIstTimeAmPm,
  formatPrepModeLabel,
  mapPrepLifecycleLabel,
  reconcilePunchCounters,
} from '../utils/hostelTimeUtils';

const STATUS_BADGE_THEMES = {
  green: {
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.12)',
    border: 'rgba(34, 197, 94, 0.45)',
    dot: '#4ade80',
  },
  amber: {
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.12)',
    border: 'rgba(234, 179, 8, 0.45)',
    dot: '#fbbf24',
  },
  blue: {
    color: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.12)',
    border: 'rgba(59, 130, 246, 0.45)',
    dot: '#60a5fa',
  },
  red: {
    color: '#f87171',
    bg: 'rgba(248, 113, 113, 0.12)',
    border: 'rgba(239, 68, 68, 0.45)',
    dot: '#f87171',
  },
  neutral: {
    color: '#9ca3af',
    bg: 'rgba(255, 255, 255, 0.05)',
    border: '#333333',
    dot: '#6b7280',
  },
};

function isFiniteNumber(val) {
  return typeof val === 'number' && Number.isFinite(val);
}

function formatIst(value) {
  return formatIstAmPm(value, { includeSeconds: true });
}

function formatTimeOnlyIst(value) {
  return formatIstTimeAmPm(value);
}

function statusThemeFor(rawStatus) {
  const st = String(rawStatus || '').toUpperCase();
  if (
    st === 'COMPLETED' ||
    st === 'READY' ||
    st === 'PREPARED_CURRENT_DAY_DATA_PRESERVED' ||
    st === 'DAILY_PREPARED' ||
    st === 'SKIPPED_ALREADY_COLLECTED' ||
    st === 'SUCCESS_WITH_RECORDS' ||
    st === 'SUCCESS_NO_RECORDS'
  ) {
    return 'green';
  }
  if (
    st === 'RUNNING' ||
    st === 'RECOVERY_WAIT' ||
    st === 'QUEUED' ||
    st === 'PREPARATION_STAGED' ||
    st === 'PREPARING' ||
    st === 'BACKUP_VERIFIED' ||
    st === 'SCHEDULED'
  ) {
    return 'blue';
  }
  if (
    st === 'PARTIAL' ||
    st === 'COMPLETED_WITH_WARNINGS' ||
    st === 'CATCHUP_PENDING' ||
    st === 'OVERDUE' ||
    st === 'RECOVERY_REQUIRED'
  ) {
    return 'amber';
  }
  if (
    st === 'FAILED' ||
    st === 'BLOCKED' ||
    st === 'BACKUP_FAILED' ||
    st === 'OFFLINE' ||
    st === 'CONNECTION_TIMEOUT' ||
    st === 'SDK_ERROR' ||
    st === 'CLEANUP_FAILED' ||
    st === 'CANCELLED'
  ) {
    return 'red';
  }
  return 'neutral';
}

function StatusPill({ status }) {
  const theme = STATUS_BADGE_THEMES[statusThemeFor(status)] || STATUS_BADGE_THEMES.neutral;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        padding: '0.18rem 0.48rem',
        borderRadius: '2px',
        background: theme.bg,
        border: `1px solid ${theme.border}`,
        color: theme.color,
        fontSize: '0.64rem',
        fontFamily: 'monospace',
        fontWeight: 800,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: theme.dot }} />
      {String(status || 'IDLE').replace(/_/g, ' ')}
    </span>
  );
}

const CLICKABLE_CARD_STYLE = {
  background: '#0a0a0a',
  border: '1px solid #222',
  borderRadius: '2px',
  padding: '0.9rem 1rem',
  textAlign: 'left',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'space-between',
  minWidth: 0,
};

function HostelAutomationStatusPanel({ telemetry, config }) {
  const [activeView, setActiveView] = useState('daily');
  const [selectedCycleId, setSelectedCycleId] = useState(null);
  const [deviceFilter, setDeviceFilter] = useState('all');
  const [historySearch, setHistorySearch] = useState('');
  const [neverFetchedSearch, setNeverFetchedSearch] = useState('');
  const [expandedKeys, setExpandedKeys] = useState({});
  const [queueFilter, setQueueFilter] = useState('all');
  const [showQueueDetails, setShowQueueDetails] = useState(true);
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());

  const safeStatus = telemetry || {};
  const counts = safeStatus.device_counts || {};
  const nextRegular = safeStatus.next_regular_execution || {};
  const nextRecovery = safeStatus.next_recovery_execution || {};
  const recReconciliation = safeStatus.recovery_reconciliation || {};
  const slotLifecycle = safeStatus.slot_lifecycle || {};
  const recoveryQueueDetails = useMemo(
    () => (Array.isArray(safeStatus.recovery_queue_details) ? safeStatus.recovery_queue_details : []),
    [safeStatus.recovery_queue_details]
  );
  const clockSkewMs = useMemo(
    () => computeClockSkewMs(safeStatus.server_now_iso || safeStatus.telemetry_generated_at, Date.now()),
    [safeStatus.server_now_iso, safeStatus.telemetry_generated_at]
  );
  const regularTargetIso = nextRegular.scheduled_at || safeStatus.next_scheduled_run || null;
  const recoveryTargetIso = nextRecovery.next_recovery_at || null;
  const hasLiveCountdownTarget = Boolean(regularTargetIso || recoveryTargetIso);

  useEffect(() => {
    if (!hasLiveCountdownTarget) return undefined;
    setTickNowMs(Date.now());
    const id = setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [hasLiveCountdownTarget, regularTargetIso, recoveryTargetIso]);

  const regularCountdownSecs = computeRemainingSeconds(regularTargetIso, clockSkewMs, tickNowMs);
  const recoveryCountdownSecs = computeRemainingSeconds(recoveryTargetIso, clockSkewMs, tickNowMs);
  const executionHistory = useMemo(
    () => (Array.isArray(safeStatus.execution_history) ? safeStatus.execution_history : []),
    [safeStatus.execution_history]
  );
  const executionSlots = useMemo(
    () => (Array.isArray(safeStatus.execution_slots) ? safeStatus.execution_slots : []),
    [safeStatus.execution_slots]
  );
  const neverFetchedList = useMemo(
    () =>
      Array.isArray(safeStatus.never_fetched_today_details)
        ? safeStatus.never_fetched_today_details
        : [],
    [safeStatus.never_fetched_today_details]
  );

  const dailyKnown = isFiniteNumber(counts.effective_target_devices)
    ? counts.effective_target_devices
    : isFiniteNumber(safeStatus.daily_known_count)
    ? safeStatus.daily_known_count
    : 0;
  const dailyCovered = isFiniteNumber(safeStatus.daily_covered_count)
    ? safeStatus.daily_covered_count
    : 0;
  const dailyUncovered = isFiniteNumber(safeStatus.daily_uncovered_count)
    ? safeStatus.daily_uncovered_count
    : Math.max(0, dailyKnown - dailyCovered);
  const coveragePct =
    dailyKnown > 0 ? Math.round((dailyCovered / dailyKnown) * 1000) / 10 : 0;

  const configuredSlots = Array.isArray(config?.retrieval_times)
    ? [...config.retrieval_times].sort()
    : [];
  const completedSlotsCount = executionSlots.filter(
    (s) => s.status === 'COMPLETED' || s.status === 'PARTIAL'
  ).length;

  useEffect(() => {
    if (executionHistory.length === 0) {
      setSelectedCycleId(null);
      return;
    }
    if (!executionHistory.some((c) => c.cycle_id === selectedCycleId)) {
      setSelectedCycleId(executionHistory[0].cycle_id);
    }
  }, [executionHistory, selectedCycleId]);

  const selectedExecution = useMemo(
    () =>
      executionHistory.find((c) => c.cycle_id === selectedCycleId) ||
      executionHistory[0] ||
      null,
    [executionHistory, selectedCycleId]
  );

  const latestExecution = executionHistory[0] || null;
  const dailyPrep = safeStatus.daily_preparation || {};

  const nextRunLabel = useMemo(() => {
    if (safeStatus.catchup_due_at) return formatIstDateTimeAmPm(safeStatus.catchup_due_at);
    if (config && config.requested_enabled === false) return 'Disabled';
    if (regularTargetIso) return formatIstDateTimeAmPm(regularTargetIso);
    return configuredSlots.length > 0 ? `${formatHhmmAmPm(configuredSlots[0])} IST` : 'Not Scheduled';
  }, [safeStatus.catchup_due_at, regularTargetIso, config, configuredSlots]);

  const filteredRecoveryQueue = useMemo(() => {
    if (queueFilter === 'current_day') {
      return recoveryQueueDetails.filter((item) => item.scope_kind === 'CURRENT_DAY');
    }
    if (queueFilter === 'historical') {
      return recoveryQueueDetails.filter((item) => item.scope_kind === 'HISTORICAL');
    }
    return recoveryQueueDetails;
  }, [recoveryQueueDetails, queueFilter]);

  const latestPunches = useMemo(() => reconcilePunchCounters(latestExecution), [latestExecution]);
  const selectedPunches = useMemo(() => reconcilePunchCounters(selectedExecution), [selectedExecution]);

  const openCycleInHistory = (cycleId, filter = 'all') => {
    if (cycleId) setSelectedCycleId(cycleId);
    setDeviceFilter(filter);
    setActiveView('history');
  };

  const toggleExpanded = (key) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectedDiagnosticCounts = useMemo(() => {
    const raw = Array.isArray(selectedExecution?.device_outcomes)
      ? selectedExecution.device_outcomes
      : [];
    const c = { all: raw.length, ok: 0, offline: 0, no_logs: 0, warnings: 0, failed: 0 };
    for (const row of raw) {
      const dcat = String(row.diagnostic_category || '').toUpperCase();
      const oc = String(row.outcome || '').toUpperCase();
      if (dcat === 'RESIDENT_MISMATCH_WARNING' || row.is_warning_only) {
        c.warnings += 1;
      } else if (dcat === 'NO_LOGS') {
        c.no_logs += 1;
      } else if (dcat === 'OFFLINE_RETRYABLE' || oc === 'OFFLINE' || oc === 'CONNECTION_TIMEOUT') {
        c.offline += 1;
      } else if (dcat === 'FAILED_NON_RETRYABLE' || oc === 'SDK_ERROR' || oc === 'CLEANUP_FAILED' || oc === 'CANCELLED') {
        c.failed += 1;
      } else if (oc.startsWith('SUCCESS') || dcat === 'UPDATED_AND_VERIFIED' || dcat === 'ALREADY_UP_TO_DATE') {
        c.ok += 1;
      }
    }
    return c;
  }, [selectedExecution]);

  const selectedDevicesRows = useMemo(() => {
    if (!selectedExecution) return [];
    const raw = Array.isArray(selectedExecution.device_outcomes)
      ? selectedExecution.device_outcomes
      : [];
    const q = historySearch.trim().toLowerCase();
    return raw.filter((row) => {
      const oc = String(row.outcome || '').toUpperCase();
      const dcat = String(row.diagnostic_category || '').toUpperCase();
      if (deviceFilter === 'success' || deviceFilter === 'ok') {
        if (!oc.startsWith('SUCCESS') && dcat !== 'UPDATED_AND_VERIFIED' && dcat !== 'ALREADY_UP_TO_DATE') {
          return false;
        }
      } else if (deviceFilter === 'attention') {
        if (oc.startsWith('SUCCESS') && !row.is_warning_only) return false;
      } else if (deviceFilter === 'offline') {
        if (dcat !== 'OFFLINE_RETRYABLE' && oc !== 'OFFLINE' && oc !== 'CONNECTION_TIMEOUT') {
          return false;
        }
      } else if (deviceFilter === 'no_logs') {
        if (dcat !== 'NO_LOGS') return false;
      } else if (deviceFilter === 'warnings') {
        if (dcat !== 'RESIDENT_MISMATCH_WARNING' && !row.is_warning_only) return false;
      } else if (deviceFilter === 'failed') {
        if (
          dcat !== 'FAILED_NON_RETRYABLE' &&
          dcat !== 'OFFLINE_RETRYABLE' &&
          oc !== 'SDK_ERROR' &&
          oc !== 'CLEANUP_FAILED' &&
          oc !== 'OFFLINE' &&
          oc !== 'CONNECTION_TIMEOUT'
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        String(row.device_name || '').toLowerCase().includes(q) ||
        String(row.error_classification || '').toLowerCase().includes(q) ||
        String(row.diagnostic_category || '').toLowerCase().includes(q)
      );
    });
  }, [selectedExecution, deviceFilter, historySearch]);

  const filteredNeverFetched = useMemo(() => {
    const q = neverFetchedSearch.trim().toLowerCase();
    if (!q) return neverFetchedList;
    return neverFetchedList.filter((item) => {
      const hay = [
        item.device_name,
        item.hostel_group,
        item.ip_address,
        item.failure_classification,
        ...(item.sheets || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [neverFetchedList, neverFetchedSearch]);

  const maxRetryBudget = safeStatus.max_retry_attempts ?? config?.max_retry_attempts ?? 5;
  const retriesUsed = safeStatus.retry_count ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Daily Excel Preparation & Monthly Archiving Strip */}
      <div
        style={{
          background: '#0a0a0a',
          border: dailyPrep.stage === 'BACKUP_FAILED' ? '1px solid #7f1d1d' : '1px solid #222',
          borderRadius: '2px',
          padding: '1rem 1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Archive size={15} color="#fff" />
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 900,
                letterSpacing: '0.09em',
                color: '#fff',
                textTransform: 'uppercase',
              }}
            >
              DAILY EXCEL PREPARATION &amp; BACKUP ({dailyPrep.attendance_date || safeStatus.current_work_date || 'TODAY'})
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <StatusPill status={dailyPrep.lifecycle_state || dailyPrep.stage || 'SCHEDULED'} />
            <span
              style={{
                fontSize: '0.64rem',
                fontFamily: 'monospace',
                fontWeight: 800,
                padding: '0.18rem 0.5rem',
                borderRadius: '2px',
                background: '#161616',
                border: '1px solid #2e2e2e',
                color: '#d1d5db',
                textTransform: 'uppercase',
              }}
            >
              {formatPrepModeLabel(dailyPrep.preparation_mode)}
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.66rem',
                fontFamily: 'monospace',
                fontWeight: 800,
                padding: '0.18rem 0.5rem',
                borderRadius: '2px',
                background: dailyPrep.backup_verified ? 'rgba(74,222,128,0.1)' : '#161616',
                border: dailyPrep.backup_verified ? '1px solid rgba(34,197,94,0.4)' : '1px solid #2a2a2a',
                color: dailyPrep.backup_verified ? '#4ade80' : '#9ca3af',
              }}
            >
              <ShieldCheck size={12} />
              {dailyPrep.backup_verified ? 'BACKUP VERIFIED' : 'BACKUP PENDING'}
            </span>
          </div>
        </div>

        <div
          data-testid="daily-prep-and-archive-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              PREPARATION LIFECYCLE
            </div>
            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#fff', marginTop: '0.2rem' }}>
              {mapPrepLifecycleLabel(dailyPrep)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              NEXT DAILY PREPARATION ({dailyPrep.lead_minutes ?? 5}M LEAD)
            </div>
            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#e5e7eb', marginTop: '0.2rem' }}>
              {formatIst(dailyPrep.next_preparation_at || dailyPrep.scheduled_for)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              FIRST SCHEDULED EXECUTION
            </div>
            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#60a5fa', marginTop: '0.2rem' }}>
              {dailyPrep.first_scheduled_execution ? `${formatHhmmAmPm(dailyPrep.first_scheduled_execution)} IST` : '—'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              LAST SUCCESSFUL CLEARANCE
            </div>
            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#d1d5db', marginTop: '0.2rem' }}>
              {formatIst(dailyPrep.last_successful_clearance_at || dailyPrep.executed_at)}
              {dailyPrep.duration_ms != null ? ` (${dailyPrep.duration_ms}ms)` : ''}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              WORKBOOK &amp; MASTER PARITY
            </div>
            <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#fff', marginTop: '0.2rem' }}>
              WB Date: {dailyPrep.active_workbook_date || safeStatus.current_work_date || '—'} ·{' '}
              {dailyPrep.managed_workbook_sync_status || 'VERIFIED'} /{' '}
              {dailyPrep.admin_master_sync_status || 'SYNCHRONIZED'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              PRESERVED ROSTER &amp; STRUCTURE
            </div>
            <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#d1d5db', marginTop: '0.2rem' }}>
              {dailyPrep.preserved_worksheet_count ?? 0} sheets · {dailyPrep.preserved_resident_count ?? 0} residents ·{' '}
              {dailyPrep.canonical_structure_verified ? 'A-J OK' : 'Pending'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              DB RECONCILIATION &amp; CLEARANCE
            </div>
            <div
              style={{
                fontSize: '0.74rem',
                fontFamily: 'monospace',
                color: dailyPrep.backup_verified ? '#4ade80' : dailyPrep.stage === 'BACKUP_FAILED' ? '#f87171' : '#fbbf24',
                marginTop: '0.2rem',
              }}
            >
              {dailyPrep.database_reconciliation_status || 'PENDING'} ·{' '}
              {dailyPrep.backup_verification_status || (dailyPrep.backup_verified ? 'VERIFIED' : 'PENDING')}
              {dailyPrep.cleared_rows_count ? ` · ${dailyPrep.cleared_rows_count} cleared` : ''}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              PREVIOUS ATTENDANCE BACKUP
            </div>
            <div
              style={{
                fontSize: '0.7rem',
                fontFamily: 'monospace',
                color: '#d1d5db',
                marginTop: '0.2rem',
                wordBreak: 'break-all',
              }}
            >
              {dailyPrep.pre_clearance_backup_path ||
                dailyPrep.pre_clearance_archive_path ||
                'No pre-clearance backup yet'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              LATEST DAILY EXCEL ARCHIVE
            </div>
            <div
              style={{
                fontSize: '0.7rem',
                fontFamily: 'monospace',
                color: '#d1d5db',
                marginTop: '0.2rem',
                wordBreak: 'break-all',
              }}
            >
              {dailyPrep.latest_monthly_archive_path || 'No monthly archive yet'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              ARCHIVE LAST UPDATED
            </div>
            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#d1d5db', marginTop: '0.2rem' }}>
              {formatIst(dailyPrep.archive_last_updated)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              PENDING RECOVERY STAGE
            </div>
            <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: dailyPrep.pending_recovery_stage ? '#fbbf24' : '#9ca3af', marginTop: '0.2rem' }}>
              {dailyPrep.pending_recovery_stage || 'NONE'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6rem', color: '#777', fontWeight: 800, letterSpacing: '0.08em' }}>
              LAST PREPARATION OR BACKUP ERROR
            </div>
            <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: dailyPrep.error_summary ? '#fca5a5' : '#9ca3af', marginTop: '0.2rem' }}>
              {dailyPrep.error_summary || 'None'}
            </div>
          </div>
        </div>
      </div>

      {/* Three Academic-style Segmented Views */}
      <div
        role="tablist"
        aria-label="Hostel Automation Status Views"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          borderBottom: '1px solid #242424',
          paddingBottom: '0.85rem',
        }}
      >
        {[
          {
            id: 'daily',
            label: 'Daily Overview',
            icon: Calendar,
            badge: `${dailyCovered}/${dailyKnown}`,
            badgeColor: dailyUncovered === 0 && dailyKnown > 0 ? '#4ade80' : '#9ca3af',
          },
          {
            id: 'history',
            label: 'Execution History',
            icon: History,
            badge: String(executionHistory.length),
            badgeColor: '#60a5fa',
          },
          {
            id: 'never_fetched',
            label: 'Never Fetched Today',
            icon: ShieldAlert,
            badge: String(dailyUncovered),
            badgeColor: dailyUncovered > 0 ? '#f87171' : '#4ade80',
          },
        ].map((tab) => {
          const isActive = activeView === tab.id;
          const IconComp = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveView(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.55rem 0.95rem',
                background: isActive ? '#fff' : '#0a0a0a',
                color: isActive ? '#000' : '#b3b3b3',
                border: isActive ? '1px solid #fff' : '1px solid #2a2a2a',
                borderRadius: '2px',
                fontSize: '0.73rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                cursor: 'pointer',
              }}
            >
              <IconComp size={14} />
              <span>{tab.label}</span>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  padding: '0.1rem 0.42rem',
                  borderRadius: '2px',
                  background: isActive ? '#141414' : '#181818',
                  color: tab.badgeColor,
                  border: `1px solid ${isActive ? '#333' : '#2a2a2a'}`,
                }}
              >
                {tab.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: DAILY OVERVIEW                                             */}
      {/* ================================================================= */}
      {activeView === 'daily' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
          <div>
            <h3
              style={{
                fontSize: '0.78rem',
                fontWeight: 900,
                color: '#fff',
                margin: 0,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              CUMULATIVE DAILY COVERAGE ({safeStatus.current_work_date || 'TODAY'})
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
              Unified eligibility across registered ({counts.registered_devices ?? safeStatus.registered_devices_count ?? 0}), enabled ({counts.enabled_devices ?? 0}), and active-sheet authorized targets ({dailyKnown}).
            </p>
          </div>

          {/* Separated Regular & Recovery Schedule Timing Cards */}
          <div
            data-testid="execution-countdown-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '0.85rem',
            }}
          >
            <div data-testid="next-regular-execution-card" style={CLICKABLE_CARD_STYLE}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.64rem', color: '#888', fontWeight: 900, letterSpacing: '0.07em' }}>
                  NEXT REGULAR EXECUTION
                </span>
                <StatusPill status={nextRegular.status || (config?.requested_enabled === false ? 'DISABLED' : 'SCHEDULED')} />
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#fff', fontFamily: 'monospace', marginTop: '0.45rem' }}>
                {nextRegular.status === 'DISABLED' || config?.requested_enabled === false
                  ? 'SCHEDULED AUTOMATION DISABLED'
                  : regularTargetIso
                  ? formatIstDateTimeAmPm(regularTargetIso)
                  : 'NOT SCHEDULED'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.45rem', fontSize: '0.68rem', fontFamily: 'monospace' }}>
                <span style={{ color: '#60a5fa', fontWeight: 800 }}>
                  {regularTargetIso && config?.requested_enabled !== false && regularCountdownSecs !== null
                    ? `${formatCountdownReadable(regularCountdownSecs)} (${formatCountdownHhMmSs(regularCountdownSecs)})`
                    : nextRegular.reason || 'IST SCHEDULE CLOCK'}
                </span>
                {(nextRegular.next_preparation_at || dailyPrep.next_preparation_at) && (
                  <span style={{ color: '#9ca3af' }}>
                    Prep ({dailyPrep.lead_minutes ?? 5}m prior): {formatIstDateTimeAmPm(nextRegular.next_preparation_at || dailyPrep.next_preparation_at)}
                  </span>
                )}
              </div>
            </div>

            <div
              data-testid="next-recovery-execution-card"
              style={{
                ...CLICKABLE_CARD_STYLE,
                border:
                  nextRecovery.state === 'BUDGET_EXHAUSTED'
                    ? '1px solid #78350f'
                    : nextRecovery.active
                    ? '1px solid #1e3a8a'
                    : '1px solid #222',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.64rem', color: '#888', fontWeight: 900, letterSpacing: '0.07em', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <RotateCcw size={12} color="#60a5fa" /> NEXT RECOVERY EXECUTION
                </span>
                <StatusPill status={nextRecovery.state || 'IDLE'} />
              </div>

              {nextRecovery.state === 'WAITING_FOR_RETRY' && recoveryTargetIso ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.45rem' }}>
                    <span style={{ fontSize: '1.02rem', fontWeight: 900, color: '#fff', fontFamily: 'monospace' }}>
                      {formatIstDateTimeAmPm(recoveryTargetIso, { includeSeconds: true })}
                    </span>
                    <span
                      data-testid="recovery-live-countdown"
                      style={{
                        fontSize: '1.1rem',
                        fontWeight: 900,
                        color: recoveryCountdownSecs === 0 ? '#fbbf24' : '#60a5fa',
                        fontFamily: 'monospace',
                      }}
                    >
                      {recoveryCountdownSecs === 0
                        ? 'DUE NOW'
                        : formatCountdownHhMmSs(recoveryCountdownSecs)}
                    </span>
                  </div>
                  <div style={{ marginTop: '0.4rem', fontSize: '0.67rem', fontFamily: 'monospace', color: '#d1d5db' }}>
                    {recoveryCountdownSecs === 0
                      ? 'Retry due — waiting for active operation'
                      : `${formatCountdownReadable(recoveryCountdownSecs)} · Recovery Cycle ${nextRecovery.recovery_cycle_number || 1} of ${nextRecovery.max_recovery_cycles || maxRetryBudget} · ${nextRecovery.pending_device_count ?? 0} device(s) pending`}
                  </div>
                </>
              ) : nextRecovery.state === 'RETRYING' ? (
                <>
                  <div style={{ fontSize: '1.02rem', fontWeight: 900, color: '#60a5fa', fontFamily: 'monospace', marginTop: '0.45rem' }}>
                    EXECUTING RECOVERY CYCLE {nextRecovery.recovery_cycle_number || 1} OF {nextRecovery.max_recovery_cycles || maxRetryBudget}
                  </div>
                  <div style={{ marginTop: '0.4rem', fontSize: '0.67rem', fontFamily: 'monospace', color: '#d1d5db' }}>
                    Retrying {nextRecovery.pending_device_count ?? 0} pending device(s): {(nextRecovery.pending_device_names || []).join(', ') || 'Pending'}
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: '0.96rem', fontWeight: 900, color: nextRecovery.state === 'BUDGET_EXHAUSTED' ? '#fbbf24' : nextRecovery.state === 'COMPLETED' ? '#4ade80' : '#d1d5db', fontFamily: 'monospace', marginTop: '0.45rem' }}>
                    {nextRecovery.state === 'BUDGET_EXHAUSTED'
                      ? `RETRY BUDGET EXHAUSTED (${nextRecovery.recovery_cycles_used ?? retriesUsed}/${nextRecovery.max_recovery_cycles || maxRetryBudget} USED)`
                      : nextRecovery.state === 'PAUSED_DISABLED'
                      ? 'OFFLINE RECOVERY DISABLED'
                      : nextRecovery.state === 'COMPLETED'
                      ? 'ALL PENDING DEVICES RECOVERED'
                      : nextRecovery.state === 'RETRY_DUE' || nextRecovery.state === 'WAITING_FOR_LOCK'
                      ? (nextRecovery.delay_or_blocking_reason || 'RETRY DUE — WAITING FOR LOCK')
                      : 'NO ACTIVE RECOVERY PENDING'}
                  </div>
                  <div style={{ marginTop: '0.4rem', fontSize: '0.67rem', fontFamily: 'monospace', color: '#9ca3af' }}>
                    {nextRecovery.delay_or_blocking_reason
                      ? nextRecovery.delay_or_blocking_reason
                      : (nextRecovery.pending_device_count ?? 0) > 0
                      ? `${nextRecovery.pending_device_count} pending today: ${(nextRecovery.pending_device_names || []).join(', ')}`
                      : `Interval ${nextRecovery.recovery_interval_minutes ?? config?.recovery_interval_minutes ?? 5}m · Budget ${recReconciliation.recovery_cycles_used ?? retriesUsed}/${recReconciliation.max_recovery_cycles ?? maxRetryBudget}`}
                  </div>
                </>
              )}

              {(nextRecovery.pending_device_names?.length > 0 || nextRecovery.original_scheduled_slot) && (
                <div style={{ marginTop: '0.35rem', paddingTop: '0.35rem', borderTop: '1px solid #1b1b1b', fontSize: '0.62rem', fontFamily: 'monospace', color: '#888', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span>
                    Target: {nextRecovery.target_date || safeStatus.current_work_date || '—'}
                    {nextRecovery.original_scheduled_slot ? ` (${formatHhmmAmPm(nextRecovery.original_scheduled_slot)})` : ''}
                  </span>
                  {nextRecovery.pending_device_names?.length > 0 && (
                    <span style={{ color: '#fbbf24' }}>
                      Pending ({nextRecovery.pending_device_count ?? nextRecovery.pending_device_names.length}): {nextRecovery.pending_device_names.join(', ')}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4x2 Academic Daily Coverage Summary Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
              gap: '0.85rem',
            }}
          >
            <div style={CLICKABLE_CARD_STYLE}>
              <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                ELIGIBLE TARGETS
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#fff', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {dailyKnown}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: 700 }}>
                {counts.registered_devices ?? safeStatus.registered_devices_count ?? 0} REGISTERED · {counts.ineligible_devices ?? 0} INELIGIBLE
              </div>
            </div>

            <div style={CLICKABLE_CARD_STYLE}>
              <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                COVERED TODAY
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#4ade80', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {dailyCovered}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#4ade80', fontWeight: 700 }}>
                FETCHED AT LEAST ONCE TODAY
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveView('never_fetched')}
              style={{
                ...CLICKABLE_CARD_STYLE,
                cursor: 'pointer',
                border: dailyUncovered > 0 ? '1px solid #5c1d1d' : '1px solid #1f3325',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '0.64rem', color: '#999', fontWeight: 800, letterSpacing: '0.06em' }}>
                  NEVER FETCHED TODAY
                </span>
                <ArrowRight size={13} color={dailyUncovered > 0 ? '#f87171' : '#4ade80'} />
              </div>
              <div
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 900,
                  color: dailyUncovered > 0 ? '#f87171' : '#4ade80',
                  margin: '0.25rem 0',
                  fontFamily: 'monospace',
                }}
              >
                {dailyUncovered}
              </div>
              <div
                style={{
                  fontSize: '0.64rem',
                  color: dailyUncovered > 0 ? '#f87171' : '#4ade80',
                  fontWeight: 700,
                }}
              >
                {dailyUncovered > 0 ? 'CLICK TO INSPECT DEVICES' : 'ALL ELIGIBLE TARGETS COVERED'}
              </div>
            </button>

            <div style={CLICKABLE_CARD_STYLE}>
              <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                DAILY COVERAGE %
              </div>
              <div
                style={{
                  fontSize: '1.5rem',
                  fontWeight: 900,
                  color: coveragePct === 100 && dailyKnown > 0 ? '#4ade80' : '#fbbf24',
                  margin: '0.25rem 0',
                  fontFamily: 'monospace',
                }}
              >
                {coveragePct}%
              </div>
              <div style={{ width: '100%', height: '4px', background: '#1e1e1e', borderRadius: '2px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.min(100, Math.max(0, coveragePct))}%`,
                    height: '100%',
                    background: coveragePct === 100 && dailyKnown > 0 ? '#4ade80' : '#fbbf24',
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveView('history')}
              style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                  SCHEDULED EXECUTIONS
                </span>
                <ArrowRight size={13} color="#60a5fa" />
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#fff', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {configuredSlots.length}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: 700 }}>
                {configuredSlots.length > 0 ? configuredSlots.map(formatHhmmAmPm).join(', ') : 'NO SLOTS CONFIGURED'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('history')}
              style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                  SLOT LIFECYCLE TODAY
                </span>
                <ArrowRight size={13} color="#4ade80" />
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#4ade80', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {slotLifecycle.dispatched_today ?? completedSlotsCount}/{slotLifecycle.configured_today ?? configuredSlots.length}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: 700 }}>
                {slotLifecycle.fully_completed ?? 0} FULL · {slotLifecycle.awaiting_recovery ?? 0} RECOVERY · {slotLifecycle.remaining ?? 0} REMAINING
              </div>
            </button>

            <div style={CLICKABLE_CARD_STYLE}>
              <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                NEXT SCHEDULED EXECUTION
              </div>
              <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#60a5fa', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {nextRunLabel}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: 700 }}>
                {safeStatus.catchup_due_at
                  ? 'CATCH-UP QUEUED'
                  : regularCountdownSecs !== null && config?.requested_enabled !== false
                  ? formatCountdownReadable(regularCountdownSecs).toUpperCase()
                  : 'IST SCHEDULE CLOCK'}
              </div>
            </div>

            <div style={CLICKABLE_CARD_STYLE}>
              <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: 800, letterSpacing: '0.06em' }}>
                DAILY RETRY &amp; QUEUE
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#60a5fa', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {recReconciliation.recovery_cycles_used ?? retriesUsed} / {recReconciliation.max_recovery_cycles ?? maxRetryBudget}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: 700 }}>
                {`${recReconciliation.current_day_pending_devices ?? nextRecovery.pending_device_count ?? 0} TODAY PENDING · ${recReconciliation.historical_pending_queue_rows ?? 0} HISTORICAL (${recReconciliation.total_unresolved_queue_rows ?? safeStatus.pending_recovery_count ?? 0} TOTAL QUEUE)`}
              </div>
            </div>
          </div>

          {/* Reconciled 7-Level Device Count Breakdown */}
          <div
            data-testid="automation-device-count-reconciliation"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.85rem',
              padding: '0.55rem 0.85rem',
              background: '#0a0a0a',
              border: '1px solid #222',
              borderRadius: '2px',
              fontSize: '0.66rem',
              fontFamily: 'monospace',
              color: '#9ca3af',
            }}
          >
            <span>REGISTERED: <strong style={{ color: '#fff' }}>{counts.registered_devices ?? safeStatus.registered_devices_count ?? 0}</strong></span>
            <span>ENABLED: <strong style={{ color: '#d1d5db' }}>{counts.enabled_devices ?? 0}</strong></span>
            <span>ELIGIBLE: <strong style={{ color: '#4ade80' }}>{counts.eligible_devices ?? 0}</strong></span>
            <span>SELECTED: <strong style={{ color: '#fff' }}>{counts.selected_devices ?? 0}</strong></span>
            <span>TARGETS: <strong style={{ color: '#fff' }}>{dailyKnown}</strong></span>
            {latestExecution && (
              <span>
                LATEST RUN: <strong style={{ color: '#60a5fa' }}>{latestExecution.fetched_count ?? 0}/{latestExecution.selected_count ?? dailyKnown}</strong>
              </span>
            )}
            <span>COVERED TODAY: <strong style={{ color: '#4ade80' }}>{dailyCovered}/{dailyKnown}</strong></span>
          </div>

          {/* Latest Execution Snapshot */}
          {latestExecution && (
            <div style={{ borderTop: '1px solid #222', paddingTop: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h4 style={{ fontSize: '0.76rem', fontWeight: 900, color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    LATEST EXECUTION SNAPSHOT ({latestExecution.slot_time_hhmm ? `${formatHhmmAmPm(latestExecution.slot_time_hhmm)} IST` : latestExecution.cycle_id} · {latestExecution.trigger_source})
                  </h4>
                  <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.7rem', color: '#888' }}>
                    Stage: {latestExecution.workflow_stage || latestExecution.status} · Excel: {latestExecution.excel_verified === true ? 'VERIFIED' : latestExecution.excel_verified === false ? 'FAILED' : 'N/A'} · Combine: {latestExecution.combine_status || 'PENDING'} · Text: {latestExecution.text_output_verified ? 'VERIFIED' : (latestExecution.text_output_status || 'PENDING')} · Punches: {latestPunches.targetDatePunches} ({latestPunches.newlyMatched} new / {latestPunches.previouslyProcessed} prior / {latestPunches.unknownUnmatched} unknown)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCycleInHistory(latestExecution.cycle_id, 'all')}
                  style={{
                    padding: '0.38rem 0.72rem',
                    background: '#1a1a1a',
                    border: '1px solid #333',
                    color: '#ddd',
                    borderRadius: '2px',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  Open Details <ArrowRight size={12} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.8rem' }}>
                <button
                  type="button"
                  onClick={() => openCycleInHistory(latestExecution.cycle_id, 'ok')}
                  style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
                >
                  <div style={{ fontSize: '0.62rem', color: '#777', fontWeight: 800 }}>UPDATED / UP-TO-DATE</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#4ade80', fontFamily: 'monospace', margin: '0.25rem 0' }}>
                    {latestExecution.devices_updated_and_verified ?? 0} / {latestExecution.devices_already_up_to_date ?? 0}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#4ade80', fontWeight: 700 }}>
                    RESIDENTS: {latestExecution.newly_updated_residents ?? 0} NEW · {latestExecution.already_up_to_date_residents ?? 0} VERIFIED
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openCycleInHistory(latestExecution.cycle_id, 'offline')}
                  style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
                >
                  <div style={{ fontSize: '0.62rem', color: '#777', fontWeight: 800 }}>REQUIRING RETRIES</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 900, color: (latestExecution.devices_requiring_retries ?? latestExecution.pending_count ?? 0) > 0 ? '#fbbf24' : '#888', fontFamily: 'monospace', margin: '0.25rem 0' }}>
                    {latestExecution.devices_requiring_retries ?? latestExecution.pending_count ?? 0}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: 700 }}>OFFLINE / TIMEOUT QUEUE</div>
                </button>

                <button
                  type="button"
                  onClick={() => openCycleInHistory(latestExecution.cycle_id, 'warnings')}
                  style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
                >
                  <div style={{ fontSize: '0.62rem', color: '#777', fontWeight: 800 }}>WARNINGS / PARTIAL</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 900, color: (latestExecution.devices_with_warnings ?? latestExecution.devices_partially_updated ?? 0) > 0 ? '#fbbf24' : '#888', fontFamily: 'monospace', margin: '0.25rem 0' }}>
                    {latestExecution.devices_with_warnings ?? latestExecution.devices_partially_updated ?? 0}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#9ca3af', fontWeight: 700 }}>INFO ONLY (NOT RETRIED)</div>
                </button>

                <button
                  type="button"
                  onClick={() => openCycleInHistory(latestExecution.cycle_id, 'no_logs')}
                  style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
                >
                  <div style={{ fontSize: '0.62rem', color: '#777', fontWeight: 800 }}>NO LOG DEVICES</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#d1d5db', fontFamily: 'monospace', margin: '0.25rem 0' }}>
                    {latestExecution.no_log_count ?? 0}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: 700 }}>REACHABLE WITH 0 PUNCHES</div>
                </button>

                <button
                  type="button"
                  onClick={() => openCycleInHistory(latestExecution.cycle_id, 'failed')}
                  style={{ ...CLICKABLE_CARD_STYLE, cursor: 'pointer' }}
                >
                  <div style={{ fontSize: '0.62rem', color: '#777', fontWeight: 800 }}>PERMANENT FAILURES</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 900, color: (latestExecution.permanent_failure_count ?? 0) > 0 ? '#f87171' : '#888', fontFamily: 'monospace', margin: '0.25rem 0' }}>
                    {latestExecution.permanent_failure_count ?? 0}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: 700 }}>NON-RETRYABLE ERRORS</div>
                </button>

                <div style={CLICKABLE_CARD_STYLE}>
                  <div style={{ fontSize: '0.62rem', color: '#777', fontWeight: 800 }}>COMBINE &amp; TEXT OUTPUT</div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 900, color: latestExecution.text_output_verified ? '#4ade80' : latestExecution.combine_status === 'FAILED' ? '#f87171' : '#d1d5db', fontFamily: 'monospace', margin: '0.25rem 0' }}>
                    {latestExecution.combine_status || safeStatus.last_combine_status || 'PENDING'}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: 700 }}>
                    {safeStatus.last_text_output_verified || latestExecution.text_output_verified ? 'TEXT VERIFIED' : (safeStatus.last_text_output_status || 'TEXT CHECK')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Today's Execution Slots Strip */}
          {executionSlots.length > 0 && (
            <div style={{ borderTop: '1px solid #222', paddingTop: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  TODAY&apos;S EXECUTION SLOTS ({executionSlots.length})
                </span>
                <span style={{ fontSize: '0.68rem', color: '#888' }}>
                  Select any slot to inspect execution history
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {executionSlots.map((slot) => {
                  const theme = STATUS_BADGE_THEMES[statusThemeFor(slot.status)] || STATUS_BADGE_THEMES.neutral;
                  return (
                    <button
                      key={`${slot.attendance_date}-${slot.slot_time}`}
                      type="button"
                      onClick={() => openCycleInHistory(slot.cycle_id, 'all')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.42rem 0.72rem',
                        background: '#0a0a0a',
                        border: `1px solid ${theme.border}`,
                        borderRadius: '2px',
                        cursor: slot.cycle_id ? 'pointer' : 'default',
                        color: '#e5e5e5',
                        fontSize: '0.7rem',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                      }}
                    >
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: theme.dot }} />
                      <span style={{ color: '#fff', fontWeight: 900 }}>{formatHhmmAmPm(slot.slot_time)} IST</span>
                      <span style={{ color: theme.color, fontSize: '0.64rem' }}>
                        {slot.status}{slot.consolidated ? ' (CONSOLIDATED)' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Expandable Reconciled Recovery Queue & Device Breakdown */}
          {recoveryQueueDetails.length > 0 && (
            <div data-testid="recovery-queue-breakdown" style={{ borderTop: '1px solid #222', paddingTop: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                    RECOVERY QUEUE BREAKDOWN ({recReconciliation.current_day_pending_devices ?? 0} TODAY DEV · {recReconciliation.historical_pending_queue_rows ?? 0} HISTORICAL · {recoveryQueueDetails.length} TOTAL)
                  </span>
                  <div style={{ fontSize: '0.66rem', color: '#888', marginTop: '0.15rem', fontFamily: 'monospace' }}>
                    Cycles Used Today: {recReconciliation.recovery_cycles_used ?? retriesUsed}/{recReconciliation.max_recovery_cycles ?? maxRetryBudget} · Cumulative Device Attempts: {recReconciliation.cumulative_device_retry_attempts_today ?? 0} today / {recReconciliation.cumulative_device_retry_attempts_all ?? 0} all
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {[
                    { id: 'all', label: `All (${recoveryQueueDetails.length})` },
                    { id: 'current_day', label: `Current Day (${recoveryQueueDetails.filter((x) => x.scope_kind === 'CURRENT_DAY').length})` },
                    { id: 'historical', label: `Historical (${recoveryQueueDetails.filter((x) => x.scope_kind === 'HISTORICAL').length})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQueueFilter(f.id)}
                      style={{
                        padding: '0.25rem 0.55rem',
                        fontSize: '0.62rem',
                        fontWeight: 800,
                        borderRadius: '2px',
                        cursor: 'pointer',
                        background: queueFilter === f.id ? '#fff' : '#0a0a0a',
                        color: queueFilter === f.id ? '#000' : '#aaa',
                        border: queueFilter === f.id ? '1px solid #fff' : '1px solid #2a2a2a',
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowQueueDetails((v) => !v)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      padding: '0.25rem 0.55rem',
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      borderRadius: '2px',
                      cursor: 'pointer',
                      background: '#161616',
                      color: '#ddd',
                      border: '1px solid #333',
                    }}
                  >
                    {showQueueDetails ? 'Hide' : 'Show'}
                    {showQueueDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                </div>
              </div>

              {showQueueDetails && (
                <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.69rem' }}>
                    <thead>
                      <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.58rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        <th style={{ padding: '0.55rem 0.5rem' }}>Device / Group</th>
                        <th style={{ padding: '0.55rem 0.5rem' }}>Date / Slot</th>
                        <th style={{ padding: '0.55rem 0.5rem' }}>Classification</th>
                        <th style={{ padding: '0.55rem 0.5rem' }}>Attempts</th>
                        <th style={{ padding: '0.55rem 0.5rem' }}>Last / Next Retry</th>
                        <th style={{ padding: '0.55rem 0.5rem' }}>Failure Reason &amp; Remediation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRecoveryQueue.map((item) => (
                        <tr key={item.recovery_id} style={{ borderBottom: '1px solid #1b1b1b' }}>
                          <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace' }}>
                            <div style={{ fontWeight: 900, color: '#fff' }}>{item.device_name}</div>
                            <div style={{ fontSize: '0.61rem', color: '#888' }}>{item.hostel_group || '—'}</div>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                            <div style={{ color: '#e5e7eb', fontWeight: 700 }}>{item.target_date}</div>
                            <div style={{ fontSize: '0.6rem', color: item.scope_kind === 'CURRENT_DAY' ? '#60a5fa' : '#fbbf24' }}>
                              {item.scope_kind === 'CURRENT_DAY' ? 'CURRENT DAY' : 'HISTORICAL'}
                              {item.original_scheduled_slot ? ` · ${formatHhmmAmPm(item.original_scheduled_slot)}` : ''}
                            </div>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem' }}>
                            <StatusPill status={item.retry_eligibility || item.failure_classification} />
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace', color: '#d1d5db' }}>
                            {item.attempt_count}/{item.max_attempts}
                            <div style={{ fontSize: '0.59rem', color: '#888' }}>{item.remaining_attempts} left</div>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace', fontSize: '0.62rem', color: '#aaa' }}>
                            <div>Last: {item.last_attempt_at ? formatIstAmPm(item.last_attempt_at) : 'Pending'}</div>
                            <div>Next: {item.next_retry_at ? formatIstAmPm(item.next_retry_at) : '—'}</div>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#d4d4d4', fontSize: '0.64rem' }}>
                            <div>{item.failure_reason}</div>
                            <div style={{ fontSize: '0.6rem', color: '#9ca3af', marginTop: '0.15rem' }}>{item.remediation_hint}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: EXECUTION HISTORY                                          */}
      {/* ================================================================= */}
      {activeView === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
          <div>
            <h3 style={{ fontSize: '0.78rem', fontWeight: 900, color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              INDIVIDUAL AUTOMATION EXECUTIONS ({executionHistory.length})
            </h3>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
              Each scheduled, catch-up, or manual execution cycle is tracked with persistent workflow stage and per-device outcomes.
            </p>
          </div>

          {executionHistory.length === 0 ? (
            <div style={{ padding: '1.35rem', background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#888' }}>
              <Info size={16} />
              <span style={{ fontSize: '0.78rem' }}>No scheduled or manual automation executions recorded yet.</span>
            </div>
          ) : (
            <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto', maxHeight: '280px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.67rem' }}>
                <thead>
                  <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.57rem', textTransform: 'uppercase', letterSpacing: '0.04em', position: 'sticky', top: 0 }}>
                    <th style={{ padding: '0.5rem 0.38rem' }}>Date / Slot</th>
                    <th style={{ padding: '0.5rem 0.35rem' }}>Trigger</th>
                    <th style={{ padding: '0.5rem 0.35rem' }}>Stage</th>
                    <th style={{ padding: '0.5rem 0.35rem' }}>Started</th>
                    <th style={{ padding: '0.5rem 0.35rem' }}>Completed</th>
                    <th style={{ padding: '0.5rem 0.35rem' }}>Status</th>
                    <th style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>Excel</th>
                    <th style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>Combine</th>
                    <th style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>Text</th>
                    <th style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>Fetched</th>
                    <th style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>Retries</th>
                  </tr>
                </thead>
                <tbody>
                  {executionHistory.map((exec) => {
                    const isSelected = selectedExecution && exec.cycle_id === selectedExecution.cycle_id;
                    return (
                      <tr
                        key={exec.cycle_id}
                        onClick={() => {
                          setSelectedCycleId(exec.cycle_id);
                          setDeviceFilter('all');
                        }}
                        style={{
                          borderBottom: '1px solid #1b1b1b',
                          background: isSelected ? '#161b22' : 'transparent',
                          cursor: 'pointer',
                        }}
                      >
                        <td style={{ padding: '0.48rem 0.38rem', fontFamily: 'monospace', fontWeight: 900, color: '#fff', whiteSpace: 'nowrap' }}>
                          {exec.target_date}{exec.slot_time_hhmm ? ` · ${formatHhmmAmPm(exec.slot_time_hhmm)}` : ''}
                        </td>
                        <td style={{ padding: '0.48rem 0.35rem', fontFamily: 'monospace', color: '#bbb', fontSize: '0.64rem' }}>
                          {exec.trigger_source}
                        </td>
                        <td style={{ padding: '0.48rem 0.35rem', fontFamily: 'monospace', color: '#9ca3af', fontSize: '0.62rem', wordBreak: 'break-word' }}>
                          {exec.workflow_stage || '-'}
                        </td>
                        <td style={{ padding: '0.48rem 0.35rem', fontFamily: 'monospace', color: '#aaa', fontSize: '0.64rem', whiteSpace: 'nowrap' }} title={formatIst(exec.started_at)}>
                          {formatTimeOnlyIst(exec.started_at)}
                        </td>
                        <td style={{ padding: '0.48rem 0.35rem', fontFamily: 'monospace', color: '#aaa', fontSize: '0.64rem', whiteSpace: 'nowrap' }} title={formatIst(exec.completed_at)}>
                          {formatTimeOnlyIst(exec.completed_at)}
                        </td>
                        <td style={{ padding: '0.48rem 0.35rem' }}>
                          <StatusPill status={exec.status} />
                        </td>
                        <td style={{ padding: '0.48rem 0.3rem', fontFamily: 'monospace', textAlign: 'center', fontSize: '0.62rem', color: exec.excel_verified === true ? '#4ade80' : exec.excel_verified === false ? '#f87171' : '#777' }}>
                          {exec.excel_verified === true ? 'OK' : exec.excel_verified === false ? 'FAIL' : '—'}
                        </td>
                        <td style={{ padding: '0.48rem 0.3rem', fontFamily: 'monospace', textAlign: 'center', fontSize: '0.62rem', color: exec.combine_status === 'COMPLETED' ? '#4ade80' : exec.combine_status === 'FAILED' ? '#f87171' : '#9ca3af' }}>
                          {exec.combine_status || '—'}
                        </td>
                        <td style={{ padding: '0.48rem 0.3rem', fontFamily: 'monospace', textAlign: 'center', fontSize: '0.62rem', color: exec.text_output_verified ? '#4ade80' : exec.text_output_status === 'FAILED' ? '#f87171' : '#9ca3af' }} title={exec.text_output_status || ''}>
                          {exec.text_output_verified ? 'OK' : (exec.text_output_status || '—')}
                        </td>
                        <td style={{ padding: '0.48rem 0.3rem', fontFamily: 'monospace', textAlign: 'center', color: '#e5e7eb', whiteSpace: 'nowrap' }}>
                          {exec.fetched_count ?? 0}/{exec.pending_count ?? 0}
                        </td>
                        <td style={{ padding: '0.48rem 0.3rem', fontFamily: 'monospace', textAlign: 'center', color: '#9ca3af' }}>
                          {exec.retries_used ?? 0}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {selectedExecution && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', padding: '0.55rem 0.8rem', background: '#0a0a0a', border: '1px solid #222', fontSize: '0.67rem', fontFamily: 'monospace', color: '#9ca3af' }}>
                <span>SDK JOB: <strong style={{ color: '#fff' }}>{selectedExecution.sdk_job_id || '—'}</strong></span>
                <span>EXCEL COMMIT: <strong style={{ color: selectedExecution.excel_verified ? '#4ade80' : '#f87171' }}>{selectedExecution.excel_verified ? 'VERIFIED' : 'N/A'}</strong></span>
                <span>COMBINE: <strong style={{ color: selectedExecution.combine_status === 'COMPLETED' ? '#4ade80' : '#d1d5db' }}>{selectedExecution.combine_status || '—'}</strong></span>
                <span>TEXT FILE: <strong style={{ color: selectedExecution.text_output_verified ? '#4ade80' : '#d1d5db' }}>{selectedExecution.text_output_path || selectedExecution.text_output_status || '—'}</strong></span>
                <span>RESIDENTS: <strong style={{ color: '#4ade80' }}>{selectedExecution.newly_updated_residents ?? 0} NEW</strong> / {selectedExecution.already_up_to_date_residents ?? 0} UP-TO-DATE</span>
                <span>PUNCHES: <strong style={{ color: '#60a5fa' }}>{selectedPunches.targetDatePunches}</strong> ({selectedPunches.newlyMatched} NEW / {selectedPunches.previouslyProcessed} PRIOR / {selectedPunches.unknownUnmatched} UNKNOWN / {selectedPunches.ambiguous} AMBIGUOUS)</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Activity size={15} color="#60a5fa" />
                  <h4 style={{ fontSize: '0.76rem', fontWeight: 900, color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                    DEVICE-WISE OUTCOMES ({selectedDevicesRows.length}) — {selectedExecution.cycle_id}
                  </h4>
                </div>
                <div style={{ position: 'relative', minWidth: '210px', maxWidth: '260px' }}>
                  <Search size={13} color="#666" style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    placeholder="Filter device or error..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.4rem 0.65rem 0.4rem 1.9rem',
                      background: '#0a0a0a',
                      border: '1px solid #2a2a2a',
                      borderRadius: '2px',
                      color: '#fff',
                      fontSize: '0.74rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              {/* Categorized Diagnostics Bar (Academic parity: Warnings excluded from retry failures) */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {[
                  { id: 'all', label: `All (${selectedDiagnosticCounts.all})` },
                  { id: 'ok', label: `Updated / Up-to-Date (${selectedDiagnosticCounts.ok})` },
                  { id: 'offline', label: `Offline / Retry (${selectedDiagnosticCounts.offline})` },
                  { id: 'no_logs', label: `No Logs (${selectedDiagnosticCounts.no_logs})` },
                  { id: 'warnings', label: `Resident Mismatches [Info] (${selectedDiagnosticCounts.warnings})` },
                  { id: 'failed', label: `Failures (${selectedDiagnosticCounts.failed})` },
                ].map((f) => {
                  const active = deviceFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDeviceFilter(f.id)}
                      style={{
                        padding: '0.3rem 0.7rem',
                        fontSize: '0.66rem',
                        fontWeight: 800,
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                        borderRadius: '2px',
                        cursor: 'pointer',
                        background: active ? '#fff' : '#0a0a0a',
                        color: active ? '#000' : '#aaa',
                        border: active ? '1px solid #fff' : '1px solid #2a2a2a',
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.74rem' }}>
                  <thead>
                    <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.62rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      <th style={{ padding: '0.68rem', width: '48px' }}>S.No.</th>
                      <th style={{ padding: '0.68rem' }}>Device</th>
                      <th style={{ padding: '0.68rem' }}>Matched / Raw Punches</th>
                      <th style={{ padding: '0.68rem' }}>Outcome</th>
                      <th style={{ padding: '0.68rem' }}>Device Retries</th>
                      <th style={{ padding: '0.68rem' }}>Notes / Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDevicesRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: '#666' }}>
                          No device results recorded or matching current filter for this cycle.
                        </td>
                      </tr>
                    ) : (
                      selectedDevicesRows.map((row, idx) => (
                        <tr key={`${row.device_id}-${idx}`} style={{ borderBottom: '1px solid #1b1b1b' }}>
                          <td style={{ padding: '0.65rem', color: '#666', fontFamily: 'monospace' }}>{idx + 1}</td>
                          <td style={{ padding: '0.65rem', color: '#fff', fontWeight: 800, fontFamily: 'monospace' }}>{row.device_name}</td>
                          <td style={{ padding: '0.65rem', color: '#d1d5db', fontFamily: 'monospace' }}>
                            {row.matched_records ?? 0} / {row.raw_records ?? 0}
                            {row.unmatched_records > 0 ? ` (${row.unmatched_records} unmatched)` : ''}
                          </td>
                          <td style={{ padding: '0.65rem' }}>
                            <StatusPill status={row.diagnostic_category || row.outcome} />
                          </td>
                          <td style={{ padding: '0.65rem', fontFamily: 'monospace', color: row.retry_queued ? '#fbbf24' : '#9ca3af', fontSize: '0.7rem' }}>
                            {row.retry_label || (row.retry_queued ? 'Queued' : 'Not required')}
                          </td>
                          <td style={{ padding: '0.65rem', color: '#aaa', fontSize: '0.7rem' }}>
                            {row.error_message || row.error_classification || 'OK'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: NEVER FETCHED TODAY                                        */}
      {/* ================================================================= */}
      {activeView === 'never_fetched' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h3 style={{ fontSize: '0.78rem', fontWeight: 900, color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                ELIGIBLE DEVICES NEVER FETCHED TODAY ({neverFetchedList.length})
              </h3>
              <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
                Shows selected eligible devices without a verified fetch on {safeStatus.current_work_date || 'today'}.
              </p>
            </div>
            {neverFetchedList.length > 0 && (
              <div style={{ position: 'relative', minWidth: '210px', maxWidth: '270px' }}>
                <Search size={13} color="#666" style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Search uncovered device..."
                  value={neverFetchedSearch}
                  onChange={(e) => setNeverFetchedSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.42rem 0.65rem 0.42rem 1.9rem',
                    background: '#0a0a0a',
                    border: '1px solid #2a2a2a',
                    borderRadius: '2px',
                    color: '#fff',
                    fontSize: '0.74rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            )}
          </div>

          {filteredNeverFetched.length === 0 ? (
            <div style={{ padding: '1.5rem', background: '#0a0a0a', border: '1px solid #1f3325', borderRadius: '2px', display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#4ade80' }}>
              <CheckCircle2 size={18} color="#4ade80" />
              <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                {neverFetchedList.length === 0
                  ? 'All eligible target devices have been successfully covered today.'
                  : 'No uncovered devices match your search filter.'}
              </span>
            </div>
          ) : (
            <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.72rem' }}>
                <thead>
                  <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <th style={{ padding: '0.65rem 0.55rem', width: '40px' }}>S.No.</th>
                    <th style={{ padding: '0.65rem 0.55rem' }}>Device</th>
                    <th style={{ padding: '0.65rem 0.55rem' }}>Group / Endpoint</th>
                    <th style={{ padding: '0.65rem 0.55rem' }}>Last Attempt</th>
                    <th style={{ padding: '0.65rem 0.55rem' }}>Attempts</th>
                    <th style={{ padding: '0.65rem 0.55rem' }}>Reason</th>
                    <th style={{ padding: '0.65rem 0.55rem' }}>Status</th>
                    <th style={{ padding: '0.65rem 0.55rem', textAlign: 'right' }}>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNeverFetched.map((item, idx) => {
                    const key = `nf-${item.device_id}`;
                    const open = Boolean(expandedKeys[key]);
                    return (
                      <React.Fragment key={item.device_id}>
                        <tr style={{ borderBottom: open ? 'none' : '1px solid #1b1b1b' }}>
                          <td style={{ padding: '0.65rem 0.55rem', fontFamily: 'monospace', color: '#666' }}>{idx + 1}</td>
                          <td style={{ padding: '0.65rem 0.55rem', fontFamily: 'monospace', fontWeight: 800, color: '#fff' }}>
                            {item.device_name}
                          </td>
                          <td style={{ padding: '0.65rem 0.55rem', fontFamily: 'monospace', color: '#bbb' }}>
                            {item.hostel_group || '-'} · {item.ip_address}:{item.port}
                          </td>
                          <td style={{ padding: '0.65rem 0.55rem', fontFamily: 'monospace', color: '#aaa' }}>
                            {formatIst(item.last_attempt_at)}
                          </td>
                          <td style={{ padding: '0.65rem 0.55rem', fontFamily: 'monospace', color: '#fbbf24' }}>
                            {item.attempt_count ?? 0}
                          </td>
                          <td style={{ padding: '0.65rem 0.55rem', color: '#d4d4d4' }}>
                            {item.last_error || item.failure_classification}
                          </td>
                          <td style={{ padding: '0.65rem 0.55rem' }}>
                            <StatusPill status={item.failure_classification || 'PENDING'} />
                          </td>
                          <td style={{ padding: '0.65rem 0.55rem', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => toggleExpanded(key)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                padding: '0.25rem 0.5rem',
                                background: '#151515',
                                border: '1px solid #303030',
                                borderRadius: '2px',
                                color: '#ccc',
                                fontSize: '0.65rem',
                                cursor: 'pointer',
                              }}
                            >
                              {open ? 'Hide' : 'Details'}
                              {open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                            </button>
                          </td>
                        </tr>
                        {open && (
                          <tr style={{ borderBottom: '1px solid #1b1b1b', background: '#111' }}>
                            <td colSpan={8} style={{ padding: '0.65rem 0.9rem', fontSize: '0.68rem', fontFamily: 'monospace', color: '#9ca3af' }}>
                              Floor: {item.floor || 'N/A'} · Worksheets: {(item.sheets || []).join(', ') || 'None'}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Runtime Metadata Footer Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '0.75rem',
          background: '#0a0a0a',
          border: '1px solid #222',
          borderRadius: '2px',
          padding: '1rem 1.15rem',
        }}
      >
        {[
          { label: 'EXECUTION STATUS', value: safeStatus.execution_status || 'IDLE' },
          { label: 'WORKFLOW STAGE', value: safeStatus.workflow_stage || safeStatus.stage || 'IDLE' },
          { label: 'SCHEDULER STATE', value: safeStatus.scheduler_status || 'UNKNOWN' },
          { label: 'CURRENT WORK DATE', value: safeStatus.current_work_date || '—' },
          { label: 'LAST FETCH COMPLETED', value: formatIst(safeStatus.last_fetch_completed_at) },
          { label: 'LAST COMBINE SHEETS', value: `${safeStatus.last_combine_status || 'N/A'} · ${formatIst(safeStatus.last_combine_completed_at)}` },
          { label: 'TEXT OUTPUT STATUS', value: `${safeStatus.last_text_output_verified ? 'VERIFIED' : (safeStatus.last_text_output_status || 'PENDING')} · ${formatIst(safeStatus.last_text_output_updated_at)}` },
          { label: 'NEXT DAILY PREPARATION', value: formatIst(dailyPrep.next_preparation_at || dailyPrep.scheduled_for) },
          { label: 'TELEMETRY UPDATED', value: formatIst(safeStatus.telemetry_generated_at) },
        ].map((meta) => (
          <div key={meta.label}>
            <div style={{ fontSize: '0.6rem', fontWeight: 800, letterSpacing: '0.09em', color: '#777' }}>
              {meta.label}
            </div>
            <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#e5e7eb', marginTop: '0.2rem' }}>
              {meta.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default React.memo(HostelAutomationStatusPanel);
