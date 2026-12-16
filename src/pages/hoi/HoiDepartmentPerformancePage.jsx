import React, { useCallback, useEffect, useState } from 'react';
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
  const { academicApi, dateRange, refreshNonce } = useHoiAuth();
  const [deptsData, setDeptsData] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('asc');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadData = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildDateQueryParams(dateRange).toString();
      const [dRes, hRes] = await Promise.all([
        academicApi.get(`/api/hoi/v1/departments?${qs}`, { signal }),
        academicApi.get(`/api/hoi/v1/attendance/heatmap?${qs}`, { signal }),
      ]);
      setDeptsData(dRes);
      setHeatmap(hRes);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange]);

  useEffect(() => {
    const controller = new AbortController();
    loadData({ signal: controller.signal });
    return () => controller.abort();
  }, [loadData, refreshNonce]);

  if (loading && !deptsData) return <HoiLoadingState label="Loading Department Performance Intelligence..." />;

  const depts = (deptsData?.departments || [])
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
      <HoiErrorBanner error={error} onRetry={() => loadData()} />
      <HoiConfidenceBanner confidence={deptsData?.confidence} />

      <div style={{ padding: '0.6rem 0.9rem', background: '#121212', border: '1px solid #262626', borderRadius: '4px', fontSize: '0.74rem', color: '#aaa' }}>
        Note: Department comparisons measure recorded/verified biometric attendance coverage only against the configured analytics target ({deptsData?.target_pct ?? 80}%), not academic quality.
      </div>

      <HoiCard title="Department Attendance Comparison (%)">
        <HoiBarChart
          labels={depts.map((d) => d.id)}
          datasets={[
            {
              label: 'Current Period %',
              data: depts.map((d) => d.recorded_attendance_pct ?? 0),
              backgroundColor: depts.map((d) => (d.below_target ? '#fbbf24' : '#4ade80')),
            },
            {
              label: 'Previous Period %',
              data: depts.map((d) => d.previous_period_pct ?? 0),
              backgroundColor: 'rgba(156, 163, 175, 0.45)',
            },
          ]}
        />
      </HoiCard>

      <HoiCard
        title="Department Performance Scorecards"
        right={
          <input
            className="hoi-input-sm"
            placeholder="Filter department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        }
      >
        {!depts.length ? (
          <HoiEmptyState title="No Departments Found" />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead>
                <tr>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('id')}>Department</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('active_students')}>Population</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('recorded_attendance_pct')}>Rec. %</th>
                  <th>Prev %</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('delta_pct')}>Change</th>
                  <th>Pending Ver.</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('students_below_threshold')}>Low Att.</th>
                  <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('consecutive_absence_students')}>Consec ≥3</th>
                  <th>Device Cov %</th>
                  <th>Confidence</th>
                </tr>
              </thead>
              <tbody>
                {depts.map((d) => (
                  <tr key={d.id}>
                    <td><strong>{d.id}</strong></td>
                    <td>{d.active_students}</td>
                    <td style={{ color: d.below_target ? '#fbbf24' : '#4ade80', fontWeight: 700 }}>
                      {formatPct(d.recorded_attendance_pct)}
                    </td>
                    <td>{formatPct(d.previous_period_pct, '—')}</td>
                    <td style={{ color: d.delta_pct > 0 ? '#4ade80' : d.delta_pct < 0 ? '#f87171' : '#888' }}>
                      {d.delta_pct !== null && d.delta_pct !== undefined ? `${d.delta_pct > 0 ? '+' : ''}${d.delta_pct}%` : '—'}
                    </td>
                    <td>{d.pending_verification}</td>
                    <td>{d.students_below_threshold}</td>
                    <td>{d.consecutive_absence_students}</td>
                    <td>{formatPct(d.device_coverage_pct, 'N/A')}</td>
                    <td><HoiConfidenceBadge status={d.confidence_label} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </HoiCard>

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
    </div>
  );
}
