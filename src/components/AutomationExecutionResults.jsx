import React, { useMemo, useState, useEffect } from 'react';
import {
  Terminal,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  WifiOff,
  FileWarning,
  ChevronDown,
  ChevronUp,
  Search,
  Layers,
  Users,
  Activity,
  Info,
  Calendar,
  History,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';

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

const OFFLINE_CATEGORIES = new Set([
  'DEVICE_OFFLINE',
  'CONNECTION_FAILED',
  'CONNECTION_TIMEOUT',
]);

const MISMATCH_CATEGORIES = new Set([
  'ZERO_STUDENT_MATCH',
  'MAPPING_MISMATCH',
  'WORKSHEET_NOT_FOUND',
  'DEVICE_IDENTITY_MISMATCH',
]);

const PROCESSING_STATUSES = new Set([
  'PENDING',
  'FETCHING',
  'MATCHING',
  'UPDATING',
  'VERIFYING',
  'RETRY QUEUED',
  'RETRYING',
]);

const JS_DAY_TO_ABBR = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function isFiniteNumber(val) {
  return typeof val === 'number' && Number.isFinite(val);
}

function toCountOrNull(val) {
  if (isFiniteNumber(val)) return val;
  if (Array.isArray(val)) return val.length;
  return null;
}

function uniqueOrderedStrings(lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const name = String(item || '').trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
  }
  return out;
}

function sanitizeDiagnosticSnippet(text) {
  if (!text) return '';
  const str = String(text).trim();
  const cleaned = str
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[:;,\s]+$/, '')
    .trim();
  if (!cleaned) return str.slice(0, 140);
  return cleaned.length > 160 ? `${cleaned.slice(0, 157)}...` : cleaned;
}

function extractSlotFromTrigger(trigger) {
  if (!trigger) return null;
  const text = String(trigger).trim();
  const match = text.match(/(\d{2}:\d{2})/);
  return match ? match[1] : null;
}

function buildScopeDeviceMap(deviceScope) {
  const map = {};
  const list = Array.isArray(deviceScope?.devices) ? deviceScope.devices : [];
  for (const item of list) {
    if (item && item.name) {
      map[String(item.name).trim()] = item;
    }
  }
  return map;
}

function buildDeviceRowsForExecution(execData, scopeMap = {}, options = {}) {
  const safeExec = execData && typeof execData === 'object' ? execData : {};
  const summary = safeExec.execution_summary && typeof safeExec.execution_summary === 'object'
    ? safeExec.execution_summary
    : {};
  const deviceStatuses = safeExec.device_statuses && typeof safeExec.device_statuses === 'object'
    ? safeExec.device_statuses
    : {};
  const failureReasons = {
    ...(safeExec.failure_reasons && typeof safeExec.failure_reasons === 'object' ? safeExec.failure_reasons : {}),
    ...(summary.device_failure_reasons && typeof summary.device_failure_reasons === 'object' ? summary.device_failure_reasons : {}),
  };

  const updatedSet = new Set(uniqueOrderedStrings([safeExec.updated_devices, summary.updated_devices]));
  const upToDateSet = new Set(uniqueOrderedStrings([safeExec.already_up_to_date_devices, summary.already_up_to_date_devices]));
  const noLogSet = new Set(uniqueOrderedStrings([
    safeExec.no_log_devices,
    safeExec.latest_schedule_no_log_devices,
    summary.no_attendance_records_devices,
  ]));
  const partialSet = new Set(uniqueOrderedStrings([safeExec.partially_updated_devices, summary.partially_updated_devices]));
  const failedSet = new Set(uniqueOrderedStrings([safeExec.failed_devices, summary.failed_devices]));
  const retryQueuedSet = new Set(uniqueOrderedStrings([safeExec.retry_queued_devices, summary.retry_queued_devices]));
  const recoveredSet = new Set(uniqueOrderedStrings([safeExec.recovered_devices, summary.recovered_devices]));
  const latestSuccessSet = new Set(uniqueOrderedStrings([
    safeExec.latest_schedule_successful_devices,
    safeExec.successful_devices,
  ]));
  const latestPendingSet = new Set(uniqueOrderedStrings([
    safeExec.latest_schedule_pending_devices,
    safeExec.pending_devices,
    safeExec.unresolved_devices,
  ]));

  const explicitDeviceList = Array.isArray(options.explicitDeviceList) ? options.explicitDeviceList : null;

  const allDeviceNames = explicitDeviceList || uniqueOrderedStrings([
    safeExec.selected_devices,
    safeExec.run_scope_devices,
    safeExec.daily_known_devices,
    Object.keys(deviceStatuses),
    summary.updated_devices,
    summary.already_up_to_date_devices,
    summary.no_attendance_records_devices,
    summary.partially_updated_devices,
    summary.failed_devices,
    summary.retry_queued_devices,
    safeExec.latest_schedule_successful_devices,
    safeExec.latest_schedule_pending_devices,
    safeExec.successful_devices,
    safeExec.no_log_devices,
    safeExec.pending_devices,
    safeExec.unresolved_devices,
  ]);

  const fallbackAttemptTime = safeExec.last_fetch_completed_at || safeExec.completed_at || safeExec.started_at || null;
  const retriesExhausted = Boolean(options.retriesExhausted);
  const maxRetries = options.maxRetries;
  const currentRetries = options.currentRetries;

  return allDeviceNames.map((name, idx) => {
    const info = (deviceStatuses[name] && typeof deviceStatuses[name] === 'object') ? deviceStatuses[name] : null;
    const scopeInfo = scopeMap[name] || null;
    const reasonEntry = (failureReasons[name] && typeof failureReasons[name] === 'object')
      ? failureReasons[name]
      : (typeof failureReasons[name] === 'string' ? { reason: failureReasons[name] } : null);
    const diag = (info?.diagnostic_details && typeof info.diagnostic_details === 'object')
      ? info.diagnostic_details
      : (reasonEntry?.diagnostics && typeof reasonEntry.diagnostics === 'object' ? reasonEntry.diagnostics : {});

    let rawStatus = String(info?.status || reasonEntry?.status || '').trim().toUpperCase();
    let isLegacyInferred = false;

    if (!rawStatus) {
      isLegacyInferred = true;
      if (options.forceNeverFetched) {
        if (failedSet.has(name)) rawStatus = 'FAILED';
        else if (retryQueuedSet.has(name)) rawStatus = 'RETRY QUEUED';
        else rawStatus = 'NEVER FETCHED';
      } else {
        if (updatedSet.has(name)) rawStatus = 'UPDATED';
        else if (upToDateSet.has(name)) rawStatus = 'ALREADY UP TO DATE';
        else if (partialSet.has(name)) rawStatus = 'PARTIALLY UPDATED';
        else if (failedSet.has(name)) rawStatus = 'FAILED';
        else if (noLogSet.has(name)) rawStatus = 'NO ATTENDANCE RECORDS';
        else if (retryQueuedSet.has(name)) rawStatus = 'RETRY QUEUED';
        else if (latestPendingSet.has(name)) rawStatus = 'PENDING';
        else if (latestSuccessSet.has(name)) rawStatus = 'SUCCEEDED';
        else rawStatus = 'UNAVAILABLE';
      }
    }

    const failureCategory = String(info?.failure_category || reasonEntry?.failure_category || '').trim().toUpperCase();
    const failureReason = info?.failure_reason || reasonEntry?.reason || '';
    const reasonLower = String(failureReason).toLowerCase();

    const isOffline = OFFLINE_CATEGORIES.has(failureCategory)
      || reasonLower.includes('unreachable')
      || reasonLower.includes('offline')
      || reasonLower.includes('timed out');
    const isMismatch = MISMATCH_CATEGORIES.has(failureCategory)
      || reasonLower.includes('0 student records matched')
      || reasonLower.includes('mapping mismatch')
      || reasonLower.includes('worksheet');

    const ip = info?.ip || diag?.ip || scopeInfo?.ip || null;
    const port = info?.port ?? diag?.port ?? scopeInfo?.port ?? null;
    const mappedSheets = Array.isArray(info?.mapped_sheets)
      ? info.mapped_sheets
      : (Array.isArray(diag?.mapped_sheets)
        ? diag.mapped_sheets
        : (Array.isArray(scopeInfo?.sheets) ? scopeInfo.sheets : []));
    const missingSheets = Array.isArray(diag?.missing_sheets) ? diag.missing_sheets : [];

    const retrievedPunches = toCountOrNull(info?.retrieved_punches ?? diag?.retrieved_punches);
    const uniqueBiometricIds = toCountOrNull(info?.unique_biometric_ids ?? diag?.unique_biometric_ids);
    const matchedStudents = toCountOrNull(info?.matched_students ?? diag?.matched_students);
    const newlyUpdatedStudents = toCountOrNull(info?.newly_updated_students ?? diag?.newly_updated_students);
    const alreadyRecordedStudents = toCountOrNull(info?.already_recorded_students ?? diag?.already_recorded_students);
    const unmatchedIdsList = Array.isArray(info?.unmatched_biometric_ids)
      ? info.unmatched_biometric_ids
      : (Array.isArray(diag?.unmatched_biometric_ids) ? diag.unmatched_biometric_ids : null);
    const unmatchedCount = unmatchedIdsList !== null
      ? unmatchedIdsList.length
      : (isFiniteNumber(info?.unmatched_count) ? info.unmatched_count : (isFiniteNumber(diag?.unmatched_count) ? diag.unmatched_count : null));

    const retryAttempts = isFiniteNumber(info?.retry_attempts)
      ? info.retry_attempts
      : (isFiniteNumber(reasonEntry?.retry_attempts) ? reasonEntry.retry_attempts : null);
    const retryable = typeof info?.retryable === 'boolean' ? info.retryable : null;
    const wasRecovered = recoveredSet.has(name);
    const wasRetryQueued = retryQueuedSet.has(name) || rawStatus === 'RETRY QUEUED' || rawStatus === 'RETRYING';
    const lastAttemptAt = info?.last_attempt_at || info?.updated_at || (latestPendingSet.has(name) || latestSuccessSet.has(name) ? fallbackAttemptTime : null);

    const hasWarnings = Boolean(
      (rawStatus === 'UPDATED' || rawStatus === 'ALREADY UP TO DATE' || rawStatus === 'SUCCEEDED') &&
      (info?.has_warnings || (isFiniteNumber(unmatchedCount) && unmatchedCount > 0))
    );
    const warningMessage = info?.warning_message || '';

    let statusLabel = 'Unavailable';
    let statusTheme = 'neutral';
    let issueBucket = null;

    if (rawStatus === 'UPDATED') {
      statusLabel = hasWarnings ? 'Updated (Warnings)' : 'Updated';
      statusTheme = 'green';
    } else if (rawStatus === 'ALREADY UP TO DATE') {
      statusLabel = hasWarnings ? 'Verified (Warnings)' : 'Up to Date';
      statusTheme = 'green';
    } else if (rawStatus === 'SUCCEEDED') {
      statusLabel = hasWarnings ? 'Synced (Warnings)' : 'Synced';
      statusTheme = 'green';
    } else if (rawStatus === 'NO ATTENDANCE RECORDS') {
      statusLabel = 'No Records';
      statusTheme = 'neutral';
    } else if (rawStatus === 'PARTIALLY UPDATED') {
      statusLabel = 'Partially Updated';
      statusTheme = 'amber';
      issueBucket = 'partial';
    } else if (rawStatus === 'RETRYING') {
      statusLabel = 'Retrying';
      statusTheme = 'blue';
      issueBucket = isOffline ? 'offline' : (isMismatch ? 'mismatch' : 'other');
    } else if (rawStatus === 'RETRY QUEUED') {
      statusLabel = retriesExhausted ? 'Retries Exhausted' : 'Retry Queued';
      statusTheme = retriesExhausted ? 'red' : 'blue';
      issueBucket = isOffline ? 'offline' : (isMismatch ? 'mismatch' : 'other');
    } else if (rawStatus === 'NEVER FETCHED') {
      statusLabel = 'Never Fetched';
      statusTheme = 'red';
      issueBucket = 'other';
    } else if (PROCESSING_STATUSES.has(rawStatus)) {
      if (rawStatus === 'PENDING' && isLegacyInferred && latestPendingSet.has(name)) {
        statusLabel = retriesExhausted ? 'Unresolved (Exhausted)' : 'Unresolved';
        statusTheme = 'amber';
        issueBucket = 'other';
      } else {
        statusLabel = rawStatus.charAt(0) + rawStatus.slice(1).toLowerCase();
        statusTheme = 'blue';
      }
    } else if (rawStatus === 'FAILED') {
      if (isOffline) {
        statusLabel = 'Offline';
        issueBucket = 'offline';
      } else if (isMismatch) {
        statusLabel = 'Mapping Mismatch';
        issueBucket = 'mismatch';
      } else {
        statusLabel = 'Failed';
        issueBucket = 'other';
      }
      statusTheme = 'red';
    }

    let humanSummary = '';
    if (issueBucket === 'offline') {
      humanSummary = 'Biometric device unreachable.';
    } else if (issueBucket === 'mismatch') {
      if (failureCategory === 'WORKSHEET_NOT_FOUND') {
        humanSummary = 'Mapped Excel worksheet was not found in the workbook.';
      } else if (failureCategory === 'DEVICE_IDENTITY_MISMATCH') {
        humanSummary = 'Device serial identity does not match the registered configuration.';
      } else {
        humanSummary = 'Attendance retrieved successfully, but no matching student records found.';
      }
    } else if (issueBucket === 'partial') {
      const parts = [];
      if (isFiniteNumber(newlyUpdatedStudents) && newlyUpdatedStudents > 0) {
        parts.push(`${newlyUpdatedStudents} student${newlyUpdatedStudents === 1 ? '' : 's'} updated`);
      }
      if (isFiniteNumber(matchedStudents)) {
        const verifiedCount = isFiniteNumber(alreadyRecordedStudents) && isFiniteNumber(newlyUpdatedStudents) && newlyUpdatedStudents > 0
          ? alreadyRecordedStudents
          : matchedStudents;
        if (verifiedCount > 0 || parts.length === 0) {
          parts.push(`${verifiedCount} student${verifiedCount === 1 ? '' : 's'} verified`);
        }
      }
      if (isFiniteNumber(unmatchedCount)) {
        parts.push(`${unmatchedCount} biometric ID${unmatchedCount === 1 ? '' : 's'} unmatched`);
      }
      humanSummary = parts.length > 0
        ? `${parts.join('. ')}.`
        : 'Partial synchronization completed with unresolved biometric records.';
    } else if (issueBucket === 'other') {
      if (failureReason) {
        humanSummary = sanitizeDiagnosticSnippet(failureReason);
      } else if (options.forceNeverFetched) {
        humanSummary = 'No successful attendance fetch recorded today.';
      } else if (latestPendingSet.has(name) && isLegacyInferred) {
        humanSummary = 'Synchronization did not complete in this execution.';
      } else {
        humanSummary = 'Synchronization requires attention.';
      }
    }

    let warningSummary = '';
    if (hasWarnings) {
      const wParts = [];
      if (isFiniteNumber(newlyUpdatedStudents) && newlyUpdatedStudents > 0) {
        wParts.push(`${newlyUpdatedStudents} student${newlyUpdatedStudents === 1 ? '' : 's'} updated`);
      }
      if (isFiniteNumber(matchedStudents) && matchedStudents > 0) {
        const verifiedVal = (isFiniteNumber(newlyUpdatedStudents) && newlyUpdatedStudents > 0 && isFiniteNumber(alreadyRecordedStudents))
          ? alreadyRecordedStudents
          : matchedStudents;
        if (verifiedVal > 0 || wParts.length === 0) {
          wParts.push(`${verifiedVal} student${verifiedVal === 1 ? '' : 's'} verified`);
        }
      }
      if (isFiniteNumber(unmatchedCount) && unmatchedCount > 0) {
        wParts.push(`${unmatchedCount} unmatched biometric ID${unmatchedCount === 1 ? '' : 's'}`);
      }
      warningSummary = wParts.length > 0
        ? `${wParts.join('. ')}.`
        : (warningMessage || 'Successfully processed with unmatched-ID warnings.');
    }

    let retryLabel = '—';
    if (wasRecovered) {
      retryLabel = `Recovered${isFiniteNumber(retryAttempts) && retryAttempts > 0 ? ` (${retryAttempts})` : ''}`;
    } else if (isFiniteNumber(retryAttempts) && retryAttempts > 0) {
      retryLabel = `${retryAttempts} ${retryAttempts === 1 ? 'retry' : 'retries'}`;
    } else if (hasWarnings && !wasRetryQueued && retryable === false) {
      retryLabel = 'Not required';
    } else if (retriesExhausted && (wasRetryQueued || latestPendingSet.has(name) || options.forceNeverFetched)) {
      retryLabel = isFiniteNumber(currentRetries) && isFiniteNumber(maxRetries)
        ? `Exhausted (${currentRetries}/${maxRetries})`
        : 'Retries Exhausted';
    } else if (wasRetryQueued) {
      retryLabel = 'Queued';
    } else if (retryable === false) {
      retryLabel = 'Not retryable';
    }

    return {
      index: idx + 1,
      name,
      deviceId: info?.device_id || scopeInfo?.device_id || null,
      ip,
      port,
      serialExpected: diag?.serial_expected || diag?.expected_serial || info?.serial || null,
      serialDetected: diag?.serial_detected || diag?.detected_serial || null,
      mappedSheets,
      missingSheets,
      rawStatus,
      statusLabel,
      statusTheme,
      issueBucket,
      hasWarnings,
      warningMessage,
      warningSummary,
      humanSummary,
      failureCategory,
      failureReason,
      diagnosticLog: diag?.diagnostic_log || null,
      sampleSheetEmpCodes: diag?.sample_sheet_emp_codes || null,
      retrievedPunches,
      uniqueBiometricIds,
      matchedStudents,
      newlyUpdatedStudents,
      alreadyRecordedStudents,
      unmatchedIdsList,
      unmatchedCount,
      retryAttempts,
      retryable,
      retryLabel,
      wasRecovered,
      wasRetryQueued,
      lastAttemptAt,
      updatedAt: info?.updated_at || null,
      hasTechnicalDetails: Boolean(
        info ||
        reasonEntry ||
        ip ||
        mappedSheets.length > 0 ||
        failureReason ||
        diag?.diagnostic_log
      ),
      isOffline,
      isLegacyInferred,
    };
  });
}

