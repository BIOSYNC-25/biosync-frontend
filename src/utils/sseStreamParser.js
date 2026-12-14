/**
 * Pure SSE incremental frame parser and multi-tab session scoping helpers.
 * Zero DOM/React dependencies so it is deterministic and directly testable in Node.
 */

export const RECONNECT_SCHEDULE_MS = [1000, 2000, 5000, 15000, 30000, 60000];
export const SSE_CIRCUIT_FAILURE_THRESHOLD = 5;
export const SSE_CIRCUIT_COOLDOWN_1_MS = 15 * 60 * 1000;
export const SSE_CIRCUIT_COOLDOWN_2_MS = 30 * 60 * 1000;
export const FALLBACK_IDLE_MS = 180000;
export const CIRCUIT_OPEN_IDLE_POLL_MS = 600000;
export const FALLBACK_ACTIVE_MS = 12000;

export function computeReconnectDelayMs(attempt, jitterRatio = 0.2, randomFn = Math.random) {
  const idx = Math.max(0, Math.min(RECONNECT_SCHEDULE_MS.length - 1, Number(attempt) || 0));
  const base = RECONNECT_SCHEDULE_MS[idx];
  const jitter = Math.round(base * jitterRatio * randomFn());
  return base + jitter;
}

export function parseRetryAfterMs(retryAfterValue, nowMs = Date.now()) {
  if (retryAfterValue === null || retryAfterValue === undefined) return 0;
  const raw = String(retryAfterValue).trim();
  if (!raw) return 0;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.max(0, Math.round(Number(raw) * 1000));
  }
  const targetMs = Date.parse(raw);
  if (Number.isFinite(targetMs)) {
    return Math.max(0, targetMs - nowMs);
  }
  return 0;
}

export function classifyStreamFailure({
  status = 0,
  errorCode = '',
  message = '',
  bodyText = '',
  retryAfter = null,
  nowMs = Date.now(),
} = {}) {
  const combined = `${errorCode} ${message} ${bodyText}`;
  const authStopped =
    status === 401 || status === 403 || String(errorCode) === 'AUTHENTICATION_FAILED';
  const quotaExhausted =
    status === 402 ||
    String(errorCode) === 'NGROK_QUOTA_EXHAUSTED' ||
    /err_ngrok_3\d+|quota exceeded|bandwidth limit|monthly request limit|ngrok.*limit/i.test(
      combined
    );
  const parsedRetry = parseRetryAfterMs(retryAfter, nowMs);
  const rateLimited = status === 429 || String(errorCode) === 'RATE_LIMITED' || parsedRetry > 0;
  const retryAfterMs = parsedRetry > 0 ? parsedRetry : status === 429 ? 30000 : 0;
  return { authStopped, quotaExhausted, rateLimited, retryAfterMs };
}

export function evaluateCircuitTransition(
  prevState = { consecutiveFailures: 0, circuitOpenRounds: 0 },
  failureMeta = {},
  { randomFn = Math.random } = {}
) {
  const prevFailures = Number(prevState?.consecutiveFailures || 0);
  const prevRounds = Number(prevState?.circuitOpenRounds || 0);
  const {
    authStopped = false,
    quotaExhausted = false,
    rateLimited = false,
    retryAfterMs = 0,
  } = failureMeta || {};

  if (authStopped) {
    return {
      consecutiveFailures: prevFailures + 1,
      circuitOpenRounds: prevRounds,
      circuitOpen: false,
      authStopped: true,
      quotaExhausted: false,
      mode: 'AUTH_STOPPED',
      nextReconnectDelayMs: null,
      fallbackPollIntervalMs: null,
    };
  }

  if (quotaExhausted) {
    return {
      consecutiveFailures: prevFailures + 1,
      circuitOpenRounds: prevRounds + 1,
      circuitOpen: true,
      authStopped: false,
      quotaExhausted: true,
      mode: 'QUOTA_EXHAUSTED',
      nextReconnectDelayMs: null,
      fallbackPollIntervalMs: null,
    };
  }

  const nextFailures = prevFailures + 1;
  if (nextFailures >= SSE_CIRCUIT_FAILURE_THRESHOLD || rateLimited) {
    const nextRounds = prevRounds + 1;
    const baseCooldown =
      nextRounds >= 2 ? SSE_CIRCUIT_COOLDOWN_2_MS : SSE_CIRCUIT_COOLDOWN_1_MS;
    const nextDelay = Math.max(baseCooldown, retryAfterMs || 0);
    return {
      consecutiveFailures: nextFailures,
      circuitOpenRounds: nextRounds,
      circuitOpen: true,
      authStopped: false,
      quotaExhausted: false,
      mode: 'CIRCUIT_OPEN',
      nextReconnectDelayMs: nextDelay,
      fallbackPollIntervalMs: CIRCUIT_OPEN_IDLE_POLL_MS,
    };
  }

  const normalDelay = computeReconnectDelayMs(Math.max(0, nextFailures - 1), 0.2, randomFn);
  return {
    consecutiveFailures: nextFailures,
    circuitOpenRounds: prevRounds,
    circuitOpen: false,
    authStopped: false,
    quotaExhausted: false,
    mode: nextFailures >= 2 ? 'FALLBACK_POLLING' : 'RECONNECTING',
    nextReconnectDelayMs: Math.max(normalDelay, retryAfterMs || 0),
    fallbackPollIntervalMs: FALLBACK_IDLE_MS,
  };
}

