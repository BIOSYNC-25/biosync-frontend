import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Edit2,
  History,
  Network,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import { useHostelSyncMonitor } from '../../utils/useHostelSyncMonitor';
import { HostelAlert, HostelBadge, HostelEmpty, HostelLoading, HostelModal } from '../../components/HostelShared';

const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;

export default function HostelDevicesPage() {
  const { hostelApi } = useHostelAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [devices, setDevices] = useState([]);
  const [registryStatus, setRegistryStatus] = useState(null);
  const [availableWorksheets, setAvailableWorksheets] = useState([]);
  const [hostelGroups, setHostelGroups] = useState(['BH1', 'BH2', 'GH1', 'GH2']);

  const [searchQuery, setSearchQuery] = useState('');
  const [hostelFilter, setHostelFilter] = useState('');

  // Add/Edit Modal State
  const [modalMode, setModalMode] = useState(null); // 'add' | 'edit' | null
  const [editingMeta, setEditingMeta] = useState({ id: '', revision: 1, originalName: '', updatedAt: '' });
  const [formData, setFormData] = useState({
    name: '',
    ip_address: '',
    port: 4370,
    hostel_group: 'BH1',
    selectedSheets: [],
    is_enabled: true,
  });
  const [formErrors, setFormErrors] = useState({});
  const [modalError, setModalError] = useState('');
  const [classFilterQuery, setClassFilterQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Test Connection State
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState(null);

  // Revisions & Delete Modals
  const [revisionsModal, setRevisionsModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [authorizingId, setAuthorizingId] = useState(null);
  const [batchAuthorizing, setBatchAuthorizing] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [devRes, regRes, wsRes, hgRes] = await Promise.all([
        hostelApi.get('/api/devices'),
        hostelApi.get('/api/devices/registry/status'),
        hostelApi.get('/api/data/worksheets?active_only=true'),
        hostelApi.get('/api/data/hostels'),
      ]);
      setDevices(devRes.items || []);
      setRegistryStatus(regRes || null);
      const sheets = (wsRes.items || [])
        .filter((w) => w.is_operational !== false && w.is_active !== false)
        .map((w) => w.worksheet_name);
      setAvailableWorksheets(sheets);
      const hgs = (hgRes.items || []).filter((g) => g.is_active).map((g) => g.code);
      if (hgs.length > 0) setHostelGroups(hgs);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [hostelApi]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useHostelSyncMonitor({
    hostelApi,
    enabled: true,
    onRevisionChanged: () => {
      if (!modalMode && !deleteTarget && !revisionsModal) {
        loadData();
      }
    },
  });

  const filteredDevices = useMemo(() => {
    return devices.filter((dev) => {
      if (hostelFilter && String(dev.hostel_group || '').toUpperCase() !== hostelFilter.toUpperCase()) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        dev.name?.toLowerCase().includes(q) ||
        dev.id?.toLowerCase().includes(q) ||
        dev.ip_address?.toLowerCase().includes(q) ||
        String(dev.port || '').includes(q) ||
        dev.hostel_group?.toLowerCase().includes(q) ||
        (dev.worksheets || []).some((w) => w.toLowerCase().includes(q))
      );
    });
  }, [devices, hostelFilter, searchQuery]);

  const filteredModalSheets = useMemo(() => {
    const merged = Array.from(new Set([...availableWorksheets, ...(formData.selectedSheets || [])])).sort();
    if (!classFilterQuery.trim()) return merged;
    const q = classFilterQuery.trim().toLowerCase();
    return merged.filter((s) => s.toLowerCase().includes(q));
  }, [availableWorksheets, formData.selectedSheets, classFilterQuery]);

  const openAddModal = () => {
    setFormData({
      name: '',
      ip_address: '',
      port: 4370,
      hostel_group: hostelFilter || hostelGroups[0] || 'BH1',
      selectedSheets: [],
      is_enabled: true,
    });
    setEditingMeta({ id: '', revision: 1, originalName: '', updatedAt: '' });
    setFormErrors({});
    setModalError('');
    setConnectionResult(null);
    setClassFilterQuery('');
    setModalMode('add');
  };

  const openEditModal = (dev) => {
    setFormData({
      name: dev.name || '',
      ip_address: dev.ip_address || '',
      port: dev.port || 4370,
      hostel_group: dev.hostel_group || 'BH1',
      selectedSheets: [...(dev.worksheets || [])],
      is_enabled: Boolean(dev.is_enabled),
    });
    setEditingMeta({
      id: dev.id,
      revision: dev.revision,
      originalName: dev.name,
      updatedAt: dev.updated_at || '',
    });
    setFormErrors({});
    setModalError('');
    setConnectionResult(null);
    setClassFilterQuery('');
    setModalMode('edit');
  };

  const closeModal = () => {
    if (submitting) return;
    setModalMode(null);
    setModalError('');
    setFormErrors({});
    setConnectionResult(null);
  };

  const toggleSheet = (sheetName) => {
    setFormData((prev) => {
      const exists = prev.selectedSheets.includes(sheetName);
      return {
        ...prev,
        selectedSheets: exists
          ? prev.selectedSheets.filter((s) => s !== sheetName)
          : [...prev.selectedSheets, sheetName],
      };
    });
    if (formErrors.sheets) setFormErrors((prev) => ({ ...prev, sheets: null }));
  };

  const handleTestConnection = async () => {
    const ip = formData.ip_address.trim();
    const portNum = Number(formData.port);
    if (!ip || !IPV4_REGEX.test(ip) || ip === '0.0.0.0') {
      setConnectionResult({ online: false, message: 'Enter a valid IPv4 address before testing reachability.' });
      return;
    }
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setConnectionResult({ online: false, message: 'Port must be an integer between 1 and 65535.' });
      return;
    }

    setTestingConnection(true);
    setConnectionResult(null);
    try {
      const res = await hostelApi.post('/api/devices/test-connection', {
        ip_address: ip,
        port: portNum,
      });
      setConnectionResult({
        online: Boolean(res?.online),
        message: res?.message || (res?.online ? 'Device reachable (ONLINE)' : 'Device unreachable (OFFLINE)'),
        error: res?.error,
      });
    } catch (err) {
      setConnectionResult({
        online: false,
        message: err?.message || 'Connection test failed.',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  const validateForm = () => {
    const errs = {};
    const name = formData.name.trim();
    const ip = formData.ip_address.trim();
    const portNum = Number(formData.port);
    if (name.length < 2 || name.length > 64) {
      errs.name = 'Device name must be between 2 and 64 characters.';
    }
    if (!ip || !IPV4_REGEX.test(ip) || ip === '0.0.0.0') {
      errs.ip_address = 'Enter a valid IPv4 address (e.g. 172.16.31.108).';
    }
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      errs.port = 'Port must be an integer between 1 and 65535.';
    }
    if (!formData.hostel_group.trim()) {
      errs.hostel_group = 'Hostel group is required.';
    }
    if (!formData.selectedSheets || formData.selectedSheets.length === 0) {
      errs.sheets = 'Select at least one mapped class sheet.';
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmitDevice = async (e) => {
    e.preventDefault();
    if (submitting || !validateForm()) return;
    setSubmitting(true);
    setModalError('');
    setNotice('');
    try {
      const payload = {
        name: formData.name.trim(),
        ip_address: formData.ip_address.trim(),
        port: Number(formData.port),
        hostel_group: formData.hostel_group.trim().toUpperCase(),
        worksheets: formData.selectedSheets,
        is_enabled: Boolean(formData.is_enabled),
      };
      if (modalMode === 'add') {
        const created = await hostelApi.post('/api/devices', payload);
        setNotice(`Registered device '${created.name}' (${created.id}, v${created.revision}).`);
      } else {
        const updated = await hostelApi.put(`/api/devices/${encodeURIComponent(editingMeta.id)}`, {
          ...payload,
          expected_revision: editingMeta.revision,
        });
        setNotice(`Updated device '${updated.name}' to revision v${updated.revision}.`);
      }
      setModalMode(null);
      await loadData();
    } catch (err) {
      setModalError(err?.message || 'Unable to save device configuration.');
    } finally {
      setSubmitting(false);
    }
  };

  const openRevisions = async (deviceId) => {
    setError(null);
    try {
      const res = await hostelApi.get(`/api/devices/${encodeURIComponent(deviceId)}/revisions`);
      setRevisionsModal(res);
    } catch (err) {
      setError(err);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await hostelApi.delete(
        `/api/devices/${encodeURIComponent(deleteTarget.id)}?expected_revision=${deleteTarget.revision}`
      );
      setNotice(`Deactivated device '${deleteTarget.name}' (${res.device_id}, registry v${res.registry_revision}).`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setDeleteError(err?.message || 'Failed to deactivate device.');
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleEndpointAuth = async (dev) => {
    if (authorizingId) return;
    setAuthorizingId(dev.id);
    setError(null);
    setNotice('');
    try {
      const isCurrentlyAuth = Boolean(dev?.endpoint_authorization?.is_authorized);
      if (isCurrentlyAuth) {
        await hostelApi.post(`/api/devices/${encodeURIComponent(dev.id)}/revoke-authorization`, {});
        setNotice(`Revoked hardware endpoint authorization for '${dev.name}'.`);
      } else {
        await hostelApi.post(`/api/devices/${encodeURIComponent(dev.id)}/authorize`, {
          allowed_operation: 'JOB_EXECUTION',
          verify_reachability: false,
          notes: 'Approved for operational SDK retrieval via Device Management',
        });
        setNotice(`Authorized endpoint '${dev.name}' (${dev.ip_address}:${dev.port}) for SDK execution.`);
      }
      await loadData();
    } catch (err) {
      setError(err);
    } finally {
      setAuthorizingId(null);
    }
  };

  const handleAuthorizeAllEligible = async () => {
    if (batchAuthorizing) return;
    setBatchAuthorizing(true);
    setError(null);
    setNotice('');
    try {
      const res = await hostelApi.post('/api/devices/authorize-verified', {
        verify_reachability: false,
        notes: 'Batch approved eligible hostel terminals via Device Management',
      });
      setNotice(`Endpoint authorization updated: ${res.authorized_count} eligible device(s) authorized for SDK execution.`);
      await loadData();
    } catch (err) {
      setError(err);
    } finally {
      setBatchAuthorizing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header matching BIOSYNC Device Management layout */}
      <div
        style={{
          borderBottom: '1px solid #222',
          paddingBottom: '1.25rem',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h2
            style={{
              fontSize: '1.25rem',
              fontWeight: 900,
              color: '#fff',
              margin: '0 0 0.4rem 0',
              textTransform: 'uppercase',
              letterSpacing: '0.14em',
              display: 'flex',
              alignItems: 'center',
              gap: '0.7rem',
            }}
          >
            <Network size={21} color="#fff" />
            <span>DEVICE MANAGEMENT</span>
          </h2>
          <p
            style={{
              color: '#777',
              fontSize: '0.74rem',
              fontWeight: 700,
              margin: 0,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            HOSTEL BIOMETRIC DEVICE REGISTRY &amp; CLASS SHEET MAPPINGS
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {registryStatus && (
            <div
              style={{
                background: '#141414',
                border: '1px solid #222',
                padding: '0.45rem 0.85rem',
                borderRadius: '2px',
                fontSize: '0.72rem',
                color: '#4ade80',
                fontWeight: 800,
                fontFamily: 'monospace',
              }}
            >
              REGISTRY REV v{registryStatus.registry_revision}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              background: '#141414',
              border: '1px solid #222',
              padding: '0.45rem 0.85rem',
              borderRadius: '2px',
              fontSize: '0.72rem',
              color: '#fff',
              fontWeight: 800,
              fontFamily: 'monospace',
            }}
          >
            <Server size={14} color="#888" />
            <span>{devices.length} REGISTERED DEVICES</span>
          </div>
          <button
            type="button"
            onClick={handleAuthorizeAllEligible}
            disabled={loading || batchAuthorizing}
            title="Authorize all active eligible devices on approved subnets for routine SDK pulls"
            style={{
              padding: '0.48rem 0.85rem',
              background: '#141414',
              border: '1px solid #2c4a35',
              color: '#86efac',
              borderRadius: '2px',
              cursor: batchAuthorizing ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
            }}
          >
            <ShieldCheck size={14} />
            <span>{batchAuthorizing ? 'AUTHORIZING...' : 'AUTHORIZE ELIGIBLE'}</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            title="Refresh device registry"
            style={{
              padding: '0.48rem 0.8rem',
              background: '#141414',
              border: '1px solid #2a2a2a',
              color: '#ddd',
              borderRadius: '2px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.74rem',
              fontWeight: 700,
            }}
          >
            <RefreshCw size={14} className={loading ? 'hostel-spin' : ''} />
            <span>REFRESH</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            style={{
              padding: '0.5rem 1.05rem',
              background: '#fff',
              color: '#000',
              border: 'none',
              borderRadius: '2px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.75rem',
              fontWeight: 900,
              letterSpacing: '0.06em',
            }}
          >
            <Plus size={15} />
            <span>ADD DEVICE</span>
          </button>
        </div>
      </div>

      <HostelAlert error={error} notice={notice} onDismiss={() => { setError(null); setNotice(''); }} />

      {/* Search & Hostel Group Filter Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          background: '#141414',
          border: '1px solid #222',
          padding: '0.9rem 1.1rem',
          borderRadius: '2px',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '420px' }}>
          <Search
            size={15}
            color="#666"
            style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="text"
            aria-label="Search biometric devices"
            placeholder="Search by device name, ID, IP, port or class..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '0.52rem 0.8rem 0.52rem 2.25rem',
              background: '#0a0a0a',
              border: '1px solid #2a2a2a',
              color: '#fff',
              borderRadius: '2px',
              fontSize: '0.78rem',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          {['', ...hostelGroups].map((hg) => (
            <button
              key={hg || 'ALL'}
              type="button"
              onClick={() => setHostelFilter(hg)}
              style={{
                padding: '0.44rem 0.85rem',
                background: hostelFilter === hg ? '#fff' : '#0a0a0a',
                color: hostelFilter === hg ? '#000' : '#bbb',
                border: '1px solid #2c2c2c',
                borderRadius: '2px',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {hg || 'ALL HOSTELS'}
            </button>
          ))}
        </div>
      </div>

      {/* Device Table */}
      <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '2px', overflowX: 'auto' }}>
        {loading && devices.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <HostelLoading />
          </div>
        ) : filteredDevices.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <HostelEmpty title="No matching devices found" />
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #2a2a2a', color: '#888', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.09em' }}>
                <th style={{ padding: '0.85rem 1rem' }}>DEVICE NAME</th>
                <th style={{ padding: '0.85rem 1rem' }}>IP ADDRESS</th>
                <th style={{ padding: '0.85rem 1rem' }}>PORT</th>
                <th style={{ padding: '0.85rem 1rem' }}>HOSTEL</th>
                <th style={{ padding: '0.85rem 1rem' }}>STATUS</th>
                <th style={{ padding: '0.85rem 1rem' }}>MAPPED CLASS / CLASSES</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.map((dev) => (
                <tr key={dev.id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <strong style={{ color: '#fff', fontSize: '0.82rem', letterSpacing: '0.04em' }}>{dev.name}</strong>
                      <HostelBadge tone={dev.is_enabled ? 'success' : 'neutral'}>
                        {dev.is_enabled ? 'ENABLED' : 'DISABLED'}
                      </HostelBadge>
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#666', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                      {dev.id}
                    </div>
                  </td>
                  <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span style={{ color: '#fff', fontWeight: 700, fontSize: '0.82rem' }}>{dev.ip_address}</span>
                      <span
                        style={{
                          background: '#0a0a0a',
                          border: '1px solid #2b2b2b',
                          color: '#93c5fd',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '2px',
                          fontSize: '0.65rem',
                          fontWeight: 800,
                        }}
                      >
                        v{dev.revision}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.65rem', color: '#666', marginTop: '0.18rem' }}>
                      Updated: {new Date(dev.updated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </div>
                  </td>
                  <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', color: '#bbb', fontSize: '0.8rem' }}>
                    {dev.port}
                  </td>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <span
                      style={{
                        background: '#1e1e1e',
                        border: '1px solid #333',
                        color: '#ddd',
                        padding: '0.2rem 0.5rem',
                        borderRadius: '2px',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                      }}
                    >
                      {dev.hostel_group}
                    </span>
                  </td>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-start' }}>
                      <HostelBadge tone={dev.connectivity_status === 'ONLINE' ? 'success' : 'neutral'}>
                        {dev.connectivity_status || 'NOT_TESTED'}
                      </HostelBadge>
                      {dev.endpoint_authorization && (
                        <HostelBadge
                          tone={
                            dev.endpoint_authorization.is_authorized
                              ? 'success'
                              : dev.endpoint_authorization.config_drift_detected
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {dev.endpoint_authorization.is_authorized
                            ? 'AUTH: VERIFIED'
                            : dev.endpoint_authorization.config_drift_detected
                              ? 'AUTH: DRIFT'
                              : dev.endpoint_authorization.status === 'REVOKED'
                                ? 'AUTH: REVOKED'
                                : 'AUTH: PENDING'}
                        </HostelBadge>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    {(() => {
                      const activeSheets = Array.isArray(dev.active_worksheets)
                        ? dev.active_worksheets
                        : (dev.worksheets || []);
                      const unavailSheets = Array.isArray(dev.unavailable_worksheets)
                        ? dev.unavailable_worksheets
                        : [];
                      return (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', maxWidth: '380px', alignItems: 'center' }}>
                          {activeSheets.map((wsName) => (
                            <span
                              key={wsName}
                              title="Active mapped worksheet"
                              style={{
                                background: '#0a0a0a',
                                border: '1px solid #2a2a2a',
                                color: '#ccc',
                                padding: '0.16rem 0.42rem',
                                borderRadius: '2px',
                                fontSize: '0.67rem',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {wsName}
                            </span>
                          ))}
                          {activeSheets.length === 0 && (
                            <span style={{ fontSize: '0.68rem', color: '#888', fontStyle: 'italic' }}>
                              No active sheets
                            </span>
                          )}
                          {unavailSheets.length > 0 && (
                            <span
                              title={`Preserved historical/inactive mappings: ${unavailSheets.join(', ')}`}
                              style={{
                                background: '#1c1810',
                                border: '1px solid #543d28',
                                color: '#d69e2e',
                                padding: '0.16rem 0.45rem',
                                borderRadius: '2px',
                                fontSize: '0.66rem',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              +{unavailSheets.length} HIST PRESERVED
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        onClick={() => handleToggleEndpointAuth(dev)}
                        disabled={authorizingId === dev.id}
                        aria-label={`${dev.endpoint_authorization?.is_authorized ? 'Revoke' : 'Authorize'} ${dev.name}`}
                        title={dev.endpoint_authorization?.is_authorized ? 'Revoke endpoint execution authorization' : 'Authorize verified endpoint for SDK execution'}
                        style={{
                          padding: '0.35rem 0.6rem',
                          background: dev.endpoint_authorization?.is_authorized ? '#122217' : 'transparent',
                          border: `1px solid ${dev.endpoint_authorization?.is_authorized ? '#22543d' : '#333'}`,
                          color: dev.endpoint_authorization?.is_authorized ? '#86efac' : '#d1d5db',
                          borderRadius: '2px',
                          cursor: authorizingId === dev.id ? 'wait' : 'pointer',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        {dev.endpoint_authorization?.is_authorized ? <ShieldOff size={12} /> : <ShieldCheck size={12} />}
                        <span>{dev.endpoint_authorization?.is_authorized ? 'REVOKE' : 'APPROVE'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(dev)}
                        aria-label={`Edit ${dev.name}`}
                        style={{
                          padding: '0.35rem 0.65rem',
                          background: 'transparent',
                          border: '1px solid #333',
                          color: '#ccc',
                          borderRadius: '2px',
                          cursor: 'pointer',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        <Edit2 size={12} />
                        <span>EDIT</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openRevisions(dev.id)}
                        aria-label={`Revisions for ${dev.name}`}
                        title="Configuration revision history"
                        style={{
                          padding: '0.35rem 0.55rem',
                          background: 'transparent',
                          border: '1px solid #333',
                          color: '#bbb',
                          borderRadius: '2px',
                          cursor: 'pointer',
                        }}
                      >
                        <History size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError('');
                          setDeleteTarget(dev);
                        }}
                        aria-label={`Delete ${dev.name}`}
                        title="Deactivate / remove device"
                        style={{
                          padding: '0.35rem 0.55rem',
                          background: '#241212',
                          border: '1px solid #4a2222',
                          color: '#f87171',
                          borderRadius: '2px',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Biometric Device Modal (Replicating Reference Screenshot Layout) */}
      {modalMode && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.84)',
            zIndex: 80,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modalMode === 'add' ? 'Add Biometric Device' : `Edit Device ${editingMeta.originalName}`}
            style={{
              width: '100%',
              maxWidth: '580px',
              background: '#141414',
              border: '1px solid #333',
              borderRadius: '4px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.9)',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '92vh',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1.15rem 1.5rem',
                borderBottom: '1px solid #222',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#1a1a1a',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Network size={17} color="#fff" />
                <h3
                  style={{
                    fontSize: '0.84rem',
                    fontWeight: 900,
                    letterSpacing: '0.1em',
                    margin: 0,
                    textTransform: 'uppercase',
                    color: '#fff',
                  }}
                >
                  {modalMode === 'add' ? 'ADD BIOMETRIC DEVICE' : `EDIT DEVICE // ${editingMeta.originalName}`}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close device modal"
                onClick={closeModal}
                disabled={submitting}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#888',
                  cursor: 'pointer',
                  padding: '0.25rem',
                  display: 'flex',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form */}
            <form
              onSubmit={handleSubmitDevice}
              style={{
                padding: '1.5rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.15rem',
                overflowY: 'auto',
              }}
            >
              {/* Immutable ID & Revision strip */}
              <div
                style={{
                  background: '#0a0a0a',
                  border: '1px solid #222',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '2px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  fontSize: '0.68rem',
                  fontFamily: 'monospace',
                  color: '#888',
                }}
              >
                <span>DEVICE ID: {modalMode === 'edit' ? editingMeta.id : 'AUTO-GENERATED IMMUTABLE ID'}</span>
                <span>REVISION: v{modalMode === 'edit' ? editingMeta.revision : 1}</span>
              </div>

              {modalError && (
                <div
                  role="alert"
                  style={{
                    padding: '0.75rem 0.9rem',
                    background: '#241212',
                    border: '1px solid #5c2323',
                    borderLeft: '3px solid #f87171',
                    borderRadius: '2px',
                    color: '#fca5a5',
                    fontSize: '0.76rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                  }}
                >
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Device Name + Hostel Group */}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.9rem' }}>
                <div>
                  <label className="input-label" htmlFor="hostel_dev_name">
                    DEVICE NAME <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <input
                    id="hostel_dev_name"
                    type="text"
                    className="input-tech"
                    value={formData.name}
                    onChange={(e) => {
                      setFormData({ ...formData, name: e.target.value });
                      if (formErrors.name) setFormErrors({ ...formErrors, name: null });
                    }}
                    placeholder="e.g. BH1 DOOR 1"
                    style={{
                      backgroundColor: '#0a0a0a',
                      borderColor: formErrors.name ? '#7f1d1d' : '#222',
                    }}
                  />
                  {formErrors.name && (
                    <span style={{ color: '#f87171', fontSize: '0.67rem', fontWeight: 700, marginTop: '0.25rem', display: 'block' }}>
                      {formErrors.name}
                    </span>
                  )}
                </div>

                <div>
                  <label className="input-label" htmlFor="hostel_dev_group">
                    HOSTEL GROUP <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <select
                    id="hostel_dev_group"
                    className="input-tech"
                    value={formData.hostel_group}
                    onChange={(e) => {
                      setFormData({ ...formData, hostel_group: e.target.value });
                      if (formErrors.hostel_group) setFormErrors({ ...formErrors, hostel_group: null });
                    }}
                    style={{
                      backgroundColor: '#0a0a0a',
                      borderColor: formErrors.hostel_group ? '#7f1d1d' : '#222',
                    }}
                  >
                    {hostelGroups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* IP Address & Port */}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.9rem' }}>
                <div>
                  <label className="input-label" htmlFor="hostel_dev_ip">
                    IP ADDRESS <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <input
                    id="hostel_dev_ip"
                    type="text"
                    className="input-tech"
                    value={formData.ip_address}
                    onChange={(e) => {
                      setFormData({ ...formData, ip_address: e.target.value });
                      setConnectionResult(null);
                      if (formErrors.ip_address) setFormErrors({ ...formErrors, ip_address: null });
                    }}
                    placeholder="172.16.31.108"
                    style={{
                      backgroundColor: '#0a0a0a',
                      fontFamily: 'monospace',
                      borderColor: formErrors.ip_address ? '#7f1d1d' : '#222',
                    }}
                  />
                  {formErrors.ip_address && (
                    <span style={{ color: '#f87171', fontSize: '0.67rem', fontWeight: 700, marginTop: '0.25rem', display: 'block' }}>
                      {formErrors.ip_address}
                    </span>
                  )}
                </div>

                <div>
                  <label className="input-label" htmlFor="hostel_dev_port">
                    PORT <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <input
                    id="hostel_dev_port"
                    type="number"
                    min="1"
                    max="65535"
                    className="input-tech"
                    value={formData.port}
                    onChange={(e) => {
                      setFormData({ ...formData, port: e.target.value });
                      setConnectionResult(null);
                      if (formErrors.port) setFormErrors({ ...formErrors, port: null });
                    }}
                    style={{
                      backgroundColor: '#0a0a0a',
                      fontFamily: 'monospace',
                      borderColor: formErrors.port ? '#7f1d1d' : '#222',
                    }}
                  />
                  {formErrors.port && (
                    <span style={{ color: '#f87171', fontSize: '0.67rem', fontWeight: 700, marginTop: '0.25rem', display: 'block' }}>
                      {formErrors.port}
                    </span>
                  )}
                </div>
              </div>

              {/* Test Connection Bar */}
              <div
                style={{
                  background: '#0a0a0a',
                  border: '1px solid #222',
                  padding: '0.8rem 0.95rem',
                  borderRadius: '2px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
                  {testingConnection ? (
                    <RefreshCw className="hostel-spin" size={15} color="#888" />
                  ) : connectionResult ? (
                    connectionResult.online ? (
                      <Wifi size={15} color="#4ade80" />
                    ) : (
                      <WifiOff size={15} color="#f87171" />
                    )
                  ) : (
                    <Activity size={15} color="#666" />
                  )}
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: connectionResult
                        ? connectionResult.online
                          ? '#4ade80'
                          : '#f87171'
                        : '#888',
                    }}
                  >
                    {testingConnection
                      ? 'TESTING REACHABILITY...'
                      : connectionResult
                      ? connectionResult.message
                      : 'TEST REACHABILITY BEFORE SAVING'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConnection || !formData.ip_address.trim()}
                  style={{
                    padding: '0.42rem 0.85rem',
                    background: '#1a1a1a',
                    border: '1px solid #333',
                    color: '#fff',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    letterSpacing: '0.07em',
                    borderRadius: '2px',
                    cursor: testingConnection || !formData.ip_address.trim() ? 'not-allowed' : 'pointer',
                    opacity: testingConnection || !formData.ip_address.trim() ? 0.5 : 1,
                  }}
                >
                  TEST CONNECTION
                </button>
              </div>

              {/* Mapped Class / Classes Multi-Select */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                  <label className="input-label" style={{ margin: 0 }}>
                    MAPPED CLASS / CLASSES <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <span style={{ fontSize: '0.65rem', color: '#888', fontWeight: 700 }}>
                    {formData.selectedSheets.length} SELECTED
                  </span>
                </div>

                {/* Selected Chips */}
                <div
                  style={{
                    minHeight: '42px',
                    background: '#0a0a0a',
                    border: `1px solid ${formErrors.sheets ? '#7f1d1d' : '#222'}`,
                    padding: '0.45rem',
                    borderRadius: '2px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.35rem',
                    alignItems: 'center',
                    marginBottom: '0.6rem',
                  }}
                >
                  {formData.selectedSheets.length > 0 ? (
                    formData.selectedSheets.map((s) => (
                      <span
                        key={s}
                        style={{
                          background: '#1a1a1a',
                          border: '1px solid #333',
                          color: '#fff',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.48rem',
                          borderRadius: '2px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        {s}
                        <button
                          type="button"
                          aria-label={`Remove ${s}`}
                          onClick={() => toggleSheet(s)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#888',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'inline-flex',
                          }}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))
                  ) : (
                    <span style={{ color: '#555', fontSize: '0.7rem', fontStyle: 'italic', paddingLeft: '0.25rem' }}>
                      No classes selected yet. Choose one or more from the list below.
                    </span>
                  )}
                </div>

                {formErrors.sheets && (
                  <span style={{ color: '#f87171', fontSize: '0.67rem', fontWeight: 700, marginBottom: '0.45rem', display: 'block' }}>
                    {formErrors.sheets}
                  </span>
                )}

                {/* Filter Classes */}
                <div style={{ position: 'relative', marginBottom: '0.45rem' }}>
                  <Search
                    size={13}
                    color="#666"
                    style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)' }}
                  />
                  <input
                    type="text"
                    aria-label="Filter available classes"
                    className="input-tech"
                    value={classFilterQuery}
                    onChange={(e) => setClassFilterQuery(e.target.value)}
                    placeholder="Filter available classes..."
                    style={{
                      paddingLeft: '2.1rem',
                      paddingTop: '0.42rem',
                      paddingBottom: '0.42rem',
                      fontSize: '0.74rem',
                      backgroundColor: '#0f0f0f',
                      borderColor: '#222',
                    }}
                  />
                </div>

                {/* Toggle Pill List */}
                <div
                  style={{
                    maxHeight: '145px',
                    overflowY: 'auto',
                    background: '#0a0a0a',
                    border: '1px solid #222',
                    borderRadius: '2px',
                    padding: '0.45rem',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.35rem',
                  }}
                >
                  {filteredModalSheets.length > 0 ? (
                    filteredModalSheets.map((sheetName) => {
                      const isSel = formData.selectedSheets.includes(sheetName);
                      return (
                        <button
                          key={sheetName}
                          type="button"
                          onClick={() => toggleSheet(sheetName)}
                          style={{
                            padding: '0.28rem 0.55rem',
                            background: isSel ? '#fff' : '#141414',
                            border: isSel ? '1px solid #fff' : '1px solid #262626',
                            color: isSel ? '#000' : '#888',
                            fontSize: '0.69rem',
                            fontWeight: 700,
                            borderRadius: '2px',
                            cursor: 'pointer',
                          }}
                        >
                          {isSel ? `✓ ${sheetName}` : `+ ${sheetName}`}
                        </button>
                      );
                    })
                  ) : (
                    <span style={{ color: '#666', fontSize: '0.72rem', padding: '0.5rem' }}>No matching class sheets.</span>
                  )}
                </div>
              </div>

              {/* Enabled Checkbox */}
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: '#ccc', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(formData.is_enabled)}
                  onChange={(e) => setFormData({ ...formData, is_enabled: e.target.checked })}
                />
                <span>Device Enabled in Registry &amp; Automation Scope</span>
              </label>

              {/* Modal Actions */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.75rem',
                  justifyContent: 'flex-end',
                  paddingTop: '0.9rem',
                  borderTop: '1px solid #222',
                }}
              >
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  style={{
                    padding: '0.6rem 1.15rem',
                    background: 'transparent',
                    border: '1px solid #333',
                    color: '#bbb',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    borderRadius: '2px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '0.6rem 1.55rem',
                    background: '#fff',
                    color: '#000',
                    border: 'none',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    letterSpacing: '0.06em',
                    borderRadius: '2px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                  }}
                >
                  {submitting && <RefreshCw className="hostel-spin" size={14} />}
                  <span>
                    {submitting
                      ? modalMode === 'add'
                        ? 'SAVING...'
                        : 'UPDATING...'
                      : modalMode === 'add'
                      ? 'ADD DEVICE'
                      : 'SAVE CHANGES'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revisions Modal */}
      <HostelModal
        open={Boolean(revisionsModal)}
        title={`Configuration Revision History — ${revisionsModal?.device_id || ''}`}
        onClose={() => setRevisionsModal(null)}
        maxWidth="680px"
      >
        {revisionsModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {revisionsModal.revisions.map((rev) => (
              <div
                key={rev.id}
                style={{ padding: '0.75rem', background: '#121212', border: '1px solid #2b2b2b', borderRadius: '4px', fontSize: '0.8rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                  <strong>
                    v{rev.revision} • {rev.change_type}
                  </strong>
                  <span style={{ color: '#9ca3af' }}>
                    {rev.actor_username || 'system'} • {rev.created_at}
                  </span>
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', color: '#9ca3af', fontSize: '0.74rem' }}>
                  {JSON.stringify(rev.diff || rev.snapshot, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </HostelModal>

      {/* Deactivate Confirmation Modal */}
      <HostelModal
        open={Boolean(deleteTarget)}
        title={`Deactivate Device: ${deleteTarget?.name || ''}`}
        onClose={() => !deleting && setDeleteTarget(null)}
        maxWidth="450px"
      >
        {deleteError && (
          <div
            role="alert"
            style={{
              padding: '0.7rem',
              background: '#241212',
              border: '1px solid #5c2323',
              color: '#fca5a5',
              fontSize: '0.78rem',
              borderRadius: '3px',
              marginBottom: '0.85rem',
            }}
          >
            {deleteError}
          </div>
        )}
        <p style={{ fontSize: '0.84rem', color: '#d1d5db', lineHeight: 1.5 }}>
          Deactivating marks device <code>{deleteTarget?.id}</code> (Rev v{deleteTarget?.revision}) inactive while preserving historical attendance and audit history.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1rem' }}>
          <button type="button" className="btn-solid" disabled={deleting} onClick={() => setDeleteTarget(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-solid"
            style={{ background: '#7f1d1d', color: '#fff' }}
            disabled={deleting}
            onClick={handleConfirmDelete}
          >
            {deleting ? 'Deactivating...' : 'Confirm Deactivate'}
          </button>
        </div>
      </HostelModal>
    </div>
  );
}
