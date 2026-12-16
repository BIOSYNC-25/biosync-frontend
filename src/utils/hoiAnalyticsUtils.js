/**
 * Shared formatting, semantic badge helpers, and date-range utilities
 * for BIOSYNC HOI Institutional Intelligence (Academic & future Hostel).
 */

export const DATE_RANGE_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'current_week', label: 'Current Week' },
  { value: 'previous_week', label: 'Previous Week' },
  { value: 'current_month', label: 'Current Month' },
  { value: 'previous_month', label: 'Previous Month' },
  { value: 'current_semester', label: 'Current Semester' },
  { value: 'current_academic_year', label: 'Current Academic Year' },
  { value: 'custom', label: 'Custom Range' },
];

export function formatPct(val, fallback = 'UNAVAILABLE') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) {
    return fallback;
  }
  return `${Number(val).toFixed(2)}%`;
}

export function formatNumber(val, fallback = '—') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) {
    return fallback;
  }
  return Number(val).toLocaleString('en-IN');
}

export function formatIstTimestamp(isoString) {
  if (!isoString) return 'Unavailable';
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return String(isoString);
    return dt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(isoString);
  }
}

export function confidenceBadgeMeta(status) {
  switch (String(status || '').toUpperCase()) {
    case 'VERIFIED':
      return { label: 'VERIFIED', tone: 'success', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)', border: 'rgba(74, 222, 128, 0.35)' };
    case 'PROVISIONAL':
      return { label: 'PROVISIONAL', tone: 'info', color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.12)', border: 'rgba(96, 165, 250, 0.35)' };
    case 'PARTIAL_COVERAGE':
      return { label: 'PARTIAL COVERAGE', tone: 'warning', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' };
    case 'PENDING_VERIFICATION':
      return { label: 'PENDING VERIFICATION', tone: 'warning', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' };
    case 'STALE_DATA':
      return { label: 'STALE DATA', tone: 'warning', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' };
    case 'HOSTEL_PENDING':
      return { label: 'INTEGRATION PENDING', tone: 'neutral', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.12)', border: 'rgba(156, 163, 175, 0.35)' };
    default:
      return { label: 'UNAVAILABLE', tone: 'neutral', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.12)', border: 'rgba(156, 163, 175, 0.35)' };
  }
}

export function severityBadgeMeta(severity) {
  switch (String(severity || '').toLowerCase()) {
    case 'critical':
    case 'high':
      return { label: String(severity).toUpperCase(), color: '#f87171', bg: 'rgba(248, 113, 113, 0.12)', border: 'rgba(248, 113, 113, 0.35)' };
    case 'warning':
    case 'medium':
      return { label: String(severity).toUpperCase(), color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' };
    default:
      return { label: String(severity || 'INFO').toUpperCase(), color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.12)', border: 'rgba(96, 165, 250, 0.35)' };
  }
}

export function deviceStateMeta(state) {
  switch (String(state || '').toLowerCase()) {
    case 'online_recently_verified':
      return { label: 'Online (Verified)', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)', border: 'rgba(74, 222, 128, 0.35)' };
    case 'offline_recently_verified':
      return { label: 'Offline (Verified)', color: '#f87171', bg: 'rgba(248, 113, 113, 0.12)', border: 'rgba(248, 113, 113, 0.35)' };
    case 'under_maintenance':
      return { label: 'Maintenance', color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.12)', border: 'rgba(96, 165, 250, 0.35)' };
    case 'administratively_excluded':
    case 'disabled':
      return { label: state === 'disabled' ? 'Disabled' : 'Excluded', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.12)', border: 'rgba(156, 163, 175, 0.35)' };
    case 'stale_telemetry':
      return { label: 'Stale Telemetry', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' };
    case 'unauthorized':
      return { label: 'Unauthorized', color: '#f87171', bg: 'rgba(248, 113, 113, 0.12)', border: 'rgba(248, 113, 113, 0.35)' };
    default:
      return { label: 'Unknown', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.12)', border: 'rgba(156, 163, 175, 0.35)' };
  }
}

export function buildDateQueryParams(dateRangeState) {
  const params = new URLSearchParams();
  const preset = dateRangeState?.preset || 'today';
  params.set('date_range', preset);
  if (preset === 'custom') {
    if (dateRangeState?.startDate) params.set('start_date', dateRangeState.startDate);
    if (dateRangeState?.endDate) params.set('end_date', dateRangeState.endDate);
  }
  return params;
}
