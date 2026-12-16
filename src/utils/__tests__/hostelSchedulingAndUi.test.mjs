import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HOUR_12_OPTIONS,
  MINUTE_OPTIONS,
  amPmPartsToHhmm,
  computeNextScheduledPreview,
  formatHhmmAmPm,
  formatIstAmPm,
  formatIstTimeAmPm,
  hhmmToAmPmParts,
  mapPrepLifecycleLabel,
  normalizeSlotsFromConfig,
  reconcilePunchCounters,
} from '../hostelTimeUtils.js';

test('HOUR_12_OPTIONS and MINUTE_OPTIONS have complete ranges', () => {
  assert.equal(HOUR_12_OPTIONS.length, 12);
  assert.equal(HOUR_12_OPTIONS[0], '01');
  assert.equal(HOUR_12_OPTIONS[11], '12');
  assert.equal(MINUTE_OPTIONS.length, 60);
  assert.equal(MINUTE_OPTIONS[0], '00');
  assert.equal(MINUTE_OPTIONS[59], '59');
});

test('12-hour AM/PM <-> 24-hour HH:MM conversions handle midnight and noon accurately', () => {
  const cases = [
    ['00:00', { hour12: '12', minute: '00', period: 'AM' }, '12:00 AM'],
    ['00:04', { hour12: '12', minute: '04', period: 'AM' }, '12:04 AM'],
    ['08:55', { hour12: '08', minute: '55', period: 'AM' }, '08:55 AM'],
    ['12:00', { hour12: '12', minute: '00', period: 'PM' }, '12:00 PM'],
    ['12:30', { hour12: '12', minute: '30', period: 'PM' }, '12:30 PM'],
    ['14:00', { hour12: '02', minute: '00', period: 'PM' }, '02:00 PM'],
    ['21:15', { hour12: '09', minute: '15', period: 'PM' }, '09:15 PM'],
    ['23:59', { hour12: '11', minute: '59', period: 'PM' }, '11:59 PM'],
  ];

  for (const [hhmm, parts, formatted] of cases) {
    assert.deepEqual(hhmmToAmPmParts(hhmm), parts);
    assert.equal(amPmPartsToHhmm(parts.hour12, parts.minute, parts.period), hhmm);
    assert.equal(formatHhmmAmPm(hhmm), formatted);
  }

  assert.equal(hhmmToAmPmParts('24:00'), null);
  assert.equal(amPmPartsToHhmm('0', '00', 'AM'), null);
  assert.equal(amPmPartsToHhmm('13', '00', 'PM'), null);
  assert.equal(amPmPartsToHhmm('09', '60', 'AM'), null);
  assert.equal(amPmPartsToHhmm('09', '15', 'NOON'), null);
});

test('formatIstAmPm and formatIstTimeAmPm format ISO timestamps in 12-hour IST', () => {
  const iso = '2026-12-16T21:15:00+05:30';
  const full = formatIstAmPm(iso);
  const timeOnly = formatIstTimeAmPm(iso);
  assert.match(full, /09:15:00\s*PM IST/i);
  assert.match(timeOnly, /09:15\s*PM IST/i);
  assert.equal(formatIstAmPm(null), '—');
});

test('normalizeSlotsFromConfig combines enabled and disabled slots deterministically', () => {
  const fromLists = normalizeSlotsFromConfig({
    retrieval_times: ['21:15', '09:00'],
    disabled_retrieval_times: ['14:00', '09:00'], // 09:00 is enabled; duplicate ignored
  });
  assert.deepEqual(fromLists, [
    { time_hhmm: '09:00', enabled: true },
    { time_hhmm: '14:00', enabled: false },
    { time_hhmm: '21:15', enabled: true },
  ]);

  const fromSlots = normalizeSlotsFromConfig({
    slots: [
      { time_hhmm: '21:30', enabled: false },
      { time_hhmm: '00:00', enabled: true },
    ],
  });
  assert.deepEqual(fromSlots, [
    { time_hhmm: '00:00', enabled: true },
    { time_hhmm: '21:30', enabled: false },
  ]);
});

