import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Search } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatNumber, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBarChart,
  HoiCard,
  HoiConfidenceBadge,
  HoiConfidenceBanner,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLineChart,
  HoiLoadingState,
  HoiPagination,
} from '../../components/hoi/HoiShared';

export default function HoiAcademicPage() {
  const { academicApi, dateRange, refreshNonce, attendanceSyncNonce } = useHoiAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview'); // overview | departments | years | classes
  const [granularity, setGranularity] = useState('daily');
  const [overview, setOverview] = useState(null);
  const [trends, setTrends] = useState(null);
  const [deptsData, setDeptsData] = useState(null);
  const [yearsData, setYearsData] = useState(null);
  const [classesData, setClassesData] = useState(null);
  const [classSearch, setClassSearch] = useState('');
  const [classDept, setClassDept] = useState('');
  const [classYear, setClassYear] = useState('');
  const [classPage, setClassPage] = useState(1);

  const [selectedDept, setSelectedDept] = useState(null);
  const [deptDetail, setDeptDetail] = useState(null);
  const [selectedClass, setSelectedClass] = useState(null);
  const [classDetail, setClassDetail] = useState(null);
  const [studentSearch, setStudentSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportMsg, setExportMsg] = useState('');
  const lastAttRef = React.useRef(attendanceSyncNonce);

  const loadTab = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const qs = buildDateQueryParams(dateRange);
      if (tab === 'overview') {
        const [ov, tr] = await Promise.all([
          academicApi.get(`/api/hoi/v1/overview?${qs.toString()}`, { signal }),
          academicApi.get(`/api/hoi/v1/attendance/trends?granularity=${granularity}&${qs.toString()}`, { signal }),
        ]);
        if (signal?.aborted) return;
        setOverview(ov);
        setTrends(tr);
      } else if (tab === 'departments') {
        const res = await academicApi.get(`/api/hoi/v1/departments?${qs.toString()}`, { signal });
        if (signal?.aborted) return;
        setDeptsData(res);
      } else if (tab === 'years') {
        const res = await academicApi.get(`/api/hoi/v1/academic-years?${qs.toString()}`, { signal });
        if (signal?.aborted) return;
        setYearsData(res);
      } else if (tab === 'classes') {
        const cqs = new URLSearchParams(qs);
        cqs.set('page', String(classPage));
        cqs.set('page_size', '25');
        if (classSearch.trim()) cqs.set('search', classSearch.trim());
        if (classDept) cqs.set('department', classDept);
        if (classYear) cqs.set('year', classYear);
        const res = await academicApi.get(`/api/hoi/v1/classes?${cqs.toString()}`, { signal });
        if (signal?.aborted) return;
        setClassesData(res);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi, dateRange, tab, granularity, classPage, classSearch, classDept, classYear]);

  const openDepartment = useCallback(async (deptId, { silent = false } = {}) => {
    setSelectedDept(deptId);
    if (!silent) {
      setDeptDetail(null);
      setLoading(true);
    }
    try {
      const qs = buildDateQueryParams(dateRange).toString();
      const det = await academicApi.get(`/api/hoi/v1/departments/${encodeURIComponent(deptId)}?${qs}`);
      setDeptDetail(det);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange]);

  const openClass = useCallback(async (classId, searchOverride = studentSearch, { silent = false } = {}) => {
    setSelectedClass(classId);
    if (!silent) {
      setClassDetail(null);
      setLoading(true);
    }
    try {
      const qs = buildDateQueryParams(dateRange);
      qs.set('page', '1');
      qs.set('page_size', '150');
      if (searchOverride.trim()) qs.set('search', searchOverride.trim());
      const det = await academicApi.get(`/api/hoi/v1/classes/${encodeURIComponent(classId)}?${qs.toString()}`);
      setClassDetail(det);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange, studentSearch]);

  // Load main tabs cleanly when not drilled into a specific department or class
  useEffect(() => {
    if (selectedClass || selectedDept) return undefined;
    const controller = new AbortController();
    const isAutoOnly = lastAttRef.current !== attendanceSyncNonce;
    lastAttRef.current = attendanceSyncNonce;
    loadTab({ signal: controller.signal, silent: isAutoOnly && Boolean(overview || deptsData || yearsData || classesData) });
    return () => controller.abort();
  }, [loadTab, refreshNonce, attendanceSyncNonce, selectedClass, selectedDept]);

  // Silent live-sync updates when drilled down into a department or class
  const drillSyncRef = React.useRef({ att: attendanceSyncNonce, ref: refreshNonce });
  useEffect(() => {
    if (drillSyncRef.current.att === attendanceSyncNonce && drillSyncRef.current.ref === refreshNonce) return;
    const silent = drillSyncRef.current.att !== attendanceSyncNonce && drillSyncRef.current.ref === refreshNonce;
    drillSyncRef.current = { att: attendanceSyncNonce, ref: refreshNonce };
    if (selectedClass) {
      openClass(selectedClass, studentSearch, { silent });
    } else if (selectedDept) {
      openDepartment(selectedDept, { silent });
    }
  }, [attendanceSyncNonce, refreshNonce, selectedClass, selectedDept, studentSearch, openClass, openDepartment]);

  const exportClassReport = async (classId, fmt) => {
    setExportMsg(`Generating ${fmt.toUpperCase()} report for ${classId}...`);
    try {
      const gen = await academicApi.post('/api/hoi/v1/reports/generate', {
        report_type: 'class_section_attendance',
        export_format: fmt,
        date_range: dateRange.preset,
        start_date: dateRange.startDate || null,
        end_date: dateRange.endDate || null,
        class_id: classId,
      });
      const jobId = gen?.job?.job_id;
      const { blob, filename } = await academicApi.downloadBlob(`/api/hoi/v1/reports/jobs/${jobId}/download`);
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

  // Class Drill-down view
  if (selectedClass) {
    const cs = classDetail?.class_summary;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => { setSelectedClass(null); setClassDetail(null); }}>
            <ArrowLeft size={14} /> Back to Academic Analytics
          </button>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
            <button type="button" className="hoi-btn-secondary" onClick={() => exportClassReport(selectedClass, 'xlsx')}>
              <Download size={13} /> Export Excel
            </button>
            <button type="button" className="hoi-btn-primary" onClick={() => exportClassReport(selectedClass, 'pdf')}>
              <Download size={13} /> Export PDF
            </button>
          </div>
        </div>
        <HoiErrorBanner error={error} onRetry={() => openClass(selectedClass)} />
        {loading || !classDetail ? <HoiLoadingState /> : (
          <>
            <HoiConfidenceBanner confidence={classDetail.confidence} />
            <div className="hoi-kpi-grid">
              <HoiKpiCard label="Class Sheet" value={cs.id} subtext={`${cs.department} · ${cs.year_label}`} />
              <HoiKpiCard label="Enrolled Students" value={formatNumber(cs.active_students)} />
              <HoiKpiCard label="Recorded Attendance" value={formatPct(cs.recorded_attendance_pct)} tone="info" subtext={`${formatNumber(cs.recorded_present)} / ${formatNumber(cs.expected_student_days)} student-days`} />
              <HoiKpiCard label="Verified / Pending" value={cs.verified_attendance_pct !== null && cs.verified_attendance_pct !== undefined ? formatPct(cs.verified_attendance_pct) : 'UNAVAILABLE'} subtext={`${formatNumber(cs.pending_verification)} pending verification`} tone={cs.pending_verification > 0 ? 'warning' : 'success'} />
            </div>

            <div className="hoi-grid-2">
              <HoiCard title="Class Attendance Trend">
                <HoiLineChart
                  labels={(classDetail.daily_trend || []).map((d) => d.date)}
                  datasets={[{ label: 'Recorded %', data: (classDetail.daily_trend || []).map((d) => d.recorded_attendance_pct), borderColor: '#4ade80', fill: false }]}
                />
              </HoiCard>
              <HoiCard title="Mapped Biometric Devices">
                {!classDetail.mapped_devices?.length ? (
                  <HoiEmptyState title="No Mapped Devices" message="This class has no active mapped biometric devices." />
                ) : (
                  <div className="hoi-table-wrap">
                    <table className="hoi-table">
                      <thead><tr><th>Device</th><th>Connectivity</th><th>Last Retrieval</th></tr></thead>
                      <tbody>
                        {classDetail.mapped_devices.map((d) => (
                          <tr key={d.device_id}>
                            <td>{d.device_name}</td>
                            <td>{d.connectivity_state}</td>
                            <td>{d.last_successful_retrieval || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </HoiCard>
            </div>

            <HoiCard
              title={`Student Roster & Attendance (${classDetail.students?.length || 0})`}
              right={
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input
                    className="hoi-input-sm"
                    placeholder="Filter student..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                  <button type="button" className="hoi-btn-secondary" onClick={() => openClass(selectedClass, studentSearch)}>
                    <Search size={12} /> Search
                  </button>
                </div>
              }
            >
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead>
                    <tr>
                      <th>Emp Code</th>
                      <th>Student Name</th>
                      <th>Present / Exp</th>
                      <th>Pending</th>
                      <th>Rec. %</th>
                      <th>Streak</th>
                      <th>Last Punch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(classDetail.students || []).map((s) => (
                      <tr key={s.emp_code} style={{ cursor: 'pointer' }} onClick={() => navigate(`/hoi/students/${encodeURIComponent(s.emp_code)}`)}>
                        <td><strong>{s.emp_code}</strong></td>
                        <td>{s.student_name}</td>
                        <td>{s.recorded_present_days} / {s.expected_days}</td>
                        <td>{s.pending_days}</td>
                        <td>{formatPct(s.recorded_attendance_pct)}</td>
                        <td>{s.current_consecutive_absence_streak}</td>
                        <td>{s.last_punch || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </HoiCard>
          </>
        )}
      </div>
    );
  }

  // Department Drill-down view
  if (selectedDept) {
    const dep = deptDetail?.department;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div>
          <button type="button" className="hoi-btn-secondary" onClick={() => { setSelectedDept(null); setDeptDetail(null); }}>
            <ArrowLeft size={14} /> Back to Departments
          </button>
        </div>
        <HoiErrorBanner error={error} onRetry={() => openDepartment(selectedDept)} />
        {loading || !deptDetail ? <HoiLoadingState /> : (
          <>
            <HoiConfidenceBanner confidence={deptDetail.confidence} />
            <div className="hoi-kpi-grid">
              <HoiKpiCard label="Department" value={dep.id} subtext={`${dep.sheet_count} class worksheets`} />
              <HoiKpiCard label="Active Students" value={formatNumber(dep.active_students)} />
              <HoiKpiCard label="Recorded Attendance" value={formatPct(dep.recorded_attendance_pct)} tone="info" subtext={`${formatNumber(dep.recorded_present)} / ${formatNumber(dep.expected_student_days)}`} />
              <HoiKpiCard label="Pending Verification" value={formatNumber(dep.pending_verification)} tone={dep.pending_verification > 0 ? 'warning' : 'default'} />
            </div>
            <HoiCard title="Department Trend">
              <HoiLineChart
                labels={(deptDetail.daily_trend || []).map((d) => d.date)}
                datasets={[{ label: `${dep.id} %`, data: (deptDetail.daily_trend || []).map((d) => d.recorded_attendance_pct), borderColor: '#60a5fa', fill: false }]}
              />
            </HoiCard>
            <HoiCard title="Class & Section Breakdown">
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead>
                    <tr><th>Class</th><th>Year</th><th>Students</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Confidence</th></tr>
                  </thead>
                  <tbody>
                    {(deptDetail.classes || []).map((c) => (
                      <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => openClass(c.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{c.id}</strong></td>
                        <td>{c.year_label}</td>
                        <td>{c.active_students}</td>
                        <td>{c.recorded_present}</td>
                        <td>{c.pending_verification}</td>
                        <td>{formatPct(c.recorded_attendance_pct)}</td>
                        <td><HoiConfidenceBadge status={c.confidence_label} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </HoiCard>
          </>
        )}
      </div>
    );
  }

  const activeConfidence = overview?.confidence || deptsData?.confidence || yearsData?.confidence || classesData?.confidence;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadTab()} />
      <HoiConfidenceBanner confidence={activeConfidence} />

      {/* Sub-module Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {[
          { id: 'overview', label: 'Overview & Trends' },
          { id: 'departments', label: 'Departments' },
          { id: 'years', label: 'Academic Years' },
          { id: 'classes', label: 'Classes & Sections' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'hoi-btn-primary' : 'hoi-btn-secondary'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? <HoiLoadingState /> : (
        <>
          {tab === 'overview' && overview && (
            <>
              <div className="hoi-kpi-grid">
                <HoiKpiCard label="Total Academic Population" value={formatNumber(overview.academic_summary.total_active_students)} />
                <HoiKpiCard label="Recorded Present" value={formatNumber(overview.academic_summary.recorded_present)} tone="success" />
                <HoiKpiCard label="Recorded Not Present" value={formatNumber(overview.academic_summary.recorded_not_present)} tone="danger" />
                <HoiKpiCard label="Pending Verification" value={formatNumber(overview.academic_summary.pending_verification)} tone="warning" />
              </div>
              <HoiCard
                title="Attendance Trends"
                right={
                  <select className="hoi-select" value={granularity} onChange={(e) => setGranularity(e.target.value)} aria-label="Trend granularity">
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                }
              >
                <HoiLineChart
                  labels={(trends?.series || []).map((s) => s.period)}
                  datasets={[{ label: `${granularity.toUpperCase()} Recorded %`, data: (trends?.series || []).map((s) => s.recorded_attendance_pct), borderColor: '#4ade80', fill: true, backgroundColor: 'rgba(74, 222, 128, 0.12)' }]}
                />
              </HoiCard>
            </>
          )}

          {tab === 'departments' && deptsData && (
            <HoiCard title="Dynamic Department Analytics" subtitle="Click any department row to inspect year and class drill-downs">
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Students</th>
                      <th>Classes</th>
                      <th>Rec. Present</th>
                      <th>Pending Ver.</th>
                      <th>Rec. %</th>
                      <th>Ver. % (Sub)</th>
                      <th>Ver. Cov %</th>
                      <th>Prev Period</th>
                      <th>Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(deptsData.departments || []).map((d) => (
                      <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => openDepartment(d.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{d.id}</strong></td>
                        <td>{d.active_students}</td>
                        <td>{d.sheet_count}</td>
                        <td>{d.recorded_present}</td>
                        <td>{d.pending_verification}</td>
                        <td>{formatPct(d.recorded_attendance_pct)}</td>
                        <td>{d.verified_attendance_pct !== null && d.verified_attendance_pct !== undefined ? formatPct(d.verified_attendance_pct) : '—'}</td>
                        <td>{d.verification_coverage_pct !== null && d.verification_coverage_pct !== undefined ? formatPct(d.verification_coverage_pct) : '—'}</td>
                        <td>{d.delta_pct !== null && d.delta_pct !== undefined ? `${d.delta_pct > 0 ? '+' : ''}${d.delta_pct}%` : '—'}</td>
                        <td><HoiConfidenceBadge status={d.confidence_label} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </HoiCard>
          )}

          {tab === 'years' && yearsData && (
            <>
              <HoiCard title="Academic Year Comparison">
                <HoiBarChart
                  labels={(yearsData.academic_years || []).map((y) => y.name)}
                  datasets={[{ label: 'Recorded %', data: (yearsData.academic_years || []).map((y) => y.recorded_attendance_pct ?? 0), backgroundColor: '#60a5fa' }]}
                />
              </HoiCard>
              <HoiCard title="Academic Year Breakdown">
                <div className="hoi-table-wrap">
                  <table className="hoi-table">
                    <thead>
                      <tr><th>Academic Year</th><th>Students</th><th>Departments</th><th>Classes</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Confidence</th></tr>
                    </thead>
                    <tbody>
                      {(yearsData.academic_years || []).map((y) => (
                        <tr key={y.id}>
                          <td><strong>{y.name}</strong></td>
                          <td>{y.active_students}</td>
                          <td>{y.department_count}</td>
                          <td>{y.sheet_count}</td>
                          <td>{y.recorded_present}</td>
                          <td>{y.pending_verification}</td>
                          <td>{formatPct(y.recorded_attendance_pct)}</td>
                          <td><HoiConfidenceBadge status={y.confidence_label} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </HoiCard>
            </>
          )}

          {tab === 'classes' && classesData && (
            <HoiCard
              title="Classes & Sections"
              subtitle="Click any class to view searchable student attendance, mapped devices, and exports"
              right={
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <input
                    className="hoi-input-sm"
                    placeholder="Search class..."
                    value={classSearch}
                    onChange={(e) => { setClassSearch(e.target.value); setClassPage(1); }}
                  />
                  <select className="hoi-input-sm" value={classYear} onChange={(e) => { setClassYear(e.target.value); setClassPage(1); }}>
                    <option value="">All Years</option>
                    <option value="I">First Year (I)</option>
                    <option value="II">Second Year (II)</option>
                    <option value="III">Third Year (III)</option>
                    <option value="IV">Fourth Year (IV)</option>
                  </select>
                  <input
                    className="hoi-input-sm"
                    placeholder="Dept (e.g. CSE)"
                    value={classDept}
                    onChange={(e) => { setClassDept(e.target.value.toUpperCase()); setClassPage(1); }}
                    style={{ width: '110px' }}
                  />
                </div>
              }
            >
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead>
                    <tr><th>Class</th><th>Department</th><th>Year</th><th>Students</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Devices</th><th>Confidence</th></tr>
                  </thead>
                  <tbody>
                    {(classesData.classes || []).map((c) => (
                      <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => openClass(c.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{c.id}</strong></td>
                        <td>{c.department}</td>
                        <td>{c.year_label}</td>
                        <td>{c.active_students}</td>
                        <td>{c.recorded_present}</td>
                        <td>{c.pending_verification}</td>
                        <td>{formatPct(c.recorded_attendance_pct)}</td>
                        <td>{(c.mapped_devices || []).length}</td>
                        <td><HoiConfidenceBadge status={c.confidence_label} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <HoiPagination pagination={classesData.pagination} onPageChange={setClassPage} />
            </HoiCard>
          )}
        </>
      )}
    </div>
  );
}
