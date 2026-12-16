import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBarChart,
  HoiCard,
  HoiConfidenceBadge,
  HoiConfidenceBanner,
  HoiEmptyState,
  HoiErrorBanner,
  HoiLoadingState,
} from '../../components/hoi/HoiShared';

export default function HoiDepartmentPerformancePage() {
  const {
    academicApi,
    hostelApi,
    hostelEnabled,
    dateRange,
    refreshNonce,
    attendanceSyncNonce,
    hostelAttendanceSyncNonce,
  } = useHoiAuth();

  const [sourceMode, setSourceMode] = useState('academic'); // academic | hostel
  const [hostelGroupFilter, setHostelGroupFilter] = useState('');
  const [hostelGroupsList, setHostelGroupsList] = useState([]);

  const [deptsData, setDeptsData] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [hostelDeptsData, setHostelDeptsData] = useState(null);
  const [hostelHeatmap, setHostelHeatmap] = useState(null);

  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('asc');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hostelErr, setHostelErr] = useState(null);
  const lastSyncRef = useRef({ att: attendanceSyncNonce, hatt: hostelAttendanceSyncNonce });

  const loadData = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    setHostelErr(null);
    const qs = buildDateQueryParams(dateRange);

    const tasks = [
      Promise.all([
        academicApi.get(`/api/hoi/v1/departments?${qs.toString()}`, { signal }),
        academicApi.get(`/api/hoi/v1/attendance/heatmap?${qs.toString()}`, { signal }),
      ])
        .then(([dRes, hRes]) => {
          if (signal?.aborted) return;
          setDeptsData(dRes);
          setHeatmap(hRes);
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') setError(err);
        }),
    ];

    if (hostelEnabled) {
      const hqs = new URLSearchParams(qs);
      if (hostelGroupFilter) hqs.set('hostel_group', hostelGroupFilter);
      tasks.push(
        Promise.all([
          hostelApi.get(`/api/hoi/v1/departments?${hqs.toString()}`, { signal }),
          hostelApi.get(`/api/hoi/v1/attendance/heatmap?${hqs.toString()}`, { signal }),
          hostelApi.get(`/api/hoi/v1/hostel-groups?${qs.toString()}`, { signal }).catch(() => null),
        ])
          .then(([hdRes, hhRes, gRes]) => {
            if (signal?.aborted) return;
            setHostelDeptsData(hdRes);
            setHostelHeatmap(hhRes);
            if (gRes?.hostel_groups) {
              setHostelGroupsList(gRes.hostel_groups.map((g) => g.id));
            }
          })
          .catch((err) => {
            if (err?.name !== 'AbortError') setHostelErr(err);
          })
      );
    }

    try {
      await Promise.allSettled(tasks);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi, hostelApi, hostelEnabled, dateRange, hostelGroupFilter]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastSyncRef.current.att !== attendanceSyncNonce ||
      lastSyncRef.current.hatt !== hostelAttendanceSyncNonce;
    lastSyncRef.current = { att: attendanceSyncNonce, hatt: hostelAttendanceSyncNonce };
    loadData({ signal: controller.signal, silent: isAutoOnly && Boolean(deptsData || hostelDeptsData) });
    return () => controller.abort();
  }, [loadData, refreshNonce, attendanceSyncNonce, hostelAttendanceSyncNonce]);

  if (loading && !deptsData && !hostelDeptsData) {
    return <HoiLoadingState label="Loading Department Performance Intelligence..." />;
  }

  const isHostel = sourceMode === 'hostel' && hostelEnabled;
  const activePayload = isHostel ? hostelDeptsData : deptsData;
  const activeErr = isHostel ? hostelErr : error;

  const rawList = (activePayload?.departments || [])
    .filter((d) => !search.trim() || d.id.toLowerCase().includes(search.trim().toLowerCase()))
    .slice()
    .sort((a, b) => {
      const va = a[sortBy] ?? -999999;
      const vb = b[sortBy] ?? -999999;
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      return sortDir === 'asc' ? va - vb : vb - va;
    });

  const toggleSort = (field) => {
    if (sortBy === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const cellColor = (pct) => {
    if (pct === null || pct === undefined) return 'rgba(156, 163, 175, 0.08)';
    if (pct >= 85) return 'rgba(74, 222, 128, 0.22)';
    if (pct >= 75) return 'rgba(96, 165, 250, 0.22)';
    if (pct >= 65) return 'rgba(251, 191, 36, 0.22)';
    return 'rgba(248, 113, 113, 0.25)';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
        <div className="hoi-tabs">
          <button type="button" className={`hoi-tab ${!isHostel ? 'active' : ''}`} onClick={() => setSourceMode('academic')}>
            Academic Departments
          </button>
          {hostelEnabled && (
            <button type="button" className={`hoi-tab ${isHostel ? 'active' : ''}`} onClick={() => setSourceMode('hostel')}>
              Hostel Departments
            </button>
          )}
        </div>

        {isHostel && (
          <select className="hoi-input-sm" value={hostelGroupFilter} onChange={(e) => setHostelGroupFilter(e.target.value)}>
            <option value="">All Hostel Groups</option>
            {hostelGroupsList.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        )}
      </div>

      <HoiErrorBanner error={activeErr} onRetry={() => loadData()} />
      {activePayload?.confidence && <HoiConfidenceBanner confidence={activePayload.confidence} />}

      <HoiCard
        title={isHostel ? 'Hostel Department Attendance Comparison (%)' : 'Academic Department Attendance Comparison (%)'}
        subtitle="Factual recorded attendance % compared against the preceding equivalent period (independent denominators)"
      >
        <HoiBarChart
          labels={rawList.map((d) => d.id)}
          datasets={[
            {
              label: 'Current Period %',
              data: rawList.map((d) => d.recorded_attendance_pct ?? 0),
              backgroundColor: isHostel ? '#4ade80' : '#60a5fa',
            },
            {
              label: 'Previous Period %',
              data: rawList.map((d) => d.previous_period_pct ?? 0),
              backgroundColor: 'rgba(156, 163, 175, 0.45)',
            },
          ]}
        />
      </HoiCard>

      <HoiCard
        title={isHostel ? 'Hostel Department Scorecards' : 'Academic Department Scorecards'}
        right={
          <input
            className="hoi-input-sm"
            placeholder="Filter department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        }
      >
        {!rawList.length ? (
          <HoiEmptyState title="No Departments Found" />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead>
                <tr>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('id')}>Department</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort(isHostel ? 'active_residents' : 'active_students')}>Population</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('recorded_attendance_pct')}>Rec. %</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('verified_attendance_pct')}>Ver. % (Subset)</th>
                  <th>Ver. Cov %</th>
                  <th>Prev %</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('delta_pct')}>Change</th>
                  <th>Pending Ver.</th>
                  <th>Device Cov %</th>
                  <th>Confidence</th>
                </tr>
              </thead>
              <tbody>
                {rawList.map((d) => {
                  const pop = isHostel ? d.active_residents : d.active_students;
                  return (
                    <tr key={d.id}>
                      <td><strong>{d.id}</strong></td>
                      <td>{pop}</td>
                      <td style={{ color: '#e5e5e5', fontWeight: 700 }}>{formatPct(d.recorded_attendance_pct)}</td>
                      <td>{formatPct(d.verified_attendance_pct, '—')}</td>
                      <td>{formatPct(d.verification_coverage_pct, '—')}</td>
                      <td>{formatPct(d.previous_period_pct, '—')}</td>
                      <td style={{ color: d.delta_pct > 0 ? '#4ade80' : d.delta_pct < 0 ? '#f87171' : '#888' }}>
                        {d.delta_pct !== null && d.delta_pct !== undefined ? `${d.delta_pct > 0 ? '+' : ''}${d.delta_pct}%` : '—'}
                      </td>
                      <td>{d.pending_verification}</td>
                      <td>{formatPct(d.device_coverage_pct, 'N/A')}</td>
                      <td><HoiConfidenceBadge status={d.confidence_label} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </HoiCard>

      {isHostel ? (
        <HoiCard title="Hostel Group vs Department Attendance Heatmap (%)" subtitle="Factual attendance % across dynamically discovered Hostel groups">
          {!hostelHeatmap?.department_versus_hostel?.length ? (
            <HoiEmptyState title="No Hostel Matrix Data" />
          ) : (
            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead>
                  <tr>
                    <th>Department</th>
                    {(hostelHeatmap.hostel_groups || []).map((g) => (
                      <th key={g.code}>{g.code}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hostelHeatmap.department_versus_hostel.map((row) => (
                    <tr key={row.department}>
                      <td><strong>{row.department}</strong></td>
                      {(hostelHeatmap.hostel_groups || []).map((g) => {
                        const val = row.hostel_groups?.[g.code];
                        return (
                          <td key={g.code} style={{ background: cellColor(val), fontWeight: 700 }}>
                            {val !== null && val !== undefined ? `${val.toFixed(2)}%` : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </HoiCard>
      ) : (
        <HoiCard title="Year vs Department Attendance Matrix (%)" subtitle="Cell shading reflects recorded attendance percentage in the selected period">
          {!heatmap?.year_versus_department?.length ? (
            <HoiEmptyState title="No Matrix Data" />
          ) : (
            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead>
                  <tr>
                    <th>Department</th>
                    {(heatmap.years || []).map((y) => (
                      <th key={y.token}>{y.label} ({y.token})</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmap.year_versus_department.map((row) => (
                    <tr key={row.department}>
                      <td><strong>{row.department}</strong></td>
                      {(heatmap.years || []).map((y) => {
                        const val = row.years?.[y.token];
                        return (
                          <td key={y.token} style={{ background: cellColor(val), fontWeight: 700 }}>
                            {val !== null && val !== undefined ? `${val.toFixed(2)}%` : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </HoiCard>
      )}
    </div>
  );
}
