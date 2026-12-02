import React, { useState, useMemo, useEffect } from 'react';
import { api } from '../utils/api';
import {
  Layers,
  Search,
  Save,
  RefreshCw,
  AlertTriangle,
  Check,
  RotateCcw,
  Server,
  X,
  CheckCircle2
} from 'lucide-react';

const ROMAN_YEARS = ['I', 'II', 'III', 'IV'];

const SCOPE_LOAD_STATES = {
  LOADING: 'LOADING',
  LOADED: 'LOADED',
  EMPTY_REGISTRY: 'EMPTY_REGISTRY',
  FILTERED_EMPTY: 'FILTERED_EMPTY',
  API_ERROR: 'API_ERROR',
  AUTH_ERROR: 'AUTH_ERROR',
  VERSION_MISMATCH: 'VERSION_MISMATCH',
};

const VERSION_MISMATCH_MESSAGE =
  'Automation Device Selection requires a newer BIOSYNC backend. Please update or restart the backend.';

function evaluateDeviceDraft(dev, draft) {
  if (!dev.eligible_for_automation) {
    return {
      selected: false,
      source: 'INACTIVE_IN_REGISTRY',
      reason: 'Disabled in Device Management',
    };
  }
  const excluded = draft.excludedSet;
  const included = draft.includedSet;
  const years = draft.selectedYearsSet;

  if (excluded.has(dev.device_id)) {
    return {
      selected: false,
      source: 'EXPLICIT_EXCLUDE',
      reason: 'Explicitly excluded',
    };
  }
  if (included.has(dev.device_id)) {
    return {
      selected: true,
      source: 'EXPLICIT_INCLUDE',
      reason: 'Explicitly included',
    };
  }
  if (draft.policy_mode === 'all') {
    return {
      selected: true,
      source: 'DEFAULT_ALL',
      reason: 'All active devices',
    };
  }
  if (dev.auto_year_classifiable) {
    if (years.has(dev.year)) {
      return {
        selected: true,
        source: 'YEAR_INCLUDED',
        reason: `${dev.year} Year enabled`,
      };
    }
    return {
      selected: false,
      source: 'YEAR_EXCLUDED',
      reason: `${dev.year} Year disabled`,
    };
  }
  return {
    selected: false,
    source: dev.is_mixed_year ? 'MIXED_YEAR_REQUIRES_EXPLICIT' : 'UNCLASSIFIED_REQUIRES_EXPLICIT',
    reason: dev.is_mixed_year
      ? 'Mixed-year device requires explicit selection'
      : 'Unclassified sheet requires explicit selection',
  };
}

function normalizeScopeFromResponse(payload) {
  const scope = payload?.scope || {};
  return {
    policy_mode: scope.policy_mode || 'all',
    selected_years: Array.isArray(scope.selected_years) ? [...scope.selected_years] : [...ROMAN_YEARS],
    included_device_ids: Array.isArray(scope.included_device_ids) ? [...scope.included_device_ids] : [],
    excluded_device_ids: Array.isArray(scope.excluded_device_ids) ? [...scope.excluded_device_ids] : [],
    scope_revision: scope.scope_revision ?? payload?.scope_revision ?? 0,
    updated_at: scope.updated_at ?? payload?.updated_at ?? null,
    updated_by: scope.updated_by ?? payload?.updated_by ?? null,
  };
}

function scopesEqual(a, b) {
  if (!a || !b) return false;
  if (a.policy_mode !== b.policy_mode) return false;
  const norm = (arr) => [...(arr || [])].sort().join('|');
  return (
    norm(a.selected_years) === norm(b.selected_years) &&
    norm(a.included_device_ids) === norm(b.included_device_ids) &&
    norm(a.excluded_device_ids) === norm(b.excluded_device_ids)
  );
}

