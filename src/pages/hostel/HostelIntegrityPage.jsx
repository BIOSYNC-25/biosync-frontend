import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Wrench } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import {
  HostelAlert,
  HostelBadge,
  HostelConfirmActionModal,
  HostelLoading,
  HostelMetricCard,
  HostelPageHeader,
  HostelSafetyBanner,
} from '../../components/HostelShared';

export default function HostelIntegrityPage() {
  const { hostelApi, admin, recentAuthSecondsRemaining, login } = useHostelAuth();
  const [selector, setSelector] = useState('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [integrity, setIntegrity] = useState(null);
  const [mappingVal, setMappingVal] = useState(null);
  const [repairPreview, setRepairPreview] = useState(null);
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadIntegrity = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [intData, mapData] = await Promise.all([
        hostelApi.get(`/api/workbooks/integrity?workbook=${encodeURIComponent(selector)}`),
        hostelApi.get(`/api/workbooks/mapping-validation?workbook=${encodeURIComponent(selector)}`),
      ]);
      setIntegrity(intData);
      setMappingVal(mapData);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi, selector]);

  useEffect(() => {
    loadIntegrity();
  }, [loadIntegrity]);

  const handlePreviewRepair = async () => {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await hostelApi.post('/api/data/repairs/preview', {
        workbook_selector: selector === 'historical' ? 'PAST' : 'ACTIVE',
      });
      setRepairPreview(res);
      setNotice(`Generated non-destructive repair plan preview (${res.repair_id || 'staged'}).`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRepair = async () => {
    if (!repairPreview?.repair_id) return;
    setBusy(true);
    setError(null);
    try {
      await hostelApi.post(`/api/data/repairs/${encodeURIComponent(repairPreview.repair_id)}/apply`, {
        expected_workbook_sha256: repairPreview.source_sha256 || repairPreview.workbook_sha256 || 'MISSING',
        operator_decisions: {},
      });
      setNotice('Repair plan applied cleanly.');
      setConfirmApplyOpen(false);
      loadIntegrity();
    } catch (err) {
      setError(err);
      setConfirmApplyOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const severityTone = (sev) => (sev === 'CRITICAL' || sev === 'ERROR' ? 'error' : sev === 'WARNING' ? 'warning' : 'success');

  return (
    <div>
      <HostelPageHeader
        title="Workbook & Data Integrity"
        subtitle="Inspect read-only Excel workbook structure, device-to-worksheet mappings, anomaly findings, and non-destructive repair previews."
        actions={
          <>
            <select
              aria-label="Select workbook"
              className="input-tech"
              style={{ width: 'auto' }}
              value={selector}
              onChange={(e) => setSelector(e.target.value)}
            >
              <option value="active">Active Master</option>
              <option value="historical">Historical Past Master</option>
              <option value="active_template">Active Template Copy</option>
              <option value="historical_template">Historical Template Copy</option>
            </select>
            <button type="button" className="btn-solid" onClick={handlePreviewRepair} disabled={busy}>
              <Wrench size={15} />
              <span>Preview Repair Plan</span>
            </button>
            <button type="button" className="btn-solid" onClick={loadIntegrity} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'hostel-spin' : ''} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />
      <HostelSafetyBanner
        flags={['DATA_MUTATION_AUTHORIZED=false', 'LIVE_PROCESSING_ENABLED=false']}
        title="Original Master Workbooks Protected (Read-Only Inspection)"
      />

      {loading && !integrity ? (
        <HostelLoading />
      ) : integrity ? (
        <>
          <div className="hostel-metrics-grid">
            <HostelMetricCard
              label="Validation Severity"
              value={integrity.severity}
              sublabel={integrity.structurally_eligible_for_sdk ? 'Structurally Eligible' : 'Structurally Blocked'}
              tone={severityTone(integrity.severity)}
            />
            <HostelMetricCard
              label="Worksheets Inspected"
              value={integrity.worksheet_count}
              sublabel={`Embedded images: ${integrity.total_embedded_images} • Media files: ${integrity.zip_media_file_count}`}
            />
            <HostelMetricCard
              label="Duplicate / Ambiguous IDs"
              value={`${integrity.duplicate_identifier_count} / ${integrity.ambiguous_mapping_count}`}
              sublabel={`Cross-group shared IDs: ${integrity.cross_group_shared_id_count}`}
              tone={integrity.duplicate_identifier_count > 0 ? 'warning' : 'success'}
            />
            <HostelMetricCard
              label="Mapped Sheet Gaps"
              value={(mappingVal?.missing_mapped_worksheets || []).length}
              sublabel={`Unexpected workbook sheets: ${(mappingVal?.unexpected_worksheets || []).length}`}
            />
          </div>

          {repairPreview && (
            <div className="ud-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ margin: 0, fontSize: '0.9rem', textTransform: 'uppercase' }}>Non-Destructive Repair Preview</h3>
                <button type="button" className="btn-solid" style={{ background: '#fff', color: '#000' }} onClick={() => setConfirmApplyOpen(true)}>
                  Apply Staged Repair (Requires Gate + Recent Auth)
                </button>
              </div>
              <pre style={{ margin: 0, maxHeight: '220px', overflow: 'auto', fontSize: '0.76rem', color: '#d1d5db' }}>
                {JSON.stringify(repairPreview, null, 2)}
              </pre>
            </div>
          )}

          <div className="ud-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
            <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Validation Findings ({integrity.findings?.length || 0})
            </h3>
            <div className="table-responsive-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Code</th>
                    <th>Worksheet</th>
                    <th>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {(integrity.findings || []).map((f, idx) => (
                    <tr key={`${f.code}-${idx}`}>
                      <td><HostelBadge tone={severityTone(f.severity)}>{f.severity}</HostelBadge></td>
                      <td><code>{f.code}</code></td>
                      <td>{f.worksheet || 'WORKBOOK'}</td>
                      <td>{f.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="ud-card" style={{ padding: '1.25rem' }}>
            <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Per-Worksheet Structural Audit ({integrity.sheets?.length || 0})
            </h3>
            <div className="table-responsive-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Worksheet</th>
                    <th>Residents</th>
                    <th>Duplicates</th>
                    <th>Headers</th>
                    <th>Images</th>
                    <th>Footers</th>
                    <th>Severity</th>
                  </tr>
                </thead>
                <tbody>
                  {(integrity.sheets || []).map((sh) => (
                    <tr key={sh.worksheet_name}>
                      <td><strong>{sh.worksheet_name}</strong></td>
                      <td>{sh.resident_count ?? '—'}</td>
                      <td>{sh.duplicate_id_count}</td>
                      <td><HostelBadge tone={sh.header_valid ? 'success' : 'error'}>{sh.header_valid ? 'VALID' : 'SHIFTED'}</HostelBadge></td>
                      <td>{sh.embedded_image_count}</td>
                      <td>{sh.footer_block_count}</td>
                      <td><HostelBadge tone={severityTone(sh.severity)}>{sh.severity}</HostelBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      <HostelConfirmActionModal
        open={confirmApplyOpen}
        title="Confirm Repair Application"
        description="Applying a staged workbook repair writes only inside staging and requires DATA_MUTATION_AUTHORIZED=true and recent administrator authentication."
        confirmLabel="Apply Repair"
        requireText="APPLY REPAIR"
        requireRecentAuth
        recentAuthSecondsLeft={recentAuthSecondsRemaining()}
        adminUsername={admin?.username || ''}
        onReauth={login}
        busy={busy}
        onCancel={() => setConfirmApplyOpen(false)}
        onConfirm={handleApplyRepair}
      />
    </div>
  );
}
