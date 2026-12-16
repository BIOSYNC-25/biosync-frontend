import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDateQueryParams,
  confidenceBadgeMeta,
  deviceStateMeta,
  formatNumber,
  formatPct,
  severityBadgeMeta,
} from '../hoiAnalyticsUtils.js';
import { isHostelHoiFeatureEnabled } from '../hoiHostelApi.js';

test('formatPct never converts null/undefined denominators to 0% or 100%', () => {
  assert.equal(formatPct(null), 'UNAVAILABLE');
  assert.equal(formatPct(undefined), 'UNAVAILABLE');
  assert.equal(formatPct(Number.NaN), 'UNAVAILABLE');
  assert.equal(formatPct(0), '0.00%');
  assert.equal(formatPct(84.5), '84.50%');
});

test('confidenceBadgeMeta and deviceStateMeta classify all expected statuses', () => {
  assert.equal(confidenceBadgeMeta('VERIFIED').label, 'VERIFIED');
  assert.equal(confidenceBadgeMeta('PROVISIONAL').label, 'PROVISIONAL');
  assert.equal(confidenceBadgeMeta('HOSTEL_PENDING').label, 'INTEGRATION PENDING');
  assert.equal(confidenceBadgeMeta('UNKNOWN_X').label, 'UNAVAILABLE');
  assert.equal(deviceStateMeta('offline_recently_verified').label, 'Offline (Verified)');
  assert.equal(deviceStateMeta('administratively_excluded').label, 'Excluded');
  assert.equal(severityBadgeMeta('critical').label, 'CRITICAL');
});

test('buildDateQueryParams serializes preset and custom ranges cleanly', () => {
  const p1 = buildDateQueryParams({ preset: 'current_month' });
  assert.equal(p1.get('date_range'), 'current_month');
  assert.equal(p1.get('start_date'), null);

  const p2 = buildDateQueryParams({ preset: 'custom', startDate: '2026-09-01', endDate: '2026-09-30' });
  assert.equal(p2.get('date_range'), 'custom');
  assert.equal(p2.get('start_date'), '2026-09-01');
  assert.equal(p2.get('end_date'), '2026-09-30');
});

test('formatNumber formats Indian locale numbers and preserves unavailable placeholders', () => {
  assert.equal(formatNumber(null), '—');
  assert.equal(formatNumber(5836), '5,836');
});

test('Hostel HOI feature flag defaults to false during Stage 1', () => {
  assert.equal(isHostelHoiFeatureEnabled(), false);
});