function buildExecutionMetrics(execData, rows, maxRetries) {
  const safeExec = execData && typeof execData === 'object' ? execData : {};
  const summary = safeExec.execution_summary && typeof safeExec.execution_summary === 'object'
    ? safeExec.execution_summary
    : {};
  const hasRichDeviceData = Object.keys(safeExec.device_statuses || {}).length > 0
    || (isFiniteNumber(summary.total_devices_selected) && summary.total_devices_selected > 0);

  const totalProcessed = hasRichDeviceData
    ? (summary.total_devices_selected || rows.length)
    : (rows.length > 0 ? rows.length : null);

  const updatedDevicesCount = hasRichDeviceData
    ? (summary.devices_updated_and_verified ?? rows.filter((d) => d.rawStatus === 'UPDATED').length)
    : null;
  const alreadyUpToDateCount = hasRichDeviceData
    ? (summary.devices_already_up_to_date ?? rows.filter((d) => d.rawStatus === 'ALREADY UP TO DATE').length)
    : null;
  const legacySuccessCount = !hasRichDeviceData
    ? (Array.isArray(safeExec.latest_schedule_successful_devices) && safeExec.latest_schedule_successful_devices.length > 0
      ? safeExec.latest_schedule_successful_devices.length
      : (isFiniteNumber(safeExec.successful_count) ? safeExec.successful_count : (Array.isArray(safeExec.successful_devices) ? safeExec.successful_devices.length : null)))
    : null;

  const partialCount = hasRichDeviceData
    ? (summary.devices_partially_updated ?? rows.filter((d) => d.rawStatus === 'PARTIALLY UPDATED').length)
    : (Array.isArray(safeExec.partially_updated_devices) && safeExec.partially_updated_devices.length > 0
      ? safeExec.partially_updated_devices.length
      : null);

  const offlineCount = hasRichDeviceData ? rows.filter((d) => d.isOffline).length : null;
  const failedCount = hasRichDeviceData
    ? (summary.devices_failed ?? rows.filter((d) => d.rawStatus === 'FAILED').length)
    : (Array.isArray(safeExec.failed_devices) && safeExec.failed_devices.length > 0
      ? safeExec.failed_devices.length
      : null);

  const noLogCount = hasRichDeviceData
    ? (summary.devices_no_attendance_records ?? safeExec.no_log_count ?? 0)
    : (safeExec.no_log_count ?? (Array.isArray(safeExec.no_log_devices) ? safeExec.no_log_devices.length : null));

  const retryQueueCount = hasRichDeviceData
    ? (summary.devices_added_to_retry_queue ?? rows.filter((d) => d.wasRetryQueued).length)
    : (safeExec.latest_schedule_pending_count ?? safeExec.pending_count ?? null);

  const recoveredCount = hasRichDeviceData
    ? (summary.devices_recovered_through_retries ?? (Array.isArray(safeExec.recovered_devices) ? safeExec.recovered_devices.length : 0))
    : null;

  const uniqueStudentsUpdated = hasRichDeviceData
    ? (summary.total_unique_students_updated ?? safeExec.total_unique_students_updated ?? null)
    : null;

  let totalVerifiedStudents = null;
  let totalMatchedStudents = null;
  if (hasRichDeviceData) {
    let verifiedSum = 0;
    let matchedSum = 0;
    let sawVerified = false;
    let sawMatched = false;
    for (const row of rows) {
      if (isFiniteNumber(row.alreadyRecordedStudents)) {
        verifiedSum += row.alreadyRecordedStudents;
        sawVerified = true;
      }
      if (isFiniteNumber(row.matchedStudents)) {
        matchedSum += row.matchedStudents;
        sawMatched = true;
      }
    }
    if (sawVerified) totalVerifiedStudents = verifiedSum;
    if (sawMatched) totalMatchedStudents = matchedSum;
  }

  const currentRetries = isFiniteNumber(safeExec.retry_count) ? safeExec.retry_count : null;
  const retriesExhausted = Boolean(
    isFiniteNumber(currentRetries) &&
    isFiniteNumber(maxRetries) &&
    maxRetries > 0 &&
    currentRetries >= maxRetries &&
    !safeExec.next_check_at &&
    String(safeExec.state || '').toUpperCase() !== 'RUNNING' &&
    String(safeExec.state || '').toUpperCase() !== 'RECOVERY_WAIT'
  );

  const warningDevicesCount = hasRichDeviceData
    ? (summary.devices_with_warnings ?? rows.filter((d) => d.hasWarnings).length)
    : 0;

  return {
    hasRichDeviceData,
    totalProcessed,
    updatedDevicesCount,
    alreadyUpToDateCount,
    warningDevicesCount,
    legacySuccessCount,
    partialCount,
    offlineCount,
    failedCount,
    noLogCount,
    retryQueueCount,
    recoveredCount,
    uniqueStudentsUpdated,
    totalVerifiedStudents,
    totalMatchedStudents,
    currentRetries,
    retriesExhausted,
  };
}

function getExecutionStateTheme(stateStr) {
  const s = String(stateStr || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'COMPLETED_EARLIER') return 'green';
  if (s === 'COMPLETED_WITH_PENDING' || s === 'PARTIAL' || s === 'DEFERRED' || s === 'STOPPED' || s === 'INTERRUPTED') return 'amber';
  if (s === 'RUNNING' || s === 'RECOVERY_WAIT' || s === 'CATCHUP_QUEUED') return 'blue';
  if (s === 'FAILED') return 'red';
  return 'neutral';
}

