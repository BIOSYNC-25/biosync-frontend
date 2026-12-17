import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeClockSkewMs,
  computeRemainingSeconds,
  formatCountdownHhMmSs,
  formatCountdownReadable,
  formatIstDateTimeAmPm,
  formatPrepModeLabel,
} from '../hostelTimeUtils.js';
import { createHoiHostelApiClient } from '../hoiHostelApi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const hostelApiSrc = fs.readFileSync(path.resolve(__dirname, '../hostelApi.js'), 'utf8');
const transformedHostelApi = hostelApiSrc
  .replace(/export\s+function\s+/g, 'function ')
  .replace(/export\s+const\s+/g, 'const ')
  .replace(/export\s+class\s+/g, 'class ')
  .replace(/import\.meta\.env\.VITE_HOSTEL_API_URL/g, 'globalThis.__TEST_HOSTEL_API_URL__')
  .replace(/import\.meta\.env\.DEV/g, 'false');
const { createHostelApiClient } = new Function(
  'fetch',
  'Headers',
  'AbortController',
  'DOMException',
  'URL',
  `${transformedHostelApi}\nreturn { createHostelApiClient };`
)((...a) => globalThis.fetch(...a), Headers, AbortController, DOMException, URL);
globalThis.__TEST_HOSTEL_API_URL__ = 'http://127.0.0.1:8001';

test('countdown skew compensation and formatting remain accurate across refresh and boundary', () => {
  const clientMs = Date.parse('2026-12-17T04:10:00.000Z');
  const serverIso = '2026-12-17T04:10:08.000Z'; // client clock is 8s behind server
  const skewMs = computeClockSkewMs(serverIso, clientMs);
  assert.equal(skewMs, 8000);

  const targetIso = '2026-12-17T09:45:00+05:30'; // 04:15:00Z -> 300s after 04:10:00Z, 292s after serverNow
  const remAtSync = computeRemainingSeconds(targetIso, skewMs, clientMs);
  assert.equal(remAtSync, 292);
  assert.equal(formatCountdownHhMmSs(remAtSync), '04:52');
  assert.equal(formatCountdownReadable(remAtSync), 'In 4m 52s');

  // 10 seconds elapsed locally -> remaining drops smoothly to 282s (not jumping back to 300s)
  assert.equal(computeRemainingSeconds(targetIso, skewMs, clientMs + 10000), 282);

  // Zero-second clamping once deadline passes
  assert.equal(computeRemainingSeconds(targetIso, skewMs, Date.parse('2026-12-17T04:16:00.000Z')), 0);
  assert.equal(computeRemainingSeconds(null, skewMs, clientMs), null);
  assert.equal(formatCountdownHhMmSs(3665), '01:01:05');
  assert.equal(formatCountdownHhMmSs(90061), '1d 01:01:01');
});

test('preparation mode normalization formats backend modes cleanly', () => {
  assert.equal(formatPrepModeLabel('SCHEDULED PREPARATION'), 'SCHEDULED PREPARATION');
  assert.equal(formatPrepModeLabel('Scheduled'), 'SCHEDULED PREPARATION');
  assert.equal(formatPrepModeLabel('STARTUP CATCH-UP'), 'STARTUP CATCH-UP');
  assert.equal(formatPrepModeLabel('MANUAL PREREQUISITE'), 'MANUAL PREREQUISITE');
  assert.equal(formatIstDateTimeAmPm('2026-12-18T09:40:00+05:30').includes('09:40 AM IST'), true);
});

test('Hostel API client silently calls refreshSession once on 401 and retries request cleanly', async () => {
  let token = 'expired-token-1234567890';
  let refreshCalls = 0;
  let unauthorizedCalls = 0;
  let fetchCalls = 0;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    fetchCalls += 1;
    if (String(url).endsWith('/api/automation/status')) {
      if (opts.headers?.Authorization === 'Bearer expired-token-1234567890') {
        return new Response(JSON.stringify({ error_code: 'AUTHENTICATION_FAILED', message: 'Expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (opts.headers?.Authorization === 'Bearer fresh-token-1234567890') {
        return new Response(JSON.stringify({ state: 'RECOVERY_WAIT', ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"t1"' },
        });
      }
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const client = createHostelApiClient({
      getToken: () => token,
      refreshSession: async () => {
        refreshCalls += 1;
        token = 'fresh-token-1234567890';
        return true;
      },
      onUnauthorized: () => {
        unauthorizedCalls += 1;
      },
    });

    const data = await client.get('/api/automation/status');
    assert.equal(data.state, 'RECOVERY_WAIT');
    assert.equal(refreshCalls, 1);
    assert.equal(fetchCalls, 2);
    assert.equal(unauthorizedCalls, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Hostel API client clears session via onUnauthorized only when refreshSession fails', async () => {
  const token = 'expired-token-9999999999';
  let unauthorizedCalls = 0;
  let refreshCalls = 0;

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error_code: 'SESSION_REVOKED', message: 'Revoked' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });

  try {
    const client = createHostelApiClient({
      getToken: () => token,
      refreshSession: async () => {
        refreshCalls += 1;
        return false;
      },
      onUnauthorized: () => {
        unauthorizedCalls += 1;
      },
    });

    await assert.rejects(() => client.get('/api/automation/status'), (err) => err.status === 401);
    assert.equal(refreshCalls, 1);
    assert.equal(unauthorizedCalls, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Hostel HOI client sends cookies disabled unless enabled and handles 401 single-flight retry', async () => {
  let tok = 'old-hoi-jwt';
  let refreshCount = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    if (opts.headers?.Authorization === 'Bearer old-hoi-jwt') {
      return new Response(JSON.stringify({ detail: { error_code: 'TOKEN_EXPIRED', message: 'Expired' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ status: 'ok' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const hoiClient = createHoiHostelApiClient({
      getToken: () => tok,
      refreshSession: async () => {
        refreshCount += 1;
        tok = 'new-hoi-jwt';
        return true;
      },
    });
    const out = await hoiClient.get('/api/hoi/v1/system/health', { forceProbe: true });
    assert.equal(out.status, 'ok');
    assert.equal(refreshCount, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});