test('computeNextScheduledPreview calculates 5-minute daily preparation and midnight wrap-around', () => {
  // 2026-12-16 08:30:00 IST -> before 08:55 AM prep & 09:00 AM first run
  const morningNow = Date.parse('2026-12-16T08:30:00+05:30');
  const morningPreview = computeNextScheduledPreview({
    slots: [
      { time_hhmm: '09:00', enabled: true },
      { time_hhmm: '14:00', enabled: false },
      { time_hhmm: '21:15', enabled: true },
    ],
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    leadMinutes: 5,
    requestedEnabled: true,
    nowMs: morningNow,
  });
  assert.equal(morningPreview.nextRunDateIso, '2026-12-16');
  assert.equal(morningPreview.nextRunAmPm, '09:00 AM IST');
  assert.equal(morningPreview.nextPrepDateIso, '2026-12-16');
  assert.equal(morningPreview.nextPrepAmPm, '08:55 AM IST');
  assert.equal(morningPreview.prepCrossesMidnight, false);

  // Midnight 12:04 AM run on 2026-12-17 -> 5m lead prep is 2026-12-16 11:59 PM IST
  const lateEvening = Date.parse('2026-12-16T22:00:00+05:30');
  const midnightPreview = computeNextScheduledPreview({
    slots: [{ time_hhmm: '00:04', enabled: true }],
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    leadMinutes: 5,
    requestedEnabled: true,
    nowMs: lateEvening,
  });
  assert.equal(midnightPreview.nextRunDateIso, '2026-12-17');
  assert.equal(midnightPreview.nextRunAmPm, '12:04 AM IST');
  assert.equal(midnightPreview.nextPrepDateIso, '2026-12-16');
  assert.equal(midnightPreview.nextPrepAmPm, '11:59 PM IST');
  assert.equal(midnightPreview.prepCrossesMidnight, true);

  // Empty active slots guard
  const emptyPreview = computeNextScheduledPreview({
    slots: [{ time_hhmm: '09:00', enabled: false }],
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    leadMinutes: 5,
    requestedEnabled: true,
    nowMs: morningNow,
  });
  assert.equal(emptyPreview.hasSchedule, false);
  assert.equal(emptyPreview.nextRunAmPm, 'NO ACTIVE SLOTS');
});

test('mapPrepLifecycleLabel maps all Section 20 lifecycle states cleanly', () => {
  assert.equal(
    mapPrepLifecycleLabel({ lifecycle_state: 'PREPARED_CURRENT_DAY_DATA_PRESERVED' }),
    'PREPARED — CURRENT-DAY DATA PRESERVED'
  );
  assert.equal(mapPrepLifecycleLabel({ lifecycle_state: 'READY' }), 'READY');
  assert.equal(mapPrepLifecycleLabel({ lifecycle_state: 'OVERDUE' }), 'OVERDUE');
  assert.equal(mapPrepLifecycleLabel({ lifecycle_state: 'BACKUP_VERIFIED' }), 'BACKUP VERIFIED');
  assert.equal(mapPrepLifecycleLabel({ lifecycle_state: 'FAILED' }), 'FAILED');
});

test('reconcilePunchCounters verifies exact mutually exclusive accounting equation', () => {
  const reconciled = reconcilePunchCounters({
    total_raw_buffer_records: 5000,
    target_date_punches: 964,
    newly_matched_punches: 120,
    previously_processed_punches: 740,
    duplicate_matched_punches: 40,
    unknown_unmatched_punches: 64,
    ambiguous_punches: 0,
    malformed_punches: 0,
    buffer_duplicate_punches: 15,
  });
  assert.equal(reconciled.totalMatched, 860);
  assert.equal(reconciled.totalDuplicatesIgnored, 55);
  assert.equal(reconciled.equationBalanced, true);
});
