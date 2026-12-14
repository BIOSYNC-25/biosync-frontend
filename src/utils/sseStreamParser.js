/**
 * Pure SSE incremental frame parser and multi-tab session scoping helpers.
 * Zero DOM/React dependencies so it is deterministic and directly testable in Node.
 */

const RECONNECT_SCHEDULE_MS = [1000, 2000, 5000, 15000, 30000, 60000];

export function computeReconnectDelayMs(attempt, jitterRatio = 0.2, randomFn = Math.random) {
  const idx = Math.max(0, Math.min(RECONNECT_SCHEDULE_MS.length - 1, Number(attempt) || 0));
  const base = RECONNECT_SCHEDULE_MS[idx];
  const jitter = Math.round(base * jitterRatio * randomFn());
  return base + jitter;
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
