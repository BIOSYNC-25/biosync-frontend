import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReconnectDelayMs,
  computeSessionScopeId,
  createSseFrameParser,
  diffRevisionVectors,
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
