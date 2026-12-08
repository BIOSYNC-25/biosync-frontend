import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, Upload, CheckCircle2 } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import {
  HostelAlert,
  HostelBadge,
  HostelConfirmActionModal,
  HostelEmpty,
  HostelLoading,
  HostelPageHeader,
  HostelSafetyBanner,
} from '../../components/HostelShared';

export default function HostelImportExportPage() {
  const { hostelApi, admin, recentAuthSecondsRemaining, login } = useHostelAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const [history, setHistory] = useState([]);
  const [masterPreview, setMasterPreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [importMode, setImportMode] = useState('ADD_ONLY');
  const [uploadPreview, setUploadPreview] = useState(null);
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadImportState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [histRes, masterRes] = await Promise.all([
        hostelApi.get('/api/data/import/history?limit=20'),
        hostelApi.get('/api/data/import/master-preview?workbook=ACTIVE'),
      ]);
      setHistory(histRes.items || []);
      setMasterPreview(masterRes);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi]);

  useEffect(() => {
    loadImportState();
  }, [loadImportState]);

  const handleDownload = async (endpoint, label) => {
    setError(null);
    try {
      const { filename } = await hostelApi.downloadBlob(endpoint);
      setNotice(`Downloaded ${label} (${filename}).`);
    } catch (err) {
      setError(err);
    }
  };

  const handleUploadPreview = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const buf = await selectedFile.arrayBuffer();
      const res = await hostelApi.uploadBinary(
        `/api/data/import/upload?import_mode=${encodeURIComponent(importMode)}&filename=${encodeURIComponent(selectedFile.name)}`,
        buf
      );
      setUploadPreview(res);
      setNotice(`Staged import preview ${res.import_id} (${res.status}).`);
      loadImportState();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyImport = async () => {
    if (!uploadPreview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await hostelApi.post(`/api/data/import/${encodeURIComponent(uploadPreview.import_id)}/apply`, {
        expected_registry_fingerprint: uploadPreview.base_registry_fingerprint,
        expected_file_sha256: uploadPreview.file_sha256,
        confirm_apply: true,
      });
      setNotice(`Applied import ${res.import_id} (${res.status}).`);
      setConfirmApplyOpen(false);
      loadImportState();
    } catch (err) {
      setError(err);
      setConfirmApplyOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <HostelPageHeader
        title="Bulk Resident Import & Canonical Export"
        subtitle="Download canonical A:J Excel templates/exports, validate uploaded workbooks against duplicate & fingerprint rules, and review staged import previews."
        actions={
          <>
            <button type="button" className="btn-solid" onClick={() => handleDownload('/api/data/import/template', 'import template')}>
              <Download size={15} />
              <span>Template (.xlsx)</span>
            </button>
            <button type="button" className="btn-solid" onClick={() => handleDownload('/api/data/export', 'canonical residents export')}>
              <Download size={15} />
              <span>Export Residents</span>
            </button>
            <button type="button" className="btn-solid" onClick={loadImportState} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      <HostelSafetyBanner flags={['DATA_MUTATION_AUTHORIZED=false']} title="Bulk Import Commit Restricted Until Authorized" />

      <div className="hostel-two-col">
        <form className="ud-card" style={{ padding: '1.25rem' }} onSubmit={handleUploadPreview}>
          <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Upload Workbook for Validation Preview
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div>
              <label className="input-label" htmlFor="imp-mode">Import Mode</label>
              <select id="imp-mode" className="input-tech" value={importMode} onChange={(e) => setImportMode(e.target.value)}>
                <option value="ADD_ONLY">ADD_ONLY</option>
                <option value="UPDATE_EXISTING">UPDATE_EXISTING</option>
                <option value="UPSERT">UPSERT</option>
              </select>
            </div>
            <div>
              <label className="input-label" htmlFor="imp-file">Canonical Workbook (.xlsx, max 5 MiB)</label>
              <input
                id="imp-file"
                type="file"
                accept=".xlsx"
                className="input-tech"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                required
              />
            </div>
            <button type="submit" className="btn-solid" disabled={busy || !selectedFile} style={{ background: '#fff', color: '#000' }}>
              <Upload size={15} />
              <span>{busy ? 'Uploading & Validating...' : 'Upload & Preview'}</span>
            </button>
          </div>
        </form>

        <div className="ud-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Active Master Source Preview
          </h3>
          {loading && !masterPreview ? (
            <HostelLoading />
          ) : masterPreview ? (
            <div style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div>Source: <strong>{masterPreview.import_source}</strong></div>
              <div>Valid Candidate Rows: <strong>{masterPreview.row_count}</strong></div>
              <div>SHA-256: <code style={{ wordBreak: 'break-all' }}>{masterPreview.file_sha256}</code></div>
              <div>Eligible For Apply: <HostelBadge tone={masterPreview.validation_summary?.eligible_for_apply ? 'success' : 'warning'}>{String(masterPreview.validation_summary?.eligible_for_apply)}</HostelBadge></div>
              <pre style={{ margin: '0.5rem 0 0', padding: '0.65rem', background: '#121212', borderRadius: '4px', maxHeight: '140px', overflow: 'auto', fontSize: '0.74rem' }}>
                {JSON.stringify(masterPreview.validation_summary, null, 2)}
              </pre>
            </div>
          ) : null}
        </div>
      </div>

      {uploadPreview && (
        <div className="ud-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.9rem', textTransform: 'uppercase' }}>
              Staged Upload Preview — <code>{uploadPreview.import_id}</code>
            </h3>
            <button
              type="button"
              className="btn-solid"
              style={{ background: '#fff', color: '#000' }}
              disabled={!uploadPreview.validation_summary?.eligible_for_apply}
              onClick={() => setConfirmApplyOpen(true)}
            >
              <CheckCircle2 size={15} />
              <span>Commit Staged Import (Requires Gate + Recent Auth)</span>
            </button>
          </div>
          <pre style={{ margin: 0, maxHeight: '220px', overflow: 'auto', fontSize: '0.76rem' }}>
            {JSON.stringify(uploadPreview, null, 2)}
          </pre>
        </div>
      )}

      <div className="ud-card" style={{ padding: '1.25rem' }}>
        <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          Import Job History ({history.length})
        </h3>
        {history.length === 0 ? (
          <HostelEmpty title="No bulk import uploads recorded" />
        ) : (
          <div className="table-responsive-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Import ID</th>
                  <th>Filename</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Created By</th>
                  <th>Created At</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td><code>{item.id}</code></td>
                    <td>{item.filename}</td>
                    <td>{item.import_mode}</td>
                    <td><HostelBadge tone={item.status === 'APPLIED' ? 'success' : item.status === 'REJECTED' ? 'error' : 'info'}>{item.status}</HostelBadge></td>
                    <td>{item.created_by}</td>
                    <td>{item.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HostelConfirmActionModal
        open={confirmApplyOpen}
        title="Confirm Bulk Import Commit"
        description={`Committing staged import ${uploadPreview?.import_id || ''} modifies the SQLite resident registry. Enforces DATA_MUTATION_AUTHORIZED=true and recent authentication (<= 900s).`}
        confirmLabel="Commit Import"
        requireText="COMMIT IMPORT"
        requireRecentAuth
        recentAuthSecondsLeft={recentAuthSecondsRemaining()}
        adminUsername={admin?.username || ''}
        onReauth={login}
        busy={busy}
        onCancel={() => setConfirmApplyOpen(false)}
        onConfirm={handleApplyImport}
      />
    </div>
  );
}
