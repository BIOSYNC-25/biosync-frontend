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
  const [hostelGroupObjects, setHostelGroupObjects] = useState([]);
  const [hostelGroups, setHostelGroups] = useState(['BH1', 'BH2', 'GH1', 'GH2']);

  // Manage Groups Sub-Panel State
  const [manageGroupsOpen, setManageGroupsOpen] = useState(false);
  const [newGroupCode, setNewGroupCode] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [groupActionLoading, setGroupActionLoading] = useState(false);
  const [groupPanelError, setGroupPanelError] = useState('');
  const [groupPanelNotice, setGroupPanelNotice] = useState('');
  const [editingGroup, setEditingGroup] = useState(null); // { id, revision, code, originalCode, display_name, hasSheets, renameWorksheets, confirmMigration }
  const [deletingGroup, setDeletingGroup] = useState(null); // { id, revision, code, deviceCount, reassignTo }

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
        hostelApi.get('/api/data/hostels?scope=device_assignment'),
      ]);
      const loadedDevices = devRes.items || [];
      setDevices(loadedDevices);
      setRegistryStatus(regRes || null);
      const sheets = (wsRes.items || [])
        .filter((w) => w.is_operational !== false && w.is_active !== false)
        .map((w) => w.worksheet_name);
      setAvailableWorksheets(sheets);
      const groupObjs = hgRes.items || [];
      setHostelGroupObjects(groupObjs);
      const assignableCodes = groupObjs.map((g) => g.code);
      const deviceGroupCodes = loadedDevices.map((d) => d.hostel_group).filter(Boolean);
      const mergedGroups = Array.from(new Set([...assignableCodes, ...deviceGroupCodes]));
      if (mergedGroups.length > 0) setHostelGroups(mergedGroups);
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
      if (!modalMode && !deleteTarget && !revisionsModal && !manageGroupsOpen) {
        loadData();
      }
    },
    onDeviceRegistryChanged: () => {
      if (!modalMode && !deleteTarget && !revisionsModal && !manageGroupsOpen) {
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
    if (submitting || groupActionLoading) return;
    setModalMode(null);
    setModalError('');
    setFormErrors({});
    setConnectionResult(null);
  };

  const openManageGroups = () => {
    setGroupPanelError('');
    setGroupPanelNotice('');
    setEditingGroup(null);
    setDeletingGroup(null);
    setManageGroupsOpen(true);
  };

  const refreshGroupsAndPreserveForm = async (selectGroupCode = null, oldCode = null) => {
    const [hgRes, devRes] = await Promise.all([
      hostelApi.get('/api/data/hostels?scope=device_assignment', { bypassEtag: true }),
      hostelApi.get('/api/devices', { bypassEtag: true }),
    ]);
    const groupObjs = hgRes.items || [];
    const loadedDevices = devRes.items || [];
    setHostelGroupObjects(groupObjs);
    setDevices(loadedDevices);
    const mergedGroups = Array.from(
      new Set([...groupObjs.map((g) => g.code), ...loadedDevices.map((d) => d.hostel_group).filter(Boolean)])
    );
    if (mergedGroups.length > 0) setHostelGroups(mergedGroups);

    setFormData((prev) => {
      let nextGroup = prev.hostel_group;
      if (selectGroupCode && (!oldCode || prev.hostel_group === oldCode || modalMode)) {
        nextGroup = selectGroupCode;
      } else if (mergedGroups.length > 0 && !mergedGroups.includes(prev.hostel_group)) {
        nextGroup = mergedGroups[0];
      }
      return { ...prev, hostel_group: nextGroup };
    });
    if (oldCode && selectGroupCode && hostelFilter === oldCode) {
      setHostelFilter(selectGroupCode);
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (groupActionLoading) return;
    const code = newGroupCode.trim().toUpperCase();
    const displayName = (newGroupName.trim() || code);
    if (code.length < 2) {
      setGroupPanelError('Group code must be at least 2 characters.');
      return;
    }
    setGroupActionLoading(true);
    setGroupPanelError('');
    setGroupPanelNotice('');
    try {
      const res = await hostelApi.post('/api/data/hostels', {
        code,
        display_name: displayName,
        is_device_assignable: true,
        is_active: false,
      });
      const created = res.hostel;
      setNewGroupCode('');
      setNewGroupName('');
      await refreshGroupsAndPreserveForm(created.code, null);
      setGroupPanelNotice(`Created Hostel group '${created.code}' and selected it for device assignment.`);
    } catch (err) {
      setGroupPanelError(err?.message || 'Unable to create Hostel group.');
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleSaveEditGroup = async (e) => {
    e.preventDefault();
    if (!editingGroup || groupActionLoading) return;
    const code = editingGroup.code.trim().toUpperCase();
    const displayName = editingGroup.display_name.trim();
    if (code.length < 2 || displayName.length < 2) {
      setGroupPanelError('Group code and display name must each be at least 2 characters.');
      return;
    }
    setGroupActionLoading(true);
    setGroupPanelError('');
    setGroupPanelNotice('');
    try {
      const res = await hostelApi.put(`/api/data/hostels/${encodeURIComponent(editingGroup.id)}`, {
        expected_revision: editingGroup.revision,
        code,
        display_name: displayName,
        rename_worksheets: Boolean(editingGroup.renameWorksheets),
        confirm_migration: Boolean(editingGroup.confirmMigration),
      });
      const updated = res.hostel;
      const oldCode = editingGroup.originalCode;
      setEditingGroup(null);
      await refreshGroupsAndPreserveForm(
        formData.hostel_group === oldCode ? updated.code : null,
        oldCode
      );
      setGroupPanelNotice(`Updated Hostel group '${updated.code}' (${updated.display_name}, v${updated.revision}).`);
    } catch (err) {
      setGroupPanelError(err?.message || 'Unable to update Hostel group.');
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleDeleteOrArchiveGroup = async () => {
    if (!deletingGroup || groupActionLoading) return;
    if (deletingGroup.deviceCount > 0 && !deletingGroup.reassignTo) {
      setGroupPanelError('Select a target Hostel group to reassign dependent devices.');
      return;
    }
    setGroupActionLoading(true);
    setGroupPanelError('');
    setGroupPanelNotice('');
    try {
      const params = new URLSearchParams({ expected_revision: String(deletingGroup.revision) });
      if (deletingGroup.reassignTo) params.set('reassign_devices_to', deletingGroup.reassignTo);
      const res = await hostelApi.delete(
        `/api/data/hostels/${encodeURIComponent(deletingGroup.id)}?${params.toString()}`
      );
      const removedCode = deletingGroup.code;
      const targetCode = res.reassigned_devices_to || '';
      setDeletingGroup(null);
      await refreshGroupsAndPreserveForm(
        formData.hostel_group === removedCode ? targetCode : null,
        removedCode
      );
      setGroupPanelNotice(
        `Group '${removedCode}' ${String(res.action || 'REMOVED').toLowerCase()}` +
          (res.reassigned_device_count ? ` (${res.reassigned_device_count} device(s) reassigned to ${targetCode}).` : '.')
      );
    } catch (err) {
      setGroupPanelError(err?.message || 'Unable to remove or archive Hostel group.');
    } finally {
      setGroupActionLoading(false);
    }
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
            onClick={openManageGroups}
            style={{
              padding: '0.48rem 0.85rem',
              background: '#141414',
              border: '1px solid #2a2a2a',
              color: '#ddd',
              borderRadius: '2px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
            }}
          >
            <span>MANAGE GROUPS</span>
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
                      const isUnmapped = !dev.worksheets || dev.worksheets.length === 0;
                      const noActiveSheets = !isUnmapped && activeSheets.length === 0;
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
                          {isUnmapped && (
                            <HostelBadge tone="warning">
                              UNMAPPED
                            </HostelBadge>
                          )}
                          {noActiveSheets && (
                            <HostelBadge tone="warning">
                              NO ACTIVE WORKSHEETS
                            </HostelBadge>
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
              <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: '0.9rem' }}>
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
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem', gap: '0.4rem', flexWrap: 'nowrap' }}>
                    <label className="input-label" htmlFor="hostel_dev_group" style={{ margin: 0, whiteSpace: 'nowrap' }}>
                      HOSTEL GROUP <span style={{ color: '#f87171' }}>*</span>
                    </label>
                    <button
                      type="button"
                      onClick={openManageGroups}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#93c5fd',
                        fontSize: '0.64rem',
                        fontWeight: 800,
                        letterSpacing: '0.05em',
                        cursor: 'pointer',
                        padding: 0,
                        whiteSpace: 'nowrap',
                        textDecoration: 'underline',
                      }}
                    >
                      MANAGE GROUPS
                    </button>
                  </div>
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
                    {hostelGroups.map((g) => {
                      const obj = hostelGroupObjects.find((x) => x.code === g);
                      const label = obj
                        ? `${obj.code}${!obj.has_active_worksheets ? ' (No active sheets)' : ''}`
                        : g;
                      return (
                        <option key={g} value={g}>
                          {label}
                        </option>
                      );
                    })}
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
                    MAPPED CLASS / CLASSES <span style={{ color: '#777', fontWeight: 700 }}>(OPTIONAL)</span>
                  </label>
                  <span style={{ fontSize: '0.65rem', color: formData.selectedSheets.length === 0 ? '#d69e2e' : '#888', fontWeight: 700 }}>
                    {formData.selectedSheets.length === 0 ? 'UNMAPPED (MAP LATER)' : `${formData.selectedSheets.length} SELECTED`}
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
                    <span style={{ color: '#888', fontSize: '0.7rem', fontStyle: 'italic', paddingLeft: '0.25rem' }}>
                      No mapped classes yet. You can save this device unmapped and assign worksheets later.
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

      {/* Manage Independent Hostel Groups Modal (preserves open Add/Edit Device form inputs) */}
      <HostelModal
        open={manageGroupsOpen}
        title="Manage Registered Hostel Groups"
        onClose={() => !groupActionLoading && setManageGroupsOpen(false)}
        maxWidth="660px"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <p style={{ margin: 0, fontSize: '0.75rem', color: '#9ca3af', lineHeight: 1.5 }}>
            Independent Hostel group registry for biometric device assignment. Groups without Excel sheets remain assignable here without affecting active Student Management or current-day report scopes.
          </p>

          {groupPanelError && (
            <div role="alert" style={{ padding: '0.65rem 0.8rem', background: '#241212', border: '1px solid #5c2323', borderLeft: '3px solid #f87171', color: '#fca5a5', fontSize: '0.75rem', borderRadius: '2px' }}>
              {groupPanelError}
            </div>
          )}
          {groupPanelNotice && (
            <div role="status" style={{ padding: '0.65rem 0.8rem', background: '#0e2014', border: '1px solid #22543d', borderLeft: '3px solid #4ade80', color: '#86efac', fontSize: '0.75rem', borderRadius: '2px' }}>
              {groupPanelNotice}
            </div>
          )}

          {/* Create Group Form */}
          <form
            onSubmit={handleCreateGroup}
            style={{
              background: '#0a0a0a',
              border: '1px solid #222',
              padding: '0.85rem',
              borderRadius: '2px',
              display: 'grid',
              gridTemplateColumns: '1fr 1.6fr auto',
              gap: '0.6rem',
              alignItems: 'end',
            }}
          >
            <div>
              <label className="input-label" htmlFor="hg_new_code">NEW GROUP CODE</label>
              <input
                id="hg_new_code"
                type="text"
                className="input-tech"
                value={newGroupCode}
                onChange={(e) => setNewGroupCode(e.target.value.toUpperCase())}
                placeholder="e.g. BH3 or PG-1"
                style={{ backgroundColor: '#121212', borderColor: '#2a2a2a', fontFamily: 'monospace' }}
              />
            </div>
            <div>
              <label className="input-label" htmlFor="hg_new_name">DISPLAY LABEL</label>
              <input
                id="hg_new_name"
                type="text"
                className="input-tech"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Boys Hostel 3"
                style={{ backgroundColor: '#121212', borderColor: '#2a2a2a' }}
              />
            </div>
            <button
              type="submit"
              disabled={groupActionLoading}
              style={{
                padding: '0.56rem 0.95rem',
                background: '#fff',
                color: '#000',
                border: 'none',
                borderRadius: '2px',
                fontSize: '0.72rem',
                fontWeight: 900,
                letterSpacing: '0.06em',
                cursor: groupActionLoading ? 'wait' : 'pointer',
              }}
            >
              CREATE GROUP
            </button>
          </form>

          {/* Edit Group Subform */}
          {editingGroup && (
            <form
              onSubmit={handleSaveEditGroup}
              style={{
                background: '#121212',
                border: '1px solid #333',
                padding: '0.85rem',
                borderRadius: '2px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#fff' }}>
                EDIT HOSTEL GROUP: <span style={{ fontFamily: 'monospace' }}>{editingGroup.originalCode}</span> (v{editingGroup.revision})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '0.6rem' }}>
                <div>
                  <label className="input-label" htmlFor="hg_edit_code">GROUP CODE</label>
                  <input
                    id="hg_edit_code"
                    type="text"
                    className="input-tech"
                    value={editingGroup.code}
                    onChange={(e) => setEditingGroup({ ...editingGroup, code: e.target.value.toUpperCase() })}
                    style={{ backgroundColor: '#0a0a0a', borderColor: '#2a2a2a', fontFamily: 'monospace' }}
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="hg_edit_name">DISPLAY LABEL</label>
                  <input
                    id="hg_edit_name"
                    type="text"
                    className="input-tech"
                    value={editingGroup.display_name}
                    onChange={(e) => setEditingGroup({ ...editingGroup, display_name: e.target.value })}
                    style={{ backgroundColor: '#0a0a0a', borderColor: '#2a2a2a' }}
                  />
                </div>
              </div>
              {editingGroup.hasSheets && editingGroup.code.trim().toUpperCase() !== editingGroup.originalCode && (
                <div style={{ fontSize: '0.72rem', color: '#fcd34d', background: '#1c1810', border: '1px solid #543d28', padding: '0.55rem 0.7rem', borderRadius: '2px', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <span>
                    Active Excel worksheets exist under {editingGroup.originalCode}. To avoid silent Excel mutation, confirm coordinated prefix migration or edit Display Label only:
                  </span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editingGroup.renameWorksheets && editingGroup.confirmMigration)}
                      onChange={(e) =>
                        setEditingGroup({
                          ...editingGroup,
                          renameWorksheets: e.target.checked,
                          confirmMigration: e.target.checked,
                        })
                      }
                    />
                    <span>Coordinated Excel worksheet prefix &amp; roster migration</span>
                  </label>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  style={{ padding: '0.42rem 0.8rem', background: 'transparent', border: '1px solid #333', color: '#bbb', fontSize: '0.7rem', fontWeight: 700, borderRadius: '2px', cursor: 'pointer' }}
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={groupActionLoading}
                  style={{ padding: '0.42rem 0.9rem', background: '#fff', border: 'none', color: '#000', fontSize: '0.7rem', fontWeight: 900, borderRadius: '2px', cursor: 'pointer' }}
                >
                  SAVE GROUP
                </button>
              </div>
            </form>
          )}

          {/* Safe Delete / Reassign Subform */}
          {deletingGroup && (
            <div
              style={{
                background: '#1c1212',
                border: '1px solid #5c2323',
                padding: '0.85rem',
                borderRadius: '2px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#fca5a5' }}>
                REMOVE / ARCHIVE GROUP: {deletingGroup.code}
              </div>
              {deletingGroup.deviceCount > 0 ? (
                <div>
                  <p style={{ margin: '0 0 0.45rem 0', fontSize: '0.74rem', color: '#e5e7eb' }}>
                    {deletingGroup.deviceCount} registered device(s) belong to <strong>{deletingGroup.code}</strong>. Select a target group to safely reassign them (preserving mappings &amp; authorizations):
                  </p>
                  <select
                    aria-label="Reassign dependent devices to group"
                    className="input-tech"
                    value={deletingGroup.reassignTo}
                    onChange={(e) => setDeletingGroup({ ...deletingGroup, reassignTo: e.target.value })}
                    style={{ backgroundColor: '#0a0a0a', borderColor: '#333' }}
                  >
                    <option value="">Select target group...</option>
                    {hostelGroupObjects
                      .filter((g) => g.code !== deletingGroup.code && !g.is_archived)
                      .map((g) => (
                        <option key={g.id} value={g.code}>
                          {g.code} — {g.display_name}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: '0.74rem', color: '#e5e7eb' }}>
                  Confirm removing unused group <strong>{deletingGroup.code}</strong> (historical records, if any, are preserved safely by archival).
                </p>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setDeletingGroup(null)}
                  style={{ padding: '0.42rem 0.8rem', background: 'transparent', border: '1px solid #333', color: '#bbb', fontSize: '0.7rem', fontWeight: 700, borderRadius: '2px', cursor: 'pointer' }}
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  disabled={groupActionLoading}
                  onClick={handleDeleteOrArchiveGroup}
                  style={{ padding: '0.42rem 0.9rem', background: '#7f1d1d', border: 'none', color: '#fff', fontSize: '0.7rem', fontWeight: 900, borderRadius: '2px', cursor: 'pointer' }}
                >
                  CONFIRM REMOVE
                </button>
              </div>
            </div>
          )}

          {/* Existing Registered Groups Table */}
          <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid #222', borderRadius: '2px', background: '#0a0a0a' }}>
            {hostelGroupObjects.map((g) => (
              <div
                key={g.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.6rem 0.8rem',
                  borderBottom: '1px solid #1a1a1a',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <strong style={{ color: '#fff', fontSize: '0.78rem', fontFamily: 'monospace' }}>{g.code}</strong>
                    <span style={{ color: '#ccc', fontSize: '0.74rem' }}>{g.display_name}</span>
                    <HostelBadge tone={g.has_active_worksheets ? 'success' : 'neutral'}>
                      {g.has_active_worksheets ? `${g.worksheet_count} ACTIVE SHEETS` : 'NO ACTIVE SHEETS'}
                    </HostelBadge>
                    <HostelBadge tone="neutral">{g.device_count || 0} DEVICES</HostelBadge>
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#666', fontFamily: 'monospace' }}>
                    {g.id} • v{g.revision}
                  </div>
                </div>
                <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    aria-label={`Edit group ${g.code}`}
                    onClick={() => {
                      setGroupPanelError('');
                      setGroupPanelNotice('');
                      setDeletingGroup(null);
                      setEditingGroup({
                        id: g.id,
                        revision: g.revision,
                        code: g.code,
                        originalCode: g.code,
                        display_name: g.display_name,
                        hasSheets: Boolean(g.has_active_worksheets),
                        renameWorksheets: false,
                        confirmMigration: false,
                      });
                    }}
                    style={{ padding: '0.3rem 0.55rem', background: 'transparent', border: '1px solid #333', color: '#ccc', fontSize: '0.67rem', fontWeight: 700, borderRadius: '2px', cursor: 'pointer' }}
                  >
                    RENAME
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove group ${g.code}`}
                    disabled={Boolean(g.has_active_worksheets)}
                    title={g.has_active_worksheets ? 'Remove active worksheets before deleting group' : 'Remove or archive Hostel group'}
                    onClick={() => {
                      setGroupPanelError('');
                      setGroupPanelNotice('');
                      setEditingGroup(null);
                      setDeletingGroup({
                        id: g.id,
                        revision: g.revision,
                        code: g.code,
                        deviceCount: g.device_count || 0,
                        reassignTo: '',
                      });
                    }}
                    style={{
                      padding: '0.3rem 0.55rem',
                      background: g.has_active_worksheets ? '#141414' : '#241212',
                      border: `1px solid ${g.has_active_worksheets ? '#262626' : '#4a2222'}`,
                      color: g.has_active_worksheets ? '#555' : '#f87171',
                      fontSize: '0.67rem',
                      fontWeight: 700,
                      borderRadius: '2px',
                      cursor: g.has_active_worksheets ? 'not-allowed' : 'pointer',
                    }}
                  >
                    DELETE
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </HostelModal>
    </div>
  );
}
