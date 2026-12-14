import assert from 'node:assert/strict';
import test from 'node:test';

// Replicates the unified eligibility counting logic shared across HostelAutomationDeviceSelection & HostelAutomationStatusPanel
function computeUnifiedDeviceMetrics(devices, includedIds, coveredDeviceNames) {
  const includedSet = new Set(includedIds);
  const coveredSet = new Set(coveredDeviceNames.map((n) => n.toUpperCase()));

  const registered = devices.length;
  const enabled = devices.filter((d) => d.is_enabled).length;
  const disabled = registered - enabled;
  const eligibleDevices = devices.filter((d) => Boolean(d.eligible_for_automation));
  const eligible = eligibleDevices.length;
  const ineligible = registered - eligible;
  const selectedTargets = eligibleDevices.filter((d) => includedSet.has(d.device_id));
  const selected = selectedTargets.length;
  const coveredToday = selectedTargets.filter((d) => coveredSet.has(d.name.toUpperCase())).length;
  const uncoveredToday = Math.max(0, selected - coveredToday);
  const coveragePct = selected > 0 ? Math.round((coveredToday / selected) * 1000) / 10 : 0;

  return {
    registered,
    enabled,
    disabled,
    eligible,
    ineligible,
    selected,
    coveredToday,
    uncoveredToday,
    coveragePct,
  };
}

test('Unified Hostel Automation eligibility reconciles registered, enabled, eligible, and covered counts without 16-vs-5 drift', () => {
  const devices = [
    { device_id: 'dev_1', name: 'BH1 GF', is_enabled: true, eligible_for_automation: true },
    { device_id: 'dev_2', name: 'BH1 FF', is_enabled: true, eligible_for_automation: true },
    { device_id: 'dev_3', name: 'BH1 NF FF', is_enabled: true, eligible_for_automation: true },
    { device_id: 'dev_4', name: 'BH1 SF', is_enabled: true, eligible_for_automation: false }, // unauthorized endpoint
    { device_id: 'dev_5', name: 'BH2 GF', is_enabled: true, eligible_for_automation: false }, // inactive worksheets
    { device_id: 'dev_6', name: 'GH1 GF', is_enabled: false, eligible_for_automation: false }, // disabled
  ];

  // Even if legacy config listed all enabled/all IDs, ineffective targets never inflate SELECTED TARGETS
  const metrics = computeUnifiedDeviceMetrics(
    devices,
    devices.map((d) => d.device_id),
    ['BH1 GF', 'BH1 FF']
  );

  assert.equal(metrics.registered, 6);
  assert.equal(metrics.enabled, 5);
  assert.equal(metrics.disabled, 1);
  assert.equal(metrics.eligible, 3);
  assert.equal(metrics.ineligible, 3);
  assert.equal(metrics.selected, 3);
  assert.equal(metrics.coveredToday, 2);
  assert.equal(metrics.uncoveredToday, 1);
  assert.equal(metrics.coveragePct, 66.7);
});
