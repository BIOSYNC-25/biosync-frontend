import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBadge,
  HoiCard,
  HoiEmptyState,
  HoiErrorBanner,
  HoiLoadingState,
  HoiSeverityBadge,
} from '../../components/hoi/HoiShared';

export default function HoiObservationsPage() {
  const { academicApi, refreshNonce } = useHoiAuth();
  const [observations, setObservations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState('medium');
  const [entityType, setEntityType] = useState('department');
  const [entityId, setEntityId] = useState('');
  const [reviewDate, setReviewDate] = useState('');
  const [noteById, setNoteById] = useState({});

  const loadObservations = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: '1', page_size: '50' });
      if (statusFilter) qs.set('status', statusFilter);
      if (priorityFilter) qs.set('priority', priorityFilter);
      const res = await academicApi.get(`/api/hoi/v1/observations?${qs.toString()}`, { signal });
      setObservations(res?.observations || []);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, statusFilter, priorityFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadObservations({ signal: controller.signal });
    return () => controller.abort();
  }, [loadObservations, refreshNonce]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await academicApi.post('/api/hoi/v1/observations', {
        title,
        content,
        priority,
        entity_type: entityType,
        entity_id: entityId || 'institution',
        entity_label: entityId || 'Institution',
        review_date: reviewDate || null,
      });
      setTitle('');
      setContent('');
      setEntityId('');
      setReviewDate('');
      await loadObservations();
    } catch (err) {
      setError(err);
    }
  };

  const handleUpdate = async (obsId, status) => {
    try {
      await academicApi.patch(`/api/hoi/v1/observations/${encodeURIComponent(obsId)}`, {
        status,
        resolution_notes: status === 'resolved' ? noteById[obsId] || 'Resolved by management' : undefined,
        progress_note: noteById[obsId] || undefined,
      });
      await loadObservations();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadObservations()} />

      <HoiCard title="New Management Observation" subtitle="Stored exclusively in isolated HOI records; never modifies attendance or notifies external recipients automatically">
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <input className="hoi-input" style={{ flex: '2 1 240px' }} placeholder="Observation title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <select className="hoi-select" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
            <select className="hoi-select" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
              <option value="institution">Institution</option>
              <option value="department">Department</option>
              <option value="class">Class</option>
              <option value="student">Student</option>
              <option value="device">Device</option>
              <option value="alert">Alert</option>
              <option value="hostel_group">Hostel Group</option>
            </select>
            <input className="hoi-input" placeholder="Entity ID (e.g. CSE, 25148001)" value={entityId} onChange={(e) => setEntityId(e.target.value)} />
            <input type="date" className="hoi-input" aria-label="Review date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </div>
          <textarea
            className="hoi-input"
            rows={3}
            placeholder="Management follow-up details..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
          <div>
            <button type="submit" className="hoi-btn-primary"><Plus size={14} /> Record Observation</button>
          </div>
        </form>
      </HoiCard>

      <HoiCard
        title={`Management Observations (${observations.length})`}
        right={
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <select className="hoi-input-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="reopened">Reopened</option>
            </select>
            <select className="hoi-input-sm" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">All Priorities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        }
      >
        {loading && !observations.length ? <HoiLoadingState /> : !observations.length ? (
          <HoiEmptyState title="No Observations Recorded" message="Use the form above to record executive follow-ups." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {observations.map((o) => (
              <div key={o.observation_id} style={{ padding: '0.9rem', background: '#101010', border: '1px solid #262626', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <HoiSeverityBadge severity={o.priority} />
                    <HoiBadge label={o.status.toUpperCase()} />
                    <HoiBadge label={`${o.entity_type}: ${o.entity_label}`} />
                    <strong style={{ color: '#fff', fontSize: '0.84rem' }}>{o.title}</strong>
                  </div>
                  <span style={{ fontSize: '0.7rem', color: '#777' }}>
                    {o.created_by} ({o.created_by_designation}) · Review: {o.review_date || 'Unscheduled'} · Updated: {formatIstTimestamp(o.updated_at_ist)}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.79rem', color: '#ccc' }}>{o.content}</p>
                {o.resolution_notes && <div style={{ fontSize: '0.74rem', color: '#4ade80' }}>Resolution: {o.resolution_notes}</div>}
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                  <input
                    className="hoi-input-sm"
                    placeholder="Follow-up or resolution note..."
                    value={noteById[o.observation_id] || ''}
                    onChange={(e) => setNoteById((p) => ({ ...p, [o.observation_id]: e.target.value }))}
                    style={{ flex: '1 1 220px' }}
                  />
                  {o.status !== 'in_progress' && <button type="button" className="hoi-btn-secondary" onClick={() => handleUpdate(o.observation_id, 'in_progress')}>In Progress</button>}
                  {o.status !== 'resolved' ? (
                    <button type="button" className="hoi-btn-secondary" onClick={() => handleUpdate(o.observation_id, 'resolved')}>Resolve</button>
                  ) : (
                    <button type="button" className="hoi-btn-secondary" onClick={() => handleUpdate(o.observation_id, 'reopened')}>Reopen</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </HoiCard>
    </div>
  );
}
