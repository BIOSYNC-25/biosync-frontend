import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CIRCUIT_OPEN_IDLE_POLL_MS,
  FALLBACK_IDLE_MS,
  SSE_CIRCUIT_COOLDOWN_1_MS,
  SSE_CIRCUIT_COOLDOWN_2_MS,
  SSE_CIRCUIT_FAILURE_THRESHOLD,
  classifyStreamFailure,
  computeReconnectDelayMs,
  computeSessionScopeId,
  createSseFrameParser,
  diffRevisionVectors,
  evaluateCircuitTransition,
  parseRetryAfterMs,
} from '../sseStreamParser.js';

test('SSE frame parser reassembles split UTF-8 chunks, comments, and multiple events', () => {
  const events = [];
  const comments = [];
  const parser = createSseFrameParser({
    onEvent: (ev) => events.push(ev),
    onComment: (c) => comments.push(c),
  });

  parser.feed('id: 1\nevent: STREAM_READY\ndata: {"event_');
  assert.equal(events.length, 0);
  parser.feed('seq":1}\n\n: keepalive\r\n\r\n');
  assert.equal(events.length, 1);
  assert.equal(comments.length, 1);
  assert.equal(events[0].id, 1);
  assert.equal(events[0].event, 'STREAM_READY');
  assert.deepEqual(events[0].data, { event_seq: 1 });

  parser.feed('id: 2\nevent: ROSTER_UPDATED\ndata: {"sync_revision":9}\n\n');
  assert.equal(events.length, 2);
  assert.equal(events[1].id, 2);
  assert.equal(events[1].event, 'ROSTER_UPDATED');
  assert.equal(events[1].data.sync_revision, 9);
});

test('Session scope ID groups same-user/env tabs cleanly while isolating distinct users and environments', () => {
  const s1 = computeSessionScopeId({
    baseUrl: 'https://nonvitally-unfrosty-sindy.ngrok-free.dev',
    username: 'hostel_admin',
  });
  const s1Tab2 = computeSessionScopeId({
    baseUrl: 'https://nonvitally-unfrosty-sindy.ngrok-free.dev',
    username: 'hostel_admin',
  });
  const s2 = computeSessionScopeId({
    baseUrl: 'https://nonvitally-unfrosty-sindy.ngrok-free.dev',
    username: 'other_admin',
  });
  const s3 = computeSessionScopeId({
    baseUrl: '/__hostel_api',
    username: 'hostel_admin',
  });
  assert.equal(s1, s1Tab2);
  assert.notEqual(s1, s2);
  assert.notEqual(s1, s3);
  assert.equal(s1.startsWith('h'), true);
});

test('Reconnect delay uses bounded exponential backoff schedule with jitter', () => {
  assert.equal(computeReconnectDelayMs(0, 0), 1000);
  assert.equal(computeReconnectDelayMs(1, 0), 2000);
  assert.equal(computeReconnectDelayMs(2, 0), 5000);
  assert.equal(computeReconnectDelayMs(5, 0), 60000);
  assert.equal(computeReconnectDelayMs(99, 0), 60000);
  const withJitter = computeReconnectDelayMs(2, 0.2, () => 0.5);
  assert.equal(withJitter, 5500);
});

test('diffRevisionVectors detects selective deltas and full catchup on seq_reset/overflow', () => {
  const base = {
    sync_revision: 10,
    sync_status: 'IN_SYNC',
    device_registry_revision: 31,
    latest_sdk_job: 'job_1:COMPLETED',
    automation_config_rev: 2,
    automation_scope_rev: 1,
    latest_automation_cycle: null,
    latest_report_job: 'rjob_1:COMPLETED',
  };
  assert.deepEqual(diffRevisionVectors(base, { ...base }), []);
  assert.deepEqual(diffRevisionVectors(base, { ...base, device_registry_revision: 32 }), [
    'DEVICE_REGISTRY_UPDATED',
  ]);
  const full = diffRevisionVectors(base, base, { forceFullCatchup: true });
  assert.equal(full.includes('ROSTER_UPDATED'), true);
  assert.equal(full.includes('AUTOMATION_UPDATED'), true);
  assert.equal(full.includes('REPORT_UPDATED'), true);
});

test('Circuit breaker opens after threshold failures with 15-30m cooldown and 600s idle fallback', () => {
  let state = { consecutiveFailures: 0, circuitOpenRounds: 0 };
  for (let i = 0; i < SSE_CIRCUIT_FAILURE_THRESHOLD - 1; i += 1) {
    state = evaluateCircuitTransition(state, {}, { randomFn: () => 0 });
    assert.equal(state.circuitOpen, false);
    assert.equal(state.fallbackPollIntervalMs, FALLBACK_IDLE_MS);
  }
  // 5th consecutive failure activates circuit breaker (round 1 -> 15 min cooldown, 600s poll)
  const open1 = evaluateCircuitTransition(state, {}, { randomFn: () => 0 });
  assert.equal(open1.circuitOpen, true);
  assert.equal(open1.mode, 'CIRCUIT_OPEN');
  assert.equal(open1.nextReconnectDelayMs, SSE_CIRCUIT_COOLDOWN_1_MS);
  assert.equal(open1.fallbackPollIntervalMs, CIRCUIT_OPEN_IDLE_POLL_MS);

  // Subsequent prolonged failure steps to 30 min cooldown
  const open2 = evaluateCircuitTransition(open1, {}, { randomFn: () => 0 });
  assert.equal(open2.circuitOpen, true);
  assert.equal(open2.nextReconnectDelayMs, SSE_CIRCUIT_COOLDOWN_2_MS);
});

test('Auth failures, ngrok quota exhaustion, and Retry-After headers stop retry storms', () => {
  const authMeta = classifyStreamFailure({ status: 401, message: 'Unauthorized' });
  const authRes = evaluateCircuitTransition({ consecutiveFailures: 0, circuitOpenRounds: 0 }, authMeta);
  assert.equal(authRes.mode, 'AUTH_STOPPED');
  assert.equal(authRes.nextReconnectDelayMs, null);
  assert.equal(authRes.fallbackPollIntervalMs, null);

  const quotaMeta = classifyStreamFailure({
    status: 402,
    bodyText: 'ERR_NGROK_3200 Monthly bandwidth quota exceeded',
  });
  const quotaRes = evaluateCircuitTransition({ consecutiveFailures: 0, circuitOpenRounds: 0 }, quotaMeta);
  assert.equal(quotaRes.mode, 'QUOTA_EXHAUSTED');
  assert.equal(quotaRes.circuitOpen, true);
  assert.equal(quotaRes.nextReconnectDelayMs, null);
  assert.equal(quotaRes.fallbackPollIntervalMs, null);

  const rateMeta = classifyStreamFailure({
    status: 429,
    retryAfter: '1200',
  });
  const rateRes = evaluateCircuitTransition({ consecutiveFailures: 0, circuitOpenRounds: 0 }, rateMeta);
  assert.equal(rateRes.circuitOpen, true);
  assert.equal(rateRes.nextReconnectDelayMs, 1200000);
  assert.equal(parseRetryAfterMs('45'), 45000);
});
