import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import {
  HostelAlert,
  HostelBadge,
  HostelConfirmActionModal,
  HostelEmpty,
  HostelLoading,
  HostelModal,
  HostelPageHeader,
  HostelSafetyBanner,
} from '../../components/HostelShared';

export default function HostelBackupsPage() {
  const { hostelApi, admin, recentAuthSecondsRemaining, login } = useHostelAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const [backups, setBackups] = useState([]);
  const [createType, setCreateType] = useState('FULL_OPERATIONAL');
  const [restorePreview, setRestorePreview] = useState(null);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await hostelApi.get('/api/data/backups?limit=50');
      setBackups(res.items || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi]);

  useEffect(() => {
    loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await hostelApi.post('/api/data/backups/create', {
        backup_type: createType,
        retention_classification: 'MANUAL',
      });
      setNotice(`Created backup ${res.backup?.id || ''} cleanly.`);
      loadBackups();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewRestore = async (backupId) => {
    setBusy(true);
    setError(null);
    try {
      const prev = await hostelApi.post(`/api/data/backups/${encodeURIComponent(backupId)}/restore/preview`);
      setRestorePreview(prev);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRestore = async () => {
    if (!restorePreview?.backup_id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await hostelApi.post(`/api/data/backups/${encodeURIComponent(restorePreview.backup_id)}/restore/apply`, {
        expected_sha256: restorePreview.expected_sha256,
        restore_scope: restorePreview.backup_type || 'FULL_OPERATIONAL',
        confirm_restore: true,
      });
      setNotice(`Restore completed (${res.restore_id}).`);
      setConfirmRestoreOpen(false);
      setRestorePreview(null);
      loadBackups();
    } catch (err) {
      setError(err);
      setConfirmRestoreOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async (backupId) => {
    setError(null);
    try {
      const { filename } = await hostelApi.downloadBlob(`/api/data/backups/${encodeURIComponent(backupId)}/download`);
      setNotice(`Downloaded backup ${filename}.`);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div>
      <HostelPageHeader
        title="Database Backups & Isolated Restore Verification"
        subtitle="Inspect verified SQLite & workbook backup manifests, validate SHA-256 integrity, and stage isolated restore previews."
        actions={
          <button type="button" className="btn-solid" onClick={loadBackups} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      <HostelSafetyBanner
        flags={['RESTORE_EXECUTION_AUTHORIZED=false']}
        title="Destructive Restore Execution Protected (Recent Auth + Gate Required)"
      />

      <form className="ud-card" style={{ padding: '1rem 1.25rem', marginBottom: '1rem' }} onSubmit={handleCreateBackup}>
        <div className="responsive-form-grid">
          <div>
            <label className="input-label" htmlFor="bak-type">Create Manual Backup Scope</label>
            <select id="bak-type" className="input-tech" value={createType} onChange={(e) => setCreateType(e.target.value)}>
              <option value="FULL_OPERATIONAL">FULL_OPERATIONAL</option>
              <option value="RESIDENT_REGISTRY">RESIDENT_REGISTRY</option>
              <option value="DEVICE_REGISTRY">DEVICE_REGISTRY</option>
              <option value="WORKSHEET_MAPPINGS">WORKSHEET_MAPPINGS</option>
              <option value="HOSTEL_CONFIG">HOSTEL_CONFIG</option>
              <option value="ACTIVE_WORKBOOK">ACTIVE_WORKBOOK</option>
              <option value="HISTORICAL_WORKBOOK">HISTORICAL_WORKBOOK</option>
            </select>
          </div>
          <div style={{ flex: '0 0 auto' }}>
            <button type="submit" className="btn-solid" disabled={busy} style={{ background: '#fff', color: '#000' }}>
              <Plus size={15} />
              <span>{busy ? 'Creating...' : 'Create Backup'}</span>
            </button>
          </div>
        </div>
      </form>

      <div className="ud-card" style={{ padding: '1.25rem' }}>
        {loading ? (
          <HostelLoading />
        ) : backups.length === 0 ? (
          <HostelEmpty title="No registered backups found" />
        ) : (
          <div className="table-responsive-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Backup ID</th>
                  <th>Type</th>
                  <th>SHA-256 Checksum</th>
                  <th>Created By</th>
                  <th>Created At</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.id}>
                    <td><code>{b.id}</code></td>
                    <td><HostelBadge tone="info">{b.backup_type}</HostelBadge></td>
                    <td><code style={{ fontSize: '0.72rem' }}>{String(b.sha256_checksum || '').slice(0, 16)}…</code></td>
                    <td>{b.created_by}</td>
                    <td>{b.created_at}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button type="button" className="btn-solid" style={{ padding: '0.3rem 0.6rem', fontSize: '0.72rem' }} onClick={() => handlePreviewRestore(b.id)}>
                          <ShieldCheck size={13} /> Verify & Preview
                        </button>
                        <button type="button" className="btn-solid" style={{ padding: '0.3rem 0.6rem', fontSize: '0.72rem' }} onClick={() => handleDownloadBackup(b.id)}>
                          <Download size={13} /> Download
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HostelModal open={Boolean(restorePreview)} title={`Restore Preview — ${restorePreview?.backup_id || ''}`} onClose={() => setRestorePreview(null)} maxWidth="600px">
        {restorePreview && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.84rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <HostelBadge tone={restorePreview.checksum_valid ? 'success' : 'error'}>
                Checksum: {restorePreview.checksum_valid ? 'VALID' : 'MISMATCH'}
              </HostelBadge>
              <HostelBadge tone={restorePreview.sqlite_integrity_ok ? 'success' : 'error'}>
                SQLite Integrity: {restorePreview.sqlite_integrity_ok ? 'OK' : 'FAILED'}
              </HostelBadge>
              <HostelBadge tone={restorePreview.schema_compatible ? 'success' : 'error'}>
                Schema Compatible: {restorePreview.schema_compatible ? 'YES' : 'NO'}
              </HostelBadge>
            </div>
            <div>Expected SHA-256: <code style={{ wordBreak: 'break-all', fontSize: '0.75rem' }}>{restorePreview.expected_sha256}</code></div>
            <div>Orphan Attendance / Mapping Counts: {restorePreview.orphan_attendance_count} / {restorePreview.orphan_mapping_count}</div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.4rem' }}>
              <button type="button" className="btn-solid" onClick={() => setRestorePreview(null)}>Close</button>
              <button
                type="button"
                className="btn-solid"
                style={{ background: '#7f1d1d', color: '#fff' }}
                disabled={!restorePreview.checksum_valid || !restorePreview.sqlite_integrity_ok}
                onClick={() => setConfirmRestoreOpen(true)}
              >
                <RotateCcw size={14} /> Apply Restore (Gated)
              </button>
            </div>
          </div>
        )}
      </HostelModal>

      <HostelConfirmActionModal
        open={confirmRestoreOpen}
        title="Confirm Protected Database Restore"
        description={`Restoring backup ${restorePreview?.backup_id || ''} replaces operational SQLite state after creating a pre-restore snapshot. Requires RESTORE_EXECUTION_AUTHORIZED=true and recent admin auth.`}
        confirmLabel="Execute Restore"
        requireText="RESTORE BACKUP"
        requireRecentAuth
        recentAuthSecondsLeft={recentAuthSecondsRemaining()}
        adminUsername={admin?.username || ''}
        onReauth={login}
        busy={busy}
        onCancel={() => setConfirmRestoreOpen(false)}
        onConfirm={handleApplyRestore}
      />
    </div>
  );
}
