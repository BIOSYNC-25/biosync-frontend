import React, { useState } from 'react';
import { Eye, RefreshCw, Search, X } from 'lucide-react';

export default function HostelAuditHistoryTab({
  logs,
  total,
  page,
  limit,
  loading,
  filters,
  onChangeFilters,
  onChangePage,
  onRefresh,
}) {
  const [inspectLog, setInspectLog] = useState(null);
  const totalPages = Math.max(1, Math.ceil((total || 0) / limit));

  return (
    <div>
      {/* Search & Filters */}
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: '280px' }}>
          <Search
            size={14}
            color="#666"
            style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="text"
            placeholder="Search op ID, student, sheet, admin..."
            value={filters.search}
            onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
            style={{
              width: '100%',
              padding: '0.55rem 0.8rem 0.55rem 2.2rem',
              background: '#161616',
              border: '1px solid #333',
              borderRadius: '4px',
              color: '#fff',
              fontSize: '0.75rem',
            }}
          />
        </div>

        <select
          value={filters.action}
          onChange={(e) => onChangeFilters({ ...filters, action: e.target.value })}
          style={{
            padding: '0.55rem 0.85rem',
            background: '#161616',
            border: '1px solid #333',
            color: '#fff',
            borderRadius: '4px',
            fontSize: '0.75rem',
          }}
        >
          <option value="">All Actions</option>
          <option value="CREATED">Resident Created</option>
          <option value="UPDATED">Resident Updated</option>
          <option value="TRANSFERRED">Resident Transferred</option>
          <option value="DEACTIVATED">Resident Deactivated</option>
          <option value="WORKSHEET_CREATED">Worksheet Created</option>
          <option value="WORKSHEET_RENAMED">Worksheet Renamed</option>
          <option value="WORKSHEET_DUPLICATED">Worksheet Duplicated</option>
          <option value="WORKSHEET_DELETED">Worksheet Deleted</option>
          <option value="BULK_IMPORT_APPLIED">Bulk Import Applied</option>
          <option value="DEVICE_CREATED">Device Created</option>
          <option value="DEVICE_UPDATED">Device Updated</option>
          <option value="DEVICE_MAPPING_UPDATED">Device Mapping Updated</option>
          <option value="DEVICE_DEACTIVATED">Device Deactivated</option>
          <option value="_FAILED">Failed / Rolled Back</option>
        </select>

        <select
          value={filters.status}
          onChange={(e) => onChangeFilters({ ...filters, status: e.target.value })}
          style={{
            padding: '0.55rem 0.85rem',
            background: '#161616',
            border: '1px solid #333',
            color: '#fff',
            borderRadius: '4px',
            fontSize: '0.75rem',
          }}
        >
          <option value="">All Statuses</option>
          <option value="COMMITTED">Committed</option>
          <option value="FAILED">Failed / Rolled Back</option>
        </select>

        <input
          type="date"
          value={filters.date_from}
          onChange={(e) => onChangeFilters({ ...filters, date_from: e.target.value })}
          title="From Date"
          style={{
            padding: '0.48rem 0.65rem',
            background: '#161616',
            border: '1px solid #333',
            color: '#ccc',
            borderRadius: '4px',
            fontSize: '0.75rem',
          }}
        />
        <input
          type="date"
          value={filters.date_to}
          onChange={(e) => onChangeFilters({ ...filters, date_to: e.target.value })}
          title="To Date"
          style={{
            padding: '0.48rem 0.65rem',
            background: '#161616',
            border: '1px solid #333',
            color: '#ccc',
            borderRadius: '4px',
            fontSize: '0.75rem',
          }}
        />

        <button
          type="button"
          onClick={onRefresh}
          style={{
            padding: '0.55rem 0.85rem',
            background: '#1e1e1e',
            border: '1px solid #333',
            color: '#ccc',
            borderRadius: '4px',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.75rem',
          }}
        >
          <RefreshCw size={13} />
          <span>Reload</span>
        </button>
      </div>

      {/* Audit Table (Read-Only Immutable) */}
      <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', overflowX: 'auto' }}>
        <table style={{ width: '100%', fontSize: '0.72rem', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #333', color: '#888', textTransform: 'uppercase' }}>
              <th style={{ padding: '0.6rem 0.5rem' }}>OP ID</th>
              <th style={{ padding: '0.6rem 0.5rem' }}>Timestamp (IST)</th>
              <th style={{ padding: '0.6rem 0.5rem' }}>Admin</th>
              <th style={{ padding: '0.6rem 0.5rem' }}>Action</th>
              <th style={{ padding: '0.6rem 0.5rem' }}>Target / Ref</th>
              <th style={{ padding: '0.6rem 0.5rem' }}>Snapshot</th>
              <th style={{ padding: '0.6rem 0.5rem' }}>Status</th>
              <th style={{ padding: '0.6rem 0.5rem', textAlign: 'right' }}>Detail</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                  Loading persistent change history...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                  No audit records match your current filters.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const isOk = log.status === 'COMMITTED' || log.status === 'SUCCESS';
                const targetSummary =
                  log.details?.resident_name ||
                  log.details?.worksheet_name ||
                  log.details?.new_name ||
                  log.details?.worksheet ||
                  log.entity_id;
                return (
                  <tr key={log.id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                    <td
                      title={String(log.operation_id || log.id)}
                      style={{
                        padding: '0.55rem 0.5rem',
                        color: '#888',
                        fontFamily: 'monospace',
                        maxWidth: '95px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {String(log.operation_id || log.id).slice(0, 12)}
                    </td>
                    <td style={{ padding: '0.55rem 0.5rem', color: '#aaa', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                      {new Date(log.created_at).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td style={{ padding: '0.55rem 0.5rem', fontWeight: 700, color: '#fff', whiteSpace: 'nowrap' }}>
                      {log.actor_username || '-'}
                    </td>
                    <td style={{ padding: '0.55rem 0.5rem' }}>
                      <span
                        title={log.action}
                        style={{
                          padding: '0.18rem 0.42rem',
                          background: '#222',
                          borderRadius: '3px',
                          fontWeight: 700,
                          fontSize: '0.66rem',
                          color: '#ccc',
                          display: 'inline-block',
                          maxWidth: '165px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td
                      title={String(targetSummary)}
                      style={{
                        padding: '0.55rem 0.5rem',
                        color: '#ccc',
                        maxWidth: '140px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {targetSummary}
                    </td>
                    <td
                      title={log.backup_id ? String(log.backup_id) : '-'}
                      style={{
                        padding: '0.55rem 0.5rem',
                        color: '#888',
                        fontFamily: 'monospace',
                        maxWidth: '110px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {log.backup_id ? String(log.backup_id).slice(0, 14) : '-'}
                    </td>
                    <td style={{ padding: '0.55rem 0.5rem', whiteSpace: 'nowrap' }}>
                      <span style={{ color: isOk ? '#48bb78' : '#f87171', fontWeight: 800, fontSize: '0.68rem' }}>
                        {log.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => setInspectLog(log)}
                        title="Inspect before/after audit record"
                        style={{
                          padding: '0.3rem 0.5rem',
                          background: '#222',
                          border: '1px solid #333',
                          borderRadius: '3px',
                          color: '#ddd',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        <Eye size={13} />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', fontSize: '0.75rem', color: '#888' }}>
        <span>
          Showing {logs.length} of {total} immutable audit entries
        </span>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onChangePage(page - 1)}
            style={{
              padding: '0.4rem 0.8rem',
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
              padding: '0.4rem 0.8rem',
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

      {/* Inspect Audit Detail Modal (Read-Only) */}
      {inspectLog && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.82)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#161616',
              border: '1px solid #333',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '680px',
              maxHeight: '85vh',
              overflowY: 'auto',
              padding: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#fff' }}>
                  Audit Entry: {inspectLog.action}
                </h3>
                <div style={{ fontSize: '0.72rem', color: '#888', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                  {inspectLog.id} · Op: {inspectLog.operation_id} · Status: {inspectLog.status}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close audit detail modal"
                onClick={() => setInspectLog(null)}
                style={{ background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', padding: '0.35rem', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            {inspectLog.error_message && (
              <div
                style={{
                  padding: '0.75rem',
                  background: '#241212',
                  border: '1px solid #5c2323',
                  borderRadius: '4px',
                  color: '#fca5a5',
                  fontSize: '0.78rem',
                  marginBottom: '1rem',
                }}
              >
                <strong>Error / Rollback ({inspectLog.error_code || inspectLog.status}):</strong>{' '}
                {inspectLog.error_message}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '1rem' }}>
              <div>
                <div style={{ fontSize: '0.7rem', color: '#888', fontWeight: 700, marginBottom: '0.35rem' }}>BEFORE STATE</div>
                <pre
                  style={{
                    margin: 0,
                    padding: '0.75rem',
                    background: '#111',
                    border: '1px solid #262626',
                    borderRadius: '4px',
                    fontSize: '0.72rem',
                    color: '#ccc',
                    overflowX: 'auto',
                  }}
                >
                  {JSON.stringify(inspectLog.before ?? null, null, 2)}
                </pre>
              </div>
              <div>
                <div style={{ fontSize: '0.7rem', color: '#888', fontWeight: 700, marginBottom: '0.35rem' }}>AFTER STATE</div>
                <pre
                  style={{
                    margin: 0,
                    padding: '0.75rem',
                    background: '#111',
                    border: '1px solid #262626',
                    borderRadius: '4px',
                    fontSize: '0.72rem',
                    color: '#ccc',
                    overflowX: 'auto',
                  }}
                >
                  {JSON.stringify(inspectLog.after ?? null, null, 2)}
                </pre>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.7rem', color: '#888', fontWeight: 700, marginBottom: '0.35rem' }}>OPERATION METADATA</div>
              <pre
                style={{
                  margin: 0,
                  padding: '0.75rem',
                  background: '#111',
                  border: '1px solid #262626',
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  color: '#aaa',
                  overflowX: 'auto',
                }}
              >
                {JSON.stringify(inspectLog.details ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
