import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, Download, GraduationCap, Link2, Search } from 'lucide-react';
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
  const { empCode, residentId } = useParams();
  const navigate = useNavigate();
  const {
    academicApi,
    hostelApi,
    hostelEnabled,
    dateRange,
    refreshNonce,
    attendanceSyncNonce,
    hostelAttendanceSyncNonce,
  } = useHoiAuth();

  const [sourceFilter, setSourceFilter] = useState(hostelEnabled ? 'all' : 'academic'); // all | academic | hostel
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [hostelGroup, setHostelGroup] = useState('');
  const [worksheetName, setWorksheetName] = useState('');
  const [page, setPage] = useState(1);

  const [acadListData, setAcadListData] = useState(null);
  const [hostelListData, setHostelListData] = useState(null);
  const [hostelGroups, setHostelGroups] = useState([]);

  const [detail, setDetail] = useState(null); // Academic student detail
  const [linkedHostelDetail, setLinkedHostelDetail] = useState(null); // Combined Hostel half
  const [hostelDetail, setHostelDetail] = useState(null); // Direct Hostel resident detail
  const [linkedAcadDetail, setLinkedAcadDetail] = useState(null); // Verified linked Academic half

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hostelErr, setHostelErr] = useState(null);
  const [exportMsg, setExportMsg] = useState('');
  const lastSyncRef = useRef({ att: attendanceSyncNonce, hatt: hostelAttendanceSyncNonce });

  // Cross-system identity review form
  const [reviewOpen, setReviewOpen] = useState(false);
  const [hostelCodeInput, setHostelCodeInput] = useState('');
  const [regNoInput, setRegNoInput] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const loadList = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    setHostelErr(null);
    const qs = buildDateQueryParams(dateRange);

    const tasks = [];
    if (sourceFilter === 'all' || sourceFilter === 'academic') {
      const aqs = new URLSearchParams(qs);
      aqs.set('page', String(page));
      aqs.set('page_size', sourceFilter === 'all' ? '15' : '25');
      if (search.trim()) aqs.set('search', search.trim());
      if (department) aqs.set('department', department);
      if (year) aqs.set('year', year);
      tasks.push(
        academicApi
          .get(`/api/hoi/v1/students?${aqs.toString()}`, { signal })
          .then((res) => { if (!signal?.aborted) setAcadListData(res); })
          .catch((err) => { if (err?.name !== 'AbortError') setError(err); })
      );
    }

    if (hostelEnabled && (sourceFilter === 'all' || sourceFilter === 'hostel')) {
      const hqs = new URLSearchParams(qs);
      hqs.set('page', String(page));
      hqs.set('page_size', sourceFilter === 'all' ? '15' : '25');
      if (search.trim()) hqs.set('search', search.trim());
      if (department) hqs.set('department', department);
      if (hostelGroup) hqs.set('hostel_group', hostelGroup);
      if (worksheetName.trim()) hqs.set('worksheet_name', worksheetName.trim());
      tasks.push(
        hostelApi
          .get(`/api/hoi/v1/residents?${hqs.toString()}`, { signal })
          .then((res) => { if (!signal?.aborted) setHostelListData(res); })
          .catch((err) => { if (err?.name !== 'AbortError') setHostelErr(err); })
      );
      tasks.push(
        hostelApi
          .get(`/api/hoi/v1/hostel-groups?${qs.toString()}`, { signal })
          .then((res) => { if (!signal?.aborted) setHostelGroups((res?.hostel_groups || []).map((g) => g.id)); })
          .catch(() => {})
      );
    }

    try {
      await Promise.allSettled(tasks);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi, hostelApi, hostelEnabled, sourceFilter, dateRange, page, search, department, year, hostelGroup, worksheetName]);

  const loadAcademicDetail = useCallback(async (code, { signal, silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    setLinkedHostelDetail(null);
    try {
      const dr = dateRange.preset === 'today' ? { preset: 'current_month' } : dateRange;
      const qs = buildDateQueryParams(dr).toString();
      const res = await academicApi.get(`/api/hoi/v1/students/${encodeURIComponent(code)}?${qs}`, { signal });
      if (signal?.aborted) return;
      setDetail(res);
      const map = res?.cross_system_mapping;
      if (hostelEnabled && map?.verification_status === 'verified' && map?.hostel_emp_code) {
        try {
          const hRes = await hostelApi.get(`/api/hoi/v1/residents/${encodeURIComponent(map.hostel_emp_code)}?${qs}`, { signal });
          if (!signal?.aborted) setLinkedHostelDetail(hRes);
        } catch {
          // Independent source outage keeps Academic detail intact
        }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi, hostelApi, hostelEnabled, dateRange]);

  const loadHostelDetail = useCallback(async (resIdOrCode, { signal, silent = false } = {}) => {
    if (!hostelEnabled) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setHostelErr(null);
    setLinkedAcadDetail(null);
    try {
      const dr = dateRange.preset === 'today' ? { preset: 'current_month' } : dateRange;
      const qs = buildDateQueryParams(dr).toString();
      const res = await hostelApi.get(`/api/hoi/v1/residents/${encodeURIComponent(resIdOrCode)}?${qs}`, { signal });
      if (signal?.aborted) return;
      setHostelDetail(res);
      // Look up explicitly verified cross-system mapping only — never infer by name or prefix
      try {
        const mapList = await academicApi.get('/api/hoi/v1/identity-mappings?verification_status=verified&page=1&page_size=200', { signal });
        const emp = res?.resident?.emp_code;
        const reg = res?.resident?.register_number;
        const verified = (mapList?.mappings || []).find(
          (m) =>
            (emp && m.hostel_emp_code && m.hostel_emp_code.toLowerCase() === emp.toLowerCase()) ||
            (reg && m.verified_reg_no && m.verified_reg_no.toLowerCase() === reg.toLowerCase())
        );
        if (verified?.academic_emp_code) {
          const aRes = await academicApi.get(`/api/hoi/v1/students/${encodeURIComponent(verified.academic_emp_code)}?${qs}`, { signal });
          if (!signal?.aborted) setLinkedAcadDetail(aRes);
        }
      } catch {
        // Keep Hostel profile standalone if Academic mapping check fails
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setHostelErr(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [academicApi, hostelApi, hostelEnabled, dateRange]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastSyncRef.current.att !== attendanceSyncNonce ||
      lastSyncRef.current.hatt !== hostelAttendanceSyncNonce;
    lastSyncRef.current = { att: attendanceSyncNonce, hatt: hostelAttendanceSyncNonce };

    if (residentId) {
      setDetail(null);
      loadHostelDetail(residentId, { signal: controller.signal, silent: isAutoOnly && Boolean(hostelDetail) });
    } else if (empCode) {
      setHostelDetail(null);
      loadAcademicDetail(empCode, { signal: controller.signal, silent: isAutoOnly && Boolean(detail) });
    } else {
      setDetail(null);
      setHostelDetail(null);
      loadList({ signal: controller.signal, silent: isAutoOnly && Boolean(acadListData || hostelListData) });
    }
    return () => controller.abort();
  }, [
    residentId,
    empCode,
    loadList,
    loadAcademicDetail,
    loadHostelDetail,
    refreshNonce,
    attendanceSyncNonce,
    hostelAttendanceSyncNonce,
  ]);

  const downloadFromClient = async (apiClient, genBody) => {
    const gen = await apiClient.post('/api/hoi/v1/reports/generate', genBody);
    const { blob, filename } = await apiClient.downloadBlob(`/api/hoi/v1/reports/jobs/${gen.job.job_id}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return filename;
  };

  const exportAcademicStudent = async (fmt) => {
    setExportMsg(`Generating ${fmt.toUpperCase()}...`);
    try {
      const dr = dateRange.preset === 'today' ? 'current_month' : dateRange.preset;
      const fn = await downloadFromClient(academicApi, {
        report_type: 'individual_academic_student',
        export_format: fmt,
        date_range: dr,
        start_date: dateRange.startDate || null,
        end_date: dateRange.endDate || null,
        emp_code: empCode,
      });
      setExportMsg(`Downloaded ${fn}`);
    } catch (err) {
      setExportMsg(err?.message || 'Export failed.');
    }
  };

  const exportHostelResident = async (fmt, codeOverride = null) => {
    setExportMsg(`Generating Hostel ${fmt.toUpperCase()}...`);
    try {
      const dr = dateRange.preset === 'today' ? 'current_month' : dateRange.preset;
      const fn = await downloadFromClient(hostelApi, {
        report_type: 'individual_hostel_resident',
        export_format: fmt,
        date_range: dr,
        start_date: dateRange.startDate || null,
        end_date: dateRange.endDate || null,
        emp_code: codeOverride || residentId,
      });
      setExportMsg(`Downloaded ${fn}`);
    } catch (err) {
      setExportMsg(err?.message || 'Hostel export failed.');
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
      await loadAcademicDetail(empCode);
    } catch (err) {
      setError(err);
    }
  };

  // Direct Hostel Resident View (`/hoi/students/hostel/:residentId`)
  if (residentId) {
    const r = hostelDetail?.resident;
    const ac = linkedAcadDetail?.student;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/students')}>
            <ArrowLeft size={14} /> Back to Student Intelligence
          </button>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
            <button type="button" className="hoi-btn-secondary" onClick={() => exportHostelResident('xlsx')}>
              <Download size={13} /> Hostel Excel
            </button>
            <button type="button" className="hoi-btn-primary" onClick={() => exportHostelResident('pdf')}>
              <Download size={13} /> Hostel PDF
            </button>
            {ac && (
              <button type="button" className="hoi-btn-secondary" onClick={() => navigate(`/hoi/students/${encodeURIComponent(ac.emp_code)}`)}>
                Open Combined Academic Profile ({ac.emp_code})
              </button>
            )}
          </div>
        </div>
        <HoiErrorBanner error={hostelErr} onRetry={() => loadHostelDetail(residentId)} />
        {loading && !r ? <HoiLoadingState label="Loading Hostel Resident Profile..." /> : r && (
          <>
            <HoiConfidenceBanner confidence={hostelDetail.confidence} />
            <HoiCard
              title={`${r.resident_name} (${r.emp_code})`}
              subtitle={`Hostel: ${r.hostel_group || '—'} · Dept: ${r.department || '—'} · Worksheet: ${r.worksheet_name || '—'} · Reg No: ${r.register_number || 'Not Mapped'}`}
              right={<HoiBadge label={ac ? `VERIFIED LINK: ${ac.emp_code}` : 'HOSTEL RECORD'} color={ac ? '#4ade80' : '#60a5fa'} />}
            >
              <div className="hoi-kpi-grid-4">
                <HoiKpiCard label="Hostel Recorded %" value={formatPct(r.recorded_attendance_pct)} tone="info" subtext={`${r.recorded_present_days} / ${r.expected_days} expected days`} />
                <HoiKpiCard label="Hostel Verified % (Subset)" value={r.verified_attendance_pct !== null && r.verified_attendance_pct !== undefined ? formatPct(r.verified_attendance_pct) : 'UNAVAILABLE'} subtext={`Confirmed Absent: ${r.verified_absent_days ?? 0}`} tone="success" />
                <HoiKpiCard label="Pending Verification Days" value={r.pending_days ?? 0} tone={(r.pending_days || 0) > 0 ? 'warning' : 'default'} />
                <HoiKpiCard label="Latest First / Last Punch" value={`${r.first_punch || '—'} / ${r.last_punch || '—'}`} subtext={`First att: ${r.first_recorded_attendance || '—'} · Last: ${r.last_recorded_attendance || '—'}`} />
              </div>
              {(hostelDetail.hostel_assignments || []).length > 0 && (
                <div style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  <strong>Historical Transfers:</strong>{' '}
                  {hostelDetail.hostel_assignments.map((a, idx) => `${a.hostel_group} (${a.worksheet_name}, ${a.effective_from}–${a.effective_to || 'present'})`).join(' → ')}
                </div>
              )}
            </HoiCard>

            <HoiCard title="Monthly Hostel Attendance Trends">
              <HoiLineChart
                labels={(hostelDetail.monthly_history || []).map((m) => m.month)}
                datasets={[{ label: 'Hostel Monthly Recorded %', data: (hostelDetail.monthly_history || []).map((m) => m.recorded_attendance_pct), borderColor: '#60a5fa', fill: false }]}
              />
            </HoiCard>

            <HoiCard title="Hostel Daily Attendance History">
              {!hostelDetail.attendance_calendar?.length ? (
                <HoiEmptyState title="No Hostel Attendance Records" />
              ) : (
                <div className="hoi-table-wrap">
                  <table className="hoi-table">
                    <thead><tr><th>Date</th><th>Group</th><th>Worksheet</th><th>Status</th><th>First Punch</th><th>Last Punch</th><th>Coverage</th></tr></thead>
                    <tbody>
                      {hostelDetail.attendance_calendar.map((c) => (
                        <tr key={c.date}>
                          <td>{c.date}</td>
                          <td>{c.hostel_group}</td>
                          <td>{c.worksheet_name}</td>
                          <td><HoiBadge label={c.raw_status} color={c.raw_status === 'Present' ? '#4ade80' : '#f87171'} /></td>
                          <td>{c.first_punch || '—'}</td>
                          <td>{c.last_punch || '—'}</td>
                          <td>{c.verification_coverage}</td>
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

  // Academic (+ Verified Combined Hostel) Detail View (`/hoi/students/:empCode`)
  if (empCode) {
    const st = detail?.student;
    const hRes = linkedHostelDetail?.resident;
    const acadMonthly = detail?.monthly_history || [];
    const hostelMonthly = linkedHostelDetail?.monthly_history || [];
    const mergedMonths = Array.from(new Set([...acadMonthly.map((m) => m.month), ...hostelMonthly.map((m) => m.month)])).sort();

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/students')}>
            <ArrowLeft size={14} /> Back to Student Search
          </button>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
            <button type="button" className="hoi-btn-secondary" onClick={() => exportAcademicStudent('xlsx')}>
              <Download size={13} /> Academic Excel
            </button>
            <button type="button" className="hoi-btn-primary" onClick={() => exportAcademicStudent('pdf')}>
              <Download size={13} /> Academic PDF
            </button>
            {hRes && (
              <>
                <button type="button" className="hoi-btn-secondary" onClick={() => exportHostelResident('xlsx', hRes.emp_code)}>
                  <Download size={13} /> Hostel Excel
                </button>
                <button type="button" className="hoi-btn-secondary" onClick={() => exportHostelResident('pdf', hRes.emp_code)}>
                  <Download size={13} /> Hostel PDF
                </button>
              </>
            )}
          </div>
        </div>
        <HoiErrorBanner error={error} onRetry={() => loadAcademicDetail(empCode)} />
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
                    Verified Cross-System Identity Review (Never auto-merged by name or BH/GH prefix)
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

              <div className="hoi-kpi-grid-4">
                <HoiKpiCard label="Academic Recorded %" value={formatPct(st.recorded_attendance_pct)} tone="info" subtext={`${st.recorded_present_days} / ${st.expected_days} expected days`} />
                <HoiKpiCard label="Academic Verified % (Subset)" value={st.verified_attendance_pct !== null && st.verified_attendance_pct !== undefined ? formatPct(st.verified_attendance_pct) : 'UNAVAILABLE'} subtext={`Confirmed Absent: ${st.verified_absent_days ?? 0}`} tone="success" />
                <HoiKpiCard label="Pending Verification Days" value={st.pending_days ?? 0} tone={(st.pending_days || 0) > 0 ? 'warning' : 'default'} />
                <HoiKpiCard label="Absence Streak (Cur/Max)" value={`${st.current_consecutive_absence_streak} / ${st.max_consecutive_absence_streak}`} />
              </div>

              <div style={{ fontSize: '0.75rem', color: '#9a9a9a' }}>
                Historical Class Sheets Observed: <strong style={{ color: '#fff' }}>{(st.historical_sheets || []).join(', ') || st.sheet_name}</strong>
                {' · '}First Attendance: <strong style={{ color: '#fff' }}>{st.first_recorded_attendance || '—'}</strong>
                {' · '}Last Attendance: <strong style={{ color: '#fff' }}>{st.last_recorded_attendance || '—'}</strong>
              </div>
            </HoiCard>

            {/* Verified Combined Hostel Profile Section */}
            {hRes && (
              <HoiCard
                title={`Verified Linked Hostel Profile (${hRes.emp_code})`}
                subtitle={`Hostel Assignment: ${hRes.hostel_group} · Worksheet: ${hRes.worksheet_name} · Coverage: ${linkedHostelDetail?.confidence?.verification_status || 'PARTIAL'}`}
                right={
                  <button type="button" className="hoi-btn-secondary" onClick={() => navigate(`/hoi/students/hostel/${encodeURIComponent(hRes.emp_code)}`)}>
                    Open Full Hostel View
                  </button>
                }
              >
                <div className="hoi-kpi-grid-4">
                  <HoiKpiCard label="Hostel Recorded %" value={formatPct(hRes.recorded_attendance_pct)} tone="info" subtext={`${hRes.recorded_present_days} / ${hRes.expected_days} days`} />
                  <HoiKpiCard label="Hostel Verified %" value={hRes.verified_attendance_pct !== null && hRes.verified_attendance_pct !== undefined ? formatPct(hRes.verified_attendance_pct) : 'UNAVAILABLE'} tone="success" />
                  <HoiKpiCard label="Hostel Pending Ver." value={hRes.pending_days ?? 0} tone={(hRes.pending_days || 0) > 0 ? 'warning' : 'default'} />
                  <HoiKpiCard label="Hostel First/Last Punch" value={`${hRes.first_punch || '—'} / ${hRes.last_punch || '—'}`} />
                </div>
              </HoiCard>
            )}

            <HoiCard title={hRes ? 'Comparative Monthly Attendance Trends (Academic & Hostel)' : 'Monthly Attendance History'}>
              <HoiLineChart
                labels={hRes ? mergedMonths : acadMonthly.map((m) => m.month)}
                datasets={[
                  {
                    label: 'Academic Monthly Recorded %',
                    data: (hRes ? mergedMonths : acadMonthly.map((m) => m.month)).map(
                      (m) => acadMonthly.find((x) => x.month === m)?.recorded_attendance_pct ?? null
                    ),
                    borderColor: '#4ade80',
                    fill: false,
                  },
                  ...(hRes
                    ? [
                        {
                          label: 'Hostel Monthly Recorded %',
                          data: mergedMonths.map(
                            (m) => hostelMonthly.find((x) => x.month === m)?.recorded_attendance_pct ?? null
                          ),
                          borderColor: '#60a5fa',
                          fill: false,
                        },
                      ]
                    : []),
                ]}
              />
            </HoiCard>

            <HoiCard title="Daily Academic Attendance History">
              {!detail.attendance_calendar?.length ? (
                <HoiEmptyState title="No History Entries" />
              ) : (
                <div className="hoi-table-wrap">
                  <table className="hoi-table">
                    <thead><tr><th>Date</th><th>Class Sheet</th><th>Status</th><th>Last Punch</th><th>Direction</th><th>Punch Records</th><th>Verification</th></tr></thead>
                    <tbody>
                      {detail.attendance_calendar.map((d) => (
                        <tr key={d.date}>
                          <td>{d.date}</td>
                          <td>{d.sheet_name}</td>
                          <td><HoiBadge label={d.status} color={d.status === 'Present' ? '#4ade80' : '#f87171'} /></td>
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
      {hostelErr && <HoiErrorBanner error={{ message: `Hostel Student Search: ${hostelErr.message}` }} onRetry={() => loadList()} />}

      <HoiCard
        title="Unified Student Intelligence Search"
        subtitle="Search Academic & Hostel records independently by Name, Academic/Hostel Emp Code, Register No, Dept, Year, Group, or Worksheet"
        right={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <select
              className="hoi-input-sm"
              aria-label="Student source filter"
              value={sourceFilter}
              onChange={(e) => { setSourceFilter(e.target.value); setPage(1); }}
            >
              {hostelEnabled && <option value="all">All Sources</option>}
              <option value="academic">Academic</option>
              {hostelEnabled && <option value="hostel">Hostel</option>}
            </select>
            <input
              className="hoi-input-sm"
              placeholder="Name, Emp Code, Reg No..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              style={{ width: '200px' }}
            />
            <input
              className="hoi-input-sm"
              placeholder="Dept (CSE)"
              value={department}
              onChange={(e) => { setDepartment(e.target.value.toUpperCase()); setPage(1); }}
              style={{ width: '90px' }}
            />
            {sourceFilter !== 'hostel' && (
              <select className="hoi-input-sm" value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }}>
                <option value="">All Years</option>
                <option value="I">I</option>
                <option value="II">II</option>
                <option value="III">III</option>
                <option value="IV">IV</option>
              </select>
            )}
            {hostelEnabled && sourceFilter !== 'academic' && (
              <>
                <select className="hoi-input-sm" value={hostelGroup} onChange={(e) => { setHostelGroup(e.target.value); setPage(1); }}>
                  <option value="">All Groups</option>
                  {hostelGroups.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <input
                  className="hoi-input-sm"
                  placeholder="Worksheet..."
                  value={worksheetName}
                  onChange={(e) => { setWorksheetName(e.target.value); setPage(1); }}
                  style={{ width: '125px' }}
                />
              </>
            )}
            <button type="button" className="hoi-btn-secondary" onClick={() => loadList()}>
              <Search size={12} /> Search
            </button>
          </div>
        }
      >
        {loading && !acadListData && !hostelListData ? (
          <HoiLoadingState />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {(sourceFilter === 'all' || sourceFilter === 'academic') && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem', fontSize: '0.78rem', fontWeight: 800, color: '#e5e5e5' }}>
                  <GraduationCap size={15} style={{ color: '#4ade80' }} /> ACADEMIC STUDENTS ({acadListData?.pagination?.total ?? 0})
                </div>
                {!acadListData?.students?.length ? (
                  <HoiEmptyState title="No Matching Academic Students" message="Adjust filters or search terms." />
                ) : (
                  <>
                    <div className="hoi-table-wrap">
                      <table className="hoi-table">
                        <thead>
                          <tr><th>Emp Code</th><th>Student Name</th><th>Dept</th><th>Class</th><th>Present / Exp</th><th>Pending</th><th>Rec. %</th><th>Cross-System</th></tr>
                        </thead>
                        <tbody>
                          {acadListData.students.map((s) => (
                            <tr key={`${s.sheet_name}-${s.emp_code}`} style={{ cursor: 'pointer' }} onClick={() => navigate(`/hoi/students/${encodeURIComponent(s.emp_code)}`)}>
                              <td><strong style={{ color: '#60a5fa' }}>{s.emp_code}</strong></td>
                              <td>{s.student_name}</td>
                              <td>{s.department}</td>
                              <td>{s.sheet_name}</td>
                              <td>{s.recorded_present_days} / {s.expected_days}</td>
                              <td>{s.pending_days}</td>
                              <td>{formatPct(s.recorded_attendance_pct)}</td>
                              <td><HoiBadge label={s.cross_system_mapping?.verification_status || 'unlinked'} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <HoiPagination pagination={acadListData.pagination} onPageChange={setPage} />
                  </>
                )}
              </div>
            )}

            {hostelEnabled && (sourceFilter === 'all' || sourceFilter === 'hostel') && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem', fontSize: '0.78rem', fontWeight: 800, color: '#e5e5e5' }}>
                  <Building2 size={15} style={{ color: '#60a5fa' }} /> HOSTEL RESIDENTS ({hostelListData?.pagination?.total ?? 0})
                </div>
                {!hostelListData?.residents?.length ? (
                  <HoiEmptyState title="No Matching Hostel Residents" message="Adjust filters or search terms." />
                ) : (
                  <>
                    <div className="hoi-table-wrap">
                      <table className="hoi-table">
                        <thead>
                          <tr><th>Hostel Emp Code</th><th>Resident Name</th><th>Group</th><th>Dept</th><th>Worksheet</th><th>Reg No</th><th>Present / Exp</th><th>Pending</th><th>Rec. %</th></tr>
                        </thead>
                        <tbody>
                          {hostelListData.residents.map((r) => (
                            <tr key={r.resident_id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/hoi/students/hostel/${encodeURIComponent(r.emp_code)}`)}>
                              <td><strong style={{ color: '#60a5fa' }}>{r.emp_code}</strong></td>
                              <td>{r.resident_name}</td>
                              <td>{r.hostel_group}</td>
                              <td>{r.department}</td>
                              <td>{r.worksheet_name}</td>
                              <td>{r.register_number || '—'}</td>
                              <td>{r.recorded_present_days} / {r.expected_days}</td>
                              <td>{r.pending_days}</td>
                              <td>{formatPct(r.recorded_attendance_pct)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <HoiPagination pagination={hostelListData.pagination} onPageChange={setPage} />
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </HoiCard>
    </div>
  );
}
