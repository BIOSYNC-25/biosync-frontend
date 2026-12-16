import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Link2, Search } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiConfidenceBanner,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLineChart,
  HoiLoadingState,
  HoiPagination,
} from '../../components/hoi/HoiShared';

export default function HoiStudentsPage() {
  const { empCode } = useParams();
  const navigate = useNavigate();
  const { academicApi, dateRange, refreshNonce } = useHoiAuth();

  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [page, setPage] = useState(1);
  const [listData, setListData] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportMsg, setExportMsg] = useState('');

  // Cross-system identity review form
  const [reviewOpen, setReviewOpen] = useState(false);
  const [hostelCodeInput, setHostelCodeInput] = useState('');
  const [regNoInput, setRegNoInput] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const loadList = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildDateQueryParams(dateRange);
      qs.set('page', String(page));
      qs.set('page_size', '25');
      if (search.trim()) qs.set('search', search.trim());
      if (department) qs.set('department', department);
      if (year) qs.set('year', year);
      const res = await academicApi.get(`/api/hoi/v1/students?${qs.toString()}`, { signal });
      setListData(res);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange, page, search, department, year]);

  const loadDetail = useCallback(async (code, { signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const dr = dateRange.preset === 'today' ? { preset: 'current_month' } : dateRange;
      const qs = buildDateQueryParams(dr).toString();
      const res = await academicApi.get(`/api/hoi/v1/students/${encodeURIComponent(code)}?${qs}`, { signal });
      setDetail(res);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange]);

  useEffect(() => {
    const controller = new AbortController();
    if (empCode) {
      loadDetail(empCode, { signal: controller.signal });
    } else {
      setDetail(null);
      loadList({ signal: controller.signal });
    }
    return () => controller.abort();
  }, [empCode, loadDetail, loadList, refreshNonce]);

  const exportStudent = async (fmt) => {
    setExportMsg(`Generating ${fmt.toUpperCase()}...`);
    try {
      const dr = dateRange.preset === 'today' ? 'current_month' : dateRange.preset;
      const gen = await academicApi.post('/api/hoi/v1/reports/generate', {
        report_type: 'individual_academic_student',
        export_format: fmt,
        date_range: dr,
        start_date: dateRange.startDate || null,
        end_date: dateRange.endDate || null,
        emp_code: empCode,
      });
      const { blob, filename } = await academicApi.downloadBlob(`/api/hoi/v1/reports/jobs/${gen.job.job_id}/download`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setExportMsg(`Downloaded ${filename}`);
    } catch (err) {
      setExportMsg(err?.message || 'Export failed.');
    }
  };

  const submitIdentityReview = async (action) => {
    try {
      await academicApi.post('/api/hoi/v1/identity-mappings/review', {
        academic_emp_code: empCode,
        hostel_emp_code: hostelCodeInput.trim() || null,
        verified_reg_no: regNoInput.trim() || null,
        action,
        note: reviewNote.trim() || null,
      });
      setReviewOpen(false);
      await loadDetail(empCode);
    } catch (err) {
      setError(err);
    }
  };

  if (empCode) {
    const st = detail?.student;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/students')}>
            <ArrowLeft size={14} /> Back to Student Search
          </button>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
            <button type="button" className="hoi-btn-secondary" onClick={() => exportStudent('xlsx')}>
              <Download size={13} /> Excel
            </button>
            <button type="button" className="hoi-btn-primary" onClick={() => exportStudent('pdf')}>
              <Download size={13} /> PDF
            </button>
          </div>
        </div>
        <HoiErrorBanner error={error} onRetry={() => loadDetail(empCode)} />
        {loading && !detail ? <HoiLoadingState /> : st && (
          <>
            <HoiConfidenceBanner confidence={detail.confidence} />

            <HoiCard
              title={`${st.student_name} (${st.emp_code})`}
              subtitle={`${st.department} · ${st.year_label} · Class: ${st.sheet_name} · Register No: ${st.register_number || 'Not Mapped'}`}
              right={
                <button type="button" className="hoi-btn-secondary" onClick={() => setReviewOpen((v) => !v)}>
                  <Link2 size={13} /> Cross-System Identity ({detail.cross_system_mapping?.verification_status || 'unlinked'})
                </button>
              }
            >
              {reviewOpen && (
                <div style={{ padding: '0.85rem', background: '#101010', border: '1px solid #2b2b2b', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fff' }}>
                    Verified Cross-System Identity Review (Never auto-merged by name or prefix)
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <input className="hoi-input" placeholder="Hostel Emp Code (optional)" value={hostelCodeInput} onChange={(e) => setHostelCodeInput(e.target.value)} />
                    <input className="hoi-input" placeholder="Verified Register Number" value={regNoInput} onChange={(e) => setRegNoInput(e.target.value)} />
                    <input className="hoi-input" placeholder="Review note" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button type="button" className="hoi-btn-primary" onClick={() => submitIdentityReview('verify')}>Verify Mapping</button>
                    <button type="button" className="hoi-btn-secondary" onClick={() => submitIdentityReview('flag_conflict')}>Flag Conflict</button>
                    <button type="button" className="hoi-btn-secondary" onClick={() => submitIdentityReview('reject')}>Reject</button>
                  </div>
                </div>
              )}

              <div className="hoi-kpi-grid">
                <HoiKpiCard label="Recorded Attendance %" value={formatPct(st.recorded_attendance_pct)} tone="info" subtext={`${st.recorded_present_days} / ${st.expected_days} days`} />
                <HoiKpiCard label="Verified Present / Absent" value={`${st.verified_present_days} / ${st.verified_absent_days}`} subtext={`Pending: ${st.pending_days} · Leave: ${st.approved_leave_days}`} tone="success" />
                <HoiKpiCard label="Current / Max Streak" value={`${st.current_consecutive_absence_streak} / ${st.max_consecutive_absence_streak}`} subtext="Consecutive not-present days" tone={st.current_consecutive_absence_streak >= 3 ? 'danger' : 'default'} />
                <HoiKpiCard label="Eligibility Target (75%)" value={detail.eligibility?.additional_consecutive_present_needed ?? '—'} subtext={detail.eligibility?.note || 'Advisory calculation'} tone="warning" />
              </div>

              <div style={{ fontSize: '0.75rem', color: '#9a9a9a' }}>
                Historical Class Sheets Observed: <strong style={{ color: '#fff' }}>{(st.historical_sheets || []).join(', ') || st.sheet_name}</strong>
                {' · '}First Attendance: <strong style={{ color: '#fff' }}>{st.first_recorded_attendance || '—'}</strong>
                {' · '}Last Attendance: <strong style={{ color: '#fff' }}>{st.last_recorded_attendance || '—'}</strong>
              </div>
            </HoiCard>

            <div className="hoi-grid-2">
              <HoiCard title="Monthly Attendance History">
                <HoiLineChart
                  labels={(detail.monthly_history || []).map((m) => m.month)}
                  datasets={[{ label: 'Monthly Recorded %', data: (detail.monthly_history || []).map((m) => m.recorded_attendance_pct), borderColor: '#4ade80', fill: false }]}
                />
              </HoiCard>

              <HoiCard title="Management Observations">
                {!detail.observations?.length ? (
                  <HoiEmptyState title="No Student Observations" message="Create observations from the Management Observations module." />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {detail.observations.map((o) => (
                      <div key={o.observation_id} style={{ padding: '0.65rem', background: '#101010', border: '1px solid #262626', borderRadius: '3px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 700 }}>
                          <span>{o.title}</span>
                          <HoiBadge label={o.status.toUpperCase()} />
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#aaa', marginTop: '0.25rem' }}>{o.content}</div>
                      </div>
                    ))}
                  </div>
                )}
              </HoiCard>
            </div>

            <HoiCard title="Daily Attendance Calendar & Punch Records">
              {!detail.attendance_calendar?.length ? (
                <HoiEmptyState title="No Daily Records" message="No attendance records found in the selected period." />
              ) : (
                <div className="hoi-table-wrap">
                  <table className="hoi-table">
                    <thead>
                      <tr><th>Date</th><th>Class Sheet</th><th>Classification</th><th>Raw Status</th><th>Last Punch</th><th>Direction</th><th>Punch Records</th><th>Coverage</th></tr>
                    </thead>
                    <tbody>
                      {detail.attendance_calendar.map((d) => (
                        <tr key={`${d.date}-${d.sheet_name}`}>
                          <td>{d.date}</td>
                          <td>{d.sheet_name}</td>
                          <td><HoiBadge label={d.classification} color={d.classification.includes('present') ? '#4ade80' : d.classification.includes('absent') ? '#f87171' : '#fbbf24'} /></td>
                          <td>{d.raw_status}</td>
                          <td>{d.last_punch || '—'}</td>
                          <td>{d.direction || '—'}</td>
                          <td>{d.punch_records || '—'}</td>
                          <td>{d.verification_coverage}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </HoiCard>
          </>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadList()} />
      {listData?.confidence && <HoiConfidenceBanner confidence={listData.confidence} />}

      <HoiCard
        title="Unified Student Intelligence Search (Academic)"
        subtitle="Search by Student Name, Academic Employee Code, Department, Year, or Class (Hostel linkage activates in Stage 3)"
        right={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <input
              className="hoi-input-sm"
              placeholder="Search name or Emp Code..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              style={{ width: '210px' }}
            />
            <input
              className="hoi-input-sm"
              placeholder="Dept (CSE)"
              value={department}
              onChange={(e) => { setDepartment(e.target.value.toUpperCase()); setPage(1); }}
              style={{ width: '95px' }}
            />
            <select className="hoi-input-sm" value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }}>
              <option value="">All Years</option>
              <option value="I">I</option>
              <option value="II">II</option>
              <option value="III">III</option>
              <option value="IV">IV</option>
            </select>
            <button type="button" className="hoi-btn-secondary" onClick={() => loadList()}>
              <Search size={12} /> Search
            </button>
          </div>
        }
      >
        {loading && !listData ? <HoiLoadingState /> : !listData?.students?.length ? (
          <HoiEmptyState title="No Matching Students" message="Try adjusting your search query or filters." />
        ) : (
          <>
            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead>
                  <tr>
                    <th>Emp Code</th>
                    <th>Student Name</th>
                    <th>Department</th>
                    <th>Class</th>
                    <th>Present / Exp</th>
                    <th>Pending</th>
                    <th>Rec. %</th>
                    <th>Streak</th>
                    <th>Cross-System</th>
                  </tr>
                </thead>
                <tbody>
                  {listData.students.map((s) => (
                    <tr
                      key={`${s.sheet_name}-${s.emp_code}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => navigate(`/hoi/students/${encodeURIComponent(s.emp_code)}`)}
                    >
                      <td><strong style={{ color: '#60a5fa' }}>{s.emp_code}</strong></td>
                      <td>{s.student_name}</td>
                      <td>{s.department}</td>
                      <td>{s.sheet_name}</td>
                      <td>{s.recorded_present_days} / {s.expected_days}</td>
                      <td>{s.pending_days}</td>
                      <td>{formatPct(s.recorded_attendance_pct)}</td>
                      <td>{s.current_consecutive_absence_streak}</td>
                      <td><HoiBadge label={s.cross_system_mapping?.verification_status || 'unlinked'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <HoiPagination pagination={listData.pagination} onPageChange={setPage} />
          </>
        )}
      </HoiCard>
    </div>
  );
}