function buildExecutionsList(statusData, savedConfig) {
  const safeStatus = statusData && typeof statusData === 'object' ? statusData : {};
  const explicitHistory = Array.isArray(safeStatus.execution_history)
    ? safeStatus.execution_history
    : (Array.isArray(safeStatus.executions) ? safeStatus.executions : null);

  if (explicitHistory && explicitHistory.length > 0) {
    return explicitHistory.map((item, idx) => {
      const slot = item.scheduled_time || item.schedule_slot || extractSlotFromTrigger(item.trigger) || `Run ${idx + 1}`;
      const state = String(item.state || item.status || 'UNKNOWN').toUpperCase();
      const hasDetails = Boolean(
        item.device_statuses && Object.keys(item.device_statuses).length > 0
      ) || Boolean(
        item.execution_summary && Object.keys(item.execution_summary).length > 0
      ) || Array.isArray(item.successful_devices) || Array.isArray(item.pending_devices);

      return {
        id: item.id || `hist-${idx}-${slot}`,
        slotLabel: slot,
        trigger: item.trigger || (item.scheduled_time ? `scheduled:${item.scheduled_time}` : 'manual'),
        startedAt: item.started_at || null,
        completedAt: item.completed_at || null,
        state,
        statusLabel: item.status_label || state.replace(/_/g, ' '),
        statusTheme: getExecutionStateTheme(state),
        kind: item.kind || 'historical',
        hasDeviceDetails: hasDetails,
        rawData: item,
      };
    });
  }

  // Derive today's execution entries strictly from existing status + saved schedule config
  const configuredSlots = Array.isArray(savedConfig?.run_times) ? savedConfig.run_times : [];
  const ranSlots = Array.isArray(safeStatus.scheduled_runs_today) ? safeStatus.scheduled_runs_today : [];
  const deferredSlots = Array.isArray(safeStatus.deferred_runs_today) ? safeStatus.deferred_runs_today : [];
  const catchupSlots = Array.isArray(safeStatus.catchup_for_times) ? safeStatus.catchup_for_times : [];

  const latestSlot = safeStatus.latest_schedule_slot || null;
  const currentSlot = safeStatus.current_schedule_slot || null;
  const triggerSlot = extractSlotFromTrigger(safeStatus.trigger);
  const activeOrLatestSlot = (currentSlot && !String(currentSlot).startsWith('CATCHUP:'))
    ? currentSlot
    : (latestSlot || triggerSlot);

  const ranSet = new Set(ranSlots);
  const deferredSet = new Set(deferredSlots);
  const catchupSet = new Set(catchupSlots);

  const allTimeSlots = uniqueOrderedStrings([
    configuredSlots,
    ranSlots,
    deferredSlots,
    catchupSlots,
    activeOrLatestSlot ? [activeOrLatestSlot] : [],
  ]).sort();

  const entries = [];
  const hasLatestRunData = Boolean(
    safeStatus.started_at ||
    safeStatus.completed_at ||
    safeStatus.latest_schedule_completed_at ||
    Object.keys(safeStatus.device_statuses || {}).length > 0 ||
    (Array.isArray(safeStatus.successful_devices) && safeStatus.successful_devices.length > 0) ||
    (Array.isArray(safeStatus.pending_devices) && safeStatus.pending_devices.length > 0)
  );

  let attachedLatest = false;

  for (const slot of allTimeSlots) {
    const isLatestSlot = Boolean(activeOrLatestSlot && slot === activeOrLatestSlot && hasLatestRunData);

    if (isLatestSlot) {
      attachedLatest = true;
      const st = String(safeStatus.state || 'IDLE').toUpperCase();
      entries.push({
        id: `slot-${slot}`,
        slotLabel: slot,
        trigger: safeStatus.latest_capture_trigger || safeStatus.trigger || `scheduled:${slot}`,
        startedAt: safeStatus.started_at || null,
        completedAt: safeStatus.completed_at || safeStatus.latest_schedule_completed_at || null,
        state: st,
        statusLabel: st.replace(/_/g, ' '),
        statusTheme: getExecutionStateTheme(st),
        kind: 'latest',
        hasDeviceDetails: true,
        rawData: safeStatus,
      });
    } else if (ranSet.has(slot)) {
      entries.push({
        id: `slot-${slot}`,
        slotLabel: slot,
        trigger: `scheduled:${slot}`,
        startedAt: null,
        completedAt: null,
        state: 'COMPLETED_EARLIER',
        statusLabel: 'Completed Earlier Today',
        statusTheme: 'green',
        kind: 'historical_summary_unavailable',
        hasDeviceDetails: false,
        rawData: null,
      });
    } else if (catchupSet.has(slot)) {
      entries.push({
        id: `slot-${slot}`,
        slotLabel: slot,
        trigger: `scheduled-catchup:${slot}`,
        startedAt: null,
        completedAt: null,
        state: 'CATCHUP_QUEUED',
        statusLabel: 'Catch-Up Queued',
        statusTheme: 'blue',
        dueAt: safeStatus.catchup_due_at || null,
        kind: 'catchup_queued',
        hasDeviceDetails: false,
        rawData: null,
      });
    } else if (deferredSet.has(slot)) {
      entries.push({
        id: `slot-${slot}`,
        slotLabel: slot,
        trigger: `scheduled-deferred:${slot}`,
        startedAt: null,
        completedAt: null,
        state: 'DEFERRED',
        statusLabel: 'Deferred',
        statusTheme: 'amber',
        kind: 'deferred',
        hasDeviceDetails: false,
        rawData: null,
      });
    } else {
      entries.push({
        id: `slot-${slot}`,
        slotLabel: slot,
        trigger: `scheduled:${slot}`,
        startedAt: null,
        completedAt: null,
        state: 'SCHEDULED',
        statusLabel: 'Scheduled (Not Started)',
        statusTheme: 'neutral',
        kind: 'upcoming',
        hasDeviceDetails: false,
        rawData: null,
      });
    }
  }

  // Include manual / catch-up latest execution if it wasn't matched to a time slot
  if (!attachedLatest && hasLatestRunData) {
    const st = String(safeStatus.state || 'IDLE').toUpperCase();
    const trig = safeStatus.trigger || safeStatus.latest_capture_trigger || 'manual';
    entries.push({
      id: `latest-${trig}`,
      slotLabel: currentSlot || latestSlot || 'Manual',
      trigger: trig,
      startedAt: safeStatus.started_at || null,
      completedAt: safeStatus.completed_at || safeStatus.latest_schedule_completed_at || null,
      state: st,
      statusLabel: st.replace(/_/g, ' '),
      statusTheme: getExecutionStateTheme(st),
      kind: 'latest',
      hasDeviceDetails: true,
      rawData: safeStatus,
    });
  }

  return entries;
}