export default function AutomationDeviceSelection({
  initialData = null,
  initialScopeError = '',
  bootstrapLoaded = true,
  bootstrapCapabilities = null,
  statusData = {},
  onNotify = () => {},
  onScopeSaved = () => {},
}) {
  const hasValidInitialDevices = Boolean(initialData && Array.isArray(initialData.devices));

  const [devices, setDevices] = useState(() =>
    hasValidInitialDevices ? initialData.devices : []
  );
  const [savedScope, setSavedScope] = useState(() =>
    hasValidInitialDevices ? normalizeScopeFromResponse(initialData) : null
  );
  const [draftScope, setDraftScope] = useState(() =>
    hasValidInitialDevices ? normalizeScopeFromResponse(initialData) : null
  );
  const [hasLoadedOnce, setHasLoadedOnce] = useState(() => hasValidInitialDevices);
  const [loadStatus, setLoadStatus] = useState(() => {
    if (hasValidInitialDevices) {
      return initialData.devices.length === 0
        ? SCOPE_LOAD_STATES.EMPTY_REGISTRY
        : SCOPE_LOAD_STATES.LOADED;
    }
    return SCOPE_LOAD_STATES.LOADING;
  });
  const [loading, setLoading] = useState(() => !hasValidInitialDevices);
  const [saving, setSaving] = useState(false);
  const [scopeError, setScopeError] = useState('');
  const [errorKind, setErrorKind] = useState('');
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);

  // Filters (default strictly ALL)
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [selectionFilter, setSelectionFilter] = useState('ALL'); // ALL | SELECTED | EXCLUDED

  const classifyApiError = async (err) => {
    const status = err?.status;
    const msg = String(err?.message || '');
    if (status === 401 || status === 403) {
      return {
        state: SCOPE_LOAD_STATES.AUTH_ERROR,
        kind: 'AUTH_ERROR',
        message: msg || 'Administrator authorization is required to access Automation Device Selection.',
      };
    }

    if (status === 404) {
      try {
        const cap = await api.get(`/system/capabilities?_=${Date.now()}`);
        if (!cap?.capabilities?.automation_device_scope) {
          return {
            state: SCOPE_LOAD_STATES.VERSION_MISMATCH,
            kind: 'VERSION_MISMATCH',
            message: VERSION_MISMATCH_MESSAGE,
          };
        }
      } catch (_capErr) {
        return {
          state: SCOPE_LOAD_STATES.VERSION_MISMATCH,
          kind: 'VERSION_MISMATCH',
          message: VERSION_MISMATCH_MESSAGE,
        };
      }
      return {
        state: SCOPE_LOAD_STATES.VERSION_MISMATCH,
        kind: 'VERSION_MISMATCH',
        message: VERSION_MISMATCH_MESSAGE,
      };
    }

    return {
      state: SCOPE_LOAD_STATES.API_ERROR,
      kind: 'API_ERROR',
      message: msg || 'Failed to load Task 1 device scope from backend.',
    };
  };

  const fetchScopeDevices = async (preserveDraftIfDirty = true) => {
    try {
      setLoading(true);
      setScopeError('');
      setErrorKind('');
      if (!hasLoadedOnce) {
        setLoadStatus(SCOPE_LOAD_STATES.LOADING);
      }

      const res = await api.get(`/automation/device-scope/devices?_=${Date.now()}`);
      if (res && typeof res === 'object' && Array.isArray(res.devices)) {
        const nextSaved = normalizeScopeFromResponse(res);
        setDevices(res.devices);
        setSavedScope((prevSaved) => {
          const isDirty = preserveDraftIfDirty && prevSaved && draftScope && !scopesEqual(prevSaved, draftScope);
          if (!isDirty) {
            setDraftScope(nextSaved);
          }
          return nextSaved;
        });
        setHasLoadedOnce(true);
        setLoadStatus(
          res.devices.length === 0
            ? SCOPE_LOAD_STATES.EMPTY_REGISTRY
            : SCOPE_LOAD_STATES.LOADED
        );
      } else {
        throw new Error('Malformed automation device scope response from backend.');
      }
    } catch (err) {
      // Preserve any already-loaded devices & unsaved draft changes rather than clearing to []
      const classified = await classifyApiError(err);
      setScopeError(classified.message);
      setErrorKind(classified.kind);
      setLoadStatus(classified.state);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!bootstrapLoaded) {
      return;
    }

    if (initialData && Array.isArray(initialData.devices)) {
      const nextSaved = normalizeScopeFromResponse(initialData);
      setDevices(initialData.devices);
      setSavedScope((prevSaved) => {
        const isDirty = prevSaved && draftScope && !scopesEqual(prevSaved, draftScope);
        if (!isDirty) {
          setDraftScope(nextSaved);
        }
        return nextSaved;
      });
      setHasLoadedOnce(true);
      setScopeError('');
      setErrorKind('');
      setLoadStatus(
        initialData.devices.length === 0
          ? SCOPE_LOAD_STATES.EMPTY_REGISTRY
          : SCOPE_LOAD_STATES.LOADED
      );
      setLoading(false);
      return;
    }

    if (bootstrapCapabilities !== null && bootstrapCapabilities?.automation_device_scope !== true) {
      setScopeError(VERSION_MISMATCH_MESSAGE);
      setErrorKind('VERSION_MISMATCH');
      setLoadStatus(SCOPE_LOAD_STATES.VERSION_MISMATCH);
      setLoading(false);
      return;
    }

    if (initialScopeError) {
      setScopeError(initialScopeError);
      setErrorKind('API_ERROR');
      setLoadStatus(SCOPE_LOAD_STATES.API_ERROR);
      setLoading(false);
      return;
    }

    fetchScopeDevices(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrapLoaded, initialData, initialScopeError, bootstrapCapabilities]);

  const hasUnsavedChanges = useMemo(() => {
    if (!savedScope || !draftScope) return false;
    return !scopesEqual(savedScope, draftScope);
  }, [savedScope, draftScope]);

  const draftEval = useMemo(() => {
    const activeDraft = draftScope || {
      policy_mode: 'all',
      selected_years: [...ROMAN_YEARS],
      included_device_ids: [],
      excluded_device_ids: [],
    };
    const draftSets = {
      policy_mode: activeDraft.policy_mode,
      selectedYearsSet: new Set(activeDraft.selected_years || []),
      includedSet: new Set(activeDraft.included_device_ids || []),
      excludedSet: new Set(activeDraft.excluded_device_ids || []),
    };

    const pendingSet = new Set(Array.isArray(statusData?.pending_devices) ? statusData.pending_devices : []);
    const coveredSet = new Set(Array.isArray(statusData?.daily_covered_devices) ? statusData.daily_covered_devices : []);

    const evaluatedDevices = devices.map((dev) => {
      const res = evaluateDeviceDraft(dev, draftSets);
      return {
        ...dev,
        draftSelected: res.selected,
        draftSource: res.source,
        draftReason: res.reason,
        liveAwaitingRecovery: res.selected && pendingSet.has(dev.name),
        liveFetchedToday: coveredSet.has(dev.name),
      };
    });

    const yearCards = ROMAN_YEARS.map((yr) => {
      const yrAll = evaluatedDevices.filter((d) => d.year === yr && !d.is_mixed_year);
      const yrEligible = yrAll.filter((d) => d.eligible_for_automation);
      const yrSelected = yrEligible.filter((d) => d.draftSelected);
      const yrExcluded = yrEligible.filter((d) => !d.draftSelected);
      const mixedCount = evaluatedDevices.filter(
        (d) => d.is_mixed_year && Array.isArray(d.years) && d.years.includes(yr)
      ).length;

      let state = 'NONE';
      if (yrEligible.length > 0 && yrSelected.length === yrEligible.length) {
        state = 'ALL';
      } else if (yrSelected.length > 0) {
        state = 'PARTIAL';
      }

      return {
        year: yr,
        label: `${yr} YEAR`,
        registeredCount: yrAll.length,
        eligibleCount: yrEligible.length,
        selectedCount: yrSelected.length,
        excludedCount: yrExcluded.length,
        mixedCount,
        state,
      };
    });

    const eligibleList = evaluatedDevices.filter((d) => d.eligible_for_automation);
    const selectedList = eligibleList.filter((d) => d.draftSelected);
    const excludedList = eligibleList.filter((d) => !d.draftSelected);

    const departments = Array.from(
      new Set(
        evaluatedDevices.flatMap((d) =>
          Array.isArray(d.departments) && d.departments.length > 0
            ? d.departments
            : d.department
              ? [d.department]
              : []
        )
      )
    ).sort();

    return {
      devices: evaluatedDevices,
      yearCards,
      departments,
      summary: {
        registered: evaluatedDevices.length,
        eligible: eligibleList.length,
        selected: selectedList.length,
        excluded: excludedList.length,
        awaitingRecovery: selectedList.filter((d) => pendingSet.has(d.name)).length,
        fetchedToday: selectedList.filter((d) => coveredSet.has(d.name)).length,
      },
    };
  }, [devices, draftScope, statusData]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return draftEval.devices.filter((dev) => {
      if (yearFilter !== 'ALL') {
        if (yearFilter === 'MIXED') {
          if (!dev.is_mixed_year) return false;
        } else if (yearFilter === 'UNCLASSIFIED') {
          if (dev.year !== 'UNCLASSIFIED') return false;
        } else {
          const matchesYear =
            dev.year === yearFilter ||
            (dev.is_mixed_year && Array.isArray(dev.years) && dev.years.includes(yearFilter));
          if (!matchesYear) return false;
        }
      }
      if (deptFilter !== 'ALL') {
        const depts = Array.isArray(dev.departments) ? dev.departments : [dev.department];
        if (!depts.includes(deptFilter)) return false;
      }
      if (selectionFilter === 'SELECTED' && !dev.draftSelected) return false;
      if (selectionFilter === 'EXCLUDED' && dev.draftSelected) return false;

      if (q) {
        const nameHit = (dev.name || '').toLowerCase().includes(q);
        const ipHit = (dev.ip || '').toLowerCase().includes(q);
        const idHit = (dev.device_id || '').toLowerCase().includes(q);
        const sheetHit = (dev.sheets || []).some((s) => s.toLowerCase().includes(q));
        if (!nameHit && !ipHit && !idHit && !sheetHit) return false;
      }
      return true;
    });
  }, [draftEval.devices, yearFilter, deptFilter, selectionFilter, searchQuery]);

  // Toggle entire academic year (pure single-year eligible devices only; never silently turns on MIXED-YEAR)
  const handleToggleYear = (year) => {
    if (!draftScope) return;
    setConfirmEmptyOpen(false);

    const card = draftEval.yearCards.find((c) => c.year === year);
    const shouldEnable = !(card && card.state === 'ALL');
    const yearDeviceIds = new Set(
      draftEval.devices
        .filter((d) => d.eligible_for_automation && !d.is_mixed_year && d.year === year)
        .map((d) => d.device_id)
    );

    setDraftScope((prev) => {
      const baseYears = prev.policy_mode === 'all' ? [...ROMAN_YEARS] : [...(prev.selected_years || [])];
      const nextYears = shouldEnable
        ? ROMAN_YEARS.filter((y) => y === year || baseYears.includes(y))
        : baseYears.filter((y) => y !== year);

      const nextIncluded = (prev.included_device_ids || []).filter((id) => !yearDeviceIds.has(id));
      const nextExcluded = (prev.excluded_device_ids || []).filter((id) => !yearDeviceIds.has(id));

      return {
        ...prev,
        policy_mode: 'custom',
        selected_years: nextYears,
        included_device_ids: nextIncluded,
        excluded_device_ids: nextExcluded,
      };
    });
  };

  // Toggle individual device
  const handleToggleDevice = (dev) => {
    if (!draftScope || !dev.eligible_for_automation) return;
    setConfirmEmptyOpen(false);
    const wantSelect = !dev.draftSelected;

    setDraftScope((prev) => {
      const nextIncluded = new Set(prev.included_device_ids || []);
      const nextExcluded = new Set(prev.excluded_device_ids || []);
      const yearsSet = new Set(prev.selected_years || []);
      const yearCovered = prev.policy_mode === 'all' || (dev.auto_year_classifiable && yearsSet.has(dev.year));

      if (wantSelect) {
        nextExcluded.delete(dev.device_id);
        if (!yearCovered) {
          nextIncluded.add(dev.device_id);
        }
      } else {
        nextIncluded.delete(dev.device_id);
        if (yearCovered) {
          nextExcluded.add(dev.device_id);
        }
      }

      return {
        ...prev,
        included_device_ids: Array.from(nextIncluded),
        excluded_device_ids: Array.from(nextExcluded),
      };
    });
  };

  const applyBulkToVisible = (wantSelect) => {
    if (!draftScope) return;
    setConfirmEmptyOpen(false);
    const targets = filteredDevices.filter((d) => d.eligible_for_automation);
    if (targets.length === 0) return;

    setDraftScope((prev) => {
      const nextIncluded = new Set(prev.included_device_ids || []);
      const nextExcluded = new Set(prev.excluded_device_ids || []);
      const yearsSet = new Set(prev.selected_years || []);

      for (const dev of targets) {
        const yearCovered = prev.policy_mode === 'all' || (dev.auto_year_classifiable && yearsSet.has(dev.year));
        if (wantSelect) {
          nextExcluded.delete(dev.device_id);
          if (!yearCovered) nextIncluded.add(dev.device_id);
        } else {
          nextIncluded.delete(dev.device_id);
          if (yearCovered) nextExcluded.add(dev.device_id);
        }
      }
      return {
        ...prev,
        included_device_ids: Array.from(nextIncluded),
        excluded_device_ids: Array.from(nextExcluded),
      };
    });
  };

  const handleSelectAllEligible = () => {
    setConfirmEmptyOpen(false);
    setDraftScope((prev) => ({
      ...prev,
      policy_mode: 'all',
      selected_years: [...ROMAN_YEARS],
      included_device_ids: [],
      excluded_device_ids: [],
    }));
  };

  const handleDeselectAll = () => {
    setConfirmEmptyOpen(false);
    setDraftScope((prev) => ({
      ...prev,
      policy_mode: 'custom',
      selected_years: [],
      included_device_ids: [],
      excluded_device_ids: [],
    }));
  };

  const handleResetUnsaved = () => {
    setConfirmEmptyOpen(false);
    if (savedScope) {
      setDraftScope({
        ...savedScope,
        selected_years: [...savedScope.selected_years],
        included_device_ids: [...savedScope.included_device_ids],
        excluded_device_ids: [...savedScope.excluded_device_ids],
      });
    }
  };

  const handleSaveScope = async (confirmEmpty = false) => {
    if (!draftScope || saving) return;

    if (draftEval.summary.selected === 0 && !confirmEmpty) {
      setConfirmEmptyOpen(true);
      return;
    }

    try {
      setSaving(true);
      setScopeError('');
      setConfirmEmptyOpen(false);

      const adminUser =
        (typeof window !== 'undefined' && localStorage.getItem('biosync_admin_user')) || 'ADMIN';
      const userRole =
        (typeof window !== 'undefined' && localStorage.getItem('biosync_role')) || 'admin';

      const res = await api.request('/automation/device-scope', {
        method: 'PUT',
        headers: {
          'X-Biosync-Role': userRole,
          'X-Admin-User': adminUser,
        },
        body: JSON.stringify({
          policy_mode: draftScope.policy_mode,
          selected_years: draftScope.selected_years,
          included_device_ids: draftScope.included_device_ids,
          excluded_device_ids: draftScope.excluded_device_ids,
          expected_revision: savedScope?.scope_revision ?? 0,
          confirm_empty: confirmEmpty,
          updated_by: adminUser,
        }),
      });

      if (res && res.scope) {
        const nextSaved = normalizeScopeFromResponse(res);
        setSavedScope(nextSaved);
        setDraftScope(nextSaved);
        if (Array.isArray(res.devices)) {
          setDevices(res.devices);
        }
        onScopeSaved(res);
      }

      onNotify(
        'success',
        res?.message ||
          'Automation device selection saved. New eligible retrieval attempts will follow the updated selection. Active retrievals will not be interrupted.'
      );
    } catch (err) {
      const classified = await classifyApiError(err);
      setScopeError(classified.message);
      setErrorKind(classified.kind);
      if (hasLoadedOnce) {
        // Keep previously loaded device list and unsaved draft intact on save failure
      } else {
        setLoadStatus(classified.state);
      }
      onNotify('error', classified.message);
    } finally {
      setSaving(false);
    }
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setYearFilter('ALL');
    setDeptFilter('ALL');
    setSelectionFilter('ALL');
  };

  const displayState = useMemo(() => {
    if (!hasLoadedOnce) {
      return loadStatus;
    }
    if (devices.length === 0) {
      return SCOPE_LOAD_STATES.EMPTY_REGISTRY;
    }
    if (filteredDevices.length === 0) {
      return SCOPE_LOAD_STATES.FILTERED_EMPTY;
    }
    return SCOPE_LOAD_STATES.LOADED;
  }, [hasLoadedOnce, loadStatus, devices.length, filteredDevices.length]);

  const canModifyScope = hasLoadedOnce && Boolean(draftScope) && Boolean(savedScope) && !loading && errorKind !== 'VERSION_MISMATCH';
  const metricVal = (n) => (hasLoadedOnce ? n : '—');

  return (
    <div className="ud-card" style={{ padding: '0', border: '1px solid #222', borderRadius: '2px', background: '#141414' }}>
      {/* Header */}
      <div style={{
        padding: '1.25rem 2rem',
        borderBottom: '1px solid #222',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: '#1a1a1a',
        flexWrap: 'wrap',
        gap: '0.75rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Layers size={18} color="#fff" />
          <h2 style={{ fontSize: '0.875rem', fontWeight: '900', letterSpacing: '0.1em', margin: 0, textTransform: 'uppercase' }}>
            AUTOMATION DEVICE SELECTION
          </h2>
          {hasUnsavedChanges && (
            <span style={{
              background: '#19150b',
              border: '1px solid #854d0e',
              color: '#fbbf24',
              padding: '0.15rem 0.5rem',
              borderRadius: '2px',
              fontSize: '0.62rem',
              fontWeight: '900',
              letterSpacing: '0.06em'
            }}>
              UNSAVED CHANGES
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {savedScope && (
            <span style={{ fontSize: '0.65rem', fontFamily: 'monospace', fontWeight: '700', color: '#888' }}>
              SCOPE REV v{savedScope.scope_revision}
              {savedScope.updated_at ? ` // ${savedScope.updated_at}` : ''}
            </span>
          )}
          <button
            type="button"
            onClick={() => fetchScopeDevices(true)}
            disabled={loading}
            title="Reload saved scope and devices (preserves unsaved changes)"
            style={{
              background: '#141414',
              border: '1px solid #333',
              color: '#bbb',
              padding: '0.35rem 0.6rem',
              borderRadius: '2px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.65rem',
              fontWeight: '800'
            }}
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            <span>REFRESH</span>
          </button>
        </div>
      </div>

      <div style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.75rem', background: '#141414' }}>
        {scopeError && (
          <div style={{
            background: errorKind === 'VERSION_MISMATCH' ? '#19150b' : '#221111',
            border: `1px solid ${errorKind === 'VERSION_MISMATCH' ? '#854d0e' : '#7f1d1d'}`,
            borderLeft: `3px solid ${errorKind === 'VERSION_MISMATCH' ? '#fbbf24' : '#f87171'}`,
            padding: '0.9rem 1.15rem',
            borderRadius: '2px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap'
          }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                color: errorKind === 'VERSION_MISMATCH' ? '#fbbf24' : '#fca5a5',
                fontSize: '0.7rem',
                fontWeight: '900',
                letterSpacing: '0.06em'
              }}>
                <AlertTriangle size={16} color={errorKind === 'VERSION_MISMATCH' ? '#fbbf24' : '#f87171'} />
                <span>
                  {errorKind === 'VERSION_MISMATCH'
                    ? 'BACKEND UPDATE OR RESTART REQUIRED'
                    : errorKind === 'AUTH_ERROR'
                      ? 'AUTHORIZATION REQUIRED'
                      : 'AUTOMATION DEVICE SCOPE UNAVAILABLE'}
                </span>
              </div>
              <div style={{ color: '#e5e5e5', fontSize: '0.75rem', fontWeight: '600' }}>
                {scopeError}
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchScopeDevices(true)}
              disabled={loading}
              style={{
                padding: '0.4rem 0.85rem',
                background: '#141414',
                border: `1px solid ${errorKind === 'VERSION_MISMATCH' ? '#854d0e' : '#7f1d1d'}`,
                color: errorKind === 'VERSION_MISMATCH' ? '#fbbf24' : '#fca5a5',
                fontSize: '0.65rem',
                fontWeight: '800',
                borderRadius: '2px',
                cursor: loading ? 'not-allowed' : 'pointer'
              }}
            >
              RETRY
            </button>
          </div>
        )}

        {/* Summary Metrics Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '0.75rem' }}>
          <div style={{ background: '#0a0a0a', border: '1px solid #222', padding: '0.85rem 1rem', borderRadius: '2px' }}>
            <div style={{ fontSize: '0.6rem', color: '#666', fontWeight: '800', letterSpacing: '0.06em' }}>REGISTERED</div>
            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: hasLoadedOnce ? '#fff' : '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
              {metricVal(draftEval.summary.registered)}
            </div>
          </div>

          <div style={{ background: '#0a0a0a', border: '1px solid #222', padding: '0.85rem 1rem', borderRadius: '2px' }}>
            <div style={{ fontSize: '0.6rem', color: '#666', fontWeight: '800', letterSpacing: '0.06em' }}>ELIGIBLE</div>
            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: hasLoadedOnce ? '#bbb' : '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
              {metricVal(draftEval.summary.eligible)}
            </div>
          </div>

          <div style={{ background: '#0a0a0a', border: `1px solid ${hasLoadedOnce ? '#166534' : '#222'}`, padding: '0.85rem 1rem', borderRadius: '2px' }}>
            <div style={{ fontSize: '0.6rem', color: hasLoadedOnce ? '#4ade80' : '#666', fontWeight: '800', letterSpacing: '0.06em' }}>SELECTED</div>
            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: hasLoadedOnce ? '#4ade80' : '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
              {metricVal(draftEval.summary.selected)}
            </div>
          </div>

          <div style={{ background: '#0a0a0a', border: '1px solid #222', padding: '0.85rem 1rem', borderRadius: '2px' }}>
            <div style={{ fontSize: '0.6rem', color: '#888', fontWeight: '800', letterSpacing: '0.06em' }}>EXCLUDED</div>
            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: hasLoadedOnce ? '#fbbf24' : '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
              {metricVal(draftEval.summary.excluded)}
            </div>
          </div>

          <div style={{ background: '#0a0a0a', border: '1px solid #222', padding: '0.85rem 1rem', borderRadius: '2px' }}>
            <div style={{ fontSize: '0.6rem', color: '#666', fontWeight: '800', letterSpacing: '0.06em' }}>AWAITING RECOVERY</div>
            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: hasLoadedOnce ? '#fbbf24' : '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
              {metricVal(draftEval.summary.awaitingRecovery)}
            </div>
          </div>

          <div style={{ background: '#0a0a0a', border: '1px solid #222', padding: '0.85rem 1rem', borderRadius: '2px' }}>
            <div style={{ fontSize: '0.6rem', color: '#666', fontWeight: '800', letterSpacing: '0.06em' }}>FETCHED TODAY</div>
            <div style={{ fontSize: '1.35rem', fontWeight: '900', color: hasLoadedOnce ? '#60a5fa' : '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
              {metricVal(draftEval.summary.fetchedToday)}
            </div>
          </div>
        </div>

        {/* A. Academic Year Bulk Controls */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <label className="input-label" style={{ margin: 0 }}>ACADEMIC YEAR BULK SELECTION</label>
            <span style={{ fontSize: '0.65rem', color: '#666', fontWeight: '700' }}>
              CLICK A YEAR TO ENABLE OR EXCLUDE ALL SINGLE-YEAR DEVICES IN THAT YEAR
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem' }}>
            {draftEval.yearCards.map((card) => {
              const isAll = card.state === 'ALL';
              const isPartial = card.state === 'PARTIAL';
              const borderColor = isAll ? '#fff' : isPartial ? '#854d0e' : '#222';
              const bg = isAll ? '#1c1c1c' : isPartial ? '#19150b' : '#0a0a0a';
              const badgeColor = isAll ? '#4ade80' : isPartial ? '#fbbf24' : '#666';

              return (
                <button
                  key={card.year}
                  type="button"
                  onClick={() => handleToggleYear(card.year)}
                  disabled={!canModifyScope || card.eligibleCount === 0}
                  style={{
                    padding: '1rem 1.1rem',
                    background: bg,
                    border: `1px solid ${borderColor}`,
                    borderRadius: '2px',
                    textAlign: 'left',
                    cursor: (!canModifyScope || card.eligibleCount === 0) ? 'not-allowed' : 'pointer',
                    opacity: (!canModifyScope || card.eligibleCount === 0) ? 0.55 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: '900', color: '#fff', letterSpacing: '0.06em' }}>
                      {card.label}
                    </span>
                    <span style={{
                      fontSize: '0.62rem',
                      fontWeight: '900',
                      color: badgeColor,
                      border: `1px solid ${badgeColor}`,
                      padding: '0.1rem 0.4rem',
                      borderRadius: '2px',
                      fontFamily: 'monospace'
                    }}>
                      {card.eligibleCount === 0 ? 'NO DEVICES' : card.state}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#aaa', display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span>REG: {card.registeredCount}</span>
                    <span style={{ color: '#4ade80' }}>SEL: {card.selectedCount}</span>
                    <span style={{ color: card.excludedCount > 0 ? '#fbbf24' : '#666' }}>EXC: {card.excludedCount}</span>
                  </div>

                  {card.mixedCount > 0 && (
                    <div style={{ fontSize: '0.62rem', color: '#fbbf24', fontWeight: '700' }}>
                      +{card.mixedCount} MIXED-YEAR (EXPLICIT ONLY)
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* B. Individual Device Filter & Action Bar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', borderTop: '1px solid #222', paddingTop: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <label className="input-label" style={{ margin: 0 }}>
              INDIVIDUAL BIOMETRIC DEVICES ({filteredDevices.length} SHOWN / {draftEval.devices.length} TOTAL)
            </label>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => applyBulkToVisible(true)}
                disabled={!canModifyScope || filteredDevices.length === 0}
                style={{
                  padding: '0.35rem 0.65rem',
                  background: '#141414',
                  border: '1px solid #333',
                  color: '#ddd',
                  fontSize: '0.65rem',
                  fontWeight: '800',
                  borderRadius: '2px',
                  cursor: (!canModifyScope || filteredDevices.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (!canModifyScope || filteredDevices.length === 0) ? 0.5 : 1
                }}
              >
                SELECT ALL VISIBLE
              </button>
              <button
                type="button"
                onClick={() => applyBulkToVisible(false)}
                disabled={!canModifyScope || filteredDevices.length === 0}
                style={{
                  padding: '0.35rem 0.65rem',
                  background: '#141414',
                  border: '1px solid #333',
                  color: '#bbb',
                  fontSize: '0.65rem',
                  fontWeight: '800',
                  borderRadius: '2px',
                  cursor: (!canModifyScope || filteredDevices.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (!canModifyScope || filteredDevices.length === 0) ? 0.5 : 1
                }}
              >
                DESELECT ALL VISIBLE
              </button>
              <button
                type="button"
                onClick={handleSelectAllEligible}
                disabled={!canModifyScope || devices.length === 0}
                style={{
                  padding: '0.35rem 0.65rem',
                  background: '#141414',
                  border: '1px solid #166534',
                  color: '#4ade80',
                  fontSize: '0.65rem',
                  fontWeight: '800',
                  borderRadius: '2px',
                  cursor: (!canModifyScope || devices.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (!canModifyScope || devices.length === 0) ? 0.5 : 1
                }}
              >
                SELECT ALL
              </button>
              <button
                type="button"
                onClick={handleDeselectAll}
                disabled={!canModifyScope || devices.length === 0}
                style={{
                  padding: '0.35rem 0.65rem',
                  background: '#141414',
                  border: '1px solid #854d0e',
                  color: '#fbbf24',
                  fontSize: '0.65rem',
                  fontWeight: '800',
                  borderRadius: '2px',
                  cursor: (!canModifyScope || devices.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (!canModifyScope || devices.length === 0) ? 0.5 : 1
                }}
              >
                DESELECT ALL
              </button>
              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={handleResetUnsaved}
                  style={{
                    padding: '0.35rem 0.65rem',
                    background: '#1a1a1a',
                    border: '1px solid #444',
                    color: '#fff',
                    fontSize: '0.65rem',
                    fontWeight: '800',
                    borderRadius: '2px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}
                >
                  <RotateCcw size={11} />
                  <span>RESET UNSAVED</span>
                </button>
              )}
            </div>
          </div>

          {/* Search & Filters */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.65rem' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="#666" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                className="input-tech"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search device, IP, class..."
                style={{ paddingLeft: '2.2rem', fontSize: '0.75rem', backgroundColor: '#0a0a0a', borderColor: '#222' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: '#666', cursor: 'pointer' }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              className="input-tech"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              style={{ fontSize: '0.75rem', backgroundColor: '#0a0a0a', borderColor: '#222', color: '#ddd' }}
            >
              <option value="ALL">ALL ACADEMIC YEARS</option>
              <option value="I">I YEAR</option>
              <option value="II">II YEAR</option>
              <option value="III">III YEAR</option>
              <option value="IV">IV YEAR</option>
              <option value="MIXED">MIXED-YEAR ONLY</option>
              <option value="UNCLASSIFIED">UNCLASSIFIED</option>
            </select>

            <select
              className="input-tech"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              style={{ fontSize: '0.75rem', backgroundColor: '#0a0a0a', borderColor: '#222', color: '#ddd' }}
            >
              <option value="ALL">ALL DEPARTMENTS</option>
              {draftEval.departments.map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>

            <select
              className="input-tech"
              value={selectionFilter}
              onChange={(e) => setSelectionFilter(e.target.value)}
              style={{ fontSize: '0.75rem', backgroundColor: '#0a0a0a', borderColor: '#222', color: '#ddd' }}
            >
              <option value="ALL">ALL STATES</option>
              <option value="SELECTED">SELECTED ONLY</option>
              <option value="EXCLUDED">EXCLUDED ONLY</option>
            </select>
          </div>

          {/* Individual Device Table */}
          <div style={{ overflowX: 'auto', maxHeight: '380px', overflowY: 'auto', border: '1px solid #222', borderRadius: '2px', background: '#0a0a0a' }}>
            {displayState === SCOPE_LOAD_STATES.LOADING ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: '#888', fontSize: '0.75rem', fontWeight: '700' }}>
                LOADING REGISTERED DEVICES...
              </div>
            ) : displayState === SCOPE_LOAD_STATES.VERSION_MISMATCH ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ color: '#fbbf24', fontSize: '0.8rem', fontWeight: '800' }}>
                  {VERSION_MISMATCH_MESSAGE}
                </div>
                <button
                  type="button"
                  onClick={() => fetchScopeDevices(true)}
                  style={{ padding: '0.4rem 0.9rem', background: '#1a1a1a', border: '1px solid #854d0e', color: '#fbbf24', fontSize: '0.68rem', fontWeight: '800', borderRadius: '2px', cursor: 'pointer' }}
                >
                  RETRY CONNECTION
                </button>
              </div>
            ) : displayState === SCOPE_LOAD_STATES.AUTH_ERROR ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ color: '#fca5a5', fontSize: '0.8rem', fontWeight: '800' }}>
                  {scopeError || 'Administrator authorization is required.'}
                </div>
                <button
                  type="button"
                  onClick={() => fetchScopeDevices(true)}
                  style={{ padding: '0.4rem 0.9rem', background: '#1a1a1a', border: '1px solid #7f1d1d', color: '#fca5a5', fontSize: '0.68rem', fontWeight: '800', borderRadius: '2px', cursor: 'pointer' }}
                >
                  RETRY
                </button>
              </div>
            ) : displayState === SCOPE_LOAD_STATES.API_ERROR ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ color: '#fca5a5', fontSize: '0.8rem', fontWeight: '800' }}>
                  Unable to load Automation Device Selection from backend.
                </div>
                {scopeError && (
                  <div style={{ color: '#999', fontSize: '0.7rem', fontFamily: 'monospace' }}>
                    {scopeError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fetchScopeDevices(true)}
                  style={{ padding: '0.4rem 0.9rem', background: '#1a1a1a', border: '1px solid #7f1d1d', color: '#fca5a5', fontSize: '0.68rem', fontWeight: '800', borderRadius: '2px', cursor: 'pointer' }}
                >
                  RETRY
                </button>
              </div>
            ) : displayState === SCOPE_LOAD_STATES.EMPTY_REGISTRY ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: '#888', fontSize: '0.75rem', fontWeight: '700' }}>
                No biometric devices are currently registered in Device Management.
              </div>
            ) : displayState === SCOPE_LOAD_STATES.FILTERED_EMPTY ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ color: '#888', fontSize: '0.75rem', fontWeight: '700' }}>
                  No registered devices match the current filters.
                </div>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  style={{ padding: '0.35rem 0.85rem', background: '#141414', border: '1px solid #333', color: '#ddd', fontSize: '0.65rem', fontWeight: '800', borderRadius: '2px', cursor: 'pointer' }}
                >
                  CLEAR FILTERS
                </button>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, background: '#111', zIndex: 1 }}>
                  <tr style={{ borderBottom: '1px solid #222' }}>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>SEL</th>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>DEVICE NAME / ID</th>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>YEAR</th>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>DEPT</th>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>CLASS MAPPING</th>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>IP ADDRESS</th>
                    <th style={{ padding: '0.7rem 0.9rem', fontSize: '0.65rem', color: '#888', fontWeight: '800', textAlign: 'right' }}>SELECTION</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDevices.map((dev) => (
                    <tr
                      key={dev.device_id}
                      onClick={() => handleToggleDevice(dev)}
                      style={{
                        borderBottom: '1px solid #181818',
                        cursor: dev.eligible_for_automation ? 'pointer' : 'not-allowed',
                        backgroundColor: dev.draftSelected ? 'rgba(74, 222, 128, 0.03)' : 'transparent',
                        opacity: dev.eligible_for_automation ? 1 : 0.55
                      }}
                    >
                      <td style={{ padding: '0.65rem 0.9rem' }}>
                        <input
                          type="checkbox"
                          checked={dev.draftSelected}
                          disabled={!dev.eligible_for_automation}
                          onChange={() => {}}
                          aria-label={`Select ${dev.name}`}
                          style={{ width: '15px', height: '15px', accentColor: '#4ade80', cursor: dev.eligible_for_automation ? 'pointer' : 'not-allowed' }}
                        />
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#fff' }}>{dev.name}</div>
                        <div style={{ fontSize: '0.6rem', fontFamily: 'monospace', color: '#666' }}>{dev.device_id}</div>
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem', fontFamily: 'monospace', fontSize: '0.72rem' }}>
                        {dev.is_mixed_year ? (
                          <span
                            title="Mixed-year physical device: device selection applies to the whole device while attendance filtering remains per class sheet."
                            style={{
                              background: '#19150b',
                              border: '1px solid #854d0e',
                              color: '#fbbf24',
                              padding: '0.15rem 0.4rem',
                              borderRadius: '2px',
                              fontSize: '0.62rem',
                              fontWeight: '800'
                            }}
                          >
                            MIXED-YEAR ({(dev.years || []).join('+')})
                          </span>
                        ) : (
                          <span style={{ color: '#ddd', fontWeight: '700' }}>{dev.year}</span>
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem', fontSize: '0.72rem', color: '#bbb', fontWeight: '700' }}>
                        {dev.department}
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          {(dev.sheets || []).map((s) => (
                            <span
                              key={s}
                              style={{
                                background: '#141414',
                                border: '1px solid #262626',
                                color: '#ccc',
                                padding: '0.12rem 0.4rem',
                                borderRadius: '2px',
                                fontSize: '0.65rem',
                                fontWeight: '700'
                              }}
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem', fontFamily: 'monospace', fontSize: '0.72rem', color: '#aaa' }}>
                        {dev.ip}:{dev.port || 4370}
                      </td>
                      <td style={{ padding: '0.65rem 0.9rem', textAlign: 'right' }}>
                        <span style={{
                          padding: '0.18rem 0.45rem',
                          borderRadius: '2px',
                          fontSize: '0.62rem',
                          fontWeight: '800',
                          fontFamily: 'monospace',
                          background: dev.draftSelected ? 'rgba(74, 222, 128, 0.12)' : 'rgba(251, 191, 36, 0.1)',
                          border: `1px solid ${dev.draftSelected ? '#166534' : '#854d0e'}`,
                          color: dev.draftSelected ? '#4ade80' : '#fbbf24'
                        }}>
                          {dev.draftSelected ? 'SELECTED' : 'EXCLUDED'}
                        </span>
                        <div style={{ fontSize: '0.58rem', color: '#666', marginTop: '0.2rem' }}>{dev.draftReason}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Empty Scope Confirmation Prompt */}
        {confirmEmptyOpen && (
          <div style={{
            padding: '1.15rem 1.25rem',
            background: '#19150b',
            border: '1px solid #854d0e',
            borderLeft: '4px solid #fbbf24',
            borderRadius: '2px',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
              <AlertTriangle size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: '900', color: '#fbbf24', letterSpacing: '0.06em' }}>
                  CONFIRM EMPTY TASK 1 DEVICE SELECTION (0 SELECTED)
                </div>
                <div style={{ fontSize: '0.72rem', color: '#e5e5e5', marginTop: '0.25rem', lineHeight: '1.45' }}>
                  No biometric devices are selected for Task 1 automation. Saving this empty selection means no scheduled or manual Task 1 retrieval will be dispatched until you select at least one device. Existing attendance records and Task 3/Task 4/Manual SDK operations remain unaffected.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={() => setConfirmEmptyOpen(false)}
                style={{ padding: '0.45rem 0.9rem', background: 'transparent', border: '1px solid #444', color: '#ccc', fontSize: '0.7rem', fontWeight: '700', borderRadius: '2px', cursor: 'pointer' }}
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={() => handleSaveScope(true)}
                style={{ padding: '0.45rem 1.1rem', background: '#ca8a04', border: 'none', color: '#000', fontSize: '0.7rem', fontWeight: '900', borderRadius: '2px', cursor: 'pointer' }}
              >
                CONFIRM EMPTY SELECTION
              </button>
            </div>
          </div>
        )}

        {/* Save Device Selection Button */}
        <div style={{ paddingTop: '0.75rem', borderTop: '1px solid #222', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ fontSize: '0.68rem', color: '#666', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Server size={13} color="#666" />
            <span>
              Applies to Task 1 scheduled runs, Run Automation Now, and offline recovery retries only.
            </span>
          </div>

          <button
            type="button"
            className="btn-solid"
            onClick={() => handleSaveScope(false)}
            disabled={saving || !canModifyScope}
            style={{
              backgroundColor: hasUnsavedChanges && canModifyScope ? '#fff' : '#222',
              color: hasUnsavedChanges && canModifyScope ? '#000' : '#fff',
              border: hasUnsavedChanges && canModifyScope ? 'none' : '1px solid #333',
              height: '44px',
              padding: '0 1.65rem',
              fontWeight: '900',
              letterSpacing: '0.08em',
              cursor: saving || !canModifyScope ? 'not-allowed' : 'pointer',
              opacity: saving || !canModifyScope ? 0.55 : 1
            }}
          >
            {saving ? <RefreshCw className="animate-spin" size={15} /> : <Save size={15} />}
            <span>{saving ? 'SAVING DEVICE SELECTION...' : 'SAVE DEVICE SELECTION'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
