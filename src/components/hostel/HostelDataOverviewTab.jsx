import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  HardDrive,
  History,
  Layers,
  ShieldCheck,
  Users,
} from 'lucide-react';

function StatCard({ title, value, sub, accent = '#fff' }) {
  return (
    <div
      style={{
        background: '#141414',
        padding: '1.25rem',
        borderRadius: '6px',
        border: '1px solid #222',
      }}
    >
      <div
        style={{
          fontSize: '0.7rem',
          color: '#888',
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          marginBottom: '0.5rem',
        }}
      >
        {title}
      </div>
      <div style={{ fontSize: '1.7rem', fontWeight: 900, color: accent, fontFamily: 'monospace' }}>
        {value}
      </div>
      <div style={{ fontSize: '0.72rem', color: '#777', marginTop: '0.35rem', lineHeight: 1.4 }}>{sub}</div>
    </div>
  );
}

export default function HostelDataOverviewTab({
  overview,
  loading,
  syncStatus,
  onSyncNow,
  syncingNow,
  onSelectTab,
}) {
  if (loading && !overview) {
    return (
      <div
        style={{
          padding: '3rem',
          textAlign: 'center',
          background: '#141414',
          border: '1px solid #222',
          borderRadius: '6px',
          color: '#888',
        }}
      >
        Loading workbook and SQLite roster summary...
      </div>
    );
  }

  if (!overview) return null;

  const wb = overview.workbook || {};
  const db = overview.database || {};
  const att = overview.attendance_today || {};
  const bak = overview.backups || {};
  const disc = overview.discrepancies || {};
  const recon = overview.reconciliation_state;
  const academicYears = overview.academic_years || [];
  const hc = db.hostel_counts || {};

  const coverageColor =
    att.coverage_status === 'COMPLETE'
      ? '#48bb78'
      : att.coverage_status === 'PARTIAL'
      ? '#ecc94b'
      : '#9ca3af';

  return (
    <div>
      {/* Top KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        <StatCard
          title="ACTIVE WORKBOOK"
          value={wb.available ? `${wb.total_resident_rows}` : 'N/A'}
          sub={
            wb.available
              ? `${wb.sheet_count} sheets · ${wb.is_managed_active_copy ? 'Managed Writable Copy' : 'Read-Only Template Ref'}`
              : 'No workbook available'
          }
        />
        <StatCard
          title="PERSISTENT DB ROSTER"
          value={db.active_residents ?? 0}
          sub={`${db.active_operational_worksheets ?? 0} operational sheets (${db.registered_worksheets ?? 0} total incl. ${db.historical_only_worksheets_count ?? 0} historical-only)`}
        />
        <StatCard
          title={`PRESENT TODAY (${att.attendance_date || 'IST'})`}
          value={att.present_today ?? 0}
          accent={coverageColor}
          sub={att.coverage_note || `${att.covered_worksheets ?? 0}/${att.total_active_worksheets ?? 0} worksheets synced`}
        />
        <StatCard
          title="VERIFIED SNAPSHOTS"
          value={bak.total_backups ?? 0}
          sub={
            bak.latest_backup
              ? `Latest: ${bak.latest_backup.id} (${new Date(bak.latest_backup.created_at).toLocaleString()})`
              : 'No snapshots recorded yet'
          }
        />
      </div>

      {/* Middle Analytical Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        {/* Hostel Distribution + Verified Academic Years */}
        <div
          style={{
            background: '#141414',
            border: '1px solid #222',
            borderRadius: '6px',
            padding: '1.25rem',
          }}
        >
          <div
            style={{
              fontSize: '0.75rem',
              fontWeight: 800,
              letterSpacing: '0.08em',
              color: '#aaa',
              textTransform: 'uppercase',
              marginBottom: '1rem',
            }}
          >
            HOSTEL ROSTER BREAKDOWN
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, Object.keys(hc).length || 1))}, 1fr)`, gap: '0.65rem', marginBottom: '1.15rem' }}>
            {Object.entries(hc).map(([code, count]) => (
              <div
                key={code}
                style={{
                  background: '#1a1a1a',
                  border: '1px solid #2a2a2a',
                  borderRadius: '4px',
                  padding: '0.7rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.7rem', color: '#888', fontWeight: 700 }}>{code}</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', marginTop: '0.15rem', fontFamily: 'monospace' }}>
                  {count ?? 0}
                </div>
              </div>
            ))}
          </div>
          <div style={{ borderTop: '1px solid #222', paddingTop: '0.9rem', fontSize: '0.78rem', color: '#bbb' }}>
            <div style={{ fontWeight: 700, color: '#888', fontSize: '0.7rem', textTransform: 'uppercase', marginBottom: '0.45rem' }}>
              VERIFIED ACADEMIC YEARS
            </div>
            {academicYears.length === 0 ? (
              <div style={{ color: '#777' }}>
                No verified academic years seeded in persistent registry (unassigned batch mode).
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {academicYears.map((ay) => (
                  <span
                    key={ay.id}
                    style={{
                      padding: '0.25rem 0.6rem',
                      background: ay.is_active ? '#222' : '#191919',
                      border: `1px solid ${ay.is_active ? '#fff' : '#333'}`,
                      borderRadius: '3px',
                      fontSize: '0.72rem',
                      color: ay.is_active ? '#fff' : '#aaa',
                    }}
                  >
                    {ay.code} ({ay.display_name})
                  </span>
                ))}
              </div>
            )}
            {db.missing_biometric_count > 0 && (
              <div style={{ marginTop: '0.65rem', color: '#fbbf24', fontSize: '0.75rem' }}>
                {db.missing_biometric_count} active student(s) currently have no biometric ID assigned.
              </div>
            )}
          </div>
        </div>

        {/* Discrepancies & Reconciliation Panel */}
        <div
          style={{
            background: '#141414',
            border: '1px solid #222',
            borderRadius: '6px',
            padding: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: '#aaa',
                textTransform: 'uppercase',
              }}
            >
              WORKBOOK VS DATABASE RECONCILIATION
            </span>
            {disc.in_sync ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: '#48bb78',
                }}
              >
                <CheckCircle2 size={14} /> IN SYNC
              </span>
            ) : (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: '#fbbf24',
                }}
              >
                <AlertTriangle size={14} /> DISCREPANCIES DETECTED
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem', marginBottom: '0.85rem' }}>
            <div style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', padding: '0.6rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.65rem', color: '#888' }}>WORKBOOK ONLY</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: disc.workbook_only_count > 0 ? '#fbbf24' : '#fff', fontFamily: 'monospace' }}>
                {disc.workbook_only_count ?? 0}
              </div>
            </div>
            <div style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', padding: '0.6rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.65rem', color: '#888' }}>DB ONLY</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: disc.db_only_count > 0 ? '#fbbf24' : '#fff', fontFamily: 'monospace' }}>
                {disc.db_only_count ?? 0}
              </div>
            </div>
            <div style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', padding: '0.6rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.65rem', color: '#888' }}>WB DUPLICATES</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: disc.duplicate_in_workbook_count > 0 ? '#f87171' : '#fff', fontFamily: 'monospace' }}>
                {disc.duplicate_in_workbook_count ?? 0}
              </div>
            </div>
          </div>

          {recon && (
            <div
              style={{
                background: '#191919',
                border: '1px solid #2b2b2b',
                padding: '0.65rem 0.85rem',
                borderRadius: '4px',
                fontSize: '0.75rem',
                color: '#bbb',
                marginBottom: '0.65rem',
              }}
            >
              <strong style={{ color: '#fff' }}>Roster Reconciliation Status:</strong> {recon.roster_reconciliation_status} ·{' '}
              Quarantined source rows: {recon.quarantined_source_row_count ?? 0} · Unresolved duplicate groups:{' '}
              {recon.unresolved_duplicate_groups ?? 0}
            </div>
          )}

          {wb.checksum_sha256 && (
            <div style={{ fontSize: '0.72rem', color: '#777', fontFamily: 'monospace', wordBreak: 'break-all' }}>
              Active File: {wb.filename} · SHA256: {wb.checksum_sha256.slice(0, 18)}...
            </div>
          )}
        </div>
      </div>

      {/* Authoritative Bidirectional Synchronization Status Panel */}
      {syncStatus && (
        <div
          style={{
            background: '#141414',
            border: '1px solid #222',
            borderRadius: '6px',
            padding: '1.15rem 1.25rem',
            marginBottom: '1.75rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: '#aaa',
                textTransform: 'uppercase',
              }}
            >
              EXCEL MASTER SYNCHRONIZATION STATUS
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '3px',
                  fontFamily: 'monospace',
                  background: syncStatus.sync_status === 'IN_SYNC' ? '#122217' : syncStatus.sync_status === 'ERROR' || syncStatus.sync_status === 'CONFLICT' ? '#241212' : '#262111',
                  border: `1px solid ${syncStatus.sync_status === 'IN_SYNC' ? '#22543d' : syncStatus.sync_status === 'ERROR' || syncStatus.sync_status === 'CONFLICT' ? '#5c2323' : '#543d28'}`,
                  color: syncStatus.sync_status === 'IN_SYNC' ? '#86efac' : syncStatus.sync_status === 'ERROR' || syncStatus.sync_status === 'CONFLICT' ? '#fca5a5' : '#fde047',
                }}
              >
                {syncStatus.sync_status || 'INITIALIZED'} · REV {syncStatus.sync_revision ?? 1}
              </span>
              {onSyncNow && (
                <button
                  type="button"
                  disabled={syncingNow}
                  onClick={onSyncNow}
                  style={{
                    padding: '0.32rem 0.7rem',
                    background: '#1e1e1e',
                    border: '1px solid #333',
                    color: '#fff',
                    borderRadius: '3px',
                    cursor: syncingNow ? 'wait' : 'pointer',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  {syncingNow ? 'SYNCING...' : 'SYNC NOW'}
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
            <div style={{ background: '#191919', border: '1px solid #262626', padding: '0.55rem 0.7rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.64rem', color: '#888' }}>FILE WATCHER</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: syncStatus.watcher?.running ? '#86efac' : '#ccc', fontFamily: 'monospace', marginTop: '0.15rem' }}>
                {syncStatus.watcher?.running ? `ACTIVE (${syncStatus.watcher?.state || 'IDLE'})` : syncStatus.watcher?.state || 'STANDBY'}
              </div>
            </div>
            <div style={{ background: '#191919', border: '1px solid #262626', padding: '0.55rem 0.7rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.64rem', color: '#888' }}>COPIES MATCH</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: syncStatus.copies_in_sync ? '#86efac' : '#fbbf24', fontFamily: 'monospace', marginTop: '0.15rem' }}>
                {syncStatus.copies_in_sync ? 'IDENTICAL SHA-256' : 'MIRROR PENDING'}
              </div>
            </div>
            <div style={{ background: '#191919', border: '1px solid #262626', padding: '0.55rem 0.7rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.64rem', color: '#888' }}>PENDING / CONFLICTS</div>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: syncStatus.conflict_count > 0 ? '#fca5a5' : '#fff', fontFamily: 'monospace', marginTop: '0.15rem' }}>
                {syncStatus.pending_changes ?? 0} pending · {syncStatus.conflict_count ?? 0} conflict(s)
              </div>
            </div>
            <div style={{ background: '#191919', border: '1px solid #262626', padding: '0.55rem 0.7rem', borderRadius: '4px' }}>
              <div style={{ fontSize: '0.64rem', color: '#888' }}>LAST SYNC</div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#ddd', fontFamily: 'monospace', marginTop: '0.15rem' }}>
                {syncStatus.last_sync_at
                  ? `${new Date(syncStatus.last_sync_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}${syncStatus.last_latency_ms ? ` (${syncStatus.last_latency_ms}ms)` : ''}`
                  : 'Not yet recorded'}
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.7rem', color: '#777', fontFamily: 'monospace', lineHeight: 1.55, wordBreak: 'break-all' }}>
            <div>Admin Master: {syncStatus.workbooks?.admin_master?.path}</div>
            <div>Managed Copy: {syncStatus.workbooks?.managed_active?.path}</div>
          </div>
          {syncStatus.last_error && (
            <div style={{ marginTop: '0.6rem', padding: '0.5rem 0.7rem', background: '#241212', border: '1px solid #5c2323', borderRadius: '4px', color: '#fca5a5', fontSize: '0.74rem' }}>
              Last Sync Error: {syncStatus.last_error}
            </div>
          )}
        </div>
      )}

      {/* Data Management Quick Actions */}
      <h3
        style={{
          fontSize: '0.85rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          color: '#888',
          textTransform: 'uppercase',
          marginBottom: '1rem',
        }}
      >
        DATA MANAGEMENT ACTIONS
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        {[
          {
            tab: 'students',
            title: 'Manage Hostel Students',
            desc: `Search residents across ${db.active_operational_worksheets ?? wb.sheet_count ?? 0} active sheets, edit biometric IDs, transfer wings, review history, or deactivate departed students.`,
            icon: <Users size={18} color="#fff" />,
          },
          {
            tab: 'classes',
            title: 'Manage Class / Sheets',
            desc: 'Create empty canonical sheets, duplicate templates, rename sheets across device mappings, or safely remove empty sheets.',
            icon: <Layers size={18} color="#fff" />,
          },
          {
            tab: 'import',
            title: 'Smart Bulk Excel Import',
            desc: 'Import XLSX or CSV admission lists, map columns, preserve leading zeros, validate duplicates, and download onboarding templates.',
            icon: <FileSpreadsheet size={18} color="#fff" />,
          },
          {
            tab: 'audit',
            title: 'Review Change History',
            desc: 'Inspect immutable SQLite + workbook mutation logs, pre-change recovery snapshots, and rolled-back failure details.',
            icon: <History size={18} color="#fff" />,
          },
        ].map((card) => (
          <button
            key={card.tab}
            type="button"
            onClick={() => onSelectTab(card.tab)}
            style={{
              textAlign: 'left',
              background: '#161616',
              border: '1px solid #262626',
              borderRadius: '6px',
              padding: '1.25rem',
              cursor: 'pointer',
              color: '#fff',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.6rem', fontWeight: 800, fontSize: '0.9rem' }}>
                {card.icon}
                <span>{card.title}</span>
              </div>
              <div style={{ fontSize: '0.77rem', color: '#888', lineHeight: 1.45 }}>{card.desc}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', fontWeight: 700, color: '#ccc' }}>
              <span>Open Section</span>
              <ArrowRight size={14} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
