import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  RefreshCw,
  Search,
  Server,
  Square,
  AlertTriangle,
} from 'lucide-react';

function buildGroupStats(hostelGroups, devices, includedSet) {
  return hostelGroups.map((group) => {
    const groupDevices = devices.filter(
      (d) => (d.hostel_group || '').toUpperCase() === group.toUpperCase()
    );
    const eligible = groupDevices.filter((d) => Boolean(d.eligible_for_automation));
    const selected = eligible.filter((d) => includedSet.has(d.device_id));
    return {
      group,
      total: groupDevices.length,
      eligible: eligible.length,
      selected: selected.length,
      allSelected: eligible.length > 0 && selected.length === eligible.length,
      partial: selected.length > 0 && selected.length < eligible.length,
    };
  });
}

export default function HostelAutomationDeviceSelection({
  scopeData,
  telemetry,
  onSaveScope,
  onRefresh,
  saving = false,
  saveFeedback = null,
}) {
  const scopeMeta = scopeData?.scope || null;
  const devices = scopeData?.devices || [];
  const hostelGroups = scopeData?.hostel_groups || [];

  const [policyMode, setPolicyMode] = useState('all');
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [localError, setLocalError] = useState('');

  // Sync local editor state when backend scope payload refreshes
  useEffect(() => {
    if (!scopeMeta) return;
    const mode = scopeMeta.policy_mode || 'all';
    setPolicyMode(mode);
    setSelectedGroups(scopeMeta.selected_groups || []);

    const excluded = new Set(scopeMeta.excluded_device_ids || []);
    const eligibleIds = devices
      .filter((d) => Boolean(d.eligible_for_automation))
      .map((d) => d.device_id);

    if (mode === 'all') {
      setSelectedIds(eligibleIds.filter((id) => !excluded.has(id)));
    } else {
      const inc = new Set(scopeMeta.included_device_ids || []);
      setSelectedIds(eligibleIds.filter((id) => inc.has(id) && !excluded.has(id)));
    }
    setLocalError('');
  }, [scopeMeta, devices]);

  const includedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const coveredSet = useMemo(
    () => new Set((telemetry?.daily_covered_devices || []).map((n) => n.toUpperCase())),
    [telemetry]
  );
  const noLogSet = useMemo(
    () => new Set((telemetry?.no_log_devices || []).map((n) => n.toUpperCase())),
    [telemetry]
  );
  const pendingSet = useMemo(
    () => new Set((telemetry?.latest_schedule_pending_devices || []).map((n) => n.toUpperCase())),
    [telemetry]
  );

  const serverBaselineSet = useMemo(() => {
    if (!scopeMeta) return new Set();
    const excluded = new Set(scopeMeta.excluded_device_ids || []);
    const eligible = devices.filter((d) => Boolean(d.eligible_for_automation)).map((d) => d.device_id);
    if ((scopeMeta.policy_mode || 'all') === 'all') {
      return new Set(eligible.filter((id) => !excluded.has(id)));
    }
    const inc = new Set(scopeMeta.included_device_ids || []);
    return new Set(eligible.filter((id) => inc.has(id) && !excluded.has(id)));
  }, [scopeMeta, devices]);

  const isDirty = useMemo(() => {
    if (!scopeMeta) return false;
    if (policyMode !== (scopeMeta.policy_mode || 'all')) return true;
    if (selectedIds.length !== serverBaselineSet.size) return true;
    for (const id of selectedIds) {
      if (!serverBaselineSet.has(id)) return true;
    }
    return false;
  }, [policyMode, selectedIds, serverBaselineSet, scopeMeta]);

  const stats = useMemo(() => {
    const registered = devices.length;
    const enabled = devices.filter((d) => d.is_enabled).length;
    const eligible = devices.filter((d) => Boolean(d.eligible_for_automation)).length;
    const ineligible = Math.max(0, registered - eligible);
    const selected = devices.filter((d) => Boolean(d.eligible_for_automation) && includedSet.has(d.device_id)).length;
    const excluded = Math.max(0, eligible - selected);
    const awaitingRecovery = telemetry?.latest_schedule_pending_count ?? 0;
    const fetchedToday = telemetry?.daily_covered_count ?? 0;
    return { registered, enabled, eligible, ineligible, selected, excluded, awaitingRecovery, fetchedToday };
  }, [devices, includedSet, telemetry]);

  const groupCards = useMemo(
    () => buildGroupStats(hostelGroups, devices, includedSet),
    [hostelGroups, devices, includedSet]
  );

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((dev) => {
      if (groupFilter !== 'ALL' && (dev.hostel_group || '').toUpperCase() !== groupFilter) {
        return false;
      }
      const isSelected = Boolean(dev.eligible_for_automation) && includedSet.has(dev.device_id);
      const upperName = (dev.name || '').toUpperCase();
      const isPending = pendingSet.has(upperName);
      const isFetched = coveredSet.has(upperName);
      if (stateFilter === 'SELECTED' && !isSelected) return false;
      if (stateFilter === 'EXCLUDED' && (!dev.eligible_for_automation || isSelected)) return false;
      if (stateFilter === 'DISABLED' && dev.eligible_for_automation) return false;
      if (stateFilter === 'PENDING' && !isPending) return false;
      if (stateFilter === 'FETCHED' && !isFetched) return false;

      if (!q) return true;
      const hay = [
        dev.name,
        dev.ip,
        dev.hostel_group,
        dev.floor || '',
        ...(dev.sheets || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [devices, groupFilter, stateFilter, searchQuery, includedSet, pendingSet, coveredSet]);

  const syncSelectedGroupsFromIds = (nextIds) => {
    const nextSet = new Set(nextIds);
    const activeGroups = hostelGroups.filter((grp) => {
      const grpEligible = devices.filter(
        (d) => (d.hostel_group || '').toUpperCase() === grp.toUpperCase() && Boolean(d.eligible_for_automation)
      );
      return grpEligible.length > 0 && grpEligible.every((d) => nextSet.has(d.device_id));
    });
    setSelectedGroups(activeGroups);
  };

  const toggleGroupCard = (group) => {
    setLocalError('');
    const grpEligible = devices
      .filter((d) => (d.hostel_group || '').toUpperCase() === group.toUpperCase() && Boolean(d.eligible_for_automation))
      .map((d) => d.device_id);
    if (grpEligible.length === 0) return;

    const allCurrentlyIn = grpEligible.every((id) => includedSet.has(id));
    const nextSet = new Set(includedSet);
    if (allCurrentlyIn) {
      grpEligible.forEach((id) => nextSet.delete(id));
    } else {
      grpEligible.forEach((id) => nextSet.add(id));
    }
    const nextList = Array.from(nextSet);
    setPolicyMode('custom');
    setSelectedIds(nextList);
    syncSelectedGroupsFromIds(nextList);
  };

  const toggleSingleDevice = (dev) => {
    if (!dev.eligible_for_automation) return;
    setLocalError('');
    const nextSet = new Set(includedSet);
    if (nextSet.has(dev.device_id)) {
      nextSet.delete(dev.device_id);
    } else {
      nextSet.add(dev.device_id);
    }
    const nextList = Array.from(nextSet);
    setPolicyMode('custom');
    setSelectedIds(nextList);
    syncSelectedGroupsFromIds(nextList);
  };

  const selectAllVisible = () => {
    setLocalError('');
    const nextSet = new Set(includedSet);
    filteredDevices.forEach((d) => {
      if (d.eligible_for_automation) nextSet.add(d.device_id);
    });
    const nextList = Array.from(nextSet);
    setPolicyMode('custom');
    setSelectedIds(nextList);
    syncSelectedGroupsFromIds(nextList);
  };

  const deselectAllVisible = () => {
    setLocalError('');
    const nextSet = new Set(includedSet);
    filteredDevices.forEach((d) => nextSet.delete(d.device_id));
    const nextList = Array.from(nextSet);
    setPolicyMode('custom');
    setSelectedIds(nextList);
    syncSelectedGroupsFromIds(nextList);
  };

  const selectAllDevices = () => {
    setLocalError('');
    const allEligible = devices.filter((d) => Boolean(d.eligible_for_automation)).map((d) => d.device_id);
    setPolicyMode('all');
    setSelectedGroups([...hostelGroups]);
    setSelectedIds(allEligible);
  };

  const deselectAllDevices = () => {
    setLocalError('');
    setPolicyMode('custom');
    setSelectedGroups([]);
    setSelectedIds([]);
  };

  const handleSave = async () => {
    const eligibleSelected = devices
      .filter((d) => Boolean(d.eligible_for_automation) && includedSet.has(d.device_id))
      .map((d) => d.device_id);
    if (eligibleSelected.length === 0) {
      setLocalError('Select at least one eligible device before saving device scope.');
      return;
    }
    setLocalError('');
    const eligibleAll = devices.filter((d) => Boolean(d.eligible_for_automation)).map((d) => d.device_id);
    const effectiveMode =
      policyMode === 'all' && eligibleSelected.length === eligibleAll.length ? 'all' : 'custom';

    const excludedIds =
      effectiveMode === 'custom'
        ? eligibleAll.filter((id) => !includedSet.has(id))
        : [];

    await onSaveScope({
      expected_scope_revision: scopeMeta?.scope_revision || 1,
      expected_registry_revision: scopeMeta?.registry_revision ?? null,
      policy_mode: effectiveMode,
      selected_groups: effectiveMode === 'all' ? [] : selectedGroups,
      included_device_ids: effectiveMode === 'all' ? [] : eligibleSelected,
      excluded_device_ids: excludedIds,
    });
  };

  return (
    <section
      aria-label="Automation Device Selection"
      style={{
        border: '1px solid #222',
        borderRadius: '2px',
        background: '#141414',
      }}
    >
      {/* Header Bar */}
      <div
        style={{
          padding: '1.1rem 1.5rem',
          borderBottom: '1px solid #222',
          background: '#1a1a1a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
          <Server size={16} color="#fff" />
          <h2
            style={{
              margin: 0,
              fontSize: '0.82rem',
              fontWeight: 900,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#fff',
            }}
          >
            AUTOMATION DEVICE SELECTION
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              padding: '0.25rem 0.55rem',
              borderRadius: '2px',
              background: '#0a0a0a',
              border: '1px solid #333',
              color: policyMode === 'all' ? '#d1d5db' : '#fff',
            }}
          >
            POLICY: {policyMode.toUpperCase()}
          </span>
          {scopeMeta && (
            <span
              style={{
                fontSize: '0.68rem',
                fontFamily: 'monospace',
                padding: '0.25rem 0.55rem',
                borderRadius: '2px',
                background: '#0a0a0a',
                border: '1px solid #262626',
                color: '#888',
              }}
            >
              SCOPE r{scopeMeta.scope_revision} · REG r{scopeMeta.registry_revision}
            </span>
          )}
        </div>
      </div>

      <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* 6 Summary Counters */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {[
            { label: 'REGISTERED', value: stats.registered, accent: '#e5e7eb' },
            { label: 'ENABLED', value: stats.enabled, accent: '#d1d5db' },
            { label: 'ELIGIBLE TARGETS', value: stats.eligible, accent: '#4ade80' },
            { label: isDirty ? 'SELECTED (UNSAVED)' : 'SELECTED', value: stats.selected, accent: '#fff' },
            { label: 'INELIGIBLE', value: stats.ineligible, accent: stats.ineligible > 0 ? '#fbbf24' : '#666' },
            { label: 'FETCHED TODAY', value: stats.fetchedToday, accent: '#60a5fa' },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                background: '#0a0a0a',
                border: '1px solid #222',
                borderRadius: '2px',
                padding: '0.85rem 1rem',
              }}
            >
              <div
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  letterSpacing: '0.11em',
                  color: '#777',
                  textTransform: 'uppercase',
                  marginBottom: '0.35rem',
                }}
              >
                {stat.label}
              </div>
              <div
                style={{
                  fontSize: '1.3rem',
                  fontWeight: 900,
                  fontFamily: 'monospace',
                  color: stat.accent,
                }}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* HOSTEL GROUP BULK SELECTION */}
        <div>
          <div
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#9ca3af',
              marginBottom: '0.6rem',
            }}
          >
            HOSTEL GROUP BULK SELECTION
          </div>
          {groupCards.length === 0 ? (
            <div
              style={{
                padding: '0.85rem 1rem',
                background: '#0a0a0a',
                border: '1px solid #222',
                color: '#777',
                fontSize: '0.78rem',
              }}
            >
              No hostel groups discovered in device registry.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: '0.65rem',
              }}
            >
              {groupCards.map((gc) => (
                <button
                  key={gc.group}
                  type="button"
                  onClick={() => toggleGroupCard(gc.group)}
                  disabled={gc.eligible === 0}
                  style={{
                    textAlign: 'left',
                    padding: '0.8rem 0.95rem',
                    borderRadius: '2px',
                    cursor: gc.eligible === 0 ? 'not-allowed' : 'pointer',
                    background: gc.allSelected ? '#1f1f1f' : '#0a0a0a',
                    border: gc.allSelected
                      ? '1px solid #fff'
                      : gc.partial
                      ? '1px solid #888'
                      : '1px solid #262626',
                    color: '#fff',
                    opacity: gc.eligible === 0 ? 0.5 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 900, letterSpacing: '0.09em' }}>
                      {gc.group}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: '#888', marginTop: '0.2rem', fontFamily: 'monospace' }}>
                      {gc.selected}/{gc.eligible} eligible ({gc.total} reg)
                    </div>
                  </div>
                  <div style={{ color: gc.allSelected ? '#fff' : gc.partial ? '#d1d5db' : '#555' }}>
                    {gc.allSelected ? <CheckSquare size={17} /> : <Square size={17} />}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Filters + Bulk Action Row */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.85rem',
            background: '#0a0a0a',
            border: '1px solid #222',
            borderRadius: '2px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', flex: '1 1 320px' }}>
            <div style={{ position: 'relative', flex: '1 1 180px', minWidth: '170px' }}>
              <Search
                size={14}
                color="#666"
                style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                aria-label="Filter automation devices"
                placeholder="Search device, IP, floor or sheet..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  background: '#141414',
                  border: '1px solid #2c2c2c',
                  borderRadius: '2px',
                  color: '#fff',
                  padding: '0.45rem 0.65rem 0.45rem 2rem',
                  fontSize: '0.76rem',
                }}
              />
            </div>

            <select
              aria-label="Filter by hostel group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              style={{
                background: '#141414',
                border: '1px solid #2c2c2c',
                borderRadius: '2px',
                color: '#e5e7eb',
                padding: '0.45rem 0.65rem',
                fontSize: '0.73rem',
                textTransform: 'uppercase',
              }}
            >
              <option value="ALL">ALL GROUPS</option>
              {hostelGroups.map((g) => (
                <option key={g} value={g.toUpperCase()}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by selection state"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              style={{
                background: '#141414',
                border: '1px solid #2c2c2c',
                borderRadius: '2px',
                color: '#e5e7eb',
                padding: '0.45rem 0.65rem',
                fontSize: '0.73rem',
                textTransform: 'uppercase',
              }}
            >
              <option value="ALL">ALL STATES</option>
              <option value="SELECTED">SELECTED</option>
              <option value="EXCLUDED">EXCLUDED</option>
              <option value="PENDING">PENDING RECOVERY</option>
              <option value="FETCHED">FETCHED TODAY</option>
              <option value="DISABLED">DISABLED</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
            {[
              { label: 'SELECT ALL VISIBLE', onClick: selectAllVisible },
              { label: 'DESELECT ALL VISIBLE', onClick: deselectAllVisible },
              { label: 'SELECT ALL', onClick: selectAllDevices },
              { label: 'DESELECT ALL', onClick: deselectAllDevices },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={btn.onClick}
                style={{
                  background: '#1a1a1a',
                  border: '1px solid #2f2f2f',
                  borderRadius: '2px',
                  color: '#d1d5db',
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  padding: '0.45rem 0.7rem',
                  cursor: 'pointer',
                  textTransform: 'uppercase',
                }}
              >
                {btn.label}
              </button>
            ))}

            <button
              type="button"
              onClick={onRefresh}
              title="Refresh devices and scope state"
              style={{
                background: '#1a1a1a',
                border: '1px solid #2f2f2f',
                borderRadius: '2px',
                color: '#fff',
                fontSize: '0.67rem',
                fontWeight: 800,
                letterSpacing: '0.07em',
                padding: '0.45rem 0.75rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                textTransform: 'uppercase',
              }}
            >
              <RefreshCw size={12} />
              REFRESH
            </button>
          </div>
        </div>

        {/* Device Scope Table */}
        <div
          style={{
            border: '1px solid #222',
            borderRadius: '2px',
            overflowX: 'auto',
            background: '#0a0a0a',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
            <thead>
              <tr style={{ background: '#181818', borderBottom: '1px solid #222', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 0.75rem', width: '40px' }}>USE</th>
                <th style={{ padding: '0.65rem 0.75rem', fontSize: '0.67rem', letterSpacing: '0.09em', color: '#9ca3af' }}>DEVICE NAME</th>
                <th style={{ padding: '0.65rem 0.75rem', fontSize: '0.67rem', letterSpacing: '0.09em', color: '#9ca3af' }}>GROUP</th>
                <th style={{ padding: '0.65rem 0.75rem', fontSize: '0.67rem', letterSpacing: '0.09em', color: '#9ca3af' }}>FLOOR</th>
                <th style={{ padding: '0.65rem 0.75rem', fontSize: '0.67rem', letterSpacing: '0.09em', color: '#9ca3af' }}>MAPPINGS</th>
                <th style={{ padding: '0.65rem 0.75rem', fontSize: '0.67rem', letterSpacing: '0.09em', color: '#9ca3af' }}>IP : PORT</th>
                <th style={{ padding: '0.65rem 0.75rem', fontSize: '0.67rem', letterSpacing: '0.09em', color: '#9ca3af' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: '#777' }}>
                    No biometric devices match the current filters.
                  </td>
                </tr>
              ) : (
                filteredDevices.map((dev) => {
                  const isEligible = Boolean(dev.eligible_for_automation);
                  const isChecked = isEligible && includedSet.has(dev.device_id);
                  const upperName = (dev.name || '').toUpperCase();
                  const isPending = pendingSet.has(upperName);
                  const isNoLog = noLogSet.has(upperName);
                  const isFetched = coveredSet.has(upperName);

                  let statusText = 'IDLE';
                  let statusColor = '#888';
                  if (!dev.is_enabled) {
                    statusText = 'DISABLED';
                    statusColor = '#666';
                  } else if (!isEligible) {
                    statusText = 'INELIGIBLE';
                    statusColor = '#fbbf24';
                  } else if (isPending) {
                    statusText = 'PENDING RETRY';
                    statusColor = '#f87171';
                  } else if (isNoLog) {
                    statusText = 'NO LOG TODAY';
                    statusColor = '#d1d5db';
                  } else if (isFetched) {
                    statusText = 'FETCHED TODAY';
                    statusColor = '#4ade80';
                  }

                  return (
                    <tr
                      key={dev.device_id}
                      onClick={() => toggleSingleDevice(dev)}
                      title={dev.ineligibility_reason || ''}
                      style={{
                        borderBottom: '1px solid #1d1d1d',
                        cursor: isEligible ? 'pointer' : 'not-allowed',
                        background: isChecked ? 'rgba(255,255,255,0.03)' : 'transparent',
                        opacity: isEligible ? 1 : 0.55,
                      }}
                    >
                      <td style={{ padding: '0.65rem 0.75rem' }}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${dev.name}`}
                          checked={isChecked}
                          disabled={!isEligible}
                          onChange={() => {}}
                          style={{ accentColor: '#fff', cursor: isEligible ? 'pointer' : 'not-allowed' }}
                        />
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700, color: isPending ? '#f87171' : '#fff' }}>
                        <div>{dev.name}</div>
                        {dev.ineligibility_reason && (
                          <div style={{ fontSize: '0.62rem', color: '#fbbf24', fontWeight: 500, marginTop: '0.15rem' }}>
                            {dev.ineligibility_reason}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', color: '#d1d5db' }}>
                        {dev.hostel_group}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', color: '#9ca3af' }}>
                        {dev.floor || '-'}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', color: '#9ca3af' }} title={(dev.sheets || []).join(', ')}>
                        {(dev.sheets || []).length} sheet(s)
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', color: '#d1d5db' }}>
                        {dev.ip}:{dev.port}
                      </td>
                      <td
                        style={{
                          padding: '0.65rem 0.75rem',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          letterSpacing: '0.07em',
                          color: statusColor,
                        }}
                      >
                        {statusText}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {(localError || saveFeedback) && (
          <div
            role={localError || saveFeedback?.type === 'error' ? 'alert' : 'status'}
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '2px',
              background: localError || saveFeedback?.type === 'error' ? '#221111' : '#181818',
              borderLeft: `2px solid ${
                localError || saveFeedback?.type === 'error' ? '#f87171' : '#fff'
              }`,
              color: localError || saveFeedback?.type === 'error' ? '#fca5a5' : '#e5e7eb',
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            {(localError || saveFeedback?.type === 'error') && <AlertTriangle size={14} />}
            <span>{localError || saveFeedback?.text}</span>
          </div>
        )}

        {/* Save Scope Action Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            paddingTop: '0.5rem',
            borderTop: '1px solid #222',
          }}
        >
          <div style={{ fontSize: '0.75rem', color: isDirty ? '#fff' : '#777' }}>
            {isDirty
              ? `Unsaved scope changes — ${stats.selected} device(s) will be targeted.`
              : `Saved selection covers ${stats.selected} of ${stats.eligible} eligible device(s).`}
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || stats.selected === 0}
            style={{
              background: stats.selected === 0 ? '#2a2a2a' : '#fff',
              color: stats.selected === 0 ? '#777' : '#000',
              border: 'none',
              borderRadius: '2px',
              padding: '0.68rem 1.35rem',
              fontSize: '0.75rem',
              fontWeight: 900,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              cursor: saving || stats.selected === 0 ? 'not-allowed' : 'pointer',
              opacity: saving ? 0.65 : 1,
            }}
          >
            {saving ? 'SAVING SELECTION...' : 'SAVE DEVICE SELECTION'}
          </button>
        </div>
      </div>
    </section>
  );
}
