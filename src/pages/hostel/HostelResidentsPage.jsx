import React, { useCallback, useEffect, useState } from 'react';
import { History, Plus, RefreshCw, Edit3, UserMinus, ArrowRightLeft } from 'lucide-react';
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

export default function HostelResidentsPage() {
  const { hostelApi } = useHostelAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  const [residents, setResidents] = useState([]);
  const [total, setTotal] = useState(0);
  const [hostels, setHostels] = useState([]);
  const [worksheets, setWorksheets] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);

  const [filters, setFilters] = useState({ search: '', hostel_group: '', worksheet_name: '', is_active: '' });
  const [offset, setOffset] = useState(0);
  const limit = 25;

  const [formModal, setFormModal] = useState(null);
  const [transferModal, setTransferModal] = useState(null);
  const [deactivateModal, setDeactivateModal] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (filters.search.trim()) q.set('search', filters.search.trim());
      if (filters.hostel_group) q.set('hostel_group', filters.hostel_group);
      if (filters.worksheet_name) q.set('worksheet_name', filters.worksheet_name);
      if (filters.is_active !== '') q.set('is_active', filters.is_active);

      const [resData, hData, wData, ayData] = await Promise.all([
        hostelApi.get(`/api/data/residents?${q.toString()}`),
        hostelApi.get('/api/data/hostels'),
        hostelApi.get('/api/data/worksheets'),
        hostelApi.get('/api/data/academic-years'),
      ]);
      setResidents(resData.items || []);
      setTotal(resData.total || 0);
      setHostels(hData.items || []);
      setWorksheets(wData.items || []);
      setAcademicYears(ayData.items || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, filters, offset]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const openHistory = async (residentId) => {
    setError(null);
    try {
      const res = await hostelApi.get(`/api/data/residents/${encodeURIComponent(residentId)}/history`);
      setHistoryModal(res);
    } catch (err) {
      setError(err);
    }
  };

  const handleSaveResident = async (e) => {
    e.preventDefault();
    if (!formModal) return;
    setBusy(true);
    setError(null);
    try {
      if (formModal.mode === 'create') {
        await hostelApi.post('/api/data/residents', {
          full_name: formModal.full_name,
          institutional_reg_no: formModal.institutional_reg_no || null,
          department: formModal.department || null,
          biometric_code: formModal.biometric_code || null,
          hostel_group: formModal.hostel_group,
          worksheet_name: formModal.worksheet_name,
          academic_year_id: formModal.academic_year_id || null,
          admission_date: formModal.admission_date || null,
          effective_from: formModal.effective_from || null,
        });
        setNotice('Resident created.');
      } else {
        await hostelApi.put(`/api/data/residents/${encodeURIComponent(formModal.id)}`, {
          expected_revision: formModal.revision,
          full_name: formModal.full_name,
          institutional_reg_no: formModal.institutional_reg_no || null,
          department: formModal.department || null,
          biometric_code: formModal.biometric_code || null,
          hostel_group: formModal.hostel_group,
          worksheet_name: formModal.worksheet_name,
          academic_year_id: formModal.academic_year_id || null,
          admission_date: formModal.admission_date || null,
          reason: formModal.reason || 'Admin update',
        });
        setNotice('Resident updated.');
      }
      setFormModal(null);
      loadDirectory();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!transferModal) return;
    setBusy(true);
    setError(null);
    try {
      await hostelApi.post(`/api/data/residents/${encodeURIComponent(transferModal.id)}/transfer`, {
        expected_revision: transferModal.revision,
        target_hostel_group: transferModal.target_hostel_group,
        target_worksheet_name: transferModal.target_worksheet_name,
        target_department: transferModal.target_department || null,
        new_biometric_code: transferModal.new_biometric_code || null,
        effective_from: transferModal.effective_from,
        reason: transferModal.reason || 'Hostel transfer',
      });
      setNotice('Resident transferred.');
      setTransferModal(null);
      loadDirectory();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async (e) => {
    e.preventDefault();
    if (!deactivateModal) return;
    setBusy(true);
    setError(null);
    try {
      await hostelApi.post(`/api/data/residents/${encodeURIComponent(deactivateModal.id)}/deactivate`, {
        expected_revision: deactivateModal.revision,
        departure_date: deactivateModal.departure_date,
        reason: deactivateModal.reason || 'Administrative deactivation',
      });
      setNotice('Resident deactivated.');
      setDeactivateModal(null);
      loadDirectory();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const pageNum = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <HostelPageHeader
        title="Resident Directory & Assignment History"
        subtitle="Paginated SQLite resident directory with optimistic revisions, assignment lineage, and biometric ID history."
        actions={
          <>
            <button
              type="button"
              className="btn-solid"
              style={{ background: '#fff', color: '#000' }}
              onClick={() =>
                setFormModal({
                  mode: 'create',
                  full_name: '',
                  institutional_reg_no: '',
                  department: '',
                  biometric_code: '',
                  hostel_group: hostels[0]?.code || 'BH1',
                  worksheet_name: worksheets[0]?.worksheet_name || 'BH1-CSE',
                  academic_year_id: academicYears[0]?.id || '',
                  admission_date: '2026-08-01',
                })
              }
            >
              <Plus size={15} />
              <span>Add Resident</span>
            </button>
            <button type="button" className="btn-solid" onClick={loadDirectory} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      <HostelSafetyBanner flags={['DATA_MUTATION_AUTHORIZED=false']} title="Resident Writes Restricted By Backend Policy" />

      <div className="ud-card" style={{ padding: '1rem 1.25rem', marginBottom: '1rem' }}>
        <div className="responsive-form-grid">
          <div>
            <label className="input-label" htmlFor="res-search">Search Name / Code / Reg No</label>
            <input
              id="res-search"
              className="input-tech"
              placeholder="Search..."
              value={filters.search}
              onChange={(e) => { setOffset(0); setFilters({ ...filters, search: e.target.value }); }}
            />
          </div>
          <div>
            <label className="input-label" htmlFor="res-hostel">Hostel Group</label>
            <select
              id="res-hostel"
              className="input-tech"
              value={filters.hostel_group}
              onChange={(e) => { setOffset(0); setFilters({ ...filters, hostel_group: e.target.value }); }}
            >
              <option value="">All Hostels</option>
              {hostels.map((h) => (
                <option key={h.id} value={h.code}>{h.code} — {h.display_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="input-label" htmlFor="res-ws">Worksheet / Dept</label>
            <select
              id="res-ws"
              className="input-tech"
              value={filters.worksheet_name}
              onChange={(e) => { setOffset(0); setFilters({ ...filters, worksheet_name: e.target.value }); }}
            >
              <option value="">All Worksheets</option>
              {worksheets.map((w) => (
                <option key={w.id || w.worksheet_name} value={w.worksheet_name}>{w.worksheet_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="input-label" htmlFor="res-active">Status</label>
            <select
              id="res-active"
              className="input-tech"
              value={filters.is_active}
              onChange={(e) => { setOffset(0); setFilters({ ...filters, is_active: e.target.value }); }}
            >
              <option value="">All</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      <div className="ud-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontSize: '0.82rem', color: '#bdbdbd' }}>
            Showing {residents.length} of <strong>{total.toLocaleString()}</strong> residents • Page {pageNum} / {totalPages}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn-solid" style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>
              Previous
            </button>
            <button type="button" className="btn-solid" style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }} disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>
              Next
            </button>
          </div>
        </div>

        {loading ? (
          <HostelLoading />
        ) : residents.length === 0 ? (
          <HostelEmpty title="No matching residents found" />
        ) : (
          <div className="table-responsive-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Biometric Code</th>
                  <th>Name</th>
                  <th>Hostel</th>
                  <th>Worksheet / Dept</th>
                  <th>Status</th>
                  <th>Rev</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {residents.map((r) => (
                  <tr key={r.id}>
                    <td><code>{r.current_biometric_code || '—'}</code></td>
                    <td><strong>{r.full_name}</strong></td>
                    <td>{r.current_hostel_group || '—'}</td>
                    <td>{r.current_worksheet_name || '—'} {r.department ? `(${r.department})` : ''}</td>
                    <td>
                      <HostelBadge tone={r.is_active ? 'success' : 'neutral'}>
                        {r.is_active ? 'Active' : 'Inactive'}
                      </HostelBadge>
                    </td>
                    <td>v{r.revision}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button type="button" className="btn-solid" aria-label={`History ${r.full_name}`} style={{ padding: '0.28rem 0.5rem', fontSize: '0.72rem' }} onClick={() => openHistory(r.id)}>
                          <History size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-solid"
                          aria-label={`Edit ${r.full_name}`}
                          style={{ padding: '0.28rem 0.5rem', fontSize: '0.72rem' }}
                          onClick={() =>
                            setFormModal({
                              mode: 'edit',
                              id: r.id,
                              revision: r.revision,
                              full_name: r.full_name,
                              institutional_reg_no: r.institutional_reg_no || '',
                              department: r.department || '',
                              biometric_code: r.current_biometric_code || '',
                              hostel_group: r.current_hostel_group || '',
                              worksheet_name: r.current_worksheet_name || '',
                              academic_year_id: r.academic_year_id || '',
                              admission_date: r.admission_date || '',
                              reason: '',
                            })
                          }
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-solid"
                          aria-label={`Transfer ${r.full_name}`}
                          style={{ padding: '0.28rem 0.5rem', fontSize: '0.72rem' }}
                          onClick={() =>
                            setTransferModal({
                              id: r.id,
                              revision: r.revision,
                              full_name: r.full_name,
                              target_hostel_group: r.current_hostel_group || 'BH1',
                              target_worksheet_name: r.current_worksheet_name || 'BH1-CSE',
                              target_department: r.department || '',
                              new_biometric_code: r.current_biometric_code || '',
                              effective_from: new Date().toISOString().slice(0, 10),
                              reason: '',
                            })
                          }
                        >
                          <ArrowRightLeft size={13} />
                        </button>
                        {r.is_active && (
                          <button
                            type="button"
                            className="btn-solid"
                            aria-label={`Deactivate ${r.full_name}`}
                            style={{ padding: '0.28rem 0.5rem', fontSize: '0.72rem', color: '#fca5a5' }}
                            onClick={() =>
                              setDeactivateModal({
                                id: r.id,
                                revision: r.revision,
                                full_name: r.full_name,
                                departure_date: new Date().toISOString().slice(0, 10),
                                reason: '',
                              })
                            }
                          >
                            <UserMinus size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HostelModal open={Boolean(historyModal)} title={`Resident History — ${historyModal?.resident?.full_name || ''}`} onClose={() => setHistoryModal(null)} maxWidth="680px">
        {historyModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.82rem' }}>
            <div>
              <strong>Assignment History ({historyModal.assignments?.length || 0})</strong>
              <pre style={{ margin: '0.35rem 0 0', padding: '0.65rem', background: '#121212', borderRadius: '4px', overflow: 'auto', maxHeight: '160px' }}>
                {JSON.stringify(historyModal.assignments || [], null, 2)}
              </pre>
            </div>
            <div>
              <strong>Biometric Identifier History ({historyModal.biometric_history?.length || 0})</strong>
              <pre style={{ margin: '0.35rem 0 0', padding: '0.65rem', background: '#121212', borderRadius: '4px', overflow: 'auto', maxHeight: '160px' }}>
                {JSON.stringify(historyModal.biometric_history || [], null, 2)}
              </pre>
            </div>
            <div>
              <strong>Revision History ({historyModal.revisions?.length || 0})</strong>
              <pre style={{ margin: '0.35rem 0 0', padding: '0.65rem', background: '#121212', borderRadius: '4px', overflow: 'auto', maxHeight: '160px' }}>
                {JSON.stringify(historyModal.revisions || [], null, 2)}
              </pre>
            </div>
          </div>
        )}
      </HostelModal>

      <HostelModal open={Boolean(formModal)} title={formModal?.mode === 'create' ? 'Create Resident' : `Edit ${formModal?.full_name || ''}`} onClose={() => setFormModal(null)}>
        {formModal && (
          <form onSubmit={handleSaveResident} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <label className="input-label">Full Name</label>
              <input className="input-tech" value={formModal.full_name} onChange={(e) => setFormModal({ ...formModal, full_name: e.target.value })} required />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label className="input-label">Biometric Code</label>
                <input className="input-tech" value={formModal.biometric_code} onChange={(e) => setFormModal({ ...formModal, biometric_code: e.target.value })} />
              </div>
              <div>
                <label className="input-label">Department</label>
                <input className="input-tech" value={formModal.department} onChange={(e) => setFormModal({ ...formModal, department: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label className="input-label">Hostel Group</label>
                <input className="input-tech" value={formModal.hostel_group} onChange={(e) => setFormModal({ ...formModal, hostel_group: e.target.value })} required />
              </div>
              <div>
                <label className="input-label">Worksheet Name</label>
                <input className="input-tech" value={formModal.worksheet_name} onChange={(e) => setFormModal({ ...formModal, worksheet_name: e.target.value })} required />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button type="button" className="btn-solid" onClick={() => setFormModal(null)}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy} style={{ background: '#fff', color: '#000' }}>
                {busy ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </form>
        )}
      </HostelModal>

      <HostelModal open={Boolean(transferModal)} title={`Transfer ${transferModal?.full_name || ''}`} onClose={() => setTransferModal(null)}>
        {transferModal && (
          <form onSubmit={handleTransfer} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <label className="input-label">Target Hostel Group</label>
              <input className="input-tech" value={transferModal.target_hostel_group} onChange={(e) => setTransferModal({ ...transferModal, target_hostel_group: e.target.value })} required />
            </div>
            <div>
              <label className="input-label">Target Worksheet</label>
              <input className="input-tech" value={transferModal.target_worksheet_name} onChange={(e) => setTransferModal({ ...transferModal, target_worksheet_name: e.target.value })} required />
            </div>
            <div>
              <label className="input-label">Effective Date</label>
              <input type="date" className="input-tech" value={transferModal.effective_from} onChange={(e) => setTransferModal({ ...transferModal, effective_from: e.target.value })} required />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button type="button" className="btn-solid" onClick={() => setTransferModal(null)}>Cancel</button>
              <button type="submit" className="btn-solid" disabled={busy} style={{ background: '#fff', color: '#000' }}>Confirm Transfer</button>
            </div>
          </form>
        )}
      </HostelModal>

      <HostelModal open={Boolean(deactivateModal)} title={`Deactivate ${deactivateModal?.full_name || ''}`} onClose={() => setDeactivateModal(null)} maxWidth="440px">
        {deactivateModal && (
          <form onSubmit={handleDeactivate} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <label className="input-label">Departure Date</label>
              <input type="date" className="input-tech" value={deactivateModal.departure_date} onChange={(e) => setDeactivateModal({ ...deactivateModal, departure_date: e.target.value })} required />
            </div>
            <div>
              <label className="input-label">Reason</label>
              <input className="input-tech" value={deactivateModal.reason} onChange={(e) => setDeactivateModal({ ...deactivateModal, reason: e.target.value })} required />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button type="button" className="btn-solid" onClick={() => setDeactivateModal(null)}>Cancel</button>
              <button type="submit" className="btn-solid" style={{ background: '#7f1d1d', color: '#fff' }} disabled={busy}>Deactivate</button>
            </div>
          </form>
        )}
      </HostelModal>
    </div>
  );
}
