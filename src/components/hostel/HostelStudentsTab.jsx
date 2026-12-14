import React, { useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  Edit2,
  History,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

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

export default function HostelStudentsTab({
  students,
  total,
  page,
  limit,
  loading,
  worksheets,
  departments,
  academicYears,
  hostelGroups,
  filters,
  onChangeFilters,
  onChangePage,
  onCreateStudent,
  onUpdateStudent,
  onTransferStudent,
  onDeactivateStudent,
  onFetchHistory,
  onExportWorkbook,
}) {
  const [formModal, setFormModal] = useState({ open: false, mode: 'create', student: null });
  const [formData, setFormData] = useState({
    full_name: '',
    biometric_code: '',
    institutional_reg_no: '',
    department: '',
    hostel_group: 'BH1',
    worksheet_name: '',
    academic_year_id: '',
    admission_date: '',
    effective_from: '',
    reason: 'administrative_update',
  });
  const [transferModal, setTransferModal] = useState({ open: false, student: null });
  const [transferData, setTransferData] = useState({
    target_hostel_group: 'BH1',
    target_worksheet_name: '',
    target_department: '',
    new_biometric_code: '',
    effective_from: new Date().toISOString().slice(0, 10),
    reason: 'hostel_transfer',
  });
  const [deleteModal, setDeleteModal] = useState({ open: false, student: null });
  const [deleteData, setDeleteData] = useState({
    departure_date: new Date().toISOString().slice(0, 10),
    reason: 'resident_departure',
  });
  const [historyModal, setHistoryModal] = useState({ open: false, loading: false, data: null, error: '' });
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const totalPages = Math.max(1, Math.ceil((total || 0) / limit));
  const operationalWorksheets = worksheets.filter((w) => w.is_operational);

  const openCreateModal = () => {
    setModalError('');
    setFormData({
      full_name: '',
      biometric_code: '',
      institutional_reg_no: '',
      department: '',
      hostel_group: filters.hostel_group || 'BH1',
      worksheet_name: filters.worksheet_name || (operationalWorksheets[0]?.worksheet_name || ''),
      academic_year_id: '',
      admission_date: '',
      effective_from: new Date().toISOString().slice(0, 10),
      reason: 'initial_admission',
    });
    setFormModal({ open: true, mode: 'create', student: null });
  };

  const openEditModal = (st) => {
    setModalError('');
    setFormData({
      full_name: st.full_name || '',
      biometric_code: st.current_biometric_code || '',
      institutional_reg_no: st.institutional_reg_no || '',
      department: st.department || '',
      hostel_group: st.current_hostel_group || 'BH1',
      worksheet_name: st.current_worksheet_name || '',
      academic_year_id: st.academic_year_id || '',
      admission_date: st.admission_date || '',
      effective_from: new Date().toISOString().slice(0, 10),
      reason: 'administrative_update',
    });
    setFormModal({ open: true, mode: 'edit', student: st });
  };

  const openTransferModal = (st) => {
    setModalError('');
    setTransferData({
      target_hostel_group: st.current_hostel_group || 'BH1',
      target_worksheet_name: st.current_worksheet_name || '',
      target_department: st.department || '',
      new_biometric_code: '',
      effective_from: new Date().toISOString().slice(0, 10),
      reason: 'hostel_transfer',
    });
    setTransferModal({ open: true, student: st });
  };

  const openDeleteModal = (st) => {
    setModalError('');
    setDeleteData({
      departure_date: new Date().toISOString().slice(0, 10),
      reason: 'resident_departure',
    });
    setDeleteModal({ open: true, student: st });
  };

  const openHistoryModal = async (st) => {
    setHistoryModal({ open: true, loading: true, data: null, error: '' });
    try {
      const data = await onFetchHistory(st.id);
      setHistoryModal({ open: true, loading: false, data, error: '' });
    } catch (err) {
      setHistoryModal({ open: true, loading: false, data: null, error: err?.message || 'Failed to load history.' });
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setModalError('');
    try {
      const payload = {
        full_name: formData.full_name.trim(),
        biometric_code: formData.biometric_code.trim() || null,
        institutional_reg_no: formData.institutional_reg_no.trim() || null,
        department: formData.department.trim() || null,
        hostel_group: formData.hostel_group,
        worksheet_name: formData.worksheet_name.trim(),
        academic_year_id: formData.academic_year_id || null,
        admission_date: formData.admission_date || null,
        effective_from: formData.effective_from || null,
      };
      if (formModal.mode === 'create') {
        await onCreateStudent(payload);
      } else {
        await onUpdateStudent(formModal.student.id, {
          ...payload,
          expected_revision: formModal.student.revision,
          reason: formData.reason.trim() || 'administrative_update',
        });
      }
      setFormModal({ open: false, mode: 'create', student: null });
    } catch (err) {
      setModalError(err?.message || 'Operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !transferModal.student) return;
    setSubmitting(true);
    setModalError('');
    try {
      await onTransferStudent(transferModal.student.id, {
        expected_revision: transferModal.student.revision,
        target_hostel_group: transferData.target_hostel_group,
        target_worksheet_name: transferData.target_worksheet_name.trim(),
        target_department: transferData.target_department.trim() || null,
        new_biometric_code: transferData.new_biometric_code.trim() || null,
        effective_from: transferData.effective_from,
        reason: transferData.reason.trim() || 'hostel_transfer',
      });
      setTransferModal({ open: false, student: null });
    } catch (err) {
      setModalError(err?.message || 'Transfer failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSubmit = async (e) => {
    e.preventDefault();
    if (submitting || !deleteModal.student) return;
    setSubmitting(true);
    setModalError('');
    try {
      await onDeactivateStudent(deleteModal.student.id, {
        expected_revision: deleteModal.student.revision,
        departure_date: deleteData.departure_date,
        reason: deleteData.reason.trim() || 'resident_departure',
      });
      setDeleteModal({ open: false, student: null });
    } catch (err) {
      setModalError(err?.message || 'Deactivation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusPill = (statusStr) => {
    const val = statusStr || 'Pending Sync';
    const low = val.toLowerCase();
    const isPresent = low === 'present';
    const isAbsent = low === 'not present';
    return (
      <span
        style={{
          padding: '0.22rem 0.55rem',
          borderRadius: '4px',
          fontSize: '0.68rem',
          fontWeight: 700,
          background: isPresent
            ? 'rgba(56, 161, 105, 0.2)'
            : isAbsent
            ? 'rgba(229, 62, 62, 0.15)'
            : 'rgba(160, 174, 192, 0.12)',
          color: isPresent ? '#48bb78' : isAbsent ? '#f87171' : '#a0aec0',
          border: `1px solid ${
            isPresent
              ? 'rgba(56, 161, 105, 0.4)'
              : isAbsent
              ? 'rgba(229, 62, 62, 0.35)'
              : 'rgba(160, 174, 192, 0.28)'
          }`,
          whiteSpace: 'nowrap',
        }}
      >
        {val}
      </span>
    );
  };

  return (
    <div>
      {/* Filter & Action Toolbar */}
      <div
        style={{
          display: 'flex',
          gap: '0.65rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.15rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', gap: '0.55rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: '250px' }}>
            <Search
              size={14}
              color="#666"
              style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="text"
              placeholder="Search name, Emp Code, reg no..."
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
              style={{
                width: '100%',
                padding: '0.52rem 0.75rem 0.52rem 2.1rem',
                background: '#161616',
                border: '1px solid #333',
                borderRadius: '4px',
                color: '#fff',
                fontSize: '0.75rem',
              }}
            />
          </div>

          <select
            value={filters.hostel_group}
            onChange={(e) => onChangeFilters({ ...filters, hostel_group: e.target.value, worksheet_name: '' })}
            style={{
              padding: '0.52rem 0.75rem',
              background: '#161616',
              border: '1px solid #333',
              color: '#fff',
              borderRadius: '4px',
              fontSize: '0.75rem',
            }}
          >
            <option value="">All Hostels</option>
            {hostelGroups.map((hg) => (
              <option key={hg.code} value={hg.code}>
                {hg.code}
              </option>
            ))}
          </select>

          <select
            value={filters.department}
            onChange={(e) => onChangeFilters({ ...filters, department: e.target.value })}
            style={{
              padding: '0.52rem 0.75rem',
              background: '#161616',
              border: '1px solid #333',
              color: '#fff',
              borderRadius: '4px',
              fontSize: '0.75rem',
            }}
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={filters.worksheet_name}
            onChange={(e) => onChangeFilters({ ...filters, worksheet_name: e.target.value })}
            style={{
              padding: '0.52rem 0.75rem',
              background: '#161616',
              border: '1px solid #333',
              color: '#fff',
              borderRadius: '4px',
              fontSize: '0.75rem',
            }}
          >
            <option value="">All Worksheets</option>
            {operationalWorksheets
              .filter((w) => !filters.hostel_group || w.hostel_group_code === filters.hostel_group)
              .map((w) => (
                <option key={w.id} value={w.worksheet_name}>
                  {w.worksheet_name} ({w.active_resident_count})
                </option>
              ))}
          </select>

          <select
            value={filters.academic_year_id}
            onChange={(e) => onChangeFilters({ ...filters, academic_year_id: e.target.value })}
            disabled={academicYears.length === 0}
            style={{
              padding: '0.52rem 0.75rem',
              background: '#161616',
              border: '1px solid #333',
              color: academicYears.length === 0 ? '#666' : '#fff',
              borderRadius: '4px',
              fontSize: '0.75rem',
            }}
          >
            <option value="">{academicYears.length === 0 ? 'Academic Year: Unseeded' : 'All Academic Years'}</option>
            {academicYears.map((ay) => (
              <option key={ay.id} value={ay.id}>
                {ay.code}
              </option>
            ))}
          </select>

          <select
            value={filters.attendance_status}
            onChange={(e) => onChangeFilters({ ...filters, attendance_status: e.target.value })}
            style={{
              padding: '0.52rem 0.75rem',
              background: '#161616',
              border: '1px solid #333',
              color: '#fff',
              borderRadius: '4px',
              fontSize: '0.75rem',
            }}
          >
            <option value="">All Statuses</option>
            <option value="PRESENT">Present Today</option>
            <option value="NOT_PRESENT">Confirmed Not Present</option>
            <option value="PENDING">Pending Sync</option>
          </select>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.73rem', color: '#888', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(filters.include_inactive)}
              onChange={(e) => onChangeFilters({ ...filters, include_inactive: e.target.checked })}
            />
            Historical
          </label>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem' }}>
          <button
            type="button"
            onClick={onExportWorkbook}
            style={{
              padding: '0.52rem 0.9rem',
              background: '#1e1e1e',
              border: '1px solid #333',
              color: '#fff',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '0.75rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <Download size={14} />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            style={{
              padding: '0.52rem 1rem',
              background: '#fff',
              color: '#000',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '0.75rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <Plus size={14} />
            <span>ADD STUDENT</span>
          </button>
        </div>
      </div>

      {/* Students Table */}
      <div
        style={{
          background: '#141414',
          border: '1px solid #222',
          borderRadius: '6px',
          overflowX: 'auto',
          maxHeight: '580px',
          overflowY: 'auto',
        }}
      >
        <table style={{ width: '100%', fontSize: '0.74rem', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #333', color: '#888', textTransform: 'uppercase' }}>
              <th style={{ padding: '0.65rem 0.65rem' }}>SNO.</th>
              <th style={{ padding: '0.65rem 0.65rem' }}>EMP CODE</th>
              <th style={{ padding: '0.65rem 0.65rem' }}>STUDENT NAME</th>
              <th style={{ padding: '0.65rem 0.65rem' }}>CLASS SHEET</th>
              <th style={{ padding: '0.65rem 0.65rem' }}>LAST PUNCH</th>
              <th style={{ padding: '0.65rem 0.65rem' }}>DIRECTION</th>
              <th style={{ padding: '0.65rem 0.65rem' }}>STATUS</th>
              <th style={{ padding: '0.65rem 0.65rem', textAlign: 'right' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                  Loading active hostel roster...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                  No students match the selected filters.
                </td>
              </tr>
            ) : (
              students.map((st, idx) => (
                <tr key={st.id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                  <td style={{ padding: '0.6rem 0.65rem', color: '#888', fontFamily: 'monospace' }}>
                    {(page - 1) * limit + idx + 1}
                  </td>
                  <td style={{ padding: '0.6rem 0.65rem', fontWeight: 700, color: '#fff', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                    {st.current_biometric_code || <span style={{ color: '#fbbf24' }}>UNASSIGNED</span>}
                  </td>
                  <td style={{ padding: '0.6rem 0.65rem', fontWeight: 600, color: '#fff' }}>
                    {st.full_name}
                    {st.institutional_reg_no && (
                      <div style={{ fontSize: '0.67rem', color: '#777', fontFamily: 'monospace' }}>
                        {st.institutional_reg_no}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.6rem 0.65rem' }}>
                    <span
                      style={{
                        padding: '0.2rem 0.5rem',
                        background: '#222',
                        borderRadius: '3px',
                        fontSize: '0.71rem',
                        color: '#ccc',
                        whiteSpace: 'nowrap',
                        display: 'inline-block',
                      }}
                    >
                      {st.current_worksheet_name || '-'}
                    </span>
                  </td>
                  <td style={{ padding: '0.6rem 0.65rem', color: '#aaa', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                    {st.last_punch || '-'}
                  </td>
                  <td style={{ padding: '0.6rem 0.65rem', color: '#aaa' }}>{st.direction || '-'}</td>
                  <td style={{ padding: '0.6rem 0.65rem' }}>{renderStatusPill(st.attendance_status)}</td>
                  <td style={{ padding: '0.6rem 0.65rem', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        title="Edit Student"
                        onClick={() => openEditModal(st)}
                        style={{
                          padding: '0.35rem',
                          background: '#252525',
                          border: '1px solid #333',
                          color: '#ccc',
                          borderRadius: '3px',
                          cursor: 'pointer',
                        }}
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        title="Move / Transfer Student"
                        onClick={() => openTransferModal(st)}
                        style={{
                          padding: '0.35rem',
                          background: '#252525',
                          border: '1px solid #333',
                          color: '#ccc',
                          borderRadius: '3px',
                          cursor: 'pointer',
                        }}
                      >
                        <ArrowRightLeft size={13} />
                      </button>
                      <button
                        type="button"
                        title="Identity & Assignment History"
                        onClick={() => openHistoryModal(st)}
                        style={{
                          padding: '0.35rem',
                          background: '#252525',
                          border: '1px solid #333',
                          color: '#ccc',
                          borderRadius: '3px',
                          cursor: 'pointer',
                        }}
                      >
                        <History size={13} />
                      </button>
                      <button
                        type="button"
                        title="Deactivate / Remove Student"
                        onClick={() => openDeleteModal(st)}
                        style={{
                          padding: '0.35rem',
                          background: '#2b1414',
                          border: '1px solid #4a2222',
                          color: '#f87171',
                          borderRadius: '3px',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', fontSize: '0.75rem', color: '#888' }}>
        <span>
          Showing {students.length} of {total} active residents
        </span>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onChangePage(page - 1)}
            style={{
              padding: '0.4rem 0.85rem',
              background: '#1a1a1a',
              border: '1px solid #333',
              color: page <= 1 ? '#555' : '#fff',
              borderRadius: '4px',
              cursor: page <= 1 ? 'not-allowed' : 'pointer',
            }}
          >
            Previous
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onChangePage(page + 1)}
            style={{
              padding: '0.4rem 0.85rem',
              background: '#1a1a1a',
              border: '1px solid #333',
              color: page >= totalPages ? '#555' : '#fff',
              borderRadius: '4px',
              cursor: page >= totalPages ? 'not-allowed' : 'pointer',
            }}
          >
            Next
          </button>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {formModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: '#161616', border: '1px solid #333', borderRadius: '8px', width: '100%', maxWidth: '520px', padding: '1.75rem', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>
              {formModal.mode === 'create' ? 'Add Student to Active Workbook & Roster' : `Edit Student: ${formModal.student.full_name}`}
            </h3>
            <ModalErrorBanner message={modalError} />
            <form onSubmit={handleFormSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '0.85rem' }}>
                <div>
                  <label htmlFor="st-full-name" style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Full Name *</label>
                  <input
                    id="st-full-name"
                    type="text"
                    required
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
                <div>
                  <label htmlFor="st-bio-code" style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Biometric Emp Code</label>
                  <input
                    id="st-bio-code"
                    type="text"
                    placeholder="Leading zeros preserved"
                    value={formData.biometric_code}
                    onChange={(e) => setFormData({ ...formData, biometric_code: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem', fontFamily: 'monospace' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Hostel Group *</label>
                  <select
                    value={formData.hostel_group}
                    onChange={(e) => setFormData({ ...formData, hostel_group: e.target.value })}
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
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Class / Worksheet *</label>
                  <input
                    type="text"
                    required
                    list="hostel-ws-options"
                    value={formData.worksheet_name}
                    onChange={(e) => setFormData({ ...formData, worksheet_name: e.target.value })}
                    placeholder="e.g. BH1-CSE"
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                  <datalist id="hostel-ws-options">
                    {operationalWorksheets.map((w) => (
                      <option key={w.id} value={w.worksheet_name} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Reg / Roll No</label>
                  <input
                    type="text"
                    value={formData.institutional_reg_no}
                    onChange={(e) => setFormData({ ...formData, institutional_reg_no: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Department</label>
                  <input
                    type="text"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    placeholder="Auto from sheet if blank"
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Admission Date</label>
                  <input
                    type="date"
                    value={formData.admission_date}
                    onChange={(e) => setFormData({ ...formData, admission_date: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Effective From</label>
                  <input
                    type="date"
                    value={formData.effective_from}
                    onChange={(e) => setFormData({ ...formData, effective_from: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
              </div>

              {formModal.mode === 'edit' && (
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Change Reason</label>
                  <input
                    type="text"
                    value={formData.reason}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setFormModal({ open: false, mode: 'create', student: null })}
                  style={{ padding: '0.55rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '0.55rem 1.25rem',
                    background: '#fff',
                    color: '#000',
                    fontWeight: 800,
                    border: 'none',
                    borderRadius: '4px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? 'Saving...' : formModal.mode === 'create' ? 'Add Student' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move / Transfer Modal */}
      {transferModal.open && transferModal.student && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: '#161616', border: '1px solid #333', borderRadius: '8px', width: '100%', maxWidth: '460px', padding: '1.75rem' }}>
            <h3 style={{ margin: '0 0 0.4rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>
              Transfer Resident
            </h3>
            <div style={{ fontSize: '0.78rem', color: '#888', marginBottom: '1rem' }}>
              {transferModal.student.full_name} · Current: {transferModal.student.current_worksheet_name}
            </div>
            <ModalErrorBanner message={modalError} />
            <form onSubmit={handleTransferSubmit}>
              <div style={{ marginBottom: '0.8rem' }}>
                <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Target Hostel Group *</label>
                <select
                  value={transferData.target_hostel_group}
                  onChange={(e) => setTransferData({ ...transferData, target_hostel_group: e.target.value })}
                  style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                >
                  {hostelGroups.map((hg) => (
                    <option key={hg.code} value={hg.code}>
                      {hg.code}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ marginBottom: '0.8rem' }}>
                <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Target Class Worksheet *</label>
                <input
                  type="text"
                  required
                  list="hostel-ws-options-xfer"
                  value={transferData.target_worksheet_name}
                  onChange={(e) => setTransferData({ ...transferData, target_worksheet_name: e.target.value })}
                  style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                />
                <datalist id="hostel-ws-options-xfer">
                  {operationalWorksheets.map((w) => (
                    <option key={w.id} value={w.worksheet_name} />
                  ))}
                </datalist>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '0.8rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>New Biometric ID (Optional)</label>
                  <input
                    type="text"
                    placeholder="Keep current if blank"
                    value={transferData.new_biometric_code}
                    onChange={(e) => setTransferData({ ...transferData, new_biometric_code: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem', fontFamily: 'monospace' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Effective Date *</label>
                  <input
                    type="date"
                    required
                    value={transferData.effective_from}
                    onChange={(e) => setTransferData({ ...transferData, effective_from: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                  />
                </div>
              </div>
              <div style={{ marginBottom: '1.1rem' }}>
                <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Transfer Reason *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={transferData.reason}
                  onChange={(e) => setTransferData({ ...transferData, reason: e.target.value })}
                  style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setTransferModal({ open: false, student: null })}
                  style={{ padding: '0.55rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '0.55rem 1.25rem', background: '#fff', color: '#000', fontWeight: 800, border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  {submitting ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate / Delete Confirmation Modal */}
      {deleteModal.open && deleteModal.student && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: '#161616', border: '1px solid #4a2222', borderRadius: '8px', width: '100%', maxWidth: '450px', padding: '1.75rem' }}>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#f87171' }}>
              Deactivate / Remove Student
            </h3>
            <p style={{ fontSize: '0.8rem', color: '#ccc', margin: '0 0 1rem 0', lineHeight: 1.5 }}>
              Removes <strong>{deleteModal.student.full_name}</strong> ({deleteModal.student.current_biometric_code || 'No ID'}) from{' '}
              <strong>{deleteModal.student.current_worksheet_name}</strong> while preserving historical attendance records.
            </p>
            <ModalErrorBanner message={modalError} />
            <form onSubmit={handleDeleteSubmit}>
              <div style={{ marginBottom: '0.8rem' }}>
                <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Departure Date *</label>
                <input
                  type="date"
                  required
                  value={deleteData.departure_date}
                  onChange={(e) => setDeleteData({ ...deleteData, departure_date: e.target.value })}
                  style={{ width: '100%', padding: '0.55rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                />
              </div>
              <div style={{ marginBottom: '1.1rem' }}>
                <label style={{ fontSize: '0.72rem', color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>Reason *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={deleteData.reason}
                  onChange={(e) => setDeleteData({ ...deleteData, reason: e.target.value })}
                  style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.8rem' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setDeleteModal({ open: false, student: null })}
                  style={{ padding: '0.55rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '0.55rem 1.25rem', background: '#e53e3e', color: '#fff', fontWeight: 800, border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  {submitting ? 'Removing...' : 'Confirm Deactivate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Biometric & Assignment History Modal */}
      {historyModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div style={{ background: '#161616', border: '1px solid #333', borderRadius: '8px', width: '100%', maxWidth: '660px', maxHeight: '85vh', overflowY: 'auto', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#fff' }}>
                Identity & Assignment History
              </h3>
              <button
                type="button"
                aria-label="Close history modal"
                onClick={() => setHistoryModal({ open: false, loading: false, data: null, error: '' })}
                style={{ background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', padding: '0.35rem', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>
            {historyModal.loading && <div style={{ color: '#888', padding: '1.5rem 0' }}>Loading resident timeline...</div>}
            <ModalErrorBanner message={historyModal.error} />
            {historyModal.data && (
              <div style={{ fontSize: '0.78rem' }}>
                <div style={{ marginBottom: '1rem', color: '#ccc' }}>
                  <strong>{historyModal.data.resident?.full_name}</strong> · Rev {historyModal.data.resident?.revision} · Current:{' '}
                  {historyModal.data.resident?.current_worksheet_name} ({historyModal.data.resident?.current_biometric_code || 'Unassigned'})
                </div>
                <div style={{ fontWeight: 700, color: '#888', fontSize: '0.7rem', marginBottom: '0.4rem' }}>ASSIGNMENT WINDOWS</div>
                <div style={{ background: '#111', border: '1px solid #262626', borderRadius: '4px', padding: '0.6rem', marginBottom: '1rem' }}>
                  {(historyModal.data.assignments || []).map((a) => (
                    <div key={a.id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #1d1d1d', display: 'flex', justifyContent: 'space-between' }}>
                      <span>
                        <strong>{a.worksheet_name}</strong> ({a.hostel_group}) · {a.change_reason}
                      </span>
                      <span style={{ color: '#888', fontFamily: 'monospace' }}>
                        {a.effective_from} → {a.effective_to || 'ACTIVE'}
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ fontWeight: 700, color: '#888', fontSize: '0.7rem', marginBottom: '0.4rem' }}>BIOMETRIC IDENTIFIER HISTORY</div>
                <div style={{ background: '#111', border: '1px solid #262626', borderRadius: '4px', padding: '0.6rem' }}>
                  {(historyModal.data.biometric_history || []).length === 0 ? (
                    <div style={{ color: '#666' }}>No biometric history entries.</div>
                  ) : (
                    (historyModal.data.biometric_history || []).map((b) => (
                      <div key={b.id} style={{ padding: '0.35rem 0', borderBottom: '1px solid #1d1d1d', display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontFamily: 'monospace', color: '#fff' }}>
                          {b.raw_biometric_code} <span style={{ color: '#777' }}>({b.assignment_reason})</span>
                        </span>
                        <span style={{ color: '#888', fontFamily: 'monospace' }}>
                          {b.effective_from} → {b.effective_to || 'ACTIVE'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
