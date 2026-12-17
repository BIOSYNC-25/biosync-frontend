const IST_OFFSET_MS = 330 * 60 * 1000;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const HOUR_12_OPTIONS = Array.from({ length: 12 }, (_, idx) =>
  String(idx + 1).padStart(2, '0')
);

export const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, idx) =>
  String(idx).padStart(2, '0')
);

export function isValidHhmm(value) {
  return HHMM_RE.test(String(value || '').trim());
}

/**
 * Convert 24-hour 'HH:MM' -> { hour12: '01'..'12', minute: '00'..'59', period: 'AM'|'PM' }.
 * Edge cases: '00:00' -> 12:00 AM, '12:00' -> 12:00 PM, '12:30' -> 12:30 PM, '21:15' -> 09:15 PM.
 */
export function hhmmToAmPmParts(hhmm) {
  const m = HHMM_RE.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h24 = Number(m[1]);
  const minute = m[2];
  const period = h24 >= 12 ? 'PM' : 'AM';
  let h12 = h24 % 12;
  if (h12 === 0) h12 = 12;
  return {
    hour12: String(h12).padStart(2, '0'),
    minute,
    period,
  };
}

/**
 * Convert 12-hour parts -> 24-hour canonical 'HH:MM', or null if invalid.
 */
export function amPmPartsToHhmm(hour12, minute, period) {
  const h = Number(hour12);
  const min = Number(minute);
  const per = String(period || '').trim().toUpperCase();
  if (!Number.isInteger(h) || h < 1 || h > 12) return null;
  if (!Number.isInteger(min) || min < 0 || min > 59) return null;
  if (per !== 'AM' && per !== 'PM') return null;

  let h24 = h % 12;
  if (per === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/**
 * Format 24-hour 'HH:MM' into crisp 12-hour AM/PM string ('09:15 PM').
 */
export function formatHhmmAmPm(hhmm) {
  const parts = hhmmToAmPmParts(hhmm);
  if (!parts) return String(hhmm || '—');
  return `${parts.hour12}:${parts.minute} ${parts.period}`;
}

export function formatIstAmPm(value, { includeSeconds = true } = {}) {
  if (!value) return '—';
  try {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    const formatted = dt.toLocaleString('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: true,
    });
    return `${formatted} IST`;
  } catch {
    return String(value);
  }
}

export function formatIstTimeAmPm(value) {
  if (!value) return '—';
  try {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    const formatted = dt.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${formatted} IST`;
  } catch {
    return String(value);
  }
}

/**
 * Build deterministic sorted schedule slot list combining enabled retrieval_times and disabled_retrieval_times.
 */
export function normalizeSlotsFromConfig(config) {
  if (!config) return [];
  const byTime = new Map();
  if (Array.isArray(config.slots) && config.slots.length > 0) {
    for (const s of config.slots) {
      const t = String(s?.time_hhmm || '').trim();
      if (!isValidHhmm(t)) continue;
      if (!byTime.has(t)) {
        byTime.set(t, { time_hhmm: t, enabled: s?.enabled !== false });
      }
    }
  } else {
    const enabledList = Array.isArray(config.retrieval_times) ? config.retrieval_times : [];
    const disabledList = Array.isArray(config.disabled_retrieval_times)
      ? config.disabled_retrieval_times
      : [];
    for (const tRaw of disabledList) {
      const t = String(tRaw || '').trim();
      if (isValidHhmm(t) && !byTime.has(t)) {
        byTime.set(t, { time_hhmm: t, enabled: false });
      }
    }
    for (const tRaw of enabledList) {
      const t = String(tRaw || '').trim();
      if (isValidHhmm(t)) {
        byTime.set(t, { time_hhmm: t, enabled: true });
      }
    }
  }
  return Array.from(byTime.values()).sort((a, b) => a.time_hhmm.localeCompare(b.time_hhmm));
}

function istPartsFromMs(epochMs) {
  const d = new Date(epochMs + IST_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hh = d.getUTCHours();
  const mm = d.getUTCMinutes();
  const ss = d.getUTCSeconds();
  // Map JS getUTCDay (0=Sun..6=Sat) -> Python weekday (0=Mon..6=Sun)
  const pyWeekday = (d.getUTCDay() + 6) % 7;
  const dateIso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hh, mm, ss, pyWeekday, dateIso };
}

function addDaysIso(dateIso, offsetDays) {
  const [y, m, d] = dateIso.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + offsetDays);
  const dt = new Date(utc);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

/**
 * Compute live preview for Next Scheduled Run + its Daily Preparation Time in Asia/Kolkata.
 */
export function computeNextScheduledPreview({
  slots,
  activeDays,
  leadMinutes = 5,
  requestedEnabled = true,
  nowMs = Date.now(),
}) {
  const enabledTimes = (Array.isArray(slots) ? slots : [])
    .filter((s) => s && s.enabled !== false && isValidHhmm(s.time_hhmm))
    .map((s) => s.time_hhmm)
    .sort();
  const validDays = new Set(Array.isArray(activeDays) ? activeDays : []);
  const lead = Math.max(5, Math.min(240, Number(leadMinutes) || 5));

  if (enabledTimes.length === 0 || validDays.size === 0) {
    return {
      hasSchedule: false,
      firstEnabledHhmm: null,
      firstEnabledAmPm: null,
      nextRunDateIso: null,
      nextRunHhmm: null,
      nextRunAmPm: requestedEnabled ? 'NO ACTIVE SLOTS' : 'DISABLED',
      nextPrepDateIso: null,
      nextPrepHhmm: null,
      nextPrepAmPm: 'NOT SCHEDULED',
      prepCrossesMidnight: false,
    };
  }

  const firstHhmm = enabledTimes[0];
  const nowParts = istPartsFromMs(nowMs);
  const nowSecsOfDay = nowParts.hh * 3600 + nowParts.mm * 60 + nowParts.ss;

  let nextRunDateIso = null;
  let nextRunHhmm = null;
  for (let offset = 0; offset <= 7; offset += 1) {
    const candDateIso = addDaysIso(nowParts.dateIso, offset);
    const pyDay = (nowParts.pyWeekday + offset) % 7;
    if (!validDays.has(pyDay)) continue;
    for (const t of enabledTimes) {
      const [h, m] = t.split(':').map(Number);
      const slotSecs = h * 3600 + m * 60;
      if (offset === 0 && slotSecs <= nowSecsOfDay) continue;
      nextRunDateIso = candDateIso;
      nextRunHhmm = t;
      break;
    }
    if (nextRunHhmm) break;
  }

  let nextPrepDateIso = null;
  let nextPrepHhmm = null;
  let prepCrossesMidnight = false;
  for (let offset = 0; offset <= 7; offset += 1) {
    const runDateIso = addDaysIso(nowParts.dateIso, offset);
    const pyDay = (nowParts.pyWeekday + offset) % 7;
    if (!validDays.has(pyDay)) continue;
    const [fh, fm] = firstHhmm.split(':').map(Number);
    const firstMins = fh * 60 + fm;
    let prepMins = firstMins - lead;
    let prepDate = runDateIso;
    let crossed = false;
    if (prepMins < 0) {
      prepMins += 1440;
      prepDate = addDaysIso(runDateIso, -1);
      crossed = true;
    }
    const pHh = Math.floor(prepMins / 60);
    const pMm = prepMins % 60;
    const pHhmm = `${String(pHh).padStart(2, '0')}:${String(pMm).padStart(2, '0')}`;
    // Compare candidate prep moment vs current IST moment
    if (
      prepDate > nowParts.dateIso ||
      (prepDate === nowParts.dateIso && prepMins * 60 > nowSecsOfDay)
    ) {
      nextPrepDateIso = prepDate;
      nextPrepHhmm = pHhmm;
      prepCrossesMidnight = crossed;
      break;
    }
  }

  return {
    hasSchedule: true,
    firstEnabledHhmm: firstHhmm,
    firstEnabledAmPm: formatHhmmAmPm(firstHhmm),
    nextRunDateIso,
    nextRunHhmm,
    nextRunAmPm: nextRunHhmm ? `${formatHhmmAmPm(nextRunHhmm)} IST` : 'NOT SCHEDULED',
    nextPrepDateIso,
    nextPrepHhmm,
    nextPrepAmPm: nextPrepHhmm ? `${formatHhmmAmPm(nextPrepHhmm)} IST` : 'NOT SCHEDULED',
    prepCrossesMidnight,
  };
}

const PREP_LIFECYCLE_LABELS = {
  NOT_REQUIRED: 'NOT REQUIRED',
  SCHEDULED: 'SCHEDULED',
  OVERDUE: 'OVERDUE',
  PREPARING: 'PREPARING',
  BACKUP_VERIFIED: 'BACKUP VERIFIED',
  CLEARING_PREVIOUS_ATTENDANCE: 'CLEARING PREVIOUS ATTENDANCE',
  VERIFYING_WORKBOOK: 'VERIFYING WORKBOOK',
  READY: 'READY',
  FAILED: 'FAILED',
  RECOVERY_REQUIRED: 'RECOVERY REQUIRED',
  PREPARED_CURRENT_DAY_DATA_PRESERVED: 'PREPARED — CURRENT-DAY DATA PRESERVED',
};

export function mapPrepLifecycleLabel(dailyPrep) {
  const raw = String(dailyPrep?.lifecycle_state || dailyPrep?.stage || 'SCHEDULED').toUpperCase();
  return PREP_LIFECYCLE_LABELS[raw] || raw.replace(/_/g, ' ');
}

export function formatPrepModeLabel(rawMode) {
  const raw = String(rawMode || '').trim();
  if (!raw) return 'SCHEDULED PREPARATION';
  const upper = raw.toUpperCase();
  if (upper === 'SCHEDULED') return 'SCHEDULED PREPARATION';
  return upper;
}

export function computeClockSkewMs(serverNowIso, clientNowMs = Date.now()) {
  if (!serverNowIso) return 0;
  const serverMs = Date.parse(String(serverNowIso).trim());
  if (!Number.isFinite(serverMs)) return 0;
  return serverMs - clientNowMs;
}

export function computeRemainingSeconds(targetIso, clockSkewMs = 0, clientNowMs = Date.now()) {
  if (!targetIso) return null;
  const targetMs = Date.parse(String(targetIso).trim());
  if (!Number.isFinite(targetMs)) return null;
  const effectiveNowMs = clientNowMs + (Number.isFinite(clockSkewMs) ? clockSkewMs : 0);
  return Math.max(0, Math.ceil((targetMs - effectiveNowMs) / 1000));
}

export function formatCountdownHhMmSs(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(Number(totalSeconds))) {
    return '—';
  }
  const s = Math.max(0, Math.floor(Number(totalSeconds)));
  const days = Math.floor(s / 86400);
  const remDay = s % 86400;
  const hours = Math.floor(remDay / 3600);
  const minutes = Math.floor((remDay % 3600) / 60);
  const secs = remDay % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatCountdownReadable(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(Number(totalSeconds))) {
    return '—';
  }
  const s = Math.max(0, Math.floor(Number(totalSeconds)));
  const days = Math.floor(s / 86400);
  const remDay = s % 86400;
  const hours = Math.floor(remDay / 3600);
  const minutes = Math.floor((remDay % 3600) / 60);
  const secs = remDay % 60;
  if (days > 0) return `In ${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `In ${hours}h ${minutes}m ${secs}s`;
  if (minutes > 0) return `In ${minutes}m ${secs}s`;
  return `In ${secs}s`;
}

export function formatIstDateTimeAmPm(value, { includeSeconds = false } = {}) {
  if (!value) return '—';
  try {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    const datePart = dt.toLocaleDateString('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    const timePart = dt.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: true,
    });
    return `${datePart} · ${timePart} IST`;
  } catch {
    return String(value);
  }
}

export function reconcilePunchCounters(summaryOrExec) {
  const s = summaryOrExec || {};
  const newlyMatched = Number(s.newly_matched_punches ?? 0);
  const previouslyProcessed = Number(s.previously_processed_punches ?? 0);
  const duplicateMatched = Number(s.duplicate_matched_punches ?? 0);
  const bufferDuplicates = Number(s.buffer_duplicate_punches ?? 0);
  const unknownUnmatched = Number(s.unknown_unmatched_punches ?? s.unmatched_record_count ?? 0);
  const ambiguous = Number(s.ambiguous_punches ?? 0);
  const malformed = Number(s.malformed_punches ?? 0);
  const rawBuffer = Number(s.total_raw_buffer_records ?? s.raw_buffer_records ?? 0);
  const targetDatePunches = Number(
    s.target_date_punches ??
      newlyMatched +
        previouslyProcessed +
        duplicateMatched +
        unknownUnmatched +
        ambiguous +
        malformed
  );
  return {
    rawBuffer,
    targetDatePunches,
    newlyMatched,
    previouslyProcessed,
    duplicateMatched,
    bufferDuplicates,
    unknownUnmatched,
    ambiguous,
    malformed,
    totalMatched: newlyMatched + previouslyProcessed,
    totalDuplicatesIgnored: duplicateMatched + bufferDuplicates,
    equationBalanced:
      targetDatePunches ===
      newlyMatched +
        previouslyProcessed +
        duplicateMatched +
        unknownUnmatched +
        ambiguous +
        malformed,
  };
}
