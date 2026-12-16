import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiConfidenceBanner,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLoadingState,
  HoiPagination,
  HoiSeverityBadge,
} from '../../components/hoi/HoiShared';

export default function HoiWatchlistPage() {
  const { academicApi, dateRange, refreshNonce } = useHoiAuth();
  const navigate = useNavigate();

  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Interactive Eligibility Calculator
  const [calcEmp, setCalcEmp] = useState('');
  const [calcTarget, setCalcTarget] = useState(75);
  const [calcRemain, setCalcRemain] = useState(30);
  const [calcResult, setCalcResult] = useState(null);

  const loadWatchlist = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const dr = dateRange.preset === 'today' ? { preset: 'current_month' } : dateRange;
      const qs = buildDateQueryParams(dr);
      qs.set('page', String(page));
      qs.set('page_size', '25');
      if (category) qs.set('category', category);
      if (severity) qs.set('severity', severity);
      if (department) qs.set('department', department);
      if (year) qs.set('year', year);
      if (verificationStatus) qs.set('verification_status', verificationStatus);
      const res = await academicApi.get(`/api/hoi/v1/attendance/watchlist?${qs.toString()}`, { signal });
      setData(res);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange, page, category, severity, department, year, verificationStatus]);

  useEffect(() => {
    const controller = new AbortController();
    loadWatchlist({ signal: controller.signal });
    return () => controller.abort();
  }, [loadWatchlist, refreshNonce]);

  const runCalculator = async (e) => {
    e.preventDefault();
    if (!calcEmp.trim()) return;
    try {
      const res = await academicApi.get(
        `/api/hoi/v1/students/${encodeURIComponent(calcEmp.trim())}/eligibility?target_pct=${calcTarget}&remaining_working_days=${calcRemain}`
      );
      setCalcResult(res);
    } catch (err) {
      setError(err);
    }
  };

  const sum = data?.summary || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadWatchlist()} />
      <HoiConfidenceBanner confidence={data?.confidence} />

      <div className="hoi-kpi-grid">
        <HoiKpiCard label="Total Flagged Students" value={sum.total_flagged ?? 0} subtext="Academic watchlist (rule-based)" />
        <HoiKpiCard label="Critical (<65% / Zero)" value={sum.critical_count ?? 0} tone="danger" />
        <HoiKpiCard label="Warning (<75% / Streak)" value={sum.warning_count ?? 0} tone="warning" />
        <HoiKpiCard label="Data Collection Issues" value={sum.data_collection_count ?? 0} subtext="Pending device verification (separated)" tone="info" />
      </div>

      {/* Attendance Eligibility Calculator */}
      <HoiCard title="Attendance Eligibility Calculator (Advisory Analytics)" subtitle="Computes consecutive present days required to reach target threshold using verified records">
        <form onSubmit={runCalculator} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input className="hoi-input" placeholder="Student Emp Code" value={calcEmp} onChange={(e) => setCalcEmp(e.target.value)} required />
          <label style={{ fontSize: '0.74rem', color: '#aaa' }}>
            Target %:
            <input type="number" min="1" max="100" className="hoi-input-sm" style={{ marginLeft: '0.35rem', width: '70px' }} value={calcTarget} onChange={(e) => setCalcTarget(Number(e.target.value))} />
          </label>
          <label style={{ fontSize: '0.74rem', color: '#aaa' }}>
            Remaining Working Days:
            <input type="number" min="0" max="365" className="hoi-input-sm" style={{ marginLeft: '0.35rem', width: '75px' }} value={calcRemain} onChange={(e) => setCalcRemain(Number(e.target.value))} />
          </label>
          <button type="submit" className="hoi-btn-primary"><Calculator size={13} /> Calculate</button>
        </form>
        {calcResult?.eligibility && (
          <div style={{ padding: '0.75rem', background: '#101010', border: '1px solid #2b2b2b', borderRadius: '4px', fontSize: '0.78rem', display: 'flex', flexWrap: 'wrap', gap: '1.25rem' }}>
            <span>Emp Code: <strong>{calcResult.emp_code}</strong></span>
            <span>Current: <strong>{formatPct(calcResult.eligibility.current_attendance_pct)}</strong> ({calcResult.eligibility.present_days}/{calcResult.eligibility.eligible_days})</span>
            <span>Additional Consecutive Present Needed: <strong>{calcResult.eligibility.additional_consecutive_present_needed ?? 'N/A'}</strong></span>
            <span>Achievable in {calcResult.eligibility.remaining_working_days} days: <strong style={{ color: calcResult.eligibility.achievable_within_remaining_days ? '#4ade80' : '#f87171' }}>{calcResult.eligibility.achievable_within_remaining_days === null ? 'Unknown' : calcResult.eligibility.achievable_within_remaining_days ? 'YES' : 'NO'}</strong></span>
          </div>
        )}
      </HoiCard>

      <HoiCard
        title="Watchlist Entries & Rule Evidence"
        subtitle="Note: Configured thresholds (65% critical, 75% warning, 3 consecutive absences) are analytics defaults; click a student to inspect full profile"
        right={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <select className="hoi-input-sm" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
              <option value="">All Categories</option>
              <option value="critical_attendance">Critical Attendance</option>
              <option value="below_target">Below Target</option>
              <option value="consecutive_absences">Consecutive Absences</option>
              <option value="no_recent_attendance">No Recent Attendance</option>
              <option value="missing_verification">Missing Verification (Device)</option>
            </select>
            <select className="hoi-input-sm" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }}>
              <option value="">All Severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Data Issue (Info)</option>
            </select>
            <input className="hoi-input-sm" placeholder="Dept (CSE)" value={department} onChange={(e) => { setDepartment(e.target.value.toUpperCase()); setPage(1); }} style={{ width: '90px' }} />
            <select className="hoi-input-sm" value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }}>
              <option value="">All Years</option>
              <option value="I">I</option><option value="II">II</option><option value="III">III</option><option value="IV">IV</option>
            </select>
            <select className="hoi-input-sm" value={verificationStatus} onChange={(e) => { setVerificationStatus(e.target.value); setPage(1); }}>
              <option value="">All Verifications</option>
              <option value="VERIFIED">VERIFIED</option>
              <option value="PROVISIONAL">PROVISIONAL</option>
              <option value="PENDING_VERIFICATION">PENDING VERIFICATION</option>
            </select>
          </div>
        }
      >
        {loading && !data ? <HoiLoadingState /> : !data?.entries?.length ? (
          <HoiEmptyState title="No Watchlist Alerts" message="No students matched the selected watchlist criteria." />
        ) : (
          <>
            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Emp Code</th>
                    <th>Student Name</th>
                    <th>Class</th>
                    <th>Present / Exp</th>
                    <th>Rec. %</th>
                    <th>Streak</th>
                    <th>Verification</th>
                    <th>Rule &amp; Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map((e) => (
                    <tr key={`${e.sheet_name}-${e.emp_code}`} style={{ cursor: 'pointer' }} onClick={() => navigate(`/hoi/students/${encodeURIComponent(e.emp_code)}`)}>
                      <td><HoiSeverityBadge severity={e.severity} /></td>
                      <td><strong style={{ color: '#60a5fa' }}>{e.emp_code}</strong></td>
                      <td>{e.student_name}</td>
                      <td>{e.sheet_name}</td>
                      <td>{e.recorded_present_days} / {e.expected_days}</td>
                      <td>{formatPct(e.recorded_attendance_pct)}</td>
                      <td>{e.current_consecutive_absence_streak}</td>
                      <td><HoiBadge label={e.verification_label} /></td>
                      <td style={{ maxWidth: '340px' }}>
                        {e.rules_triggered.map((r, i) => (
                          <div key={i} style={{ fontSize: '0.71rem', color: '#ccc' }}>
                            • {r.rule} <span style={{ color: '#777' }}>({r.evidence})</span>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <HoiPagination pagination={data.pagination} onPageChange={setPage} />
          </>
        )}
      </HoiCard>
    </div>
  );
}
