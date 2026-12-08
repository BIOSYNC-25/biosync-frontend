import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, CheckSquare } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import {
  HostelAlert,
  HostelBadge,
  HostelEmpty,
  HostelLoading,
  HostelModal,
  HostelPageHeader,
  HostelSafetyBanner,
} from '../../components/HostelShared';

export default function HostelQuarantinePage() {
  const { hostelApi } = useHostelAuth();
  const [attendanceDate, setAttendanceDate] = useState('2026-12-03');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [records, setRecords] = useState([]);
  const [syncLive, setSyncLive] = useState(false);

  const [resolving, setResolving] = useState(null);
  const [resolutionStatus, setResolutionStatus] = useState('RESOLVED_MANUALLY');
  const [resolutionNote, setResolutionNote] = useState('');
  const [busy, setBusy] = useState(false);

  const loadQuarantine = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [qData, st] = await Promise.all([
        hostelApi.get(`/api/sync/quarantine?attendance_date=${encodeURIComponent(attendanceDate)}`),
        hostelApi.get('/api/sync/status'),
      ]);
      setRecords(qData.items || []);
      setSyncLive(Boolean(st.live_processing_enabled));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, attendanceDate]);

  useEffect(() => {
    loadQuarantine();
  }, [loadQuarantine]);

  const handleResolveSubmit = async (e) => {
    e.preventDefault();
    if (!resolving) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await hostelApi.post(`/api/sync/quarantine/${resolving.id}/resolve`, {
        resolution_status: resolutionStatus,
        resolution_note: resolutionNote || null,
      });
      setNotice(`Quarantine entry #${resolving.id} updated.`);
      setResolving(null);
      setResolutionNote('');
      loadQuarantine();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <HostelPageHeader
        title="Unmatched & Quarantined Attendance"
        subtitle="Review quarantined terminal identifiers with device provenance and candidate worksheets. Unregistered identifiers are never auto-onboarded."
        actions={
          <>
            <input
              type="date"
              aria-label="Filter quarantine date"
              className="input-tech"
              style={{ width: 'auto' }}
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
            />
            <button type="button" className="btn-solid" onClick={loadQuarantine} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      {!syncLive && (
        <HostelSafetyBanner
          flags={['LIVE_PROCESSING_ENABLED=false']}
          title="Quarantine Write Resolution Restricted"
        />
      )}

      <div className="ud-card" style={{ padding: '1.25rem' }}>
        {loading ? (
          <HostelLoading />
        ) : records.length === 0 ? (
          <HostelEmpty
            title={`No operational quarantine records for ${attendanceDate}`}
            detail="Operational attendance tables remain zero while pilot outputs stay isolated inside Checkpoint 7 staging artifacts."
          />
        ) : (
          <div className="table-responsive-wrapper">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Raw Identifier</th>
                  <th>Normalized</th>
                  <th>Source Device</th>
                  <th>Punch Time</th>
                  <th>Reason</th>
                  <th>Resolution Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td>{r.id}</td>
                    <td><code>{r.raw_identifier}</code></td>
                    <td><code>{r.normalized_identifier || '—'}</code></td>
                    <td><code>{r.source_device_id}</code> (rev {r.device_revision})</td>
                    <td>{r.punch_timestamp_iso || '—'}</td>
                    <td><HostelBadge tone="warning">{r.reason}</HostelBadge></td>
                    <td>
                      <HostelBadge tone={r.resolution_status === 'UNRESOLVED' ? 'error' : 'success'}>
                        {r.resolution_status}
                      </HostelBadge>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-solid"
                        style={{ padding: '0.3rem 0.65rem', fontSize: '0.72rem' }}
                        onClick={() => {
                          setResolving(r);
                          setResolutionNote(r.resolution_note || '');
                        }}
                      >
                        <CheckSquare size={13} /> Resolve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HostelModal open={Boolean(resolving)} title={`Resolve Quarantine Entry #${resolving?.id || ''}`} onClose={() => setResolving(null)}>
        {resolving && (
          <form onSubmit={handleResolveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ fontSize: '0.84rem', color: '#d1d5db' }}>
              Identifier: <code>{resolving.raw_identifier}</code> • Reason: <strong>{resolving.reason}</strong>
            </div>
            <div>
              <label className="input-label" htmlFor="q-res-status">Resolution Decision</label>
              <select
                id="q-res-status"
                className="input-tech"
                value={resolutionStatus}
                onChange={(e) => setResolutionStatus(e.target.value)}
              >
                <option value="RESOLVED_MANUALLY">RESOLVED_MANUALLY</option>
                <option value="DISMISSED">DISMISSED</option>
              </select>
            </div>
            <div>
              <label className="input-label" htmlFor="q-res-note">Administrative Note</label>
              <textarea
                id="q-res-note"
                className="input-tech"
                rows={3}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Document verification note..."
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button type="button" className="btn-solid" onClick={() => setResolving(null)}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy} style={{ background: '#fff', color: '#000' }}>
                {busy ? 'Submitting...' : 'Submit Resolution'}
              </button>
            </div>
          </form>
        )}
      </HostelModal>
    </div>
  );
}
