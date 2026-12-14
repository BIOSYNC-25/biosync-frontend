import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Play, RefreshCw } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import {
  HostelAlert,
  HostelBadge,
  HostelEmpty,
  HostelLoading,
  HostelPageHeader,
  HostelSafetyBanner,
} from '../../components/HostelShared';

export default function HostelReportsPage() {
  const { hostelApi } = useHostelAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const [overview, setOverview] = useState(null);
  const [reports, setReports] = useState([]);
  const [reportJobs, setReportJobs] = useState([]);
  const [availability, setAvailability] = useState(null);
  const [previewData, setPreviewData] = useState(null);

  const [form, setForm] = useState({
    report_type: 'CUSTOM_RANGE',
    output_format: 'XLSX',
    attendance_date: '2026-12-03',
    month: 12,
    year: 2026,
    start_date: '2026-12-01',
    end_date: '2026-12-03',
    hostel_groups_csv: '',
    require_verified: true,
    publish_to_whatsapp: false,
  });

  const loadReportsState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, filesRes, jobsRes] = await Promise.all([
        hostelApi.get('/api/reports/overview?compact=true'),
        hostelApi.get('/api/reports/files?include_superseded=true&limit=25&compact=true'),
        hostelApi.get('/api/reports/jobs?limit=20&compact=true'),
      ]);
      setOverview(ov);
      setReports(filesRes.items || []);
      setReportJobs(jobsRes.items || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi]);

  useEffect(() => {
    loadReportsState();
  }, [loadReportsState]);

  const buildPayload = () => ({
    report_type: form.report_type,
    output_format: form.output_format,
    attendance_date: form.report_type === 'DAILY_COMBINE' ? form.attendance_date : null,
    month: form.report_type === 'MONTHLY_SUMMARY' ? Number(form.month) : null,
    year: form.report_type === 'MONTHLY_SUMMARY' ? Number(form.year) : null,
    start_date: form.report_type === 'CUSTOM_RANGE' ? form.start_date : null,
    end_date: form.report_type === 'CUSTOM_RANGE' ? form.end_date : null,
    hostel_groups: form.hostel_groups_csv.trim()
      ? form.hostel_groups_csv.split(',').map((s) => s.trim()).filter(Boolean)
      : null,
    require_verified: Boolean(form.require_verified),
    publish_to_whatsapp: Boolean(form.publish_to_whatsapp),
  });

  const handleCheckAvailabilityAndPreview = async () => {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const sDate = form.report_type === 'DAILY_COMBINE' ? form.attendance_date : form.start_date;
      const eDate = form.report_type === 'DAILY_COMBINE' ? form.attendance_date : form.end_date;
      const [avail, prev] = await Promise.all([
        hostelApi.get(`/api/reports/availability?start_date=${encodeURIComponent(sDate)}&end_date=${encodeURIComponent(eDate)}`),
        hostelApi.post('/api/reports/preview', buildPayload()),
      ]);
      setAvailability(avail);
      setPreviewData(prev);
      setNotice(`Preview verification status: ${prev.verification_status}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleCompile = async () => {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const job = await hostelApi.post('/api/reports/combine', buildPayload());
      setNotice(`Started report compilation job ${job.id} (${job.status}).`);
      loadReportsState();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelReportJob = async (jobId) => {
    setError(null);
    try {
      const res = await hostelApi.post(`/api/reports/jobs/${encodeURIComponent(jobId)}/cancel`);
      setNotice(`Cancelled report job ${res.id}.`);
      loadReportsState();
    } catch (err) {
      setError(err);
    }
  };

  const handleDownloadReport = async (reportId) => {
    setError(null);
    try {
      const { filename } = await hostelApi.downloadBlob(`/api/reports/files/${encodeURIComponent(reportId)}/download`);
      setNotice(`Downloaded ${filename}.`);
    } catch (err) {
      setError(err);
    }
  };

  const verTone = (status) =>
    status === 'VERIFIED' ? 'success' : status === 'PROVISIONAL' ? 'warning' : 'neutral';

  return (
    <div>
      <HostelPageHeader
        title="Attendance Reports & Verification Status"
        subtitle="Preview date availability, distinguish VERIFIED vs PROVISIONAL vs DRAFT artifacts, and download generated hostel reports."
        actions={
          <button type="button" className="btn-solid" onClick={loadReportsState} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      {overview && !overview.report_publication_enabled && (
        <HostelSafetyBanner
          flags={['REPORT_PUBLICATION_ENABLED=false', 'LIVE_PROCESSING_ENABLED=false']}
          title="Live Report Publication Restricted (Provisional/Verified Rules Active)"
        />
      )}

      {loading && !overview ? (
        <HostelLoading />
      ) : (
        <>
          <div className="hostel-two-col">
            <div className="ud-card" style={{ padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Compile / Preview Report Request
              </h3>
              <div className="responsive-form-grid">
                <div>
                  <label className="input-label" htmlFor="rep-type">Report Type</label>
                  <select id="rep-type" className="input-tech" value={form.report_type} onChange={(e) => setForm({ ...form, report_type: e.target.value })}>
                    <option value="DAILY_COMBINE">DAILY_COMBINE</option>
                    <option value="MONTHLY_SUMMARY">MONTHLY_SUMMARY</option>
                    <option value="CUSTOM_RANGE">CUSTOM_RANGE</option>
                  </select>
                </div>
                <div>
                  <label className="input-label" htmlFor="rep-fmt">Output Format</label>
                  <select id="rep-fmt" className="input-tech" value={form.output_format} onChange={(e) => setForm({ ...form, output_format: e.target.value })}>
                    <option value="XLSX">XLSX</option>
                    <option value="TEXT">TEXT (WhatsApp Summary)</option>
                  </select>
                </div>
                {form.report_type === 'DAILY_COMBINE' && (
                  <div>
                    <label className="input-label">Attendance Date</label>
                    <input type="date" className="input-tech" value={form.attendance_date} onChange={(e) => setForm({ ...form, attendance_date: e.target.value })} />
                  </div>
                )}
                {form.report_type === 'MONTHLY_SUMMARY' && (
                  <>
                    <div>
                      <label className="input-label">Year</label>
                      <input type="number" className="input-tech" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} />
                    </div>
                    <div>
                      <label className="input-label">Month</label>
                      <input type="number" min={1} max={12} className="input-tech" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} />
                    </div>
                  </>
                )}
                {form.report_type === 'CUSTOM_RANGE' && (
                  <>
                    <div>
                      <label className="input-label">Start Date</label>
                      <input type="date" className="input-tech" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
                    </div>
                    <div>
                      <label className="input-label">End Date</label>
                      <input type="date" className="input-tech" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
                    </div>
                  </>
                )}
                <div>
                  <label className="input-label">Hostel Groups (opt CSV)</label>
                  <input className="input-tech" placeholder="e.g. BH1, BH2" value={form.hostel_groups_csv} onChange={(e) => setForm({ ...form, hostel_groups_csv: e.target.value })} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', marginTop: '0.9rem', fontSize: '0.82rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <input type="checkbox" checked={form.require_verified} onChange={(e) => setForm({ ...form, require_verified: e.target.checked })} />
                  <span>Require VERIFIED Status (Reject Incomplete Coverage)</span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <input type="checkbox" checked={form.publish_to_whatsapp} onChange={(e) => setForm({ ...form, publish_to_whatsapp: e.target.checked })} />
                  <span>Publish Live Notification</span>
                </label>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1.15rem' }}>
                <button type="button" className="btn-solid" disabled={busy} onClick={handleCheckAvailabilityAndPreview}>
                  <Eye size={15} />
                  <span>Preview & Availability</span>
                </button>
                <button type="button" className="btn-solid" disabled={busy} style={{ background: '#fff', color: '#000' }} onClick={handleCompile}>
                  <Play size={15} />
                  <span>Compile Report</span>
                </button>
              </div>
            </div>

            <div className="ud-card" style={{ padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Verification & Availability Preview
              </h3>
              {previewData ? (
                <div style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div>
                    Verification Status: <HostelBadge tone={verTone(previewData.verification_status)}>{previewData.verification_status}</HostelBadge>
                  </div>
                  <div>Total Dates: <strong>{previewData.total_dates}</strong></div>
                  <div>Missing Groups: {(previewData.missing_or_unavailable_groups || []).join(', ') || 'None'}</div>
                  <div>Verified / Provisional Dates: {(availability?.verified_dates || []).length} / {(availability?.provisional_dates || []).length}</div>
                  {availability?.warnings?.length > 0 && (
                    <div style={{ color: '#fbbf24' }}>Warnings: {availability.warnings.join(' | ')}</div>
                  )}
                </div>
              ) : (
                <HostelEmpty
                  title="No report preview loaded"
                  detail={`Max custom range: ${overview?.max_range_days || 62} days across ${(overview?.registered_hostel_groups || []).join(', ')}.`}
                />
              )}
            </div>
          </div>

          <div className="ud-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
            <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Generated Report Files ({reports.length})
            </h3>
            {reports.length === 0 ? (
              <HostelEmpty title="No production reports generated yet" />
            ) : (
              <div className="table-responsive-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Report ID</th>
                      <th>Type / Format</th>
                      <th>Period</th>
                      <th>Verification Status</th>
                      <th>Superseded</th>
                      <th>Download</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((rep) => (
                      <tr key={rep.id}>
                        <td><code>{rep.id}</code></td>
                        <td>{rep.report_type} ({rep.output_format})</td>
                        <td>{rep.period_start} → {rep.period_end}</td>
                        <td><HostelBadge tone={verTone(rep.verification_status)}>{rep.verification_status}</HostelBadge></td>
                        <td>{rep.is_superseded ? 'Yes' : 'No'}</td>
                        <td>
                          <button type="button" className="btn-solid" style={{ padding: '0.3rem 0.6rem', fontSize: '0.72rem' }} onClick={() => handleDownloadReport(rep.id)}>
                            <Download size={13} /> Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {reportJobs.length > 0 && (
            <div className="ud-card" style={{ padding: '1.25rem' }}>
              <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase' }}>Recent Report Jobs</h3>
              <div className="table-responsive-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportJobs.map((rj) => (
                      <tr key={rj.id}>
                        <td><code>{rj.id}</code></td>
                        <td>{rj.report_type}</td>
                        <td><HostelBadge tone={rj.status === 'COMPLETED' ? 'success' : 'warning'}>{rj.status}</HostelBadge></td>
                        <td>
                          {['QUEUED', 'RUNNING'].includes(rj.status) ? (
                            <button type="button" className="btn-solid" style={{ padding: '0.28rem 0.6rem', fontSize: '0.72rem' }} onClick={() => handleCancelReportJob(rj.id)}>Cancel</button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
