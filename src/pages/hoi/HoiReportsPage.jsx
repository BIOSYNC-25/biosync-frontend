import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatIstTimestamp, formatNumber, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiConfidenceBadge,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLoadingState,
} from '../../components/hoi/HoiShared';

export default function HoiReportsPage() {
  const { academicApi, hostelApi, hostelEnabled, dateRange, refreshNonce } = useHoiAuth();

  const [acadCatalog, setAcadCatalog] = useState([]);
  const [hostelCatalog, setHostelCatalog] = useState([]);
  const [acadJobs, setAcadJobs] = useState([]);
  const [hostelJobs, setHostelJobs] = useState([]);

  const [acadOverview, setAcadOverview] = useState(null);
  const [hostelOverview, setHostelOverview] = useState(null);

  const [sourceFilter, setSourceFilter] = useState('all'); // all | academic | hostel | cross_system
  const [hostelGroup, setHostelGroup] = useState('');
  const [department, setDepartment] = useState('');
  const [classId, setClassId] = useState('');
  const [empCode, setEmpCode] = useState('');

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [hostelErr, setHostelErr] = useState(null);

  const loadReports = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    setHostelErr(null);
    const qs = buildDateQueryParams(dateRange).toString();

    const tasks = [
      Promise.all([
        academicApi.get('/api/hoi/v1/reports/catalog', { signal }),
        academicApi.get('/api/hoi/v1/reports/jobs', { signal }),
        academicApi.get(`/api/hoi/v1/overview?${qs}`, { signal }).catch(() => null),
      ])
        .then(([catRes, jobRes, ovRes]) => {
          if (signal?.aborted) return;
          setAcadCatalog(catRes?.reports || []);
          setAcadJobs((jobRes?.jobs || []).map((j) => ({ ...j, _backend: 'academic' })));
          setAcadOverview(ovRes);
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') setError(err);
        }),
    ];

    if (hostelEnabled) {
      tasks.push(
        Promise.all([
          hostelApi.get('/api/hoi/v1/reports/catalog', { signal }),
          hostelApi.get('/api/hoi/v1/reports/jobs', { signal }),
          hostelApi.get(`/api/hoi/v1/overview?${qs}`, { signal }).catch(() => null),
        ])
          .then(([hCat, hJobs, hOv]) => {
            if (signal?.aborted) return;
            setHostelCatalog(hCat?.reports || []);
            setHostelJobs((hJobs?.jobs || []).map((j) => ({ ...j, _backend: 'hostel' })));
            setHostelOverview(hOv);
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
  }, [academicApi, hostelApi, hostelEnabled, dateRange]);

  useEffect(() => {
    const controller = new AbortController();
    loadReports({ signal: controller.signal });
    return () => controller.abort();
  }, [loadReports, refreshNonce]);

  const downloadJob = async (jobId, backend) => {
    const client = backend === 'hostel' ? hostelApi : academicApi;
    const { blob, filename } = await client.downloadBlob(`/api/hoi/v1/reports/jobs/${encodeURIComponent(jobId)}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const generateAndDownload = async (reportItem, exportFormat) => {
    const reportType = reportItem.id;
    const targetBackend = reportItem._backend || (reportItem.scope === 'hostel' ? 'hostel' : 'academic');
    setBusyId(`${targetBackend}:${reportType}:${exportFormat}`);
    setError(null);
    setHostelErr(null);

    try {
      if (targetBackend === 'hostel') {
        const res = await hostelApi.post('/api/hoi/v1/reports/generate', {
          report_type: reportType,
          export_format: exportFormat,
          date_range: dateRange.preset,
          start_date: dateRange.startDate || null,
          end_date: dateRange.endDate || null,
          hostel_group: hostelGroup.trim() || null,
          department: department.trim() || null,
          emp_code: empCode.trim() || null,
        });
        if (res?.job?.job_id) await downloadJob(res.job.job_id, 'hostel');
      } else {
        const res = await academicApi.post('/api/hoi/v1/reports/generate', {
          report_type: reportType,
          export_format: exportFormat,
          date_range: dateRange.preset,
          start_date: dateRange.startDate || null,
          end_date: dateRange.endDate || null,
          department: department.trim() || null,
          class_id: classId.trim() || null,
          emp_code: empCode.trim() || null,
        });
        if (res?.job?.job_id) await downloadJob(res.job.job_id, 'academic');
      }
      await loadReports();
    } catch (err) {
      if (targetBackend === 'hostel') setHostelErr(err);
      else setError(err);
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !acadCatalog.length && !hostelCatalog.length) {
    return <HoiLoadingState label="Loading Institutional Report Centre..." />;
  }

  // Build unified report catalog preferring Hostel backend for hostel-scoped reports once enabled
  const hostelById = new Map(hostelCatalog.map((r) => [r.id, r]));
  const mergedCatalog = [];
  for (const r of hostelCatalog) {
    mergedCatalog.push({ ...r, _backend: 'hostel' });
  }
  for (const r of acadCatalog) {
    if (hostelEnabled && r.scope === 'hostel' && hostelById.has(r.id)) continue;
    if (hostelEnabled && r.scope === 'hostel') {
      // Map Academic's stage-1 hostel_pending entries cleanly to live Hostel backend reports
      mergedCatalog.push({ ...r, status: 'available', _backend: 'hostel' });
    } else if (hostelEnabled && r.id === 'academic_vs_hostel') {
      mergedCatalog.push({
        ...r,
        status: r.status === 'available' ? 'available' : 'dual_source_summary',
        _backend: 'academic',
      });
    } else {
      mergedCatalog.push({ ...r, _backend: 'academic' });
    }
  }

  const visibleCatalog = mergedCatalog.filter(
    (r) => sourceFilter === 'all' || r.scope === sourceFilter
  );

  const combinedJobs = [...hostelJobs, ...acadJobs].sort((a, b) =>
    String(b.created_at_ist || '').localeCompare(String(a.created_at_ist || ''))
  );

  const acSum = acadOverview?.academic_summary;
  const hSum = hostelOverview?.hostel_summary;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadReports()} />
      {hostelErr && <HoiErrorBanner error={{ message: `Hostel Reports: ${hostelErr.message}` }} onRetry={() => loadReports()} />}

      {/* Combined Institutional Source Comparison */}
      <HoiCard
        title="Combined Institutional Executive Summary (Academic & Hostel)"
        subtitle="Factual Academic and Hostel metrics compared independently; unavailable sources are explicitly marked rather than omitted"
      >
        <div className="hoi-kpi-grid-4">
          <HoiKpiCard
            label="Academic Active Students"
            value={acSum ? formatNumber(acSum.total_active_students) : 'UNAVAILABLE'}
            subtext={acSum ? `${acSum.total_departments} depts · ${acSum.total_active_classes} classes` : 'Academic source offline'}
          />
          <HoiKpiCard
            label="Academic Recorded / Verified %"
            value={acSum ? formatPct(acSum.recorded_attendance_pct) : 'UNAVAILABLE'}
            subtext={acSum ? `Verified: ${formatPct(acSum.verified_attendance_pct)} · Pending: ${acSum.pending_verification}` : 'Unavailable'}
            tone="info"
          />
          <HoiKpiCard
            label="Hostel Active Residents"
            value={hSum ? formatNumber(hSum.total_active_residents) : 'UNAVAILABLE'}
            subtext={hSum ? `${hSum.total_hostel_groups} groups · ${hSum.total_active_worksheets} sheets` : 'Hostel source offline'}
          />
          <HoiKpiCard
            label="Hostel Recorded / Verified %"
            value={hSum ? formatPct(hSum.recorded_attendance_pct) : 'UNAVAILABLE'}
            subtext={hSum ? `Verified: ${formatPct(hSum.verified_attendance_pct)} · Pending: ${hSum.pending_verification}` : 'Unavailable'}
            tone="info"
          />
        </div>
      </HoiCard>

      <HoiCard
        title="Report Filter Scope"
        subtitle="Applied to generated PDF and Excel exports using the active global date range"
        right={
          <select className="hoi-input-sm" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
            <option value="all">All Report Scopes</option>
            <option value="academic">Academic Reports</option>
            {hostelEnabled && <option value="hostel">Hostel Reports</option>}
            <option value="cross_system">Combined Institutional</option>
          </select>
        }
      >
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <input className="hoi-input" placeholder="Hostel Group (e.g. BH1, BH2)" value={hostelGroup} onChange={(e) => setHostelGroup(e.target.value.toUpperCase())} />
          <input className="hoi-input" placeholder="Optional Dept (e.g. CSE)" value={department} onChange={(e) => setDepartment(e.target.value.toUpperCase())} />
          <input className="hoi-input" placeholder="Academic Class (e.g. I CSE A)" value={classId} onChange={(e) => setClassId(e.target.value)} />
          <input className="hoi-input" placeholder="Emp Code (Student / Resident)" value={empCode} onChange={(e) => setEmpCode(e.target.value)} />
        </div>
      </HoiCard>

      <HoiCard title={`Institutional Report Catalog (${visibleCatalog.length})`} subtitle="All exports reconcile directly with live Academic (port 8000) and Hostel (port 8001) calculations">
        <div className="hoi-table-wrap">
          <table className="hoi-table">
            <thead>
              <tr><th>Report Title</th><th>Scope</th><th>Source Backend</th><th>Status</th><th>Export Actions</th></tr>
            </thead>
            <tbody>
              {visibleCatalog.map((r) => {
                const isDual = r.status === 'dual_source_summary';
                const pending = r.status !== 'available' && !isDual;
                const keyPdf = `${r._backend}:${r.id}:pdf`;
                const keyXlsx = `${r._backend}:${r.id}:xlsx`;
                return (
                  <tr key={`${r._backend}-${r.id}`}>
                    <td><strong>{r.title}</strong></td>
                    <td><HoiBadge label={String(r.scope || '').toUpperCase()} /></td>
                    <td><HoiBadge label={r._backend === 'hostel' ? 'HOSTEL (:8001)' : 'ACADEMIC (:8000)'} color={r._backend === 'hostel' ? '#60a5fa' : '#4ade80'} /></td>
                    <td>
                      {isDual ? (
                        <HoiBadge label="ON-SCREEN COMBINED + DUAL EXPORT" color="#60a5fa" />
                      ) : pending ? (
                        <HoiConfidenceBadge status="HOSTEL_PENDING" />
                      ) : (
                        <HoiConfidenceBadge status="VERIFIED" />
                      )}
                    </td>
                    <td>
                      {isDual ? (
                        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <button type="button" className="hoi-btn-secondary" onClick={() => generateAndDownload({ id: 'executive_summary', _backend: 'academic', scope: 'academic' }, 'pdf')}>
                            <FileText size={13} /> Academic PDF
                          </button>
                          <button type="button" className="hoi-btn-secondary" onClick={() => generateAndDownload({ id: 'daily_hostel', _backend: 'hostel', scope: 'hostel' }, 'pdf')}>
                            <FileText size={13} /> Hostel PDF
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '0.45rem' }}>
                          <button
                            type="button"
                            className="hoi-btn-secondary"
                            disabled={pending || busyId === keyPdf}
                            onClick={() => generateAndDownload(r, 'pdf')}
                          >
                            <FileText size={13} /> {busyId === keyPdf ? 'Generating...' : 'PDF'}
                          </button>
                          <button
                            type="button"
                            className="hoi-btn-secondary"
                            disabled={pending || busyId === keyXlsx}
                            onClick={() => generateAndDownload(r, 'xlsx')}
                          >
                            <FileSpreadsheet size={13} /> {busyId === keyXlsx ? 'Generating...' : 'Excel'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </HoiCard>

      <HoiCard title="Recent Authorized Report Jobs">
        {!combinedJobs.length ? (
          <HoiEmptyState title="No Generated Reports Yet" message="Select PDF or Excel on any available report above." />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead>
                <tr><th>Job ID</th><th>Source</th><th>Report</th><th>Format</th><th>Status</th><th>Generated (IST)</th><th>Download</th></tr>
              </thead>
              <tbody>
                {combinedJobs.map((j) => (
                  <tr key={`${j._backend}-${j.job_id}`}>
                    <td><code>{j.job_id}</code></td>
                    <td><HoiBadge label={j._backend.toUpperCase()} color={j._backend === 'hostel' ? '#60a5fa' : '#4ade80'} /></td>
                    <td>{j.report_type}</td>
                    <td>{String(j.export_format || '').toUpperCase()}</td>
                    <td><HoiBadge label={String(j.status || '').toUpperCase()} color={j.status === 'completed' ? '#4ade80' : '#fbbf24'} /></td>
                    <td>{formatIstTimestamp(j.created_at_ist)}</td>
                    <td>
                      {j.status === 'completed' && (
                        <button type="button" className="hoi-btn-secondary" onClick={() => downloadJob(j.job_id, j._backend)}>
                          <Download size={12} /> Download
                        </button>
                      )}
                    </td>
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
