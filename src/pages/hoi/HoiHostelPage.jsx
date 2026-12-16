import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, Download, FileSpreadsheet, Search } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatIstTimestamp, formatNumber, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiBarChart,
  HoiCard,
  HoiConfidenceBadge,
  HoiConfidenceBanner,
  HoiDoughnutChart,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLineChart,
  HoiLoadingState,
  HoiPagination,
} from '../../components/hoi/HoiShared';

export default function HoiHostelPage() {
  const {
    hostelApi,
    hostelEnabled,
    dateRange,
    refreshNonce,
    hostelAttendanceSyncNonce,
    hostelDeviceSyncNonce,
    markHostelSyncTimestamp,
  } = useHoiAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview'); // overview | groups | departments | worksheets | residents
  const [granularity, setGranularity] = useState('daily');
  const [overview, setOverview] = useState(null);
  const [trends, setTrends] = useState(null);
  const [groupsData, setGroupsData] = useState(null);
  const [deptsData, setDeptsData] = useState(null);
  const [wsData, setWsData] = useState(null);
  const [resListData, setResListData] = useState(null);

  const [wsSearch, setWsSearch] = useState('');
  const [wsGroupFilter, setWsGroupFilter] = useState('');
  const [wsDeptFilter, setWsDeptFilter] = useState('');
  const [wsPage, setWsPage] = useState(1);

  const [resSearch, setResSearch] = useState('');
  const [resGroupFilter, setResGroupFilter] = useState('');
  const [resDeptFilter, setResDeptFilter] = useState('');
  const [resPage, setResPage] = useState(1);

  // Drill-down state: Group -> Department -> Worksheet -> Resident
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [groupDetail, setGroupDetail] = useState(null);
  const [selectedDept, setSelectedDept] = useState(null);
  const [deptDetail, setDeptDetail] = useState(null);
  const [selectedWs, setSelectedWs] = useState(null);
  const [wsDetail, setWsDetail] = useState(null);
  const [wsResSearch, setWsResSearch] = useState('');
  const [wsResPage, setWsResPage] = useState(1);

  const [selectedResidentId, setSelectedResidentId] = useState(null);
  const [residentDetail, setResidentDetail] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportMsg, setExportMsg] = useState('');
  const lastSyncRef = useRef({ att: hostelAttendanceSyncNonce, dev: hostelDeviceSyncNonce });

  const loadTab = useCallback(async ({ signal, silent = false } = {}) => {
    if (!hostelEnabled) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError(null);
    try {
      const qs = buildDateQueryParams(dateRange);
      if (tab === 'overview') {
        const [ov, tr] = await Promise.all([
          hostelApi.get(`/api/hoi/v1/overview?${qs.toString()}`, { signal }),
          hostelApi.get(`/api/hoi/v1/attendance/trends?granularity=${granularity}&${qs.toString()}`, { signal }),
        ]);
        if (signal?.aborted) return;
        setOverview(ov);
        setTrends(tr);
        markHostelSyncTimestamp(ov?.confidence?.last_verified_sync_ist || new Date().toISOString(), 'connected');
      } else if (tab === 'groups') {
        const res = await hostelApi.get(`/api/hoi/v1/hostel-groups?${qs.toString()}`, { signal });
        if (signal?.aborted) return;
        setGroupsData(res);
      } else if (tab === 'departments') {
        const dqs = new URLSearchParams(qs);
        if (wsGroupFilter) dqs.set('hostel_group', wsGroupFilter);
        const res = await hostelApi.get(`/api/hoi/v1/departments?${dqs.toString()}`, { signal });
        if (signal?.aborted) return;
        setDeptsData(res);
      } else if (tab === 'worksheets') {
        const wqs = new URLSearchParams(qs);
        wqs.set('page', String(wsPage));
        wqs.set('page_size', '25');
        if (wsSearch.trim()) wqs.set('search', wsSearch.trim());
        if (wsGroupFilter) wqs.set('hostel_group', wsGroupFilter);
        if (wsDeptFilter) wqs.set('department', wsDeptFilter);
        const res = await hostelApi.get(`/api/hoi/v1/worksheets?${wqs.toString()}`, { signal });
        if (signal?.aborted) return;
        setWsData(res);
      } else if (tab === 'residents') {
        const rqs = new URLSearchParams(qs);
        rqs.set('page', String(resPage));
        rqs.set('page_size', '25');
        if (resSearch.trim()) rqs.set('search', resSearch.trim());
        if (resGroupFilter) rqs.set('hostel_group', resGroupFilter);
        if (resDeptFilter) rqs.set('department', resDeptFilter);
        const res = await hostelApi.get(`/api/hoi/v1/residents?${rqs.toString()}`, { signal });
        if (signal?.aborted) return;
        setResListData(res);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [
    hostelApi,
    hostelEnabled,
    dateRange,
    tab,
    granularity,
    wsPage,
    wsSearch,
    wsGroupFilter,
    wsDeptFilter,
    resPage,
    resSearch,
    resGroupFilter,
    resDeptFilter,
    markHostelSyncTimestamp,
  ]);

  const openGroup = useCallback(async (groupId, { silent = false } = {}) => {
    setSelectedGroup(groupId);
    setSelectedDept(null);
    setSelectedWs(null);
    setSelectedResidentId(null);
    if (!silent) {
      setGroupDetail(null);
      setLoading(true);
    }
    try {
      const qs = buildDateQueryParams(dateRange).toString();
      const det = await hostelApi.get(`/api/hoi/v1/hostel-groups/${encodeURIComponent(groupId)}?${qs}`);
      setGroupDetail(det);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, dateRange]);

  const openDepartment = useCallback(async (deptId, groupScope = null, { silent = false } = {}) => {
    setSelectedDept(deptId);
    setSelectedWs(null);
    setSelectedResidentId(null);
    if (!silent) {
      setDeptDetail(null);
      setLoading(true);
    }
    try {
      const qs = buildDateQueryParams(dateRange);
      if (groupScope) qs.set('hostel_group', groupScope);
      const det = await hostelApi.get(`/api/hoi/v1/departments/${encodeURIComponent(deptId)}?${qs.toString()}`);
      setDeptDetail(det);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, dateRange]);

  const openWorksheet = useCallback(async (wsId, pageOverride = wsResPage, searchOverride = wsResSearch, { silent = false } = {}) => {
    setSelectedWs(wsId);
    setSelectedResidentId(null);
    if (!silent) setLoading(true);
    try {
      const qs = buildDateQueryParams(dateRange);
      qs.set('page', String(pageOverride));
      qs.set('page_size', '50');
      if (searchOverride.trim()) qs.set('search', searchOverride.trim());
      const det = await hostelApi.get(`/api/hoi/v1/worksheets/${encodeURIComponent(wsId)}?${qs.toString()}`);
      setWsDetail(det);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, dateRange, wsResPage, wsResSearch]);

  const openResident = useCallback(async (resCodeOrId, { silent = false } = {}) => {
    setSelectedResidentId(resCodeOrId);
    if (!silent) {
      setResidentDetail(null);
      setLoading(true);
    }
    try {
      const dr = dateRange.preset === 'today' ? { preset: 'current_month' } : dateRange;
      const qs = buildDateQueryParams(dr).toString();
      const det = await hostelApi.get(`/api/hoi/v1/residents/${encodeURIComponent(resCodeOrId)}?${qs}`);
      setResidentDetail(det);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, dateRange]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastSyncRef.current.att !== hostelAttendanceSyncNonce ||
      lastSyncRef.current.dev !== hostelDeviceSyncNonce;
    lastSyncRef.current = { att: hostelAttendanceSyncNonce, dev: hostelDeviceSyncNonce };

    if (selectedResidentId) {
      openResident(selectedResidentId, { silent: isAutoOnly && Boolean(residentDetail) });
    } else if (selectedWs) {
      openWorksheet(selectedWs, wsResPage, wsResSearch, { silent: isAutoOnly && Boolean(wsDetail) });
    } else if (selectedDept) {
      openDepartment(selectedDept, selectedGroup, { silent: isAutoOnly && Boolean(deptDetail) });
    } else if (selectedGroup) {
      openGroup(selectedGroup, { silent: isAutoOnly && Boolean(groupDetail) });
    } else {
      loadTab({ signal: controller.signal, silent: isAutoOnly });
    }
    return () => controller.abort();
  }, [
    loadTab,
    openGroup,
    openDepartment,
    openWorksheet,
    openResident,
    selectedGroup,
    selectedDept,
    selectedWs,
    selectedResidentId,
    wsResPage,
    wsResSearch,
    refreshNonce,
    hostelAttendanceSyncNonce,
    hostelDeviceSyncNonce,
  ]);

  const exportReport = async (reportType, exportFormat, extra = {}) => {
    setExportMsg(`Generating ${exportFormat.toUpperCase()}...`);
    try {
      const gen = await hostelApi.post('/api/hoi/v1/reports/generate', {
        report_type: reportType,
        export_format: exportFormat,
        date_range: extra.date_range || dateRange.preset,
        start_date: dateRange.startDate || null,
        end_date: dateRange.endDate || null,
        hostel_group: extra.hostel_group || null,
        department: extra.department || null,
        emp_code: extra.emp_code || null,
      });
      const { blob, filename } = await hostelApi.downloadBlob(
        `/api/hoi/v1/reports/jobs/${encodeURIComponent(gen.job.job_id)}/download`
      );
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

  if (!hostelEnabled) {
    return (
      <HoiCard title="Hostel Analytics" subtitle="Enable VITE_HOI_HOSTEL_ENABLED to connect to port 8001">
        <HoiEmptyState title="Hostel Analytics Disabled" message="Set VITE_HOI_HOSTEL_ENABLED=true when Hostel backend HOI routes are active." />
      </HoiCard>
    );
  }

  // Level 4: Individual Resident Detail Drill-down
  if (selectedResidentId) {
    const r = residentDetail?.resident;
    const cal = residentDetail?.attendance_calendar || [];
    const statusBg = (cls) => {
      if (cls === 'verified_present' || cls === 'recorded_present') return 'rgba(74, 222, 128, 0.2)';
      if (cls === 'verified_absent') return 'rgba(248, 113, 113, 0.22)';
      return 'rgba(251, 191, 36, 0.2)';
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => { setSelectedResidentId(null); setResidentDetail(null); }}>
            <ArrowLeft size={14} /> Back to Hostel Analytics
          </button>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
            {r && (
              <>
                <button type="button" className="hoi-btn-secondary" onClick={() => exportReport('individual_hostel_resident', 'xlsx', { emp_code: r.emp_code, date_range: dateRange.preset === 'today' ? 'current_month' : dateRange.preset })}>
                  <FileSpreadsheet size={13} /> Resident Excel
                </button>
                <button type="button" className="hoi-btn-primary" onClick={() => exportReport('individual_hostel_resident', 'pdf', { emp_code: r.emp_code, date_range: dateRange.preset === 'today' ? 'current_month' : dateRange.preset })}>
                  <Download size={13} /> Resident PDF
                </button>
              </>
            )}
          </div>
        </div>
        <HoiErrorBanner error={error} onRetry={() => openResident(selectedResidentId)} />
        {loading && !r ? <HoiLoadingState label="Loading Hostel Resident Intelligence..." /> : r && (
          <>
            <HoiConfidenceBanner confidence={residentDetail.confidence} />
            <HoiCard
              title={`${r.resident_name} (${r.emp_code})`}
              subtitle={`Hostel: ${r.hostel_group || '—'} · Dept: ${r.department || '—'} · Worksheet: ${r.worksheet_name || '—'} · Reg No: ${r.register_number || 'Not Mapped'}`}
              right={<HoiConfidenceBadge status={residentDetail.confidence?.verification_status || 'PARTIAL_COVERAGE'} />}
            >
              <div className="hoi-kpi-grid-4">
                <HoiKpiCard label="Expected Attendance Days" value={formatNumber(r.expected_days)} />
                <HoiKpiCard label="Recorded Present Days" value={formatNumber(r.recorded_present_days)} tone="success" />
                <HoiKpiCard label="Recorded Not Present" value={formatNumber(r.recorded_not_present_days)} tone="danger" />
                <HoiKpiCard label="Pending Verification Days" value={formatNumber(r.pending_days)} tone={r.pending_days > 0 ? 'warning' : 'success'} subtext="Offline/incomplete retrieval" />
                <HoiKpiCard label="Verified Absent Days" value={r.verified_absent_days !== null && r.verified_absent_days !== undefined ? formatNumber(r.verified_absent_days) : 'UNAVAILABLE'} />
                <HoiKpiCard label="Recorded Attendance %" value={formatPct(r.recorded_attendance_pct)} tone="info" />
                <HoiKpiCard label="Verified Attendance %" value={formatPct(r.verified_attendance_pct)} tone="info" subtext={`Ver. denom: ${r.verified_denominator || 0} days`} />
                <HoiKpiCard label="First / Last Punch (Latest)" value={`${r.first_punch || '—'} / ${r.last_punch || '—'}`} subtext={`First att: ${r.first_recorded_attendance || '—'} · Last: ${r.last_recorded_attendance || '—'}`} />
              </div>

              {(residentDetail.hostel_assignments || []).length > 0 && (
                <div style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  <strong>Historical Hostel Transfers:</strong>{' '}
                  {residentDetail.hostel_assignments.map((a, idx) => (
                    <span key={idx}>
                      {a.hostel_group} ({a.worksheet_name}, {a.effective_from} to {a.effective_to || 'present'})
                      {idx < residentDetail.hostel_assignments.length - 1 ? ' → ' : ''}
                    </span>
                  ))}
                </div>
              )}
            </HoiCard>

            <div className="hoi-grid-2">
              <HoiCard title="Attendance Calendar Visualization" subtitle="Daily status across observed dates">
                {!cal.length ? (
                  <HoiEmptyState title="No Calendar Records" message="No daily attendance records found in this date range." />
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: '0.45rem' }}>
                    {cal.map((d) => (
                      <div key={d.date} style={{ padding: '0.45rem 0.55rem', borderRadius: '4px', border: '1px solid #2a2a2a', background: statusBg(d.classification), fontSize: '0.7rem' }}>
                        <div style={{ fontWeight: 800, color: '#fff' }}>{d.date}</div>
                        <div style={{ color: '#e5e5e5', textTransform: 'capitalize' }}>{d.classification.replace('_', ' ')}</div>
                        <div style={{ color: '#bbb', fontSize: '0.65rem' }}>{d.first_punch || '—'} – {d.last_punch || '—'}</div>
                      </div>
                    ))}
                  </div>
                )}
              </HoiCard>

              <HoiCard title="Monthly Attendance Trends">
                <HoiLineChart
                  labels={(residentDetail.monthly_history || []).map((m) => m.month)}
                  datasets={[{ label: 'Monthly Recorded %', data: (residentDetail.monthly_history || []).map((m) => m.recorded_attendance_pct), borderColor: '#4ade80', fill: false }]}
                />
              </HoiCard>
            </div>

            <HoiCard title="Daily Attendance History">
              {!cal.length ? (
                <HoiEmptyState title="No History Entries" />
              ) : (
                <div className="hoi-table-wrap">
                  <table className="hoi-table">
                    <thead><tr><th>Date</th><th>Group</th><th>Worksheet</th><th>Status</th><th>First Punch</th><th>Last Punch</th><th>Punches</th><th>Coverage</th></tr></thead>
                    <tbody>
                      {cal.map((c) => (
                        <tr key={c.date}>
                          <td>{c.date}</td>
                          <td>{c.hostel_group}</td>
                          <td>{c.worksheet_name}</td>
                          <td><HoiBadge label={c.raw_status} color={c.raw_status === 'Present' ? '#4ade80' : '#f87171'} /></td>
                          <td>{c.first_punch || '—'}</td>
                          <td>{c.last_punch || '—'}</td>
                          <td>{c.punch_records || '—'}</td>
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

  // Level 3: Worksheet Drill-down (Paginated Residents)
  if (selectedWs) {
    const ws = wsDetail?.worksheet;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => { setSelectedWs(null); setWsDetail(null); }}>
            <ArrowLeft size={14} /> Back {selectedDept ? `to ${selectedDept}` : selectedGroup ? `to ${selectedGroup}` : 'to Worksheets'}
          </button>
          <input
            className="hoi-input-sm"
            placeholder="Search resident name or emp code..."
            value={wsResSearch}
            onChange={(e) => {
              setWsResSearch(e.target.value);
              setWsResPage(1);
            }}
          />
        </div>
        <HoiErrorBanner error={error} onRetry={() => openWorksheet(selectedWs)} />
        {loading && !wsDetail ? <HoiLoadingState /> : ws && (
          <>
            <HoiConfidenceBanner confidence={wsDetail.confidence} />
            <HoiCard title={`Worksheet: ${ws.id}`} subtitle={`Group: ${ws.hostel_group} · Dept: ${ws.department} · Active Residents: ${ws.active_residents}`}>
              <div className="hoi-kpi-grid-4">
                <HoiKpiCard label="Recorded Attendance %" value={formatPct(ws.recorded_attendance_pct)} tone="info" />
                <HoiKpiCard label="Verified Attendance %" value={formatPct(ws.verified_attendance_pct)} tone="success" />
                <HoiKpiCard label="Recorded Present / Exp." value={`${ws.recorded_present} / ${ws.expected_resident_days}`} />
                <HoiKpiCard label="Pending Verification" value={ws.pending_verification} tone={ws.pending_verification > 0 ? 'warning' : 'success'} />
              </div>
              <div style={{ fontSize: '0.75rem', color: '#9ca3af', marginTop: '0.5rem' }}>
                Mapped Devices:{' '}
                <strong style={{ color: '#fff' }}>
                  {(wsDetail.mapped_devices || []).map((d) => `${d.device_name} (${d.connectivity_state})`).join(', ') || 'None'}
                </strong>
              </div>
            </HoiCard>

            <HoiCard title={`Residents in ${ws.id} (${wsDetail.pagination?.total ?? 0})`}>
              {!wsDetail.residents?.length ? (
                <HoiEmptyState title="No Residents Found" />
              ) : (
                <>
                  <div className="hoi-table-wrap">
                    <table className="hoi-table">
                      <thead><tr><th>Emp Code</th><th>Resident Name</th><th>Present / Exp</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th><th>Last Punch</th></tr></thead>
                      <tbody>
                        {wsDetail.residents.map((r) => (
                          <tr key={r.resident_id} style={{ cursor: 'pointer' }} onClick={() => openResident(r.emp_code)}>
                            <td><strong style={{ color: '#60a5fa' }}>{r.emp_code}</strong></td>
                            <td>{r.resident_name}</td>
                            <td>{r.recorded_present_days} / {r.expected_days}</td>
                            <td>{r.pending_days}</td>
                            <td>{formatPct(r.recorded_attendance_pct)}</td>
                            <td>{formatPct(r.verified_attendance_pct, '—')}</td>
                            <td>{r.last_punch || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <HoiPagination pagination={wsDetail.pagination} onPageChange={setWsResPage} />
                </>
              )}
            </HoiCard>
          </>
        )}
      </div>
    );
  }

  // Level 2: Department Detail Drill-down -> Worksheets
  if (selectedDept) {
    const dep = deptDetail?.department;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => { setSelectedDept(null); setDeptDetail(null); }}>
            <ArrowLeft size={14} /> Back {selectedGroup ? `to ${selectedGroup}` : 'to Hostel Departments'}
          </button>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="hoi-btn-secondary" onClick={() => exportReport('hostel_department_wise', 'xlsx', { department: selectedDept, hostel_group: selectedGroup })}>
              <FileSpreadsheet size={13} /> Excel
            </button>
            <button type="button" className="hoi-btn-primary" onClick={() => exportReport('hostel_department_wise', 'pdf', { department: selectedDept, hostel_group: selectedGroup })}>
              <Download size={13} /> PDF
            </button>
          </div>
        </div>
        <HoiErrorBanner error={error} onRetry={() => openDepartment(selectedDept, selectedGroup)} />
        {loading && !deptDetail ? <HoiLoadingState /> : dep && (
          <>
            <HoiConfidenceBanner confidence={deptDetail.confidence} />
            <HoiCard title={`Hostel Department: ${dep.id}${selectedGroup ? ` (${selectedGroup})` : ''}`} subtitle={`${dep.active_residents} active residents across ${dep.worksheet_count} worksheets`}>
              <div className="hoi-kpi-grid-4">
                <HoiKpiCard label="Recorded Attendance %" value={formatPct(dep.recorded_attendance_pct)} tone="info" />
                <HoiKpiCard label="Verified Attendance %" value={formatPct(dep.verified_attendance_pct)} tone="success" />
                <HoiKpiCard label="Recorded Present" value={formatNumber(dep.recorded_present)} />
                <HoiKpiCard label="Pending Verification" value={formatNumber(dep.pending_verification)} tone={dep.pending_verification > 0 ? 'warning' : 'success'} />
              </div>
            </HoiCard>

            <HoiCard title="Worksheets in Department" subtitle="Select any worksheet to inspect residents">
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead><tr><th>Worksheet</th><th>Group</th><th>Residents</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th></tr></thead>
                  <tbody>
                    {(deptDetail.worksheets || []).map((w) => (
                      <tr key={w.id} style={{ cursor: 'pointer' }} onClick={() => openWorksheet(w.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{w.id}</strong></td>
                        <td>{w.hostel_group}</td>
                        <td>{w.active_residents}</td>
                        <td>{w.recorded_present}</td>
                        <td>{w.pending_verification}</td>
                        <td>{formatPct(w.recorded_attendance_pct)}</td>
                        <td>{formatPct(w.verified_attendance_pct, '—')}</td>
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

  // Level 1: Hostel Group Detail Drill-down -> Departments & Worksheets
  if (selectedGroup) {
    const grp = groupDetail?.hostel_group;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <button type="button" className="hoi-btn-secondary" onClick={() => { setSelectedGroup(null); setGroupDetail(null); }}>
            <ArrowLeft size={14} /> Back to Hostel Analytics
          </button>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
            <button type="button" className="hoi-btn-secondary" onClick={() => exportReport('hostel_group_attendance', 'xlsx', { hostel_group: selectedGroup })}>
              <FileSpreadsheet size={13} /> Group Excel
            </button>
            <button type="button" className="hoi-btn-primary" onClick={() => exportReport('hostel_group_attendance', 'pdf', { hostel_group: selectedGroup })}>
              <Download size={13} /> Group PDF
            </button>
          </div>
        </div>
        <HoiErrorBanner error={error} onRetry={() => openGroup(selectedGroup)} />
        {loading && !groupDetail ? <HoiLoadingState /> : grp && (
          <>
            <HoiConfidenceBanner confidence={groupDetail.confidence} />
            <HoiCard title={`Hostel Group: ${grp.id}`} subtitle={`${grp.active_residents} residents · ${grp.worksheet_count} worksheets · Device Coverage: ${grp.device_coverage_summary}`}>
              <div className="hoi-kpi-grid-4">
                <HoiKpiCard label="Active Residents" value={formatNumber(grp.active_residents)} />
                <HoiKpiCard label="Recorded Present" value={formatNumber(grp.recorded_present)} tone="success" />
                <HoiKpiCard label="Verified Absent" value={grp.verified_absent !== null && grp.verified_absent !== undefined ? formatNumber(grp.verified_absent) : 'UNAVAILABLE'} />
                <HoiKpiCard label="Pending Verification" value={formatNumber(grp.pending_verification)} tone={grp.pending_verification > 0 ? 'warning' : 'success'} />
                <HoiKpiCard label="Recorded Attendance %" value={formatPct(grp.recorded_attendance_pct)} tone="info" />
                <HoiKpiCard label="Verified Attendance %" value={formatPct(grp.verified_attendance_pct)} tone="info" />
                <HoiKpiCard label="Previous Period %" value={formatPct(grp.previous_period_pct, '—')} />
                <HoiKpiCard label="Automation State" value={grp.automation_state || 'UNKNOWN'} subtext={`Report: ${grp.report_verification_status}`} />
              </div>
            </HoiCard>

            <div className="hoi-grid-2">
              <HoiCard title="Daily Attendance Trend">
                <HoiLineChart
                  labels={(groupDetail.daily_trend || []).map((d) => d.date)}
                  datasets={[{ label: `${grp.id} Recorded %`, data: (groupDetail.daily_trend || []).map((d) => d.recorded_attendance_pct), borderColor: '#4ade80', tension: 0.25 }]}
                />
              </HoiCard>
              <HoiCard title="Department Distribution">
                <HoiBarChart
                  labels={(groupDetail.departments || []).map((d) => d.id)}
                  datasets={[{ label: 'Recorded %', data: (groupDetail.departments || []).map((d) => d.recorded_attendance_pct ?? 0), backgroundColor: '#60a5fa' }]}
                />
              </HoiCard>
            </div>

            <HoiCard title={`Departments in ${grp.id}`} subtitle="Click a department to drill down into worksheets">
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead><tr><th>Department</th><th>Residents</th><th>Sheets</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th></tr></thead>
                  <tbody>
                    {(groupDetail.departments || []).map((d) => (
                      <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => openDepartment(d.id, grp.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{d.id}</strong></td>
                        <td>{d.active_residents}</td>
                        <td>{d.worksheet_count}</td>
                        <td>{d.recorded_present}</td>
                        <td>{d.pending_verification}</td>
                        <td>{formatPct(d.recorded_attendance_pct)}</td>
                        <td>{formatPct(d.verified_attendance_pct, '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </HoiCard>

            <HoiCard title={`Worksheets in ${grp.id}`} subtitle="Click any worksheet to inspect resident roster & attendance">
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead><tr><th>Worksheet</th><th>Dept</th><th>Residents</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th></tr></thead>
                  <tbody>
                    {(groupDetail.worksheets || []).map((w) => (
                      <tr key={w.id} style={{ cursor: 'pointer' }} onClick={() => openWorksheet(w.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{w.id}</strong></td>
                        <td>{w.department}</td>
                        <td>{w.active_residents}</td>
                        <td>{w.recorded_present}</td>
                        <td>{w.pending_verification}</td>
                        <td>{formatPct(w.recorded_attendance_pct)}</td>
                        <td>{formatPct(w.verified_attendance_pct, '—')}</td>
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

  const hs = overview?.hostel_summary || {};
  const charts = overview?.charts || {};
  const knownGroups = (overview?.charts?.group_comparison || groupsData?.hostel_groups || []).map((g) => g.id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadTab()} />

      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
        <div className="hoi-tabs">
          {[
            { id: 'overview', label: 'Hostel Overview' },
            { id: 'groups', label: 'Hostel Groups' },
            { id: 'departments', label: 'Departments' },
            { id: 'worksheets', label: 'Worksheets' },
            { id: 'residents', label: 'Residents' },
          ].map((t) => (
            <button key={t.id} type="button" className={`hoi-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {exportMsg && <span style={{ fontSize: '0.73rem', color: '#4ade80' }}>{exportMsg}</span>}
          <button type="button" className="hoi-btn-secondary" onClick={() => exportReport('hostel_group_attendance', 'xlsx')}>
            <FileSpreadsheet size={13} /> Export Excel
          </button>
          <button type="button" className="hoi-btn-primary" onClick={() => exportReport('hostel_group_attendance', 'pdf')}>
            <Download size={13} /> Export PDF
          </button>
        </div>
      </div>

      {loading && tab === 'overview' && !overview ? (
        <HoiLoadingState label="Loading Complete Hostel Analytics..." />
      ) : tab === 'overview' && overview && (
        <>
          <HoiConfidenceBanner confidence={overview.confidence} />

          <HoiCard
            title="Hostel Institutional Overview"
            subtitle="Balanced 4x2 executive metrics for dynamically discovered Hostel groups (missing/offline data kept Pending Verification)"
            right={<HoiConfidenceBadge status={overview.confidence?.verification_status || 'PARTIAL_COVERAGE'} />}
          >
            <div className="hoi-kpi-grid-4">
              <HoiKpiCard label="Active Hostel Residents" value={formatNumber(hs.total_active_residents)} subtext={`${hs.total_hostel_groups} active groups · ${hs.total_active_worksheets} worksheets`} icon={Building2} />
              <HoiKpiCard label="Expected Resident-Days" value={formatNumber(hs.expected_resident_days)} subtext={`Last retrieval: ${formatIstTimestamp(hs.last_successful_retrieval)}`} />
              <HoiKpiCard label="Recorded Present" value={formatNumber(hs.recorded_present)} tone="success" />
              <HoiKpiCard label="Recorded Not Present" value={formatNumber(hs.recorded_not_present)} tone="danger" />
              <HoiKpiCard label="Verified Absent" value={hs.verified_absent !== null && hs.verified_absent !== undefined ? formatNumber(hs.verified_absent) : 'UNAVAILABLE'} />
              <HoiKpiCard label="Pending Verification" value={formatNumber(hs.pending_verification)} tone={hs.pending_verification > 0 ? 'warning' : 'success'} />
              <HoiKpiCard label="Recorded Attendance %" value={formatPct(hs.recorded_attendance_pct)} tone="info" subtext={`${formatNumber(hs.recorded_present)} / ${formatNumber(hs.expected_resident_days)}`} />
              <HoiKpiCard label="Verified Attendance %" value={formatPct(hs.verified_attendance_pct)} tone="info" subtext={`Ver. coverage: ${formatPct(hs.student_verification_coverage_pct, '0.00%')} · Latest Report: ${hs.report_verification_status}`} />
            </div>
          </HoiCard>

          <div className="hoi-grid-2">
            <HoiCard
              title="Hostel Attendance Trend"
              right={
                <select className="hoi-input-sm" value={granularity} onChange={(e) => setGranularity(e.target.value)}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              }
            >
              <HoiLineChart
                labels={(trends?.series || []).map((p) => p.period)}
                datasets={[{ label: 'Hostel Recorded %', data: (trends?.series || []).map((p) => p.recorded_attendance_pct), borderColor: '#4ade80', tension: 0.25 }]}
              />
            </HoiCard>

            <HoiCard title="Discovered Hostel Groups" subtitle="Click any group below in Hostel Groups to drill down">
              <HoiBarChart
                labels={(charts.group_comparison || []).map((g) => g.id)}
                datasets={[
                  { label: 'Recorded %', data: (charts.group_comparison || []).map((g) => g.recorded_attendance_pct ?? 0), backgroundColor: '#4ade80' },
                  { label: 'Verified %', data: (charts.group_comparison || []).map((g) => g.verified_attendance_pct ?? 0), backgroundColor: '#60a5fa' },
                ]}
              />
            </HoiCard>

            <HoiCard title="Hostel Verification Breakdown">
              <HoiDoughnutChart
                labels={['Verified Present', 'Verified Absent', 'Pending Verification', 'Provisional Recorded']}
                data={[
                  charts.verification_breakdown?.verified_present || 0,
                  charts.verification_breakdown?.verified_absent || 0,
                  charts.verification_breakdown?.pending_verification || 0,
                  charts.verification_breakdown?.provisional_recorded || 0,
                ]}
                colors={['#4ade80', '#f87171', '#fbbf24', '#60a5fa']}
              />
            </HoiCard>

            <HoiCard title="Hostel Department Distribution">
              <HoiBarChart
                labels={(charts.department_distribution || []).map((d) => d.id)}
                datasets={[{ label: 'Recorded %', data: (charts.department_distribution || []).map((d) => d.recorded_attendance_pct ?? 0), backgroundColor: '#60a5fa' }]}
              />
            </HoiCard>
          </div>
        </>
      )}

      {tab === 'groups' && (
        <HoiCard title="Hostel Group Analytics" subtitle="Dynamically discovered Hostel groups — select any row to inspect departments, worksheets & residents">
          {loading && !groupsData ? <HoiLoadingState /> : !groupsData?.hostel_groups?.length ? (
            <HoiEmptyState title="No Active Hostel Groups" />
          ) : (
            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead>
                  <tr><th>Hostel Group</th><th>Residents</th><th>Sheets</th><th>Rec. Present</th><th>Ver. Absent</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th><th>Prev %</th><th>Devices</th><th>Report Ver.</th></tr>
                </thead>
                <tbody>
                  {groupsData.hostel_groups.map((g) => (
                    <tr key={g.id} style={{ cursor: 'pointer' }} onClick={() => openGroup(g.id)}>
                      <td><strong style={{ color: '#60a5fa' }}>{g.id}</strong></td>
                      <td>{g.active_residents}</td>
                      <td>{g.worksheet_count}</td>
                      <td>{g.recorded_present}</td>
                      <td>{g.verified_absent !== null && g.verified_absent !== undefined ? g.verified_absent : '—'}</td>
                      <td>{g.pending_verification}</td>
                      <td><strong>{formatPct(g.recorded_attendance_pct)}</strong></td>
                      <td>{formatPct(g.verified_attendance_pct, '—')}</td>
                      <td>{formatPct(g.previous_period_pct, '—')}</td>
                      <td>{g.device_coverage_summary}</td>
                      <td><HoiBadge label={g.report_verification_status || 'NONE'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </HoiCard>
      )}

      {tab === 'departments' && (
        <HoiCard
          title="Hostel Department Breakdown"
          right={
            <select className="hoi-input-sm" value={wsGroupFilter} onChange={(e) => setWsGroupFilter(e.target.value)}>
              <option value="">All Hostel Groups</option>
              {knownGroups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          }
        >
          {loading && !deptsData ? <HoiLoadingState /> : !deptsData?.departments?.length ? (
            <HoiEmptyState title="No Hostel Departments" />
          ) : (
            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead><tr><th>Department</th><th>Residents</th><th>Sheets</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th><th>Prev %</th></tr></thead>
                <tbody>
                  {deptsData.departments.map((d) => (
                    <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => openDepartment(d.id, wsGroupFilter || null)}>
                      <td><strong style={{ color: '#60a5fa' }}>{d.id}</strong></td>
                      <td>{d.active_residents}</td>
                      <td>{d.worksheet_count}</td>
                      <td>{d.recorded_present}</td>
                      <td>{d.pending_verification}</td>
                      <td><strong>{formatPct(d.recorded_attendance_pct)}</strong></td>
                      <td>{formatPct(d.verified_attendance_pct, '—')}</td>
                      <td>{formatPct(d.previous_period_pct, '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </HoiCard>
      )}

      {tab === 'worksheets' && (
        <HoiCard
          title={`Hostel Worksheets (${wsData?.pagination?.total ?? 0})`}
          right={
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <input className="hoi-input-sm" placeholder="Search worksheet..." value={wsSearch} onChange={(e) => { setWsSearch(e.target.value); setWsPage(1); }} />
              <select className="hoi-input-sm" value={wsGroupFilter} onChange={(e) => { setWsGroupFilter(e.target.value); setWsPage(1); }}>
                <option value="">All Groups</option>
                {knownGroups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <input className="hoi-input-sm" placeholder="Dept (e.g. CSE)" value={wsDeptFilter} onChange={(e) => { setWsDeptFilter(e.target.value.toUpperCase()); setWsPage(1); }} style={{ width: '115px' }} />
            </div>
          }
        >
          {loading && !wsData ? <HoiLoadingState /> : !wsData?.worksheets?.length ? (
            <HoiEmptyState title="No Matching Worksheets" />
          ) : (
            <>
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead><tr><th>Worksheet</th><th>Group</th><th>Dept</th><th>Residents</th><th>Rec. Present</th><th>Pending</th><th>Rec. %</th><th>Ver. %</th></tr></thead>
                  <tbody>
                    {wsData.worksheets.map((w) => (
                      <tr key={w.id} style={{ cursor: 'pointer' }} onClick={() => openWorksheet(w.id)}>
                        <td><strong style={{ color: '#60a5fa' }}>{w.id}</strong></td>
                        <td>{w.hostel_group}</td>
                        <td>{w.department}</td>
                        <td>{w.active_residents}</td>
                        <td>{w.recorded_present}</td>
                        <td>{w.pending_verification}</td>
                        <td><strong>{formatPct(w.recorded_attendance_pct)}</strong></td>
                        <td>{formatPct(w.verified_attendance_pct, '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <HoiPagination pagination={wsData.pagination} onPageChange={setWsPage} />
            </>
          )}
        </HoiCard>
      )}

      {tab === 'residents' && (
        <HoiCard
          title={`Hostel Residents Search (${resListData?.pagination?.total ?? 0})`}
          right={
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <input className="hoi-input-sm" placeholder="Name, Emp Code, Reg No..." value={resSearch} onChange={(e) => { setResSearch(e.target.value); setResPage(1); }} />
              <select className="hoi-input-sm" value={resGroupFilter} onChange={(e) => { setResGroupFilter(e.target.value); setResPage(1); }}>
                <option value="">All Groups</option>
                {knownGroups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <input className="hoi-input-sm" placeholder="Dept" value={resDeptFilter} onChange={(e) => { setResDeptFilter(e.target.value.toUpperCase()); setResPage(1); }} style={{ width: '95px' }} />
              <button type="button" className="hoi-btn-secondary" onClick={() => loadTab()}><Search size={12} /> Search</button>
            </div>
          }
        >
          {loading && !resListData ? <HoiLoadingState /> : !resListData?.residents?.length ? (
            <HoiEmptyState title="No Matching Residents" />
          ) : (
            <>
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead><tr><th>Emp Code</th><th>Name</th><th>Group</th><th>Dept</th><th>Worksheet</th><th>Present / Exp</th><th>Pending</th><th>Rec. %</th><th>Last Punch</th></tr></thead>
                  <tbody>
                    {resListData.residents.map((r) => (
                      <tr key={r.resident_id} style={{ cursor: 'pointer' }} onClick={() => openResident(r.emp_code)}>
                        <td><strong style={{ color: '#60a5fa' }}>{r.emp_code}</strong></td>
                        <td>{r.resident_name}</td>
                        <td>{r.hostel_group}</td>
                        <td>{r.department}</td>
                        <td>{r.worksheet_name}</td>
                        <td>{r.recorded_present_days} / {r.expected_days}</td>
                        <td>{r.pending_days}</td>
                        <td>{formatPct(r.recorded_attendance_pct)}</td>
                        <td>{r.last_punch || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <HoiPagination pagination={resListData.pagination} onPageChange={setResPage} />
            </>
          )}
        </HoiCard>
      )}
    </div>
  );
}