export function computeSessionScopeId({ baseUrl = '', username = '' } = {}) {
  const raw = `${baseUrl}|${username}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h${(h >>> 0).toString(16)}`;
}

const ALL_OPERATIONAL_CATEGORIES = [
  'ROSTER_UPDATED',
  'WORKBOOK_SYNC_COMPLETED',
  'DEVICE_REGISTRY_UPDATED',
  'SDK_JOB_UPDATED',
  'REPORT_UPDATED',
  'AUTOMATION_UPDATED',
];

export function diffRevisionVectors(prev, next, { forceFullCatchup = false } = {}) {
  if (!next || typeof next !== 'object') return [];
  if (forceFullCatchup) {
    return [...ALL_OPERATIONAL_CATEGORIES];
  }
  if (!prev || typeof prev !== 'object') return [];

  const changed = [];
  if (next.sync_revision !== prev.sync_revision || next.sync_status !== prev.sync_status) {
    changed.push('WORKBOOK_SYNC_COMPLETED', 'ROSTER_UPDATED');
  }
  if (next.device_registry_revision !== prev.device_registry_revision) {
    changed.push('DEVICE_REGISTRY_UPDATED');
  }
  if (next.latest_sdk_job !== prev.latest_sdk_job) {
    changed.push('SDK_JOB_UPDATED');
  }
  if (
    next.automation_config_rev !== prev.automation_config_rev ||
    next.automation_scope_rev !== prev.automation_scope_rev ||
    next.latest_automation_cycle !== prev.latest_automation_cycle
  ) {
    changed.push('AUTOMATION_UPDATED');
  }
  if (next.latest_report_job !== prev.latest_report_job) {
    changed.push('REPORT_UPDATED');
  }
  return changed;
}

export function createSseFrameParser({ onEvent, onComment } = {}) {
  let buffer = '';
  let eventType = '';
  let eventId = null;
  let dataLines = [];

  const dispatchIfReady = () => {
    if (!eventType && dataLines.length === 0) {
      return;
    }
    const rawData = dataLines.join('\n');
    let parsedData = rawData;
    if (rawData) {
      try {
        parsedData = JSON.parse(rawData);
      } catch {
        parsedData = rawData;
      }
    } else {
      parsedData = {};
    }
    const evt = {
      id: eventId,
      event: eventType || (parsedData && parsedData.category) || 'message',
      data: parsedData,
    };
    eventType = '';
    dataLines = [];
    if (typeof onEvent === 'function') {
      onEvent(evt);
    }
  };

  const processLine = (lineRaw) => {
    const line = lineRaw.endsWith('\r') ? lineRaw.slice(0, -1) : lineRaw;
    if (line === '') {
      dispatchIfReady();
      return;
    }
    if (line.startsWith(':')) {
      if (typeof onComment === 'function') {
        onComment(line.slice(1).trim());
      }
      return;
    }
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') {
      eventType = value;
    } else if (field === 'data') {
      dataLines.push(value);
    } else if (field === 'id') {
      if (!value.includes('\0')) {
        const num = Number(value);
        eventId = Number.isFinite(num) ? num : value;
      }
    }
  };

  return {
    feed(chunkText) {
      if (!chunkText) return;
      buffer += chunkText;
      let nlIdx = buffer.indexOf('\n');
      while (nlIdx !== -1) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        processLine(line);
        nlIdx = buffer.indexOf('\n');
      }
    },
    flush() {
      if (buffer) {
        processLine(buffer);
        buffer = '';
      }
      dispatchIfReady();
    },
  };
}
