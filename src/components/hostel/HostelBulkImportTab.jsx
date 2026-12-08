import React, { useRef, useState } from 'react';
import { Check, CheckCircle2, Download, FileSpreadsheet, FileUp } from 'lucide-react';

export default function HostelBulkImportTab({
  hostelGroups,
  worksheets,
  departments,
  academicYears,
  onInspectFile,
  onPreviewMapped,
  onApplyImport,
  onDownloadOnboarding,
  onDownloadResult,
  onDownloadTemplate,
  onGoToStudents,
}) {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [inspectLoading, setInspectLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [applyLoading, setApplyLoading] = useState(false);

  const [analysis, setAnalysis] = useState(null);
  const [selectedSheets, setSelectedSheets] = useState([]);
  const [columnMapping, setColumnMapping] = useState({
    full_name: '',
    biometric_code: '',
    institutional_reg_no: '',
    hostel_group: '',
    department: '',
    worksheet_name: '',
    academic_year: '',
  });
  const [importMode, setImportMode] = useState('ADD_ONLY');
  const [defaultHostel, setDefaultHostel] = useState('');
  const [defaultDepartment, setDefaultDepartment] = useState('');
  const [defaultWorksheet, setDefaultWorksheet] = useState('');
  const [defaultAcademicYearId, setDefaultAcademicYearId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [createMissingSheets, setCreateMissingSheets] = useState(true);

  const [previewData, setPreviewData] = useState(null);
  const [confirmUpdates, setConfirmUpdates] = useState(false);
  const [applyResult, setApplyResult] = useState(null);

  const operationalWorksheets = worksheets.filter((w) => w.is_operational);

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    if (file.name.toLowerCase().endsWith('.xls')) {
      setErrorMsg(
        "Legacy '.xls' files require 'xlrd' which is not installed. Please save/convert the file to '.xlsx' or '.csv' and upload again."
      );
      e.target.value = '';
      return;
    }
    setInspectLoading(true);
    try {
      const data = await onInspectFile(file);
      setAnalysis(data);
      const firstSheet = data.sheets[0];
      setSelectedSheets(data.sheets.map((s) => s.sheet_name));
      setColumnMapping({
        full_name: firstSheet?.suggested_mapping?.full_name || '',
        biometric_code: firstSheet?.suggested_mapping?.biometric_code || '',
        institutional_reg_no: firstSheet?.suggested_mapping?.institutional_reg_no || '',
        hostel_group: firstSheet?.suggested_mapping?.hostel_group || '',
        department: firstSheet?.suggested_mapping?.department || '',
        worksheet_name: firstSheet?.suggested_mapping?.worksheet_name || '',
        academic_year: firstSheet?.suggested_mapping?.academic_year || '',
      });
      setStep(2);
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to inspect uploaded file.');
    } finally {
      setInspectLoading(false);
      e.target.value = '';
    }
  };

  const handleRunPreview = async () => {
    if (!analysis || previewLoading) return;
    setErrorMsg('');
    setPreviewLoading(true);
    setConfirmUpdates(false);
    try {
      const cleanedMap = {};
      Object.entries(columnMapping).forEach(([k, v]) => {
        if (v) cleanedMap[k] = v;
      });
      const resp = await onPreviewMapped({
        staging_id: analysis.staging_id,
        sheet_names: selectedSheets,
        column_mapping: cleanedMap,
        import_mode: importMode,
        default_hostel_group: defaultHostel || null,
        default_department: defaultDepartment.trim() || null,
        default_academic_year_id: defaultAcademicYearId || null,
        default_worksheet_name: defaultWorksheet.trim() || null,
        effective_from: effectiveFrom || null,
        create_missing_worksheets: createMissingSheets,
      });
      setPreviewData(resp);
      setStep(3);
    } catch (err) {
      setErrorMsg(err?.message || 'Validation preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!previewData || applyLoading) return;
    setErrorMsg('');
    setApplyLoading(true);
    try {
      const res = await onApplyImport(previewData.import_id, {
        expected_registry_fingerprint: previewData.base_registry_fingerprint,
        expected_file_sha256: previewData.file_sha256,
        confirm_apply: true,
        confirm_updates: confirmUpdates,
      });
      setApplyResult(res);
      setStep(4);
    } catch (err) {
      setErrorMsg(err?.message || 'Bulk import apply failed.');
    } finally {
      setApplyLoading(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setErrorMsg('');
    setAnalysis(null);
    setPreviewData(null);
    setApplyResult(null);
    setConfirmUpdates(false);
  };

  const primarySheetHeaders =
    analysis?.sheets?.find((s) => selectedSheets.includes(s.sheet_name))?.headers ||
    analysis?.sheets?.[0]?.headers ||
    [];

  const vsum = previewData?.validation_summary || {};

  return (
    <div style={{ maxWidth: '940px', margin: '0 auto' }}>
      {/* 4-Step Progress Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2rem', position: 'relative' }}>
        <div style={{ position: 'absolute', top: '15px', left: '10%', right: '10%', height: '2px', background: '#252525', zIndex: 0 }} />
        {[
          { num: 1, title: 'Upload File' },
          { num: 2, title: 'Map Columns' },
          { num: 3, title: 'Preview & Validate' },
          { num: 4, title: 'Completed' },
        ].map((st) => (
          <div key={st.num} style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: step >= st.num ? '#fff' : '#222',
                color: step >= st.num ? '#000' : '#666',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '0.8rem',
                marginBottom: '0.45rem',
              }}
            >
              {step > st.num ? <Check size={16} /> : st.num}
            </div>
            <span style={{ fontSize: '0.74rem', fontWeight: step === st.num ? 700 : 500, color: step >= st.num ? '#fff' : '#666' }}>
              {st.title}
            </span>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: '0.8rem 1rem',
            background: '#241212',
            border: '1px solid #5c2323',
            borderLeft: '3px solid #f87171',
            borderRadius: '4px',
            color: '#fca5a5',
            fontSize: '0.8rem',
            marginBottom: '1.25rem',
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* STEP 1: UPLOAD */}
      {step === 1 && (
        <div style={{ background: '#141414', padding: '2.25rem', borderRadius: '8px', border: '1px solid #222', textAlign: 'center' }}>
          <input type="file" ref={fileInputRef} onChange={handleFileSelected} accept=".xlsx,.xls,.csv" style={{ display: 'none' }} />
          <div
            onClick={() => !inspectLoading && fileInputRef.current?.click()}
            style={{
              border: '2px dashed #333',
              padding: '3rem 2rem',
              borderRadius: '6px',
              cursor: inspectLoading ? 'wait' : 'pointer',
              background: '#161616',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                background: '#222',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 1rem auto',
              }}
            >
              <FileUp size={24} color="#fff" />
            </div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 0.45rem 0', color: '#fff' }}>
              Select Hostel Student List (.xlsx or .csv)
            </h3>
            <p style={{ fontSize: '0.78rem', color: '#888', margin: 0, maxWidth: '470px', marginInline: 'auto', lineHeight: 1.5 }}>
              Supports ordinary hostel administration rosters (with or without biometric IDs) as well as canonical A:J sheets. Leading zeros in biometric codes are preserved automatically.
            </p>
            {inspectLoading && <div style={{ marginTop: '1rem', color: '#93c5fd', fontSize: '0.8rem' }}>Inspecting spreadsheet columns & sample rows...</div>}
          </div>

          <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={onDownloadTemplate}
              style={{
                padding: '0.52rem 1rem',
                background: '#1e1e1e',
                border: '1px solid #333',
                color: '#ccc',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '0.75rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <Download size={14} />
              <span>Download Canonical A:J Template (.xlsx)</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: MAP COLUMNS & DEFAULTS */}
      {step === 2 && analysis && (
        <div style={{ background: '#141414', padding: '1.75rem', borderRadius: '8px', border: '1px solid #222' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 0.35rem 0', color: '#fff' }}>
            Column Mapping & Batch Defaults
          </h3>
          <p style={{ fontSize: '0.78rem', color: '#888', margin: '0 0 1.25rem 0' }}>
            File: <strong style={{ color: '#fff' }}>{analysis.filename}</strong> ({analysis.format.toUpperCase()}) · SHA256:{' '}
            <code>{analysis.file_sha256.slice(0, 14)}</code>
          </p>

          {/* Source Sheets Selector */}
          {analysis.sheets.length > 1 && (
            <div style={{ marginBottom: '1.25rem', background: '#181818', padding: '0.9rem', borderRadius: '6px', border: '1px solid #282828' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#aaa', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                Source Worksheets Included ({selectedSheets.length}/{analysis.sheets.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
                {analysis.sheets.map((s) => {
                  const checked = selectedSheets.includes(s.sheet_name);
                  return (
                    <label
                      key={s.sheet_name}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.3rem 0.6rem',
                        background: checked ? '#252525' : '#121212',
                        border: `1px solid ${checked ? '#fff' : '#333'}`,
                        borderRadius: '4px',
                        fontSize: '0.74rem',
                        color: checked ? '#fff' : '#888',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedSheets([...selectedSheets, s.sheet_name]);
                          else setSelectedSheets(selectedSheets.filter((x) => x !== s.sheet_name));
                        }}
                      />
                      <span>
                        {s.sheet_name} ({s.row_count})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Column Dropdowns */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem', marginBottom: '1.25rem' }}>
            {[
              { key: 'full_name', label: 'Student Full Name *' },
              { key: 'biometric_code', label: 'Biometric / Emp Code (Optional)' },
              { key: 'institutional_reg_no', label: 'Registration / Roll No' },
              { key: 'hostel_group', label: 'Hostel Group Column' },
              { key: 'department', label: 'Department / Branch Column' },
              { key: 'worksheet_name', label: 'Target Worksheet Column' },
              { key: 'academic_year', label: 'Academic Year Column' },
            ].map((field) => (
              <div key={field.key}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#aaa', display: 'block', marginBottom: '0.3rem' }}>
                  {field.label}
                </label>
                <select
                  value={columnMapping[field.key] || ''}
                  onChange={(e) => setColumnMapping({ ...columnMapping, [field.key]: e.target.value })}
                  style={{ width: '100%', padding: '0.52rem', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.76rem' }}
                >
                  <option value="">-- Not Mapped --</option>
                  {primarySheetHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {/* Batch Defaults */}
          <div style={{ background: '#181818', padding: '1rem', borderRadius: '6px', border: '1px solid #282828', marginBottom: '1.25rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#ccc', textTransform: 'uppercase', marginBottom: '0.7rem' }}>
              Batch Fallback Defaults (Applied when row column is blank)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ fontSize: '0.7rem', color: '#888', display: 'block', marginBottom: '0.25rem' }}>Default Hostel</label>
                <select
                  value={defaultHostel}
                  onChange={(e) => setDefaultHostel(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', background: '#121212', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.76rem' }}
                >
                  <option value="">(Infer from file/sheet)</option>
                  {hostelGroups.map((hg) => (
                    <option key={hg.code} value={hg.code}>
                      {hg.code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', color: '#888', display: 'block', marginBottom: '0.25rem' }}>Default Department</label>
                <input
                  type="text"
                  list="import-dept-list"
                  placeholder="e.g. CSE, AI"
                  value={defaultDepartment}
                  onChange={(e) => setDefaultDepartment(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', background: '#121212', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.76rem' }}
                />
                <datalist id="import-dept-list">
                  {departments.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', color: '#888', display: 'block', marginBottom: '0.25rem' }}>Default Worksheet</label>
                <input
                  type="text"
                  list="import-ws-list"
                  placeholder="e.g. BH1-CSE"
                  value={defaultWorksheet}
                  onChange={(e) => setDefaultWorksheet(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', background: '#121212', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.76rem' }}
                />
                <datalist id="import-ws-list">
                  {operationalWorksheets.map((w) => (
                    <option key={w.id} value={w.worksheet_name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', color: '#888', display: 'block', marginBottom: '0.25rem' }}>Effective Date</label>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  style={{ width: '100%', padding: '0.46rem', background: '#121212', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.76rem' }}
                />
              </div>
            </div>
            <div style={{ marginTop: '0.75rem', display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.76rem', color: '#ccc' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={createMissingSheets} onChange={(e) => setCreateMissingSheets(e.target.checked)} />
                Auto-create missing worksheets in canonical A:J format
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input type="radio" checked={importMode === 'ADD_ONLY'} onChange={() => setImportMode('ADD_ONLY')} />
                ADD_ONLY (Reject existing collisions)
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input type="radio" checked={importMode === 'UPSERT'} onChange={() => setImportMode('UPSERT')} />
                UPSERT (Add new + confirm updates)
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input type="radio" checked={importMode === 'UPDATE_EXISTING'} onChange={() => setImportMode('UPDATE_EXISTING')} />
                UPDATE_EXISTING only
              </label>
            </div>
          </div>

          {/* Sample Rows Table */}
          {analysis.sheets[0]?.sample_rows?.length > 0 && (
            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#888', marginBottom: '0.4rem' }}>
                RAW SAMPLE PREVIEW (TEXT PRESERVED)
              </div>
              <div style={{ overflowX: 'auto', background: '#111', border: '1px solid #262626', borderRadius: '4px', maxHeight: '160px' }}>
                <table style={{ width: '100%', fontSize: '0.72rem', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #333', color: '#888' }}>
                      {analysis.sheets[0].headers.map((h) => (
                        <th key={h} style={{ padding: '0.4rem 0.6rem', whiteSpace: 'nowrap' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.sheets[0].sample_rows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #1e1e1e' }}>
                        {analysis.sheets[0].headers.map((h) => (
                          <td key={h} style={{ padding: '0.35rem 0.6rem', fontFamily: 'monospace', color: '#ccc', whiteSpace: 'nowrap' }}>
                            {r[h] || '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button
              type="button"
              onClick={resetWizard}
              style={{ padding: '0.55rem 1.1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
            >
              Back
            </button>
            <button
              type="button"
              disabled={previewLoading || !columnMapping.full_name || selectedSheets.length === 0}
              onClick={handleRunPreview}
              style={{
                padding: '0.55rem 1.4rem',
                background: '#fff',
                color: '#000',
                fontWeight: 800,
                border: 'none',
                borderRadius: '4px',
                cursor: previewLoading ? 'not-allowed' : 'pointer',
              }}
            >
              {previewLoading ? 'Validating...' : 'Preview Validation & Conflicts'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PREVIEW & VALIDATE */}
      {step === 3 && previewData && (
        <div style={{ background: '#141414', padding: '1.75rem', borderRadius: '8px', border: '1px solid #222' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 1rem 0', color: '#fff' }}>
            Validation Summary & Impact Preview ({previewData.status})
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
            {[
              { label: 'TOTAL ROWS', val: vsum.total_rows ?? 0, color: '#fff' },
              { label: 'VALID NEW', val: vsum.valid_new ?? 0, color: '#48bb78' },
              { label: 'VALID UPDATES', val: vsum.valid_updates ?? 0, color: '#ecc94b' },
              { label: 'CONFLICTS / DUPS', val: (vsum.existing_conflicts ?? 0) + (vsum.duplicates_in_file ?? 0), color: '#f87171' },
              { label: 'MISSING BIOMETRIC', val: vsum.missing_biometric ?? 0, color: '#fbbf24' },
              { label: 'INVALID / SKIPPED', val: (vsum.missing_info ?? 0) + (vsum.invalid_hostel_dept ?? 0), color: '#f87171' },
            ].map((chip) => (
              <div key={chip.label} style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '4px', padding: '0.75rem' }}>
                <div style={{ fontSize: '0.65rem', color: '#888', fontWeight: 700 }}>{chip.label}</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: chip.color, fontFamily: 'monospace' }}>{chip.val}</div>
              </div>
            ))}
          </div>

          {vsum.worksheets_to_create?.length > 0 && (
            <div style={{ padding: '0.75rem 1rem', background: '#19212c', border: '1px solid #2b3a4f', borderRadius: '4px', marginBottom: '1rem', fontSize: '0.78rem', color: '#bfdbfe' }}>
              <strong>New Canonical Worksheets To Create:</strong> {vsum.worksheets_to_create.join(', ')}
            </div>
          )}

          {vsum.has_missing_biometric_onboarding && (
            <div style={{ padding: '0.75rem 1rem', background: '#261e12', border: '1px solid #4d3b14', borderRadius: '4px', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.78rem', color: '#f5e1a4' }}>
                <strong>{vsum.missing_biometric} row(s) are missing Biometric Emp Codes.</strong> They will NOT be activated automatically into attendance tracking.
              </div>
              <button
                type="button"
                onClick={() => onDownloadOnboarding(previewData.import_id)}
                style={{
                  padding: '0.45rem 0.85rem',
                  background: '#111',
                  border: '1px solid #fbbf24',
                  color: '#fbbf24',
                  borderRadius: '4px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <Download size={13} />
                <span>Download Onboarding Workbook (.xlsx)</span>
              </button>
            </div>
          )}

          {/* Row Validation Table */}
          <div style={{ maxHeight: '260px', overflowY: 'auto', background: '#111', border: '1px solid #262626', borderRadius: '4px', marginBottom: '1.25rem' }}>
            <table style={{ width: '100%', fontSize: '0.73rem', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead style={{ position: 'sticky', top: 0, background: '#1a1a1a' }}>
                <tr style={{ color: '#888', borderBottom: '1px solid #333' }}>
                  <th style={{ padding: '0.45rem 0.65rem' }}>Row</th>
                  <th style={{ padding: '0.45rem 0.65rem' }}>Emp Code</th>
                  <th style={{ padding: '0.45rem 0.65rem' }}>Student Name</th>
                  <th style={{ padding: '0.45rem 0.65rem' }}>Target Sheet</th>
                  <th style={{ padding: '0.45rem 0.65rem' }}>Action</th>
                  <th style={{ padding: '0.45rem 0.65rem' }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {(previewData.preview_rows || []).map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #1d1d1d' }}>
                    <td style={{ padding: '0.4rem 0.65rem', color: '#888' }}>{r.row_number}</td>
                    <td style={{ padding: '0.4rem 0.65rem', fontFamily: 'monospace', fontWeight: 700, color: '#fff' }}>
                      {r.raw_biometric_code || '-'}
                    </td>
                    <td style={{ padding: '0.4rem 0.65rem', color: '#ddd' }}>{r.full_name || '-'}</td>
                    <td style={{ padding: '0.4rem 0.65rem', color: '#bbb' }}>{r.worksheet || '-'}</td>
                    <td
                      style={{
                        padding: '0.4rem 0.65rem',
                        fontWeight: 700,
                        color:
                          r.planned_action === 'CREATE'
                            ? '#48bb78'
                            : r.planned_action === 'UPDATE'
                            ? '#ecc94b'
                            : r.planned_action === 'MISSING_BIOMETRIC'
                            ? '#fbbf24'
                            : '#f87171',
                      }}
                    >
                      {r.planned_action}
                    </td>
                    <td style={{ padding: '0.4rem 0.65rem', color: '#888' }}>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {vsum.requires_update_confirmation && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: '#fbbf24', marginBottom: '1rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={confirmUpdates} onChange={(e) => setConfirmUpdates(e.target.checked)} />
              <span>Confirm overwriting/updating {vsum.valid_updates} existing student record(s) with pre-import snapshot backup.</span>
            </label>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={() => setStep(2)}
              style={{ padding: '0.55rem 1.1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
            >
              Back to Mapping
            </button>
            <button
              type="button"
              disabled={applyLoading || !vsum.eligible_for_apply || (vsum.requires_update_confirmation && !confirmUpdates)}
              onClick={handleCommit}
              style={{
                padding: '0.6rem 1.5rem',
                background: vsum.eligible_for_apply ? '#fff' : '#333',
                color: vsum.eligible_for_apply ? '#000' : '#777',
                fontWeight: 800,
                border: 'none',
                borderRadius: '4px',
                cursor: vsum.eligible_for_apply && !applyLoading ? 'pointer' : 'not-allowed',
              }}
            >
              {applyLoading
                ? 'Committing Snapshot + SQLite + Excel...'
                : `Commit Import (${vsum.valid_rows || 0} ${(vsum.valid_rows || 0) === 1 ? 'Record' : 'Records'})`}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: COMPLETED */}
      {step === 4 && applyResult && (
        <div style={{ background: '#141414', padding: '2.25rem', borderRadius: '8px', border: '1px solid #222', textAlign: 'center' }}>
          <div style={{ width: '54px', height: '54px', background: 'rgba(56, 161, 105, 0.2)', border: '1px solid #38a169', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem auto' }}>
            <CheckCircle2 size={30} color="#48bb78" />
          </div>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.45rem 0', color: '#fff' }}>
            Coordinated Bulk Import Committed
          </h3>
          <p style={{ color: '#888', fontSize: '0.8rem', margin: '0 0 1.5rem 0' }}>
            SQLite roster, biometric history, and managed active Excel workbook were updated atomically.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.85rem', maxWidth: '540px', margin: '0 auto 1.75rem auto' }}>
            <div style={{ background: '#1a1a1a', padding: '0.9rem', borderRadius: '4px', border: '1px solid #333' }}>
              <div style={{ fontSize: '0.68rem', color: '#888' }}>CREATED</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#48bb78' }}>{applyResult.created ?? 0}</div>
            </div>
            <div style={{ background: '#1a1a1a', padding: '0.9rem', borderRadius: '4px', border: '1px solid #333' }}>
              <div style={{ fontSize: '0.68rem', color: '#888' }}>UPDATED</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#ecc94b' }}>{applyResult.updated ?? 0}</div>
            </div>
            <div style={{ background: '#1a1a1a', padding: '0.9rem', borderRadius: '4px', border: '1px solid #333' }}>
              <div style={{ fontSize: '0.68rem', color: '#888' }}>SKIPPED</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#888' }}>{applyResult.skipped ?? 0}</div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => onDownloadResult(applyResult.import_id)}
              style={{
                padding: '0.58rem 1.15rem',
                background: '#1e1e1e',
                border: '1px solid #333',
                color: '#fff',
                fontWeight: 700,
                borderRadius: '4px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <Download size={14} />
              <span>Download Canonical Result (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={resetWizard}
              style={{ padding: '0.58rem 1.15rem', background: '#222', border: '1px solid #333', color: '#ccc', fontWeight: 700, borderRadius: '4px', cursor: 'pointer' }}
            >
              Import Another File
            </button>
            <button
              type="button"
              onClick={onGoToStudents}
              style={{ padding: '0.58rem 1.25rem', background: '#fff', color: '#000', fontWeight: 800, border: 'none', borderRadius: '4px', cursor: 'pointer' }}
            >
              View Students Table
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
