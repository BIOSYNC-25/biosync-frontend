import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiConfidenceBadge,
  HoiEmptyState,
  HoiErrorBanner,
  HoiLoadingState,
} from '../../components/hoi/HoiShared';

export default function HoiReportsPage() {
  const { academicApi, dateRange, refreshNonce } = useHoiAuth();
  const [catalog, setCatalog] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [department, setDepartment] = useState('');
  const [classId, setClassId] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const loadReports = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const [catRes, jobRes] = await Promise.all([
        academicApi.get('/api/hoi/v1/reports/catalog', { signal }),
        academicApi.get('/api/hoi/v1/reports/jobs', { signal }),
      ]);
      setCatalog(catRes?.reports || []);
      setJobs(jobRes?.jobs || []);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi]);

  useEffect(() => {
    const controller = new AbortController();
    loadReports({ signal: controller.signal });
    return () => controller.abort();
  }, [loadReports, refreshNonce]);

  const generateAndDownload = async (reportType, exportFormat) => {
    setBusyId(`${reportType}:${exportFormat}`);
    setError(null);
    try {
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
      const jobId = res?.job?.job_id;
      if (jobId) {
        await downloadExisting(jobId);
      }
      await loadReports();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  };

  const downloadExisting = async (jobId) => {
    const { blob, filename } = await academicApi.downloadBlob(`/api/hoi/v1/reports/jobs/${encodeURIComponent(jobId)}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !catalog.length) return <HoiLoadingState label="Loading Institutional Report Centre..." />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadReports()} />

      <HoiCard title="Report Filter Scope" subtitle="Applied to generated PDF and Excel exports using the active global date range">
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <input className="hoi-input" placeholder="Optional Dept (e.g. CSE)" value={department} onChange={(e) => setDepartment(e.target.value.toUpperCase())} />
          <input className="hoi-input" placeholder="Optional Class (e.g. I CSE A)" value={classId} onChange={(e) => setClassId(e.target.value)} />
          <input className="hoi-input" placeholder="Emp Code (for Individual Student Report)" value={empCode} onChange={(e) => setEmpCode(e.target.value)} />
        </div>
      </HoiCard>

      <HoiCard title={`Institutional Report Catalog (${catalog.length})`} subtitle="All Academic exports reconcile directly with backend calculations; Hostel reports activate in Stage 3">
        <div className="hoi-table-wrap">
          <table className="hoi-table">
            <thead>
              <tr><th>Report Title</th><th>Scope</th><th>Status</th><th>Export Actions</th></tr>
            </thead>
            <tbody>
              {catalog.map((r) => {
                const pending = r.status !== 'available';
                return (
                  <tr key={r.id}>
                    <td><strong>{r.title}</strong></td>
                    <td><HoiBadge label={r.scope.toUpperCase()} /></td>
                    <td>{pending ? <HoiConfidenceBadge status="HOSTEL_PENDING" /> : <HoiConfidenceBadge status="VERIFIED" />}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.45rem' }}>
                        <button
                          type="button"
                          className="hoi-btn-secondary"
                          disabled={pending || busyId === `${r.id}:pdf`}
                          onClick={() => generateAndDownload(r.id, 'pdf')}
                        >
                          <FileText size={13} /> {busyId === `${r.id}:pdf` ? 'Generating...' : 'PDF'}
                        </button>
                        <button
                          type="button"
                          className="hoi-btn-secondary"
                          disabled={pending || busyId === `${r.id}:xlsx`}
                          onClick={() => generateAndDownload(r.id, 'xlsx')}
                        >
                          <FileSpreadsheet size={13} /> {busyId === `${r.id}:xlsx` ? 'Generating...' : 'Excel'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </HoiCard>

      <HoiCard title="Recent Authorized Report Jobs">
        {!jobs.length ? (
          <HoiEmptyState title="No Generated Reports Yet" message="Select PDF or Excel on any available report above." />
        ) : (
          <div className="hoi-table-wrap">
            <table className="hoi-table">
              <thead>
                <tr><th>Job ID</th><th>Report</th><th>Format</th><th>Status</th><th>Generated (IST)</th><th>Download</th></tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.job_id}>
                    <td><code>{j.job_id}</code></td>
                    <td>{j.report_type}</td>
                    <td>{j.export_format.toUpperCase()}</td>
                    <td><HoiBadge label={j.status.toUpperCase()} color={j.status === 'completed' ? '#4ade80' : '#fbbf24'} /></td>
                    <td>{formatIstTimestamp(j.created_at_ist)}</td>
                    <td>
                      {j.status === 'completed' && (
                        <button type="button" className="hoi-btn-secondary" onClick={() => downloadExisting(j.job_id)}>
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
