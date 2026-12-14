import React, { useState } from 'react';
import { Copy, Edit2, Plus, Search, Trash2 } from 'lucide-react';

function ModalErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        padding: '0.7rem 0.85rem',
        background: '#241212',
        border: '1px solid #5c2323',
        borderLeft: '3px solid #f87171',
        borderRadius: '4px',
        color: '#fca5a5',
        fontSize: '0.78rem',
        marginBottom: '1rem',
      }}
    >
      {message}
    </div>
  );
}

export default function HostelClassesTab({
  worksheets,
  hostelGroups,
  loading,
  onPreviewWorksheet,
  onApplyWorksheet,
}) {
  const [hostelFilter, setHostelFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showHistorical, setShowHistorical] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ worksheet_name: '', hostel_group_code: 'BH1', department_code: '' });

  const [actionModal, setActionModal] = useState({ open: false, mode: '', sheet: null });
  const [newName, setNewName] = useState('');
  const [copyResidents, setCopyResidents] = useState(false);
  const [confirmMigration, setConfirmMigration] = useState(false);
  const [previewInfo, setPreviewInfo] = useState(null);
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const dynamicHostelTabs = Array.from(
    new Set(
      (showHistorical
        ? worksheets.map((w) => w.hostel_group_code)
        : [
            ...(hostelGroups || []).filter((g) => g.is_active).map((g) => g.code),
            ...worksheets
              .filter((w) => w.is_operational !== false && w.is_active !== false)
              .map((w) => w.hostel_group_code),
          ]
      ).filter(Boolean)
    )
  ).sort();

  const filtered = worksheets.filter((w) => {
    const isOperational = w.is_operational !== false && w.is_active !== false;
    if (!showHistorical && !isOperational) return false;
    if (hostelFilter !== 'ALL' && w.hostel_group_code !== hostelFilter) return false;
    if (search.trim() && !w.worksheet_name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const openActionModal = async (mode, ws) => {
    setModalError('');
    setConfirmMigration(false);
    setCopyResidents(false);
    setNewName(mode === 'RENAME' ? ws.worksheet_name : `${ws.worksheet_name}-COPY`);
    setPreviewInfo(null);
    setActionModal({ open: true, mode, sheet: ws });
    if (mode === 'RENAME' || mode === 'DELETE') {
      try {
        const prev = await onPreviewWorksheet({
          action: mode,
          worksheet_id: ws.id,
          worksheet_name: ws.worksheet_name,
          new_worksheet_name: mode === 'RENAME' ? ws.worksheet_name : null,
        });
        setPreviewInfo(prev);
      } catch (err) {
        setModalError(err?.message || 'Unable to preview worksheet dependencies.');
      }
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setModalError('');
    try {
      await onApplyWorksheet({
        action: 'CREATE',
        worksheet_name: createForm.worksheet_name.trim(),
        hostel_group_code: createForm.hostel_group_code,
        department_code: createForm.department_code.trim() || null,
      });
      setCreateOpen(false);
      setCreateForm({ worksheet_name: '', hostel_group_code: 'BH1', department_code: '' });
    } catch (err) {
      setModalError(err?.message || 'Failed to create worksheet.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActionSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !actionModal.sheet) return;
    setSubmitting(true);
    setModalError('');
    try {
      const ws = actionModal.sheet;
      if (actionModal.mode === 'RENAME') {
        await onApplyWorksheet({
          action: 'RENAME',
          worksheet_id: ws.id,
          worksheet_name: ws.worksheet_name,
          new_worksheet_name: newName.trim(),
          expected_revision: ws.revision,
          confirm_migration: confirmMigration,
        });
      } else if (actionModal.mode === 'DUPLICATE') {
        await onApplyWorksheet({
          action: 'DUPLICATE',
          worksheet_id: ws.id,
          worksheet_name: ws.worksheet_name,
          new_worksheet_name: newName.trim(),
          copy_residents: copyResidents,
        });
      } else if (actionModal.mode === 'DELETE') {
        await onApplyWorksheet({
          action: 'DELETE',
          worksheet_id: ws.id,
          worksheet_name: ws.worksheet_name,
          expected_revision: ws.revision,
          confirm_migration: confirmMigration,
        });
      }
      setActionModal({ open: false, mode: '', sheet: null });
    } catch (err) {
      setModalError(err?.message || 'Worksheet operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {/* Filter Toolbar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.8rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {['ALL', ...dynamicHostelTabs].map((hg) => (
            <button
              key={hg}
              type="button"
              onClick={() => setHostelFilter(hg)}
              style={{
                padding: '0.45rem 0.85rem',
                background: hostelFilter === hg ? '#fff' : '#161616',
                color: hostelFilter === hg ? '#000' : '#bbb',
                border: '1px solid #333',
                borderRadius: '4px',
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {hg === 'ALL' ? 'ALL HOSTELS' : hg}
            </button>
          ))}

          <div style={{ position: 'relative', width: '210px', marginLeft: '0.35rem' }}>
            <Search
              size={14}
              color="#666"
              style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="text"
              placeholder="Filter worksheet name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: '100%',
                padding: '0.48rem 0.7rem 0.48rem 2.1rem',
                background: '#161616',
                border: '1px solid #333',
                borderRadius: '4px',
                color: '#fff',
                fontSize: '0.75rem',
              }}
            />
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: '#888', cursor: 'pointer', marginLeft: '0.4rem' }}>
            <input type="checkbox" checked={showHistorical} onChange={(e) => setShowHistorical(e.target.checked)} />
            Show Historical-Only ({worksheets.filter((w) => w.is_historical_only || w.is_active === false).length})
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setModalError('');
            setCreateOpen(true);
          }}
          style={{
            padding: '0.52rem 1rem',
            background: '#fff',
            color: '#000',
            border: 'none',
            borderRadius: '4px',
            fontWeight: 800,
            fontSize: '0.75rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <Plus size={14} />
          <span>NEW CLASS SHEET</span>
        </button>
      </div>

      {/* Card Grid */}
      {loading && filtered.length === 0 ? (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#666', background: '#141414', border: '1px solid #222', borderRadius: '6px' }}>
          Loading worksheets...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(305px, 1fr))', gap: '1rem' }}>
          {filtered.map((ws) => (
            <div
              key={ws.id}
              style={{
                background: '#161616',
                border: '1px solid #252525',
                borderRadius: '6px',
                padding: '1.15rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.85rem',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#fff', fontFamily: 'monospace' }}>
                      {ws.worksheet_name}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#888', marginTop: '0.15rem' }}>
                      Hostel: {ws.hostel_group_code} · Dept: {ws.department_code} · Rev {ws.revision}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem' }}>
                    {ws.is_historical_only && (
                      <span style={{ fontSize: '0.62rem', fontWeight: 800, padding: '0.15rem 0.45rem', background: '#2b2216', border: '1px solid #543d28', color: '#ecc94b', borderRadius: '3px' }}>
                        HISTORICAL-ONLY
                      </span>
                    )}
                    <span style={{ fontSize: '0.68rem', color: '#888' }}>Devices: {ws.mapped_device_count}</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginTop: '0.9rem' }}>
                  <div style={{ background: '#111', border: '1px solid #222', borderRadius: '4px', padding: '0.45rem', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.62rem', color: '#777' }}>ENROLLED</div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#fff', fontFamily: 'monospace' }}>{ws.active_resident_count}</div>
                  </div>
                  <div style={{ background: '#111', border: '1px solid #222', borderRadius: '4px', padding: '0.45rem', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.62rem', color: '#777' }}>PRESENT</div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 800, color: ws.present_today_count > 0 ? '#48bb78' : '#888', fontFamily: 'monospace' }}>
                      {ws.present_today_count}
                    </div>
                  </div>
                  <div style={{ background: '#111', border: '1px solid #222', borderRadius: '4px', padding: '0.45rem', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.62rem', color: '#777' }}>TODAY</div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: ws.attendance_synced_today ? '#48bb78' : '#9ca3af', marginTop: '0.2rem' }}>
                      {ws.attendance_synced_today ? 'Synced' : 'Pending'}
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.45rem', borderTop: '1px solid #222', paddingTop: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => openActionModal('RENAME', ws)}
                  style={{ flex: 1, padding: '0.42rem', background: '#222', border: '1px solid #333', color: '#ddd', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
                >
                  <Edit2 size={12} /> Rename
                </button>
                <button
                  type="button"
                  onClick={() => openActionModal('DUPLICATE', ws)}
                  style={{ flex: 1, padding: '0.42rem', background: '#222', border: '1px solid #333', color: '#ddd', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
                >
                  <Copy size={12} /> Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => openActionModal('DELETE', ws)}
                  style={{ padding: '0.42rem 0.6rem', background: '#2b1414', border: '1px solid #4a2222', color: '#f87171', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                  title="Delete / Archive Empty Worksheet"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Worksheet Modal */}
      {createOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '1.75rem', borderRadius: '8px', width: '100%', maxWidth: '430px' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>Create New Class Worksheet</h3>
            <ModalErrorBanner message={modalError} />
            <form onSubmit={handleCreateSubmit}>
              <div style={{ marginBottom: '0.85rem' }}>
                <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Worksheet Name * (Max 31 chars)</label>
                <input
                  type="text"
                  required
                  maxLength={31}
                  placeholder="e.g. BH1-CSBS"
                  value={createForm.worksheet_name}
                  onChange={(e) => setCreateForm({ ...createForm, worksheet_name: e.target.value })}
                  style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.82rem' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Hostel Group *</label>
                  <select
                    value={createForm.hostel_group_code}
                    onChange={(e) => setCreateForm({ ...createForm, hostel_group_code: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  >
                    {hostelGroups.map((hg) => (
                      <option key={hg.code} value={hg.code}>
                        {hg.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Department Code</label>
                  <input
                    type="text"
                    placeholder="Auto if blank"
                    value={createForm.department_code}
                    onChange={(e) => setCreateForm({ ...createForm, department_code: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setCreateOpen(false)}
                  style={{ padding: '0.55rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '0.55rem 1.2rem', background: '#fff', color: '#000', fontWeight: 800, border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  {submitting ? 'Creating...' : 'Create Canonical Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename / Duplicate / Delete Modal */}
      {actionModal.open && actionModal.sheet && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '1.75rem', borderRadius: '8px', width: '100%', maxWidth: '470px' }}>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>
              {actionModal.mode === 'RENAME'
                ? `Rename Worksheet: ${actionModal.sheet.worksheet_name}`
                : actionModal.mode === 'DUPLICATE'
                ? `Duplicate Structure: ${actionModal.sheet.worksheet_name}`
                : `Delete Worksheet: ${actionModal.sheet.worksheet_name}`}
            </h3>
            <ModalErrorBanner message={modalError} />
            <form onSubmit={handleActionSubmit}>
              {(actionModal.mode === 'RENAME' || actionModal.mode === 'DUPLICATE') && (
                <div style={{ marginBottom: '0.9rem' }}>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>
                    New Worksheet Name * (Max 31 Excel chars)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={31}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.82rem' }}
                  />
                </div>
              )}

              {actionModal.mode === 'DUPLICATE' && (
                <div style={{ marginBottom: '1rem', fontSize: '0.78rem', color: '#bbb' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={copyResidents} onChange={(e) => setCopyResidents(e.target.checked)} />
                    <span>Include resident names & IDs (unchecked = blank canonical template)</span>
                  </label>
                </div>
              )}

              {previewInfo && (
                <div style={{ background: '#111', border: '1px solid #2b2b2b', borderRadius: '4px', padding: '0.75rem', fontSize: '0.76rem', color: '#bbb', marginBottom: '1rem' }}>
                  <div>
                    Active Students: <strong>{previewInfo.impacted_dependencies?.resident_count ?? 0}</strong> · Mapped Devices:{' '}
                    <strong>{previewInfo.impacted_dependencies?.mapped_device_count ?? 0}</strong> · Historical Records:{' '}
                    <strong>{previewInfo.impacted_dependencies?.historical_attendance_count ?? 0}</strong>
                  </div>
                  {(previewInfo.warnings || []).map((w, idx) => (
                    <div key={idx} style={{ color: '#fbbf24', marginTop: '0.3rem' }}>
                      • {w}
                    </div>
                  ))}
                </div>
              )}

              {(actionModal.mode === 'RENAME' || actionModal.mode === 'DELETE') && (
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', fontSize: '0.76rem', color: '#ccc', marginBottom: '1.1rem', cursor: 'pointer' }}>
                  <input type="checkbox" required checked={confirmMigration} onChange={(e) => setConfirmMigration(e.target.checked)} />
                  <span>
                    {actionModal.mode === 'RENAME'
                      ? 'Confirm creating a recovery snapshot and migrating device mappings & Excel tab name.'
                      : 'Confirm creating a recovery snapshot and removing empty worksheet & any device links.'}
                  </span>
                </label>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActionModal({ open: false, mode: '', sheet: null })}
                  style={{ padding: '0.55rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || (actionModal.mode === 'DELETE' && previewInfo && !previewInfo.eligible)}
                  style={{
                    padding: '0.55rem 1.2rem',
                    background: actionModal.mode === 'DELETE' ? '#e53e3e' : '#fff',
                    color: actionModal.mode === 'DELETE' ? '#fff' : '#000',
                    fontWeight: 800,
                    border: 'none',
                    borderRadius: '4px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? 'Applying...' : actionModal.mode === 'RENAME' ? 'Apply Rename' : actionModal.mode === 'DUPLICATE' ? 'Create Duplicate' : 'Confirm Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