function AutomationExecutionResults({
  statusData,
  savedConfig,
  deviceScope,
  maxRetries,
  hasPersistenceIssue,
  getHealthLabel,
}) {
  const [activeView, setActiveView] = useState('daily'); // 'daily' | 'history' | 'never_fetched'
  const [selectedExecutionId, setSelectedExecutionId] = useState(null);
  const [tableFilter, setTableFilter] = useState('all'); // 'all' | 'attention' | 'success' | 'offline' | 'partial' | 'failed' | 'retry'
  const [deviceQuery, setDeviceQuery] = useState('');
  const [neverFetchedQuery, setNeverFetchedQuery] = useState('');
  const [expandedDevices, setExpandedDevices] = useState({});
  const [collapsedIssueSections, setCollapsedIssueSections] = useState({});

  const safeStatus = statusData && typeof statusData === 'object' ? statusData : {};
  const scopeMap = useMemo(() => buildScopeDeviceMap(deviceScope), [deviceScope]);
  const currentRetries = safeStatus.retry_count ?? 0;

  // Authoritative Daily Coverage values (never calculated from latest execution alone)
  const dailyMetrics = useMemo(() => {
    const hasDailyKnownArray = Array.isArray(safeStatus.daily_known_devices);
    const hasDailyCoveredArray = Array.isArray(safeStatus.daily_covered_devices);
    const hasDailyUncoveredArray = Array.isArray(safeStatus.daily_uncovered_devices);

    const dailyKnown = isFiniteNumber(safeStatus.daily_known_count)
      ? safeStatus.daily_known_count
      : (hasDailyKnownArray ? safeStatus.daily_known_devices.length : (isFiniteNumber(safeStatus.initial_total_devices) && safeStatus.initial_total_devices > 0 ? safeStatus.initial_total_devices : null));

    const dailyCovered = isFiniteNumber(safeStatus.daily_covered_count)
      ? safeStatus.daily_covered_count
      : (hasDailyCoveredArray ? safeStatus.daily_covered_devices.length : null);

    let uncoveredList = null;
    if (hasDailyUncoveredArray) {
      uncoveredList = safeStatus.daily_uncovered_devices;
    } else if (hasDailyKnownArray && hasDailyCoveredArray) {
      const coveredSet = new Set(safeStatus.daily_covered_devices);
      uncoveredList = safeStatus.daily_known_devices.filter((d) => !coveredSet.has(d));
    }

    const dailyUncovered = isFiniteNumber(safeStatus.daily_uncovered_count)
      ? safeStatus.daily_uncovered_count
      : (uncoveredList !== null ? uncoveredList.length : null);

    const coveragePct = (isFiniteNumber(dailyKnown) && dailyKnown > 0 && isFiniteNumber(dailyCovered))
      ? Math.round((dailyCovered / dailyKnown) * 1000) / 10
      : null;

    const configuredRunTimes = Array.isArray(savedConfig?.run_times) ? [...savedConfig.run_times].sort() : [];
    const scheduledRunsToday = Array.isArray(safeStatus.scheduled_runs_today) ? safeStatus.scheduled_runs_today : [];
    const ranSet = new Set(scheduledRunsToday);
    const currentSlot = safeStatus.current_schedule_slot || null;
    const isRunningNow = String(safeStatus.state || '').toUpperCase() === 'RUNNING';
    const completedScheduledCount = scheduledRunsToday.filter((s) => !(isRunningNow && s === currentSlot)).length;

    // Determine Next Scheduled Execution strictly from savedConfig + scheduled_runs_today
    let nextScheduledLabel = '—';
    let nextScheduledSub = 'SCHEDULE NOT CONFIGURED';
    if (safeStatus.catchup_due_at) {
      nextScheduledLabel = safeStatus.catchup_due_at;
      nextScheduledSub = 'MISSED-RUN CATCH-UP QUEUED';
    } else if (savedConfig && savedConfig.automation_enabled === false) {
      nextScheduledLabel = 'Disabled';
      nextScheduledSub = 'AUTOMATIC SCHEDULING PAUSED';
    } else if (configuredRunTimes.length > 0) {
      const todayAbbr = JS_DAY_TO_ABBR[new Date().getDay()];
      const runDays = Array.isArray(savedConfig?.run_days) ? savedConfig.run_days : [];
      const isRunDayToday = runDays.length === 0 || runDays.includes(todayAbbr);
      if (isRunDayToday) {
        const now = new Date();
        const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const upcomingToday = configuredRunTimes.find((t) => !ranSet.has(t) && t >= nowHHMM)
          || configuredRunTimes.find((t) => !ranSet.has(t));
        if (upcomingToday) {
          nextScheduledLabel = `${upcomingToday} HRS`;
          nextScheduledSub = 'NEXT SLOT TODAY';
        } else {
          nextScheduledLabel = 'All Done Today';
          nextScheduledSub = `RESUMES AT ${configuredRunTimes[0]} HRS`;
        }
      } else {
        nextScheduledLabel = 'Off Day';
        nextScheduledSub = `NEXT ACTIVE DAY AT ${configuredRunTimes[0]} HRS`;
      }
    }

    const retriesExhausted = Boolean(
      isFiniteNumber(currentRetries) &&
      isFiniteNumber(maxRetries) &&
      maxRetries > 0 &&
      currentRetries >= maxRetries &&
      !safeStatus.next_check_at &&
      String(safeStatus.state || '').toUpperCase() !== 'RUNNING' &&
      String(safeStatus.state || '').toUpperCase() !== 'RECOVERY_WAIT'
    );

    return {
      dailyKnown,
      dailyCovered,
      dailyUncovered,
      uncoveredList,
      coveragePct,
      configuredRunTimes,
      scheduledRunsToday,
      completedScheduledCount,
      nextScheduledLabel,
      nextScheduledSub,
      retriesExhausted,
    };
  }, [safeStatus, savedConfig, currentRetries, maxRetries]);

  // Individual Execution Records (for Execution History tab)
  const executions = useMemo(() => buildExecutionsList(safeStatus, savedConfig), [safeStatus, savedConfig]);

  useEffect(() => {
    if (executions.length === 0) {
      setSelectedExecutionId(null);
      return;
    }
    const existing = executions.find((e) => e.id === selectedExecutionId);
    if (!existing) {
      // Prefer the latest execution with device details, else the first entry
      const preferred = [...executions].reverse().find((e) => e.hasDeviceDetails) || executions[0];
      setSelectedExecutionId(preferred.id);
    }
  }, [executions, selectedExecutionId]);

  const selectedExecution = useMemo(
    () => executions.find((e) => e.id === selectedExecutionId) || executions[0] || null,
    [executions, selectedExecutionId]
  );

  const latestDetailedExecution = useMemo(
    () => [...executions].reverse().find((e) => e.hasDeviceDetails) || null,
    [executions]
  );

  // Build rows & metrics for the currently selected execution in Execution History
  const selectedExecRows = useMemo(() => {
    if (!selectedExecution || !selectedExecution.hasDeviceDetails || !selectedExecution.rawData) {
      return [];
    }
    const execMaxRetries = selectedExecution.rawData.max_retry_attempts ?? maxRetries;
    const execRetries = selectedExecution.rawData.retry_count ?? 0;
    const execExhausted = Boolean(
      isFiniteNumber(execRetries) &&
      isFiniteNumber(execMaxRetries) &&
      execMaxRetries > 0 &&
      execRetries >= execMaxRetries &&
      !selectedExecution.rawData.next_check_at &&
      String(selectedExecution.rawData.state || '').toUpperCase() !== 'RUNNING'
    );
    return buildDeviceRowsForExecution(selectedExecution.rawData, scopeMap, {
      retriesExhausted: execExhausted,
      maxRetries: execMaxRetries,
      currentRetries: execRetries,
    });
  }, [selectedExecution, scopeMap, maxRetries]);

  const selectedExecMetrics = useMemo(() => {
    if (!selectedExecution || !selectedExecution.hasDeviceDetails || !selectedExecution.rawData) {
      return null;
    }
    return buildExecutionMetrics(selectedExecution.rawData, selectedExecRows, selectedExecution.rawData.max_retry_attempts ?? maxRetries);
  }, [selectedExecution, selectedExecRows, maxRetries]);

  // Latest execution snapshot metrics for Daily Overview
  const latestSnapshotMetrics = useMemo(() => {
    if (!latestDetailedExecution || !latestDetailedExecution.rawData) return null;
    const rows = buildDeviceRowsForExecution(latestDetailedExecution.rawData, scopeMap, {
      retriesExhausted: dailyMetrics.retriesExhausted,
      maxRetries,
      currentRetries,
    });
    return {
      execution: latestDetailedExecution,
      metrics: buildExecutionMetrics(latestDetailedExecution.rawData, rows, maxRetries),
    };
  }, [latestDetailedExecution, scopeMap, dailyMetrics.retriesExhausted, maxRetries, currentRetries]);

  // Authoritative Never Fetched Today rows (strictly from daily_uncovered_devices)
  const neverFetchedRows = useMemo(() => {
    if (!Array.isArray(dailyMetrics.uncoveredList)) return [];
    return buildDeviceRowsForExecution(safeStatus, scopeMap, {
      explicitDeviceList: dailyMetrics.uncoveredList,
      forceNeverFetched: true,
      retriesExhausted: dailyMetrics.retriesExhausted,
      maxRetries,
      currentRetries,
    });
  }, [dailyMetrics.uncoveredList, dailyMetrics.retriesExhausted, safeStatus, scopeMap, maxRetries, currentRetries]);

  const filteredNeverFetchedRows = useMemo(() => {
    const q = neverFetchedQuery.trim().toLowerCase();
    if (!q) return neverFetchedRows;
    return neverFetchedRows.filter((row) => (
      `${row.name} ${row.ip || ''} ${row.mappedSheets.join(' ')} ${row.humanSummary} ${row.statusLabel}`
        .toLowerCase()
        .includes(q)
    ));
  }, [neverFetchedRows, neverFetchedQuery]);

  // Issues Requiring Attention for the selected execution in Execution History
  const selectedIssueGroups = useMemo(() => {
    const offline = [];
    const mismatch = [];
    const partial = [];
    const other = [];
    for (const row of selectedExecRows) {
      if (row.issueBucket === 'offline') offline.push(row);
      else if (row.issueBucket === 'mismatch') mismatch.push(row);
      else if (row.issueBucket === 'partial') partial.push(row);
      else if (row.issueBucket === 'other') other.push(row);
    }
    return {
      offline,
      mismatch,
      partial,
      other,
      totalIssues: offline.length + mismatch.length + partial.length + other.length,
    };
  }, [selectedExecRows]);

  const warningRows = useMemo(
    () => selectedExecRows.filter((row) => row.hasWarnings && !row.issueBucket),
    [selectedExecRows]
  );

  const filterCounts = useMemo(() => ({
    all: selectedExecRows.length,
    attention: selectedIssueGroups.totalIssues,
    success: selectedExecRows.filter((d) => d.statusTheme === 'green').length,
    warnings: warningRows.length,
    offline: selectedIssueGroups.offline.length,
    partial: selectedIssueGroups.partial.length,
    failed: selectedExecRows.filter((d) => d.statusTheme === 'red').length,
    retry: selectedExecRows.filter((d) => d.wasRetryQueued || (isFiniteNumber(d.retryAttempts) && d.retryAttempts > 0) || d.wasRecovered).length,
  }), [selectedExecRows, selectedIssueGroups, warningRows.length]);

  const filteredExecRows = useMemo(() => {
    const q = deviceQuery.trim().toLowerCase();
    return selectedExecRows.filter((row) => {
      if (tableFilter === 'attention' && !row.issueBucket) return false;
      if (tableFilter === 'success' && row.statusTheme !== 'green') return false;
      if (tableFilter === 'warnings' && !row.hasWarnings) return false;
      if (tableFilter === 'offline' && row.issueBucket !== 'offline') return false;
      if (tableFilter === 'partial' && row.issueBucket !== 'partial') return false;
      if (tableFilter === 'failed' && row.statusTheme !== 'red') return false;
      if (tableFilter === 'retry' && !row.wasRetryQueued && !(isFiniteNumber(row.retryAttempts) && row.retryAttempts > 0) && !row.wasRecovered) return false;
      if (q) {
        const hay = `${row.name} ${row.ip || ''} ${row.mappedSheets.join(' ')} ${row.statusLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedExecRows, tableFilter, deviceQuery]);

  const toggleDetails = (key) => {
    setExpandedDevices((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleIssueSection = (key) => {
    setCollapsedIssueSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const openExecutionWithFilter = (execId, filterName = 'all') => {
    if (execId) setSelectedExecutionId(execId);
    setTableFilter(filterName);
    setActiveView('history');
  };

  const hasHistoricalSummaryLimitation = useMemo(
    () => executions.some((e) => e.kind === 'historical_summary_unavailable'),
    [executions]
  );

  const latestScheduleSlot = safeStatus.latest_schedule_slot || safeStatus.current_schedule_slot || null;

  const renderStatusBadge = (row) => {
    const theme = STATUS_BADGE_THEMES[row.statusTheme] || STATUS_BADGE_THEMES.neutral;
    return (
      <span
        title={`Backend status: ${row.rawStatus}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.22rem 0.55rem',
          borderRadius: '2px',
          backgroundColor: theme.bg,
          border: `1px solid ${theme.border}`,
          color: theme.color,
          fontSize: '0.67rem',
          fontWeight: '800',
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: theme.dot, flexShrink: 0 }} />
        {row.statusLabel}
      </span>
    );
  };

  const renderStudentSummaryCell = (row) => {
    if (row.isOffline && !row.retrievedPunches && !row.newlyUpdatedStudents && !row.alreadyRecordedStudents) {
      return <span style={{ color: '#666', fontFamily: 'monospace' }}>—</span>;
    }

    const updated = row.newlyUpdatedStudents;
    const already = row.alreadyRecordedStudents;
    const matched = row.matchedStudents;

    if (updated === null && already === null && matched === null) {
      return <span style={{ color: '#666', fontFamily: 'monospace' }}>—</span>;
    }

    const parts = [];
    if (isFiniteNumber(updated) && updated > 0) {
      parts.push(
        <span key="upd" style={{ color: '#4ade80', fontWeight: '800' }}>
          {updated} updated
        </span>
      );
    }

    const verifiedVal = isFiniteNumber(already) && already > 0
      ? already
      : (isFiniteNumber(matched) && (!isFiniteNumber(updated) || updated === 0) ? matched : null);

    if (verifiedVal !== null && verifiedVal > 0) {
      parts.push(
        <span key="ver" style={{ color: isFiniteNumber(updated) && updated > 0 ? '#9ca3af' : '#d4d4d4', fontWeight: '700' }}>
          {verifiedVal} verified
        </span>
      );
    }

    if (parts.length === 0) {
      if (isFiniteNumber(matched) && matched === 0 && (isFiniteNumber(row.retrievedPunches) || row.rawStatus !== 'FAILED')) {
        return <span style={{ color: '#f87171', fontFamily: 'monospace', fontWeight: '700' }}>0 matched</span>;
      }
      return <span style={{ color: '#666', fontFamily: 'monospace' }}>—</span>;
    }

    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', fontFamily: 'monospace', fontSize: '0.73rem' }}>
        {parts.reduce((acc, el, i) => (i === 0 ? [el] : [...acc, <span key={`sep-${i}`} style={{ color: '#555' }}>·</span>, el]), [])}
      </div>
    );
  };

  const renderUnmatchedCell = (row) => {
    if (row.unmatchedCount === null || (row.isOffline && !row.retrievedPunches && row.unmatchedCount === 0)) {
      return <span style={{ color: '#666', fontFamily: 'monospace' }}>—</span>;
    }
    if (row.unmatchedCount > 0) {
      return (
        <span style={{
          display: 'inline-block',
          padding: '0.15rem 0.45rem',
          borderRadius: '2px',
          background: 'rgba(251, 191, 36, 0.12)',
          border: '1px solid rgba(251, 191, 36, 0.35)',
          color: '#fbbf24',
          fontFamily: 'monospace',
          fontSize: '0.72rem',
          fontWeight: '800',
        }}>
          {row.unmatchedCount}
        </span>
      );
    }
    return <span style={{ color: '#6b7280', fontFamily: 'monospace', fontSize: '0.75rem' }}>0</span>;
  };

  const renderExpandedDetailsRow = (row, colSpanCount) => (
    <tr style={{ borderBottom: '1px solid #262626', background: '#111' }}>
      <td colSpan={colSpanCount} style={{ padding: '0 0.75rem 1rem 0.75rem' }}>
        <div style={{
          background: '#090909',
          border: '1px solid #262626',
          borderRadius: '2px',
          padding: '1rem 1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: '0.75rem 1rem',
            fontSize: '0.72rem',
          }}>
            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                Device IP &amp; Port
              </span>
              <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                {row.ip ? `${row.ip}${row.port ? `:${row.port}` : ''}` : '—'}
              </span>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                Backend Status / Category
              </span>
              <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                {row.rawStatus}{row.failureCategory ? ` (${row.failureCategory})` : ''}
              </span>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                Retrieved Punches
              </span>
              <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                {isFiniteNumber(row.retrievedPunches) ? row.retrievedPunches : '—'}
              </span>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                Unique Biometric IDs
              </span>
              <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                {isFiniteNumber(row.uniqueBiometricIds) ? row.uniqueBiometricIds : '—'}
              </span>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                Matched / Updated / Verified
              </span>
              <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                {isFiniteNumber(row.matchedStudents) ? row.matchedStudents : '—'} / {isFiniteNumber(row.newlyUpdatedStudents) ? row.newlyUpdatedStudents : '—'} / {isFiniteNumber(row.alreadyRecordedStudents) ? row.alreadyRecordedStudents : '—'}
              </span>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                Retry Info &amp; Last Attempt
              </span>
              <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                {row.retryLabel}{row.lastAttemptAt ? ` · ${row.lastAttemptAt}` : ''}
              </span>
            </div>

            {(row.serialExpected || row.serialDetected) && (
              <div>
                <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                  Serial Identity
                </span>
                <span style={{ fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                  Expected: {row.serialExpected || 'Unpinned'} · Detected: {row.serialDetected || 'N/A'}
                </span>
              </div>
            )}

            {row.deviceId && (
              <div>
                <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase' }}>
                  Device ID
                </span>
                <span style={{ fontFamily: 'monospace', color: '#a3a3a3' }}>
                  {row.deviceId}
                </span>
              </div>
            )}
          </div>

          {row.mappedSheets.length > 0 && (
            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#666', fontWeight: '800', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                Mapped Worksheets ({row.mappedSheets.length})
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {row.mappedSheets.map((ws) => (
                  <span key={ws} style={{
                    padding: '0.18rem 0.5rem',
                    background: '#171717',
                    border: '1px solid #2b2b2b',
                    borderRadius: '2px',
                    fontFamily: 'monospace',
                    fontSize: '0.7rem',
                    color: '#d4d4d4',
                  }}>
                    {ws}
                  </span>
                ))}
                {row.missingSheets.map((ws) => (
                  <span key={`missing-${ws}`} style={{
                    padding: '0.18rem 0.5rem',
                    background: 'rgba(248, 113, 113, 0.1)',
                    border: '1px solid rgba(248, 113, 113, 0.35)',
                    borderRadius: '2px',
                    fontFamily: 'monospace',
                    fontSize: '0.7rem',
                    color: '#f87171',
                  }}>
                    Missing: {ws}
                  </span>
                ))}
              </div>
            </div>
          )}

          {row.unmatchedIdsList && row.unmatchedIdsList.length > 0 && (
            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: '#fbbf24', fontWeight: '800', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                Unmatched Biometric IDs ({row.unmatchedIdsList.length})
              </span>
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.35rem',
                maxHeight: '110px',
                overflowY: 'auto',
                padding: '0.4rem',
                background: '#12100a',
                border: '1px solid #332711',
                borderRadius: '2px',
              }}>
                {row.unmatchedIdsList.map((bioId) => (
                  <span key={bioId} style={{
                    padding: '0.15rem 0.45rem',
                    background: '#1f190d',
                    border: '1px solid #4d3a16',
                    borderRadius: '2px',
                    fontFamily: 'monospace',
                    fontSize: '0.7rem',
                    color: '#fde68a',
                  }}>
                    {bioId}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(row.failureReason || row.warningMessage || row.diagnosticLog || row.sampleSheetEmpCodes) && (
            <div style={{
              background: '#050505',
              border: '1px solid #222',
              borderRadius: '2px',
              padding: '0.7rem 0.85rem',
              fontFamily: 'monospace',
              fontSize: '0.7rem',
              color: '#a3a3a3',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              wordBreak: 'break-word',
            }}>
              {row.failureReason && (
                <div style={{ color: row.statusTheme === 'red' ? '#fca5a5' : '#fde68a' }}>
                  <strong>Failure Reason:</strong> {row.failureReason}
                </div>
              )}
              {row.warningMessage && (
                <div style={{ color: '#fbbf24' }}>
                  <strong>Warning:</strong> {row.warningMessage}
                </div>
              )}
              {row.diagnosticLog && (
                <div style={{ color: '#9ca3af', lineHeight: '1.45' }}>
                  <strong>Diagnostic Log:</strong> {row.diagnosticLog}
                </div>
              )}
              {row.sampleSheetEmpCodes && Object.keys(row.sampleSheetEmpCodes).length > 0 && (
                <div style={{ color: '#888' }}>
                  <strong>Roster Emp Code Samples:</strong>{' '}
                  {Object.entries(row.sampleSheetEmpCodes)
                    .map(([sheetName, codes]) => `${sheetName}: [${Array.isArray(codes) ? codes.join(', ') : codes}]`)
                    .join(' | ')}
                </div>
              )}
            </div>
          )}

          {!row.hasTechnicalDetails && (
            <div style={{ fontSize: '0.72rem', color: '#777', fontStyle: 'italic' }}>
              Detailed per-device telemetry is not present in this historical status snapshot.
            </div>
          )}
        </div>
      </td>
    </tr>
  );

  const renderIssueSection = ({ keyName, title, subtitle, items, accentColor, borderColor, bgColor, icon: IconComponent }) => {
    if (!items || items.length === 0) return null;
    const isCollapsed = Boolean(collapsedIssueSections[keyName]);

    return (
      <div
        key={keyName}
        style={{
          background: '#0a0a0a',
          border: `1px solid ${borderColor}`,
          borderLeft: `3px solid ${accentColor}`,
          borderRadius: '2px',
          overflow: 'hidden',
        }}
      >
        <button
          type="button"
          onClick={() => toggleIssueSection(keyName)}
          style={{
            width: '100%',
            background: bgColor,
            border: 'none',
            borderBottom: isCollapsed ? 'none' : '1px solid #1e1e1e',
            padding: '0.85rem 1.15rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            textAlign: 'left',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <IconComponent size={15} color={accentColor} style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '0.76rem', fontWeight: '900', color: '#fff', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              {title}
            </span>
            <span style={{
              fontSize: '0.68rem',
              fontFamily: 'monospace',
              fontWeight: '800',
              padding: '0.12rem 0.45rem',
              borderRadius: '2px',
              background: 'rgba(0,0,0,0.35)',
              color: accentColor,
              border: `1px solid ${borderColor}`,
            }}>
              {items.length}
            </span>
            <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '600' }}>
              {subtitle}
            </span>
          </div>
          {isCollapsed ? <ChevronDown size={15} color="#888" /> : <ChevronUp size={15} color="#888" />}
        </button>

        {!isCollapsed && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '0.75rem',
            padding: '1rem 1.15rem',
            maxHeight: '280px',
            overflowY: 'auto',
          }}>
            {items.map((item) => {
              const detailKey = `issue-${keyName}-${item.name}`;
              const isExpanded = Boolean(expandedDevices[detailKey]);
              return (
                <div
                  key={item.name}
                  style={{
                    background: '#121212',
                    border: '1px solid #242424',
                    borderRadius: '2px',
                    padding: '0.75rem 0.9rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: '800', color: '#fff', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                        {item.name}
                      </span>
                      {renderStatusBadge(item)}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.74rem', color: '#cfcfcf', lineHeight: '1.4' }}>
                      {item.humanSummary}
                    </p>
                  </div>

                  {item.hasTechnicalDetails && (
                    <div style={{ marginTop: '0.15rem' }}>
                      <button
                        type="button"
                        onClick={() => toggleDetails(detailKey)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: accentColor,
                          fontSize: '0.68rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                        }}
                      >
                        {isExpanded ? 'Hide Technical Details' : 'View Technical Details'}
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>

                      {isExpanded && (
                        <div style={{
                          marginTop: '0.5rem',
                          paddingTop: '0.5rem',
                          borderTop: '1px solid #222',
                          fontSize: '0.68rem',
                          fontFamily: 'monospace',
                          color: '#a3a3a3',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                        }}>
                          {item.ip && <div>Endpoint: {item.ip}{item.port ? `:${item.port}` : ''}</div>}
                          {item.mappedSheets.length > 0 && (
                            <div>Worksheets: {item.mappedSheets.join(', ')}</div>
                          )}
                          {isFiniteNumber(item.retrievedPunches) && (
                            <div>Punches: {item.retrievedPunches} · Matched: {item.matchedStudents ?? '—'} · Unmatched: {item.unmatchedCount ?? '—'}</div>
                          )}
                          {item.unmatchedIdsList && item.unmatchedIdsList.length > 0 && (
                            <div style={{ wordBreak: 'break-word', color: '#fbbf24' }}>
                              Unmatched IDs: {item.unmatchedIdsList.slice(0, 12).join(', ')}{item.unmatchedIdsList.length > 12 ? ` (+${item.unmatchedIdsList.length - 12} more)` : ''}
                            </div>
                          )}
                          {item.failureReason && (
                            <div style={{ color: '#fca5a5', wordBreak: 'break-word' }}>
                              Reason: {item.failureReason}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const clickableCardBaseStyle = {
    background: '#0a0a0a',
    border: '1px solid #222',
    padding: '1rem',
    borderRadius: '2px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    minHeight: '100px',
    textAlign: 'left',
    width: '100%',
    transition: 'border-color 0.15s ease, background 0.15s ease',
  };

  return (
    <div style={{ padding: '1.75rem 2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', background: '#141414', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
      {/* Persistence / Memory vs Disk Divergence Alert */}
      {hasPersistenceIssue && (
        <div style={{
          background: safeStatus.persistence_status === 'LOCK_RETRYING' ? '#19150b' : '#221111',
          border: `1px solid ${safeStatus.persistence_status === 'LOCK_RETRYING' ? '#854d0e' : '#7f1d1d'}`,
          borderLeft: `3px solid ${safeStatus.persistence_status === 'LOCK_RETRYING' ? '#fbbf24' : '#f87171'}`,
          padding: '1rem 1.25rem',
          borderRadius: '2px',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '900', color: safeStatus.persistence_status === 'LOCK_RETRYING' ? '#fbbf24' : '#f87171', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {getHealthLabel(safeStatus)} // PERSISTENCE: {safeStatus.persistence_status}
            </span>
            {safeStatus.in_memory_ahead && (
              <span style={{ fontSize: '0.65rem', fontFamily: 'monospace', color: '#fde68a', fontWeight: '800' }}>
                IN-MEMORY STATE IS AHEAD OF DISK
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#d4d4d4', fontFamily: 'monospace', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
            <span>EXECUTION: {safeStatus.execution_status || safeStatus.state || 'N/A'}</span>
            <span>IN-MEMORY AT: {safeStatus.in_memory_updated_at || 'N/A'}</span>
            <span>LAST PERSISTED AT: {safeStatus.persisted_at || safeStatus.last_persisted_state?.persisted_at || 'N/A'}</span>
            {safeStatus.last_persisted_state?.state && (
              <span>DISK STATE: {safeStatus.last_persisted_state.state} ({safeStatus.last_persisted_state.stage || 'N/A'})</span>
            )}
          </div>
          {safeStatus.persistence_error?.message && (
            <div style={{ fontSize: '0.7rem', color: '#fca5a5', fontFamily: 'monospace' }}>
              PERSISTENCE DETAIL: {safeStatus.persistence_error.message}
            </div>
          )}
        </div>
      )}

      {/* Execution Status Summary Message */}
      <div style={{
        background: safeStatus.last_error ? '#221111' : '#0a0a0a',
        border: `1px solid ${safeStatus.last_error ? '#7f1d1d' : '#222'}`,
        padding: '0.9rem 1.25rem',
        borderRadius: '2px',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.35rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Terminal size={14} color={safeStatus.last_error ? '#f87171' : '#888'} />
            <span style={{ fontSize: '0.65rem', fontWeight: '800', color: '#777', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              CURRENT STATUS MESSAGE
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {safeStatus.run_date && (
              <span style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#888', fontWeight: '700' }}>
                DATE: {safeStatus.run_date}
              </span>
            )}
            {latestScheduleSlot && (
              <span style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#60a5fa', fontWeight: '700' }}>
                LATEST SLOT: {latestScheduleSlot} HRS
              </span>
            )}
          </div>
        </div>
        <div style={{
          fontSize: '0.84rem',
          color: safeStatus.last_error ? '#fca5a5' : '#e5e5e5',
          fontWeight: '600',
          lineHeight: '1.45',
        }}>
          {safeStatus.message || 'Automation idle'}
        </div>
        {safeStatus.last_error && (
          <div style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: '700', marginTop: '0.15rem', fontFamily: 'monospace' }}>
            LAST ERROR: {safeStatus.last_error}
          </div>
        )}
      </div>

      {/* MISSED RUN RECOVERY / CATCH-UP QUEUED STATUS */}
      {Array.isArray(safeStatus.catchup_for_times) && safeStatus.catchup_for_times.length > 0 && (
        <div style={{
          background: '#19150b',
          border: '1px solid #854d0e',
          borderLeft: '3px solid #fbbf24',
          padding: '1rem 1.25rem',
          borderRadius: '2px',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.4rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={15} color="#fbbf24" />
              <span style={{ fontSize: '0.75rem', fontWeight: '900', color: '#fbbf24', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                MISSED RUN RECOVERY // CATCH-UP QUEUED
              </span>
            </div>
            {safeStatus.catchup_due_at && (
              <span style={{ fontSize: '0.7rem', color: '#fef08a', fontFamily: 'monospace', fontWeight: '700' }}>
                DUE AT: {safeStatus.catchup_due_at}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#d4d4d4', lineHeight: '1.4' }}>
            Missed schedule slot(s) queued for automatic single-cycle recovery:
            <span style={{ fontFamily: 'monospace', fontWeight: '800', color: '#fff', marginLeft: '0.5rem' }}>
              {safeStatus.catchup_for_times.join(', ')}
            </span>
          </div>
        </div>
      )}

      {/* TASK 2: Three Segmented Result Views */}
      <div
        role="tablist"
        aria-label="Automation Execution Views"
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
            badge: isFiniteNumber(dailyMetrics.dailyCovered) && isFiniteNumber(dailyMetrics.dailyKnown)
              ? `${dailyMetrics.dailyCovered}/${dailyMetrics.dailyKnown}`
              : null,
            badgeColor: dailyMetrics.dailyUncovered === 0 && (dailyMetrics.dailyKnown ?? 0) > 0 ? '#4ade80' : '#9ca3af',
          },
          {
            id: 'history',
            label: 'Execution History',
            icon: History,
            badge: executions.length > 0 ? String(executions.length) : null,
            badgeColor: '#60a5fa',
          },
          {
            id: 'never_fetched',
            label: 'Never Fetched Today',
            icon: ShieldAlert,
            badge: isFiniteNumber(dailyMetrics.dailyUncovered) ? String(dailyMetrics.dailyUncovered) : '—',
            badgeColor: (dailyMetrics.dailyUncovered ?? 0) > 0 ? '#f87171' : (isFiniteNumber(dailyMetrics.dailyUncovered) ? '#4ade80' : '#9ca3af'),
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
                fontWeight: '800',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                cursor: 'pointer',
              }}
            >
              <IconComp size={14} />
              <span>{tab.label}</span>
              {tab.badge !== null && (
                <span style={{
                  fontFamily: 'monospace',
                  fontSize: '0.68rem',
                  fontWeight: '900',
                  padding: '0.1rem 0.42rem',
                  borderRadius: '2px',
                  background: isActive ? '#141414' : '#181818',
                  color: tab.badgeColor,
                  border: `1px solid ${isActive ? '#333' : '#2a2a2a'}`,
                }}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* VIEW 1: DAILY OVERVIEW                                              */}
      {/* =================================================================== */}
      {activeView === 'daily' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Daily Coverage Section Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h3 style={{ fontSize: '0.8rem', fontWeight: '900', color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                CUMULATIVE DAILY COVERAGE ({safeStatus.run_date || safeStatus.schedule_date || 'TODAY'})
              </h3>
              <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
                Reflects devices fetched at least once across all executions today, distinct from the latest single run outcome.
              </p>
            </div>
          </div>

          {/* 4x2 Daily Overview Summary Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
            gap: '0.9rem',
          }}>
            {/* 1. Total Devices */}
            <div style={clickableCardBaseStyle}>
              <div style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                TOTAL DEVICES
              </div>
              <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#fff', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {isFiniteNumber(dailyMetrics.dailyKnown) ? dailyMetrics.dailyKnown : '—'}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                {isFiniteNumber(safeStatus.registered_devices_count)
                  ? `ELIGIBLE SCOPE (${safeStatus.registered_devices_count} REGISTERED)`
                  : 'DAILY AUTOMATION SCOPE'}
              </div>
            </div>

            {/* 2. Covered Today */}
            <div style={clickableCardBaseStyle}>
              <div style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                COVERED TODAY
              </div>
              <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#4ade80', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {isFiniteNumber(dailyMetrics.dailyCovered) ? dailyMetrics.dailyCovered : '—'}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#4ade80', fontWeight: '700' }}>
                FETCHED AT LEAST ONCE TODAY
              </div>
            </div>

            {/* 3. Never Fetched Today (CLICKABLE -> opens Never Fetched Today tab) */}
            <button
              type="button"
              onClick={() => setActiveView('never_fetched')}
              aria-label="Open Never Fetched Today list"
              style={{
                ...clickableCardBaseStyle,
                cursor: 'pointer',
                border: (dailyMetrics.dailyUncovered ?? 0) > 0 ? '1px solid #5c1d1d' : '1px solid #1f3325',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '0.65rem', color: '#999', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  NEVER FETCHED TODAY
                </span>
                <ArrowRight size={13} color={(dailyMetrics.dailyUncovered ?? 0) > 0 ? '#f87171' : '#4ade80'} />
              </div>
              <div style={{
                fontSize: '1.55rem',
                fontWeight: '900',
                color: (dailyMetrics.dailyUncovered ?? 0) > 0 ? '#f87171' : (isFiniteNumber(dailyMetrics.dailyUncovered) ? '#4ade80' : '#888'),
                margin: '0.25rem 0',
                fontFamily: 'monospace',
              }}>
                {isFiniteNumber(dailyMetrics.dailyUncovered) ? dailyMetrics.dailyUncovered : '—'}
              </div>
              <div style={{
                fontSize: '0.64rem',
                color: (dailyMetrics.dailyUncovered ?? 0) > 0 ? '#f87171' : '#4ade80',
                fontWeight: '700',
              }}>
                {(dailyMetrics.dailyUncovered ?? 0) > 0
                  ? 'CLICK TO INSPECT UNCOVERED DEVICES'
                  : (isFiniteNumber(dailyMetrics.dailyUncovered) ? 'ALL DEVICES COVERED TODAY' : 'VIEW COVERAGE LIST')}
              </div>
            </button>

            {/* 4. Daily Coverage Percentage */}
            <div style={clickableCardBaseStyle}>
              <div style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                DAILY COVERAGE %
              </div>
              <div style={{
                fontSize: '1.55rem',
                fontWeight: '900',
                color: dailyMetrics.coveragePct === 100 ? '#4ade80' : (isFiniteNumber(dailyMetrics.coveragePct) ? '#fbbf24' : '#888'),
                margin: '0.25rem 0',
                fontFamily: 'monospace',
              }}>
                {isFiniteNumber(dailyMetrics.coveragePct) ? `${dailyMetrics.coveragePct}%` : '—'}
              </div>
              <div style={{ width: '100%', height: '4px', background: '#1e1e1e', borderRadius: '2px', overflow: 'hidden', marginTop: '0.2rem' }}>
                <div style={{
                  width: `${Math.min(100, Math.max(0, dailyMetrics.coveragePct ?? 0))}%`,
                  height: '100%',
                  background: dailyMetrics.coveragePct === 100 ? '#4ade80' : '#fbbf24',
                }} />
              </div>
            </div>

            {/* 5. Scheduled Executions (Clickable -> Execution History) */}
            <button
              type="button"
              onClick={() => setActiveView('history')}
              style={{ ...clickableCardBaseStyle, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  SCHEDULED EXECUTIONS
                </span>
                <ArrowRight size={13} color="#60a5fa" />
              </div>
              <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#fff', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {dailyMetrics.configuredRunTimes.length > 0 ? dailyMetrics.configuredRunTimes.length : (executions.length > 0 ? executions.length : '—')}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                {dailyMetrics.configuredRunTimes.length > 0
                  ? `${dailyMetrics.configuredRunTimes.slice(0, 3).join(', ')}${dailyMetrics.configuredRunTimes.length > 3 ? ` (+${dailyMetrics.configuredRunTimes.length - 3} more)` : ''}`
                  : 'VIEW EXECUTION HISTORY'}
              </div>
            </button>

            {/* 6. Completed Executions (Clickable -> Execution History) */}
            <button
              type="button"
              onClick={() => setActiveView('history')}
              style={{ ...clickableCardBaseStyle, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  COMPLETED EXECUTIONS
                </span>
                <ArrowRight size={13} color="#4ade80" />
              </div>
              <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#4ade80', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                {executions.some((e) => e.kind === 'historical')
                  ? executions.filter((e) => e.state !== 'SCHEDULED' && e.state !== 'RUNNING').length
                  : (Array.isArray(safeStatus.scheduled_runs_today) ? dailyMetrics.completedScheduledCount : '—')}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                SCHEDULED SLOTS RUN TODAY
              </div>
            </button>

            {/* 7. Next Scheduled Execution */}
            <div style={clickableCardBaseStyle}>
              <div style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                NEXT SCHEDULED EXECUTION
              </div>
              <div style={{
                fontSize: dailyMetrics.nextScheduledLabel.length > 12 ? '1rem' : '1.35rem',
                fontWeight: '900',
                color: safeStatus.catchup_due_at ? '#fbbf24' : '#60a5fa',
                margin: '0.25rem 0',
                fontFamily: 'monospace',
              }}>
                {dailyMetrics.nextScheduledLabel}
              </div>
              <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                {dailyMetrics.nextScheduledSub}
              </div>
            </div>

            {/* 8. Daily Retry Budget */}
            <div style={clickableCardBaseStyle}>
              <div style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                DAILY RETRY BUDGET
              </div>
              <div style={{
                fontSize: '1.55rem',
                fontWeight: '900',
                color: dailyMetrics.retriesExhausted ? '#f87171' : '#60a5fa',
                margin: '0.25rem 0',
                fontFamily: 'monospace',
              }}>
                {currentRetries} / {maxRetries}
              </div>
              <div style={{
                fontSize: '0.64rem',
                color: dailyMetrics.retriesExhausted ? '#f87171' : '#888',
                fontWeight: '700',
              }}>
                {dailyMetrics.retriesExhausted
                  ? 'RETRIES EXHAUSTED (NONE SCHEDULED)'
                  : (safeStatus.next_check_at ? `NEXT RETRY: ${safeStatus.next_check_at}` : 'NO RETRY CURRENTLY SCHEDULED')}
              </div>
            </div>
          </div>

          {/* Latest Individual Execution Outcome (Clearly Separated from Cumulative Daily Coverage) */}
          {latestSnapshotMetrics && (
            <div style={{ borderTop: '1px solid #222', paddingTop: '1.35rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '0.78rem', fontWeight: '900', color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    LATEST EXECUTION SNAPSHOT ({latestSnapshotMetrics.execution.slotLabel}{latestSnapshotMetrics.execution.trigger ? ` · ${latestSnapshotMetrics.execution.trigger}` : ''})
                  </h3>
                  <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
                    Click any execution card below to inspect its device-wise results in Execution History.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openExecutionWithFilter(latestSnapshotMetrics.execution.id, 'all')}
                  style={{
                    padding: '0.4rem 0.75rem',
                    background: '#1a1a1a',
                    border: '1px solid #333',
                    color: '#ddd',
                    borderRadius: '2px',
                    fontSize: '0.68rem',
                    fontWeight: '800',
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  Open Execution Details <ArrowRight size={12} />
                </button>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                gap: '0.9rem',
              }}>
                {/* Successfully Synced (Clickable -> Execution History filtered to success) */}
                <button
                  type="button"
                  onClick={() => openExecutionWithFilter(latestSnapshotMetrics.execution.id, 'success')}
                  style={{ ...clickableCardBaseStyle, cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      {latestSnapshotMetrics.metrics.hasRichDeviceData ? 'UPDATED / UP-TO-DATE' : 'SUCCESSFULLY SYNCED'}
                    </span>
                    <ArrowRight size={13} color="#4ade80" />
                  </div>
                  <div style={{ fontSize: '1.45rem', fontWeight: '900', color: '#4ade80', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                    {latestSnapshotMetrics.metrics.hasRichDeviceData
                      ? `${latestSnapshotMetrics.metrics.updatedDevicesCount ?? '—'} / ${latestSnapshotMetrics.metrics.alreadyUpToDateCount ?? '—'}`
                      : (isFiniteNumber(latestSnapshotMetrics.metrics.legacySuccessCount) ? latestSnapshotMetrics.metrics.legacySuccessCount : '—')}
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#4ade80', fontWeight: '700' }}>
                    {latestSnapshotMetrics.metrics.hasRichDeviceData
                      ? `${latestSnapshotMetrics.metrics.updatedDevicesCount ?? 0} UPDATED · ${latestSnapshotMetrics.metrics.alreadyUpToDateCount ?? 0} UP TO DATE${latestSnapshotMetrics.metrics.warningDevicesCount > 0 ? ` · ${latestSnapshotMetrics.metrics.warningDevicesCount} WITH WARNINGS` : ''}`
                      : 'CLICK FOR SUCCEEDED DEVICES'}
                  </div>
                </button>

                {/* Partially Updated (Clickable -> Execution History filtered to partial) */}
                <button
                  type="button"
                  onClick={() => openExecutionWithFilter(latestSnapshotMetrics.execution.id, 'partial')}
                  style={{ ...clickableCardBaseStyle, cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      PARTIALLY UPDATED
                    </span>
                    <ArrowRight size={13} color="#fbbf24" />
                  </div>
                  <div style={{
                    fontSize: '1.45rem',
                    fontWeight: '900',
                    color: (latestSnapshotMetrics.metrics.partialCount ?? 0) > 0 ? '#fbbf24' : '#888',
                    margin: '0.25rem 0',
                    fontFamily: 'monospace',
                  }}>
                    {isFiniteNumber(latestSnapshotMetrics.metrics.partialCount) ? latestSnapshotMetrics.metrics.partialCount : '—'}
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                    {isFiniteNumber(latestSnapshotMetrics.metrics.partialCount)
                      ? 'CLICK FOR PARTIAL RESULTS'
                      : 'NOT SPLIT IN LEGACY LOG'}
                  </div>
                </button>

                {/* Requiring Retries / Unresolved (Clickable -> Execution History filtered to attention) */}
                <button
                  type="button"
                  onClick={() => openExecutionWithFilter(latestSnapshotMetrics.execution.id, 'attention')}
                  style={{ ...clickableCardBaseStyle, cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      {latestSnapshotMetrics.metrics.retriesExhausted ? 'UNRESOLVED (EXHAUSTED)' : 'REQUIRING RETRIES'}
                    </span>
                    <ArrowRight size={13} color={latestSnapshotMetrics.metrics.retriesExhausted ? '#f87171' : '#fbbf24'} />
                  </div>
                  <div style={{
                    fontSize: '1.45rem',
                    fontWeight: '900',
                    color: (latestSnapshotMetrics.metrics.retryQueueCount ?? 0) > 0
                      ? (latestSnapshotMetrics.metrics.retriesExhausted ? '#f87171' : '#fbbf24')
                      : '#888',
                    margin: '0.25rem 0',
                    fontFamily: 'monospace',
                  }}>
                    {isFiniteNumber(latestSnapshotMetrics.metrics.retryQueueCount) ? latestSnapshotMetrics.metrics.retryQueueCount : '—'}
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                    INCLUDES EARLIER-COVERED RE-FAILS
                  </div>
                </button>

                {/* Students Updated vs Verified */}
                <button
                  type="button"
                  onClick={() => openExecutionWithFilter(latestSnapshotMetrics.execution.id, 'all')}
                  style={{ ...clickableCardBaseStyle, cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontSize: '0.65rem', color: '#777', fontWeight: '800', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      STUDENTS UPDATED / VERIFIED
                    </span>
                    <ArrowRight size={13} color="#aaa" />
                  </div>
                  <div style={{ fontSize: '1.45rem', fontWeight: '900', color: '#e5e5e5', margin: '0.25rem 0', fontFamily: 'monospace' }}>
                    {isFiniteNumber(latestSnapshotMetrics.metrics.uniqueStudentsUpdated)
                      ? `${latestSnapshotMetrics.metrics.uniqueStudentsUpdated} / ${latestSnapshotMetrics.metrics.totalMatchedStudents ?? '—'}`
                      : '—'}
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#888', fontWeight: '700' }}>
                    {isFiniteNumber(latestSnapshotMetrics.metrics.uniqueStudentsUpdated)
                      ? 'NEW WRITES / MATCHED TOTAL'
                      : 'NOT RECORDED IN LEGACY LOG'}
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Scheduled Runs Today Timeline Strip (supports 2, 5, 10+ slots cleanly) */}
          {executions.length > 0 && (
            <div style={{ borderTop: '1px solid #222', paddingTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: '900', color: '#fff', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  TODAY&apos;S EXECUTION SLOTS ({executions.length})
                </span>
                <span style={{ fontSize: '0.68rem', color: '#888' }}>
                  Select any slot to view execution history
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {executions.map((exec) => {
                  const theme = STATUS_BADGE_THEMES[exec.statusTheme] || STATUS_BADGE_THEMES.neutral;
                  return (
                    <button
                      key={exec.id}
                      type="button"
                      onClick={() => openExecutionWithFilter(exec.id, 'all')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.42rem 0.7rem',
                        background: '#0a0a0a',
                        border: `1px solid ${theme.border}`,
                        borderRadius: '2px',
                        cursor: 'pointer',
                        color: '#e5e5e5',
                        fontSize: '0.7rem',
                        fontFamily: 'monospace',
                        fontWeight: '700',
                      }}
                    >
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: theme.dot }} />
                      <span style={{ color: '#fff', fontWeight: '900' }}>{exec.slotLabel}</span>
                      <span style={{ color: theme.color, fontSize: '0.64rem' }}>{exec.statusLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: EXECUTION HISTORY                                           */}
      {/* =================================================================== */}
      {activeView === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Execution List Table (handles 2, 5, 10+ runs cleanly) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ fontSize: '0.8rem', fontWeight: '900', color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  INDIVIDUAL AUTOMATION EXECUTIONS ({executions.length})
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
                  Each scheduled or manual execution is shown separately from retry attempts within an execution.
                </p>
              </div>
            </div>

            {hasHistoricalSummaryLimitation && (
              <div style={{
                background: '#0e131a',
                border: '1px solid #1e3a5f',
                borderLeft: '3px solid #60a5fa',
                padding: '0.75rem 1rem',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                fontSize: '0.72rem',
                color: '#cbd5e1',
                lineHeight: '1.45',
              }}>
                <Info size={15} color="#60a5fa" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                <span>
                  The backend retains full per-device execution details only for the latest execution cycle. Earlier scheduled runs completed today are listed below from authoritative run records without fabricating historical device counts; cumulative daily coverage remains visible in <strong>Daily Overview</strong>.
                </span>
              </div>
            )}

            {executions.length === 0 ? (
              <div style={{
                padding: '1.5rem',
                background: '#0a0a0a',
                border: '1px solid #222',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                color: '#888',
              }}>
                <Info size={16} />
                <span style={{ fontSize: '0.78rem' }}>
                  No scheduled or manual automation executions recorded yet.
                </span>
              </div>
            ) : (
              <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto', maxHeight: '300px', overflowY: 'auto', maxWidth: '100%' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.72rem' }}>
                  <thead>
                    <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.05em', position: 'sticky', top: 0, zIndex: 2 }}>
                      <th style={{ padding: '0.65rem 0.5rem' }}>Slot</th>
                      <th style={{ padding: '0.65rem 0.5rem' }}>Trigger</th>
                      <th style={{ padding: '0.65rem 0.5rem' }}>Started</th>
                      <th style={{ padding: '0.65rem 0.5rem' }}>Completed</th>
                      <th style={{ padding: '0.65rem 0.5rem' }}>Status</th>
                      <th style={{ padding: '0.65rem 0.5rem', textAlign: 'center' }}>Synced / Unresolved</th>
                      <th style={{ padding: '0.65rem 0.5rem', textAlign: 'center' }}>Updated</th>
                      <th style={{ padding: '0.65rem 0.5rem' }}>Retries</th>
                      <th style={{ padding: '0.65rem 0.5rem', textAlign: 'right' }}>Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {executions.map((exec) => {
                      const isSelected = selectedExecution && exec.id === selectedExecution.id;
                      const theme = STATUS_BADGE_THEMES[exec.statusTheme] || STATUS_BADGE_THEMES.neutral;
                      const execRaw = exec.rawData || {};
                      const execRowsTmp = exec.hasDeviceDetails ? buildDeviceRowsForExecution(execRaw, scopeMap, {}) : [];
                      const execMetricsTmp = exec.hasDeviceDetails
                        ? buildExecutionMetrics(execRaw, execRowsTmp, execRaw.max_retry_attempts ?? maxRetries)
                        : null;

                      const syncedCount = execMetricsTmp
                        ? (execMetricsTmp.hasRichDeviceData
                          ? (execMetricsTmp.updatedDevicesCount ?? 0) + (execMetricsTmp.alreadyUpToDateCount ?? 0)
                          : execMetricsTmp.legacySuccessCount)
                        : null;
                      const unresolvedCount = execMetricsTmp
                        ? (execMetricsTmp.hasRichDeviceData
                          ? (execMetricsTmp.partialCount ?? 0) + (execMetricsTmp.failedCount ?? 0)
                          : execMetricsTmp.retryQueueCount)
                        : null;

                      return (
                        <tr
                          key={exec.id}
                          onClick={() => {
                            setSelectedExecutionId(exec.id);
                            setTableFilter('all');
                          }}
                          style={{
                            borderBottom: '1px solid #1b1b1b',
                            background: isSelected ? '#161b22' : 'transparent',
                            cursor: 'pointer',
                          }}
                        >
                          <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', fontWeight: '900', color: '#fff', whiteSpace: 'nowrap' }}>
                            {exec.slotLabel}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', color: '#bbb', fontSize: '0.68rem', wordBreak: 'break-word' }}>
                            {exec.trigger || '—'}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', color: '#aaa', fontSize: '0.68rem' }}>
                            {exec.startedAt || '—'}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', color: '#aaa', fontSize: '0.68rem' }}>
                            {exec.completedAt || (exec.dueAt ? `Due ${exec.dueAt}` : '—')}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              padding: '0.18rem 0.45rem',
                              borderRadius: '2px',
                              background: theme.bg,
                              border: `1px solid ${theme.border}`,
                              color: theme.color,
                              fontSize: '0.61rem',
                              fontWeight: '800',
                              textTransform: 'uppercase',
                              whiteSpace: 'nowrap',
                            }}>
                              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: theme.dot }} />
                              {exec.statusLabel}
                            </span>
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', textAlign: 'center', fontFamily: 'monospace', fontWeight: '700', whiteSpace: 'nowrap' }}>
                            {execMetricsTmp && (isFiniteNumber(syncedCount) || isFiniteNumber(unresolvedCount))
                              ? (
                                <span>
                                  <span style={{ color: '#4ade80' }}>{isFiniteNumber(syncedCount) ? syncedCount : '—'}</span>
                                  <span style={{ color: '#555', margin: '0 0.25rem' }}>/</span>
                                  <span style={{ color: (unresolvedCount ?? 0) > 0 ? '#fbbf24' : '#888' }}>{isFiniteNumber(unresolvedCount) ? unresolvedCount : '—'}</span>
                                </span>
                              )
                              : <span style={{ color: '#666' }}>—</span>}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', textAlign: 'center', fontFamily: 'monospace', color: '#e5e5e5', fontWeight: '700' }}>
                            {execMetricsTmp && isFiniteNumber(execMetricsTmp.uniqueStudentsUpdated)
                              ? execMetricsTmp.uniqueStudentsUpdated
                              : <span style={{ color: '#666' }}>—</span>}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', fontSize: '0.67rem' }}>
                            {execMetricsTmp && isFiniteNumber(execMetricsTmp.currentRetries)
                              ? (
                                <span style={{ color: execMetricsTmp.retriesExhausted ? '#f87171' : '#60a5fa', fontWeight: '700' }}>
                                  {execMetricsTmp.currentRetries}/{execRaw.max_retry_attempts ?? maxRetries}
                                  {execMetricsTmp.retriesExhausted ? ' (Exhausted)' : ''}
                                </span>
                              )
                              : <span style={{ color: '#666' }}>—</span>}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedExecutionId(exec.id);
                                setTableFilter('all');
                              }}
                              style={{
                                padding: '0.26rem 0.52rem',
                                background: isSelected ? '#fff' : '#151515',
                                color: isSelected ? '#000' : '#ccc',
                                border: isSelected ? '1px solid #fff' : '1px solid #303030',
                                borderRadius: '2px',
                                fontSize: '0.64rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                textTransform: 'uppercase',
                              }}
                            >
                              {isSelected ? 'Selected' : 'View'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Selected Execution Detail Panel */}
          {selectedExecution && !selectedExecution.hasDeviceDetails && (
            <div style={{
              background: '#0a0a0a',
              border: '1px solid #262626',
              borderRadius: '2px',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Info size={16} color="#60a5fa" />
                <span style={{ fontSize: '0.8rem', fontWeight: '900', color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {selectedExecution.slotLabel} — {selectedExecution.statusLabel}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.76rem', color: '#aaa', lineHeight: '1.5' }}>
                {selectedExecution.kind === 'upcoming' && 'This scheduled execution has not started yet today.'}
                {selectedExecution.kind === 'catchup_queued' && `This missed schedule slot is queued for catch-up recovery${selectedExecution.dueAt ? ` at ${selectedExecution.dueAt}` : ''}.`}
                {selectedExecution.kind === 'deferred' && 'This scheduled execution was deferred while another cycle was active.'}
                {selectedExecution.kind === 'historical_summary_unavailable' && 'This scheduled slot ran earlier today, but per-execution device logs are not retained by the backend once a newer execution starts. Refer to Daily Overview or Never Fetched Today for cumulative daily coverage.'}
              </p>
            </div>
          )}

          {selectedExecution && selectedExecution.hasDeviceDetails && selectedExecMetrics && (
            <div style={{ borderTop: '1px solid #222', paddingTop: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
              {/* Clickable Execution Summary Cards */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.85rem',
              }}>
                <button
                  type="button"
                  onClick={() => setTableFilter('all')}
                  style={{
                    ...clickableCardBaseStyle,
                    cursor: 'pointer',
                    border: tableFilter === 'all' ? '1px solid #555' : '1px solid #222',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: '800', textTransform: 'uppercase' }}>
                    EXECUTION DEVICES
                  </div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '900', color: '#fff', margin: '0.2rem 0', fontFamily: 'monospace' }}>
                    {isFiniteNumber(selectedExecMetrics.totalProcessed) ? selectedExecMetrics.totalProcessed : '—'}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: '700' }}>
                    SLOT: {selectedExecution.slotLabel} · CLICK TO SHOW ALL
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTableFilter('success')}
                  style={{
                    ...clickableCardBaseStyle,
                    cursor: 'pointer',
                    border: tableFilter === 'success' ? '1px solid #22c55e' : '1px solid #222',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: '800', textTransform: 'uppercase' }}>
                    {selectedExecMetrics.hasRichDeviceData ? 'UPDATED / UP-TO-DATE' : 'SUCCESSFULLY SYNCED'}
                  </div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '900', color: '#4ade80', margin: '0.2rem 0', fontFamily: 'monospace' }}>
                    {selectedExecMetrics.hasRichDeviceData
                      ? `${selectedExecMetrics.updatedDevicesCount ?? '—'} / ${selectedExecMetrics.alreadyUpToDateCount ?? '—'}`
                      : (isFiniteNumber(selectedExecMetrics.legacySuccessCount) ? selectedExecMetrics.legacySuccessCount : '—')}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#4ade80', fontWeight: '700' }}>
                    CLICK TO FILTER SYNCED{selectedExecMetrics.warningDevicesCount > 0 ? ` · ${selectedExecMetrics.warningDevicesCount} WITH WARNINGS` : ''}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTableFilter('partial')}
                  style={{
                    ...clickableCardBaseStyle,
                    cursor: 'pointer',
                    border: tableFilter === 'partial' ? '1px solid #eab308' : '1px solid #222',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: '800', textTransform: 'uppercase' }}>
                    PARTIALLY UPDATED
                  </div>
                  <div style={{
                    fontSize: '1.4rem',
                    fontWeight: '900',
                    color: (selectedExecMetrics.partialCount ?? 0) > 0 ? '#fbbf24' : '#888',
                    margin: '0.2rem 0',
                    fontFamily: 'monospace',
                  }}>
                    {isFiniteNumber(selectedExecMetrics.partialCount) ? selectedExecMetrics.partialCount : '—'}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#888', fontWeight: '700' }}>
                    CLICK TO FILTER PARTIAL
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTableFilter('attention')}
                  style={{
                    ...clickableCardBaseStyle,
                    cursor: 'pointer',
                    border: tableFilter === 'attention' ? '1px solid #ef4444' : '1px solid #222',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#777', fontWeight: '800', textTransform: 'uppercase' }}>
                    {selectedExecMetrics.retriesExhausted ? 'UNRESOLVED (EXHAUSTED)' : 'REQUIRING RETRIES'}
                  </div>
                  <div style={{
                    fontSize: '1.4rem',
                    fontWeight: '900',
                    color: (selectedExecMetrics.retryQueueCount ?? 0) > 0 ? '#fbbf24' : '#888',
                    margin: '0.2rem 0',
                    fontFamily: 'monospace',
                  }}>
                    {isFiniteNumber(selectedExecMetrics.retryQueueCount) ? selectedExecMetrics.retryQueueCount : '—'}
                  </div>
                  <div style={{
                    fontSize: '0.62rem',
                    color: selectedExecMetrics.retriesExhausted ? '#f87171' : '#888',
                    fontWeight: '700',
                  }}>
                    {selectedExecMetrics.retriesExhausted
                      ? 'RETRIES EXHAUSTED (NONE SCHEDULED)'
                      : 'CLICK TO FILTER UNRESOLVED'}
                  </div>
                </button>
              </div>

              {/* Execution-Scoped Issues Requiring Attention */}
              {selectedIssueGroups.totalIssues > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <AlertTriangle size={16} color="#fbbf24" />
                      <h4 style={{ fontSize: '0.78rem', fontWeight: '900', color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        EXECUTION ISSUES ({selectedIssueGroups.totalIssues})
                      </h4>
                    </div>
                    <span style={{ fontSize: '0.68rem', color: '#888', fontWeight: '600' }}>
                      Scoped strictly to execution {selectedExecution.slotLabel}
                    </span>
                  </div>

                  {renderIssueSection({
                    keyName: `exec-${selectedExecution.id}-offline`,
                    title: 'Offline Devices',
                    subtitle: 'Unreachable or timed out over network',
                    items: selectedIssueGroups.offline,
                    accentColor: '#f87171',
                    borderColor: '#4c1d1d',
                    bgColor: 'rgba(248, 113, 113, 0.08)',
                    icon: WifiOff,
                  })}

                  {renderIssueSection({
                    keyName: `exec-${selectedExecution.id}-mismatch`,
                    title: 'Student Record Mismatches',
                    subtitle: 'IP mapping, missing worksheet, or zero student matches',
                    items: selectedIssueGroups.mismatch,
                    accentColor: '#f87171',
                    borderColor: '#4c1d1d',
                    bgColor: 'rgba(248, 113, 113, 0.08)',
                    icon: FileWarning,
                  })}

                  {renderIssueSection({
                    keyName: `exec-${selectedExecution.id}-partial`,
                    title: 'Partial Attendance Updates',
                    subtitle: 'Matched records saved; unmatched biometric IDs remain',
                    items: selectedIssueGroups.partial,
                    accentColor: '#fbbf24',
                    borderColor: '#4d3812',
                    bgColor: 'rgba(251, 191, 36, 0.08)',
                    icon: Users,
                  })}

                  {renderIssueSection({
                    keyName: `exec-${selectedExecution.id}-other`,
                    title: 'Other Synchronization Failures',
                    subtitle: 'Pending or unresolved execution outcomes',
                    items: selectedIssueGroups.other,
                    accentColor: '#fbbf24',
                    borderColor: '#3a2e16',
                    bgColor: 'rgba(251, 191, 36, 0.06)',
                    icon: AlertCircle,
                  })}
                </div>
              ) : (
                selectedExecRows.length > 0 && (
                  <div style={{
                    padding: '1rem 1.15rem',
                    background: '#0a0a0a',
                    border: '1px solid #1f3325',
                    borderRadius: '2px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.7rem',
                    color: '#4ade80',
                  }}>
                    <CheckCircle2 size={15} color="#4ade80" />
                    <span style={{ fontSize: '0.76rem', fontWeight: '700' }}>
                      All devices in this execution resolved cleanly without errors or retry requirements.
                    </span>
                  </div>
                )
              )}

              {/* Informational Warnings Section (Successful with Unmatched IDs — No Retry Required) */}
              {warningRows.length > 0 && (
                <div style={{
                  background: '#0a0a0a',
                  border: '1px solid #3a2e16',
                  borderLeft: '3px solid #4ade80',
                  borderRadius: '2px',
                  overflow: 'hidden',
                }}>
                  <button
                    type="button"
                    onClick={() => toggleIssueSection(`exec-${selectedExecution.id}-warnings`)}
                    style={{
                      width: '100%',
                      background: 'rgba(74, 222, 128, 0.06)',
                      border: 'none',
                      borderBottom: collapsedIssueSections[`exec-${selectedExecution.id}-warnings`] ? 'none' : '1px solid #1e1e1e',
                      padding: '0.85rem 1.15rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      textAlign: 'left',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <Info size={15} color="#fbbf24" style={{ flexShrink: 0 }} />
                      <span style={{ fontSize: '0.76rem', fontWeight: '900', color: '#fff', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                        INFORMATIONAL WARNINGS ({warningRows.length})
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#9ca3af', fontWeight: '600' }}>
                        Successfully processed with unmatched biometric IDs — Retry: Not required
                      </span>
                    </div>
                    {collapsedIssueSections[`exec-${selectedExecution.id}-warnings`] ? <ChevronDown size={15} color="#888" /> : <ChevronUp size={15} color="#888" />}
                  </button>

                  {!collapsedIssueSections[`exec-${selectedExecution.id}-warnings`] && (
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                      gap: '0.75rem',
                      padding: '1rem 1.15rem',
                      maxHeight: '260px',
                      overflowY: 'auto',
                    }}>
                      {warningRows.map((item) => {
                        const detailKey = `warn-${selectedExecution.id}-${item.name}`;
                        const isExpanded = Boolean(expandedDevices[detailKey]);
                        return (
                          <div
                            key={item.name}
                            style={{
                              background: '#121212',
                              border: '1px solid #242424',
                              borderRadius: '2px',
                              padding: '0.75rem 0.9rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.45rem',
                              justifyContent: 'space-between',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.82rem', fontWeight: '800', color: '#fff', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                                  {item.name}
                                </span>
                                {renderStatusBadge(item)}
                              </div>
                              <p style={{ margin: 0, fontSize: '0.74rem', color: '#cfcfcf', lineHeight: '1.4' }}>
                                {item.warningSummary}
                              </p>
                              <div style={{ fontSize: '0.67rem', color: '#4ade80', fontFamily: 'monospace', fontWeight: '700' }}>
                                Status: Successfully processed with warnings · Retry: Not required
                              </div>
                            </div>

                            <div>
                              <button
                                type="button"
                                onClick={() => toggleDetails(detailKey)}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  padding: 0,
                                  color: '#fbbf24',
                                  fontSize: '0.68rem',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                }}
                              >
                                {isExpanded ? 'Hide Technical Details' : 'View Technical Details'}
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>

                              {isExpanded && (
                                <div style={{
                                  marginTop: '0.5rem',
                                  paddingTop: '0.5rem',
                                  borderTop: '1px solid #222',
                                  fontSize: '0.68rem',
                                  fontFamily: 'monospace',
                                  color: '#a3a3a3',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.25rem',
                                }}>
                                  {item.ip && <div>Endpoint: {item.ip}{item.port ? `:${item.port}` : ''}</div>}
                                  {item.mappedSheets.length > 0 && <div>Worksheets: {item.mappedSheets.join(', ')}</div>}
                                  {item.unmatchedIdsList && item.unmatchedIdsList.length > 0 && (
                                    <div style={{ wordBreak: 'break-word', color: '#fbbf24' }}>
                                      Unmatched IDs: {item.unmatchedIdsList.slice(0, 12).join(', ')}{item.unmatchedIdsList.length > 12 ? ` (+${item.unmatchedIdsList.length - 12} more)` : ''}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Execution-Scoped Device-Wise Table */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <Activity size={16} color="#60a5fa" />
                    <h4 style={{ fontSize: '0.78rem', fontWeight: '900', color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                      DEVICE-WISE SYNCHRONIZATION RESULTS ({filteredExecRows.length}{filteredExecRows.length !== selectedExecRows.length ? ` OF ${selectedExecRows.length}` : ''})
                    </h4>
                  </div>

                  <div style={{ position: 'relative', minWidth: '210px', maxWidth: '280px', flex: '0 1 240px' }}>
                    <Search size={13} color="#666" style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="text"
                      placeholder="Filter device or class..."
                      value={deviceQuery}
                      onChange={(e) => setDeviceQuery(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.42rem 0.65rem 0.42rem 1.95rem',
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

                {selectedExecRows.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                    {[
                      { id: 'all', label: `All (${filterCounts.all})` },
                      { id: 'attention', label: `Needs Attention (${filterCounts.attention})` },
                      { id: 'success', label: `Updated / Synced (${filterCounts.success})` },
                      ...(filterCounts.warnings > 0 ? [{ id: 'warnings', label: `With Warnings (${filterCounts.warnings})` }] : []),
                      { id: 'partial', label: `Partial (${filterCounts.partial})` },
                      { id: 'offline', label: `Offline (${filterCounts.offline})` },
                      { id: 'failed', label: `Failed (${filterCounts.failed})` },
                      { id: 'retry', label: `Retried / Queued (${filterCounts.retry})` },
                    ].map((tab) => {
                      const active = tableFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setTableFilter(tab.id)}
                          style={{
                            padding: '0.32rem 0.7rem',
                            fontSize: '0.68rem',
                            fontWeight: '800',
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                            borderRadius: '2px',
                            cursor: 'pointer',
                            background: active ? '#fff' : '#0a0a0a',
                            color: active ? '#000' : '#aaa',
                            border: active ? '1px solid #fff' : '1px solid #2a2a2a',
                          }}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.76rem' }}>
                    <thead>
                      <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                        <th style={{ padding: '0.75rem', width: '48px' }}>S.No.</th>
                        <th style={{ padding: '0.75rem' }}>Device / Class</th>
                        <th style={{ padding: '0.75rem' }}>Students Updated / Verified</th>
                        <th style={{ padding: '0.75rem', width: '105px', textAlign: 'center' }}>Unmatched IDs</th>
                        <th style={{ padding: '0.75rem', width: '130px' }}>Retry Info</th>
                        <th style={{ padding: '0.75rem', width: '155px' }}>Sync Status</th>
                        <th style={{ padding: '0.75rem', width: '105px', textAlign: 'right' }}>View Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredExecRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ padding: '2rem 1rem', textAlign: 'center', color: '#666', fontSize: '0.78rem' }}>
                            No devices match the selected filter criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredExecRows.map((row, idx) => {
                          const detailKey = `exec-table-${selectedExecution.id}-${row.name}`;
                          const isExpanded = Boolean(expandedDevices[detailKey]);
                          return (
                            <React.Fragment key={row.name}>
                              <tr style={{ borderBottom: isExpanded ? 'none' : '1px solid #1b1b1b', background: isExpanded ? '#121212' : 'transparent' }}>
                                <td style={{ padding: '0.75rem', color: '#666', fontFamily: 'monospace', fontWeight: '700' }}>
                                  {idx + 1}
                                </td>
                                <td style={{ padding: '0.75rem' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                    <span style={{ fontWeight: '800', color: '#fff', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                                      {row.name}
                                    </span>
                                    {row.mappedSheets.length > 1 && (
                                      <span style={{ fontSize: '0.64rem', color: '#888', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                        <Layers size={10} /> {row.mappedSheets.length} mapped worksheets
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td style={{ padding: '0.75rem' }}>{renderStudentSummaryCell(row)}</td>
                                <td style={{ padding: '0.75rem', textAlign: 'center' }}>{renderUnmatchedCell(row)}</td>
                                <td style={{ padding: '0.75rem', fontFamily: 'monospace', fontSize: '0.7rem', color: row.wasRecovered ? '#4ade80' : (row.retryLabel.includes('Exhausted') ? '#f87171' : '#9ca3af') }}>
                                  {row.retryLabel}
                                </td>
                                <td style={{ padding: '0.75rem' }}>{renderStatusBadge(row)}</td>
                                <td style={{ padding: '0.75rem', textAlign: 'right' }}>
                                  <button
                                    type="button"
                                    onClick={() => toggleDetails(detailKey)}
                                    aria-expanded={isExpanded}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.3rem',
                                      padding: '0.32rem 0.6rem',
                                      background: isExpanded ? '#222' : '#151515',
                                      border: '1px solid #303030',
                                      borderRadius: '2px',
                                      color: isExpanded ? '#fff' : '#ccc',
                                      fontSize: '0.68rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {isExpanded ? 'Hide' : 'Details'}
                                    {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                  </button>
                                </td>
                              </tr>
                              {isExpanded && renderExpandedDetailsRow(row, 7)}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 3: DEDICATED NEVER FETCHED TODAY                               */}
      {/* =================================================================== */}
      {activeView === 'never_fetched' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <ShieldAlert size={16} color={(dailyMetrics.dailyUncovered ?? 0) > 0 ? '#f87171' : '#4ade80'} />
                <h3 style={{ fontSize: '0.82rem', fontWeight: '900', color: '#fff', margin: 0, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  NEVER FETCHED TODAY ({isFiniteNumber(dailyMetrics.dailyUncovered) ? dailyMetrics.dailyUncovered : '—'})
                </h3>
              </div>
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.72rem', color: '#888' }}>
                Devices with zero successful fetches across all runs today. Devices already covered in an earlier execution are excluded.
              </p>
            </div>

            {neverFetchedRows.length > 0 && (
              <div style={{ position: 'relative', minWidth: '210px', maxWidth: '280px', flex: '0 1 240px' }}>
                <Search size={13} color="#666" style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Filter never-fetched devices..."
                  value={neverFetchedQuery}
                  onChange={(e) => setNeverFetchedQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.42rem 0.65rem 0.42rem 1.95rem',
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

          {dailyMetrics.uncoveredList === null ? (
            <div style={{
              padding: '1.5rem',
              background: '#0a0a0a',
              border: '1px solid #222',
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              color: '#9ca3af',
            }}>
              <Info size={16} />
              <span style={{ fontSize: '0.78rem', fontWeight: '600' }}>
                Daily uncovered device information is unavailable in the current status response.
              </span>
            </div>
          ) : neverFetchedRows.length === 0 ? (
            <div style={{
              padding: '1.5rem',
              background: '#0a0a0a',
              border: '1px solid #1f3325',
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              color: '#4ade80',
            }}>
              <CheckCircle2 size={18} color="#4ade80" />
              <span style={{ fontSize: '0.82rem', fontWeight: '700' }}>
                All devices have been successfully covered today.
              </span>
            </div>
          ) : (
            <div style={{ background: '#0a0a0a', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto', maxWidth: '100%' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.72rem' }}>
                <thead>
                  <tr style={{ background: '#111', borderBottom: '1px solid #282828', color: '#777', fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <th style={{ padding: '0.65rem 0.5rem', width: '38px' }}>S.No.</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>Device / Class</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>IP Address</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>Latest Attempt</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>Retry Info</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>Latest Failure Reason</th>
                    <th style={{ padding: '0.65rem 0.5rem', width: '115px' }}>Status</th>
                    <th style={{ padding: '0.65rem 0.5rem', width: '80px', textAlign: 'right' }}>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNeverFetchedRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: '2rem 1rem', textAlign: 'center', color: '#666', fontSize: '0.78rem' }}>
                        No never-fetched devices match &ldquo;{neverFetchedQuery}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    filteredNeverFetchedRows.map((row, idx) => {
                      const detailKey = `nf-${row.name}`;
                      const isExpanded = Boolean(expandedDevices[detailKey]);
                      return (
                        <React.Fragment key={row.name}>
                          <tr style={{ borderBottom: isExpanded ? 'none' : '1px solid #1b1b1b', background: isExpanded ? '#121212' : 'transparent' }}>
                            <td style={{ padding: '0.65rem 0.5rem', color: '#666', fontFamily: 'monospace', fontWeight: '700' }}>
                              {idx + 1}
                            </td>
                            <td style={{ padding: '0.65rem 0.5rem', fontWeight: '800', color: '#fff', fontFamily: 'monospace' }}>
                              {row.name}
                            </td>
                            <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', color: '#bbb', fontSize: '0.68rem', whiteSpace: 'nowrap' }}>
                              {row.ip ? `${row.ip}${row.port ? `:${row.port}` : ''}` : '—'}
                            </td>
                            <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', color: '#aaa', fontSize: '0.68rem' }}>
                              {row.lastAttemptAt || '—'}
                            </td>
                            <td style={{ padding: '0.65rem 0.5rem', fontFamily: 'monospace', fontSize: '0.68rem', color: row.retryLabel.includes('Exhausted') ? '#f87171' : '#9ca3af' }}>
                              {row.retryLabel}
                            </td>
                            <td style={{ padding: '0.65rem 0.5rem', color: '#d4d4d4', fontSize: '0.71rem', lineHeight: '1.35' }}>
                              {row.humanSummary || 'No successful fetch recorded today.'}
                            </td>
                            <td style={{ padding: '0.65rem 0.5rem' }}>{renderStatusBadge(row)}</td>
                            <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => toggleDetails(detailKey)}
                                aria-expanded={isExpanded}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  padding: '0.28rem 0.52rem',
                                  background: isExpanded ? '#222' : '#151515',
                                  border: '1px solid #303030',
                                  borderRadius: '2px',
                                  color: isExpanded ? '#fff' : '#ccc',
                                  fontSize: '0.65rem',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {isExpanded ? 'Hide' : 'Details'}
                                {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && renderExpandedDetailsRow(row, 8)}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default React.memo(AutomationExecutionResults);
