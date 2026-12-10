import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../utils/api';
import { useAdaptivePolling } from '../utils/useAdaptivePolling';
import {
  Network,
  Search,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  X,
  Activity,
  Wifi,
  WifiOff,
  Layers,
  Server
} from 'lucide-react';

export default function DeviceManagementPage() {
  const [devices, setDevices] = useState([]);
  const [classSheets, setClassSheets] = useState([]);
  const [deleteLocked, setDeleteLocked] = useState(false);
  const [automationRunning, setAutomationRunning] = useState(false);
  const [historicalRecoveryActive, setHistoricalRecoveryActive] = useState(false);
  const [registryRevision, setRegistryRevision] = useState(null);
  const [registryUpdatedAt, setRegistryUpdatedAt] = useState(null);
  const [activeOperations, setActiveOperations] = useState([]);
  const [admsWarnings, setAdmsWarnings] = useState([]);
  const [saveWarnings, setSaveWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [notification, setNotification] = useState({ type: '', text: '' });

  // Modal State for Add / Edit
  const [modalMode, setModalMode] = useState(null); // 'add' | 'edit' | null
  const [editingOriginalName, setEditingOriginalName] = useState('');
  const [editingMeta, setEditingMeta] = useState({
    deviceId: '',
    configRevision: null,
    updatedAt: null,
    inFlight: false,
  });
  const [formData, setFormData] = useState({
    name: '',
    ip: '',
    port: 4370,
    selectedSheets: [],
  });
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Class Sheet Search within Modal
  const [classFilterQuery, setClassFilterQuery] = useState('');

  // Connection Test State
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState(null); // { online: bool, message: string }

  // Delete Confirmation Modal & Pending Cleanup / Tombstone State
  const [deletingDevice, setDeletingDevice] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteModalNotice, setDeleteModalNotice] = useState('');
  const [cancellingId, setCancellingId] = useState('');
  const [pendingCleanup, setPendingCleanup] = useState([]);
  const [deletedTombstones, setDeletedTombstones] = useState([]);
  const [showArchive, setShowArchive] = useState(false);
  const [restoringId, setRestoringId] = useState('');
  const [backendSafeDeleteSupported, setBackendSafeDeleteSupported] = useState(true);
  const [deleteOutcome, setDeleteOutcome] = useState(null); // { state: 'DELETED' | 'REMOVAL_PENDING_CLEANUP' | 'FAILED', title, detail }

  const prevPendingIdsRef = React.useRef([]);

  const showNotification = (type, text, durationMs = 5500) => {
    setNotification({ type, text });
    setTimeout(() => {
      setNotification((curr) => (curr.text === text ? { type: '', text: '' } : curr));
    }, durationMs);
  };

  const getAdminHeaders = () => {
    const adminUser =
      (typeof window !== 'undefined' && localStorage.getItem('biosync_admin_user')) || 'ADMIN';
    const userRole =
      (typeof window !== 'undefined' && localStorage.getItem('biosync_role')) || 'admin';
    return {
      'X-Biosync-Role': userRole,
      'X-Admin-User': adminUser,
    };
  };

  // Fetch Devices and Runtime/Revision Status
  const fetchDevices = useCallback(async (silent = false, { signal } = {}) => {
    try {
      if (!silent) setLoading(true);
      const data = await api.get('/devices', { signal });
      if (data && typeof data === 'object') {
        const nextDevices = Array.isArray(data.devices) ? data.devices : [];
        const nextPending = Array.isArray(data.pending_cleanup)
          ? data.pending_cleanup
          : Array.isArray(data.pending_deletions)
            ? data.pending_deletions
            : [];
        const nextPendingIds = nextPending.map((p) => p.device_id);
        const nextTombstones = Array.isArray(data.deleted_tombstones) ? data.deleted_tombstones : [];
        const supportsSafeDelete = Boolean(
          data.capabilities?.device_safe_delete || data.delete_locked === false
        );
        setBackendSafeDeleteSupported(supportsSafeDelete);

        // Notify automatically when deferred background cleanup finishes.
        const finishedFromPending = prevPendingIdsRef.current.filter(
          (id) => !nextPendingIds.includes(id)
        );
        if (finishedFromPending.length > 0) {
          const finishedTomb = nextTombstones.find((t) => finishedFromPending.includes(t.device_id));
          const finishedName = finishedTomb?.name || finishedFromPending.join(', ');
          setDeleteOutcome({
            state: 'DELETED',
            title: `CLEANUP COMPLETED — ${finishedName}`,
            detail: `Active operation finished safely and internal deregistration cleanup for "${finishedName}" is complete.`,
          });
          showNotification(
            'success',
            `CLEANUP COMPLETED: "${finishedName}" finished its active operation and internal cleanup succeeded.`,
            7000
          );
        }
        prevPendingIdsRef.current = nextPendingIds;

        setDevices(nextDevices);
        setPendingCleanup(nextPending);
        setDeleteLocked(Boolean(data.delete_locked));
        setAutomationRunning(Boolean(data.automation_running));
        setHistoricalRecoveryActive(Boolean(data.historical_recovery_active));
        setRegistryRevision(data.registry_revision ?? null);
        setRegistryUpdatedAt(data.updated_at ?? null);
        setActiveOperations(Array.isArray(data.active_operations) ? data.active_operations : []);
        setAdmsWarnings(Array.isArray(data.adms_warnings) ? data.adms_warnings : []);
        setDeletedTombstones(nextTombstones);
        return nextDevices;
      }
      return null;
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        if (signal?.aborted) throw err;
        return null;
      }
      console.error('Failed to load biometric devices:', err);
      if (!silent) {
        showNotification('error', err.message || 'Unable to load biometric device registry.');
      }
      return null;
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Fetch Class Sheets for mapping
  const fetchClassSheets = useCallback(async () => {
    try {
      const data = await api.get('/devices/class-sheets');
      if (data && Array.isArray(data.sheets)) {
        setClassSheets(data.sheets);
      }
    } catch (err) {
      console.error('Failed to load class sheets:', err);
      showNotification('error', err.message || 'Unable to load available class mappings.');
    }
  }, []);

  useEffect(() => {
    fetchDevices();
    fetchClassSheets();
  }, [fetchDevices, fetchClassSheets]);

  // Poll cleanly while background cleanup is pending so completion updates promptly
  const hasPendingDeletions = useMemo(
    () => pendingCleanup.length > 0 || devices.some((d) => Boolean(d.pending_deletion)),
    [pendingCleanup, devices]
  );

  const devicePollFetcher = useCallback(
    ({ signal }) => fetchDevices(true, { signal }),
    [fetchDevices]
  );

  useAdaptivePolling({
    fetcher: devicePollFetcher,
    getIntervalMs: () => 3000,
    enabled: hasPendingDeletions,
    runImmediately: false,
    pauseWhenHidden: true,
    baseBackoffMs: 5000,
    maxBackoffMs: 30000,
  });

  // Filtered devices based on search query
  const filteredDevices = useMemo(() => {
    if (!searchQuery.trim()) return devices;
    const q = searchQuery.toLowerCase().trim();

    return devices.filter((dev) => {
      const nameMatch = dev.name?.toLowerCase().includes(q);
      const ipMatch = dev.ip?.toLowerCase().includes(q);
      const portMatch = String(dev.port || '').includes(q);

      let sheetMatch = false;
      if (Array.isArray(dev.sheet)) {
        sheetMatch = dev.sheet.some((s) => s?.toLowerCase().includes(q));
      } else if (typeof dev.sheet === 'string') {
        sheetMatch = dev.sheet.toLowerCase().includes(q);
      }

      return nameMatch || ipMatch || portMatch || sheetMatch;
    });
  }, [devices, searchQuery]);

  // Open Add Device Modal (non-blocking during active automation)
  const handleOpenAddModal = () => {
    setFormData({
      name: '',
      ip: '',
      port: 4370,
      selectedSheets: [],
    });
    setEditingOriginalName('');
    setEditingMeta({ deviceId: '', configRevision: null, updatedAt: null, inFlight: false });
    setFormErrors({});
    setConnectionResult(null);
    setClassFilterQuery('');
    setModalMode('add');
  };

  // Open Edit Device Modal (non-blocking during active automation)
  const handleOpenEditModal = (dev) => {
    const mappedSheets = Array.isArray(dev.sheet)
      ? [...dev.sheet]
      : (dev.sheet ? [dev.sheet] : []);

    setFormData({
      name: dev.name || '',
      ip: dev.ip || '',
      port: dev.port || 4370,
      selectedSheets: mappedSheets,
    });
    setEditingOriginalName(dev.name || '');
    setEditingMeta({
      deviceId: dev.device_id || '',
      configRevision: dev.config_revision ?? 1,
      updatedAt: dev.updated_at || null,
      inFlight: Boolean(dev.in_flight),
    });
    setFormErrors({});
    setConnectionResult(null);
    setClassFilterQuery('');
    setModalMode('edit');
  };

  const handleCloseModal = () => {
    if (submitting) return;
    setModalMode(null);
    setConnectionResult(null);
    setFormErrors({});
  };

  // Class Selection Toggle
  const handleToggleClass = (sheetName) => {
    setFormData((prev) => {
      const current = prev.selectedSheets || [];
      if (current.includes(sheetName)) {
        return {
          ...prev,
          selectedSheets: current.filter((s) => s !== sheetName),
        };
      } else {
        return {
          ...prev,
          selectedSheets: [...current, sheetName],
        };
      }
    });
    if (formErrors.sheets) {
      setFormErrors((prev) => ({ ...prev, sheets: null }));
    }
  };

  const handleRemoveClass = (sheetName) => {
    setFormData((prev) => ({
      ...prev,
      selectedSheets: (prev.selectedSheets || []).filter((s) => s !== sheetName),
    }));
  };

  // Test Connection
  const handleTestConnection = async () => {
    const ip = formData.ip.trim();
    const port = Number(formData.port);

    const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (!ip || !ipRegex.test(ip)) {
      setConnectionResult({
        online: false,
        message: 'Enter a valid IPv4 address before testing.',
      });
      return;
    }

    if (isNaN(port) || port < 1 || port > 65535) {
      setConnectionResult({
        online: false,
        message: 'Port must be between 1 and 65535.',
      });
      return;
    }

    try {
      setTestingConnection(true);
      setConnectionResult(null);

      const res = await api.post('/devices/test-connection', {
        ip: ip,
        port: port,
      });

      if (res && res.online) {
        setConnectionResult({
          online: true,
          message: res.message || 'Device endpoint is reachable (ONLINE)',
        });
      } else {
        setConnectionResult({
          online: false,
          message: res?.message || 'Device endpoint is not reachable (OFFLINE)',
          error: res?.error,
        });
      }
    } catch (err) {
      setConnectionResult({
        online: false,
        message: err.message || 'Connection test failed',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  // Form Validation
  const validateForm = () => {
    const errors = {};
    const name = formData.name.trim();
    const ip = formData.ip.trim();
    const port = Number(formData.port);

    if (!name) {
      errors.name = 'Device name is required.';
    }

    const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (!ip) {
      errors.ip = 'IP address is required.';
    } else if (!ipRegex.test(ip)) {
      errors.ip = 'Invalid IPv4 address format (e.g. 172.16.31.108).';
    }

    if (isNaN(port) || port < 1 || port > 65535) {
      errors.port = 'Port must be a valid integer between 1 and 65535.';
    }

    if (!formData.selectedSheets || formData.selectedSheets.length === 0) {
      errors.sheets = 'At least one mapped class is required.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit Add / Edit Form
  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    const sheetPayload =
      formData.selectedSheets.length === 1
        ? formData.selectedSheets[0]
        : formData.selectedSheets;

    const payload = {
      name: formData.name.trim(),
      ip: formData.ip.trim(),
      port: Number(formData.port),
      sheet: sheetPayload,
    };

    try {
      setSubmitting(true);
      setSaveWarnings([]);

      if (modalMode === 'add') {
        const res = await api.post('/devices', payload);
        showNotification('success', res?.message || 'Device added successfully.');
        if (res?.connectivity_warning) {
          setSaveWarnings([res.connectivity_warning]);
        }
      } else if (modalMode === 'edit') {
        const endpoint = `/devices/${encodeURIComponent(editingOriginalName)}`;
        const editPayload = {
          ...payload,
          expected_revision: editingMeta.configRevision ?? undefined,
        };
        const res = await api.put(endpoint, editPayload);
        const warnings = [];
        if (res?.connectivity_warning) warnings.push(res.connectivity_warning);
        if (res?.adms_binding_warning) warnings.push(res.adms_binding_warning);
        setSaveWarnings(warnings);
        showNotification(
          'success',
          res?.message ||
            'Device configuration saved. Active retrievals will finish using their original settings. New retrieval attempts will use the updated configuration.',
          7000
        );
      }

      setModalMode(null);
      await fetchDevices(true);
    } catch (err) {
      console.error('Save device failed:', err);
      if (err.message && err.message.toLowerCase().includes('conflict')) {
        await fetchDevices(true);
      }
      showNotification('error', err.message || 'Failed to save device configuration.', 7000);
    } finally {
      setSubmitting(false);
    }
  };

  // Open Delete Confirmation (device-specific; never blocked by global automation)
  const handleOpenDelete = (dev) => {
    setDeleteOutcome(null);
    setDeleteModalNotice('');
    setDeletingDevice(dev);
  };

  // Confirm Delete Device (immediate removal on 200 or Stage 1 REMOVAL_PENDING_CLEANUP on 202)
  const handleConfirmDelete = async () => {
    if (!deletingDevice || deleting) return;

    const targetSnapshot = { ...deletingDevice };
    try {
      setDeleting(true);
      setDeleteModalNotice('');
      setDeleteOutcome(null);
      const params = new URLSearchParams();
      if (targetSnapshot.device_id) {
        params.set('device_id', targetSnapshot.device_id);
      }
      if (targetSnapshot.config_revision !== undefined && targetSnapshot.config_revision !== null) {
        params.set('expected_revision', String(targetSnapshot.config_revision));
      }
      const qs = params.toString() ? `?${params.toString()}` : '';
      const endpoint = `/devices/${encodeURIComponent(targetSnapshot.name)}${qs}`;
      const res = await api.request(endpoint, {
        method: 'DELETE',
        headers: getAdminHeaders(),
      });

      const deletedId = res?.device_id || targetSnapshot.device_id;
      const isPendingCleanup =
        res?.status === 'REMOVAL_PENDING_CLEANUP' ||
        res?.status === 'pending_deletion' ||
        Boolean(res?.cleanup_pending);

      // Remove immediately from active local state ONLY after confirmed backend acceptance
      setDevices((prev) =>
        prev.filter((d) =>
          deletedId ? d.device_id !== deletedId : d.name !== targetSnapshot.name
        )
      );

      if (isPendingCleanup) {
        setDeleteOutcome({
          state: 'REMOVAL_PENDING_CLEANUP',
          title: `REMOVED FROM ACTIVE LIST — ${targetSnapshot.name} (CLEANUP PENDING)`,
          detail:
            res?.message ||
            `Device "${targetSnapshot.name}" was removed from active Device Management. Active retrieval will finish safely before internal cleanup completes.`,
        });
        showNotification(
          'info',
          `REMOVED: "${targetSnapshot.name}" excluded from active registration; background cleanup will complete after current retrieval finishes.`,
          7500
        );
      } else {
        setDeleteOutcome({
          state: 'DELETED',
          title: `DELETED — ${targetSnapshot.name}`,
          detail:
            res?.message ||
            'Device successfully deregistered. Existing attendance records and history were preserved.',
        });
        showNotification('success', res?.message || `DELETED: "${targetSnapshot.name}" deregistered.`, 6500);
      }
      setDeletingDevice(null);
      setDeleteModalNotice('');
      await fetchDevices(true);
    } catch (err) {
      console.error('Delete device failed:', err);
      const errMsg = err.message || 'Deletion failed cleanly without removing the device.';
      const isRevConflict = err.detail?.error === 'REVISION_CONFLICT';
      setDeleteOutcome({
        state: 'FAILED',
        title: `FAILED (${err.status || 'ERROR'}) — Could not delete ${targetSnapshot.name}`,
        detail: errMsg,
      });
      showNotification('error', errMsg, 8000);

      // Refresh authoritative device info; never silently retry or remove device locally
      const refreshedList = await fetchDevices(true);
      if (isRevConflict && Array.isArray(refreshedList)) {
        const refreshedTarget = refreshedList.find((d) =>
          targetSnapshot.device_id
            ? d.device_id === targetSnapshot.device_id
            : d.name === targetSnapshot.name
        );
        if (refreshedTarget) {
          setDeletingDevice(refreshedTarget);
          setDeleteModalNotice(
            `${errMsg} Latest saved revision is v${refreshedTarget.config_revision}. Confirm again only if you intend to delete the updated target.`
          );
        } else {
          setDeletingDevice(null);
        }
      } else {
        setDeleteModalNotice(errMsg);
      }
    } finally {
      setDeleting(false);
    }
  };

  // Cancel Pending Deletion while active operation is still in progress
  const handleCancelPendingDelete = async (dev) => {
    if (!dev || cancellingId) return;
    try {
      setCancellingId(dev.device_id || dev.name);
      const qs = dev.device_id ? `?device_id=${encodeURIComponent(dev.device_id)}` : '';
      const res = await api.request(
        `/devices/${encodeURIComponent(dev.name)}/cancel-delete${qs}`,
        {
          method: 'POST',
          headers: getAdminHeaders(),
        }
      );
      setDeleteOutcome(null);
      showNotification('success', res?.message || `Pending deletion cancelled for "${dev.name}".`, 5500);
      await fetchDevices(true);
    } catch (err) {
      showNotification('error', err.message || 'Could not cancel pending deletion.', 6500);
      await fetchDevices(true);
    } finally {
      setCancellingId('');
    }
  };

  // Restore Deleted Tombstone Device preserving original device_id
  const handleRestoreDevice = async (tomb) => {
    if (!tomb?.device_id || restoringId) return;
    try {
      setRestoringId(tomb.device_id);
      const res = await api.request(
        `/devices/tombstones/${encodeURIComponent(tomb.device_id)}/restore`,
        {
          method: 'POST',
          headers: getAdminHeaders(),
          body: JSON.stringify({}),
        }
      );
      showNotification('success', res?.message || `Restored "${tomb.name}" cleanly.`, 6500);
      await fetchDevices(true);
    } catch (err) {
      showNotification('error', err.message || 'Failed to restore deleted device.', 7000);
    } finally {
      setRestoringId('');
    }
  };

  // Filter available classes inside modal
  const filteredClassSheets = useMemo(() => {
    if (!classFilterQuery.trim()) return classSheets;
    const q = classFilterQuery.toLowerCase().trim();
    return classSheets.filter((s) => s.toLowerCase().includes(q));
  }, [classSheets, classFilterQuery]);

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>

      {/* Page Header */}
      <div style={{ borderBottom: '1px solid #222', paddingBottom: '1.5rem', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: '900', color: '#fff', margin: '0 0 0.5rem 0', textTransform: 'uppercase', letterSpacing: '0.15em', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Network size={22} color="#fff" />
            DEVICE MANAGEMENT
          </h1>
          <p style={{ color: '#666', fontSize: '0.75rem', fontWeight: '700', margin: 0, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            BIOMETRIC DEVICE REGISTRY &amp; CLASS SHEET MAPPINGS
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {registryRevision !== null && (
            <div
              title={registryUpdatedAt ? `Last updated: ${registryUpdatedAt}` : 'Registry revision'}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: '#141414', border: '1px solid #222', padding: '0.45rem 0.85rem', borderRadius: '2px' }}
            >
              <span style={{ fontSize: '0.7rem', color: '#4ade80', fontWeight: '800', letterSpacing: '0.05em', fontFamily: 'monospace' }}>
                REGISTRY REV v{registryRevision}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: '#141414', border: '1px solid #222', padding: '0.45rem 0.85rem', borderRadius: '2px' }}>
            <Server size={14} color="#888" />
            <span style={{ fontSize: '0.75rem', color: '#fff', fontWeight: '800', letterSpacing: '0.05em', fontFamily: 'monospace' }}>
              {devices.length} REGISTERED DEVICES
            </span>
          </div>

          <button
            type="button"
            onClick={() => fetchDevices()}
            title="Refresh device registry"
            style={{
              padding: '0.45rem 0.65rem',
              background: '#141414',
              border: '1px solid #222',
              color: '#888',
              borderRadius: '2px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onMouseOver={(e) => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = '#444'; }}
            onMouseOut={(e) => { e.currentTarget.style.color = '#888'; e.currentTarget.style.borderColor = '#222'; }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Non-Blocking Active Automation / Hot-Reload Banner */}
      {(automationRunning || historicalRecoveryActive || activeOperations.length > 0) && (
        <div style={{
          padding: '1.15rem 1.5rem',
          background: '#0f1712',
          border: '1px solid #166534',
          borderLeft: '4px solid #4ade80',
          borderRadius: '2px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '1rem'
        }}>
          <Activity size={20} color="#4ade80" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '0.8rem', fontWeight: '900', color: '#4ade80', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              NON-BLOCKING CONFIGURATION ACTIVE — SAFE HOT-RELOAD &amp; DEVICE DELETION ENABLED
            </div>
            <div style={{ fontSize: '0.75rem', color: '#d4d4d4', marginTop: '0.25rem', lineHeight: '1.45' }}>
              {automationRunning && 'BIOSYNC attendance automation is active. '}
              {historicalRecoveryActive && 'Task 3 historical recovery is active. '}
              Device IPs and settings can be edited safely, and idle devices can be removed immediately without disrupting running retrievals.
              If a device currently has an active SDK/recovery retrieval, deleting it marks it PENDING DELETION and finishes safely once that operation completes.
            </div>
          </div>
        </div>
      )}

      {/* Save / Connectivity / ADMS Binding Warnings */}
      {(saveWarnings.length > 0 || admsWarnings.length > 0) && (
        <div style={{
          padding: '1rem 1.5rem',
          background: '#19150b',
          border: '1px solid #854d0e',
          borderLeft: '4px solid #fbbf24',
          borderRadius: '2px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.9rem'
        }}>
          <AlertTriangle size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {saveWarnings.map((w, idx) => (
              <div key={`sw-${idx}`} style={{ fontSize: '0.75rem', color: '#fde68a', lineHeight: '1.4' }}>
                {w}
              </div>
            ))}
            {admsWarnings.map((aw, idx) => (
              <div key={`aw-${idx}`} style={{ fontSize: '0.72rem', color: '#fcd34d', lineHeight: '1.4' }}>
                <strong>{aw.device}:</strong> {aw.message}
              </div>
            ))}
          </div>
          {saveWarnings.length > 0 && (
            <button
              type="button"
              onClick={() => setSaveWarnings([])}
              style={{ background: 'transparent', border: 'none', color: '#fbbf24', cursor: 'pointer', padding: '0.2rem' }}
              title="Dismiss warning"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {/* Feedback Notification Alert */}
      {notification.text && (
        <div style={{
          padding: '1rem 1.5rem',
          background: notification.type === 'success' ? '#0f1712' : notification.type === 'error' ? '#221111' : '#141720',
          borderLeft: `3px solid ${notification.type === 'success' ? '#4ade80' : notification.type === 'error' ? '#f87171' : '#60a5fa'}`,
          color: notification.type === 'success' ? '#4ade80' : notification.type === 'error' ? '#f87171' : '#93c5fd',
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          fontSize: '0.75rem',
          fontWeight: '700',
          letterSpacing: '0.05em',
          textTransform: 'uppercase',
          borderRadius: '2px'
        }}>
          <div style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: notification.type === 'success' ? '#4ade80' : notification.type === 'error' ? '#f87171' : '#60a5fa'
          }}></div>
          <span style={{ flex: 1 }}>{notification.text}</span>
        </div>
      )}

      {/* Explicit Deletion Result Banner */}
      {deleteOutcome && (
        <div style={{
          padding: '1rem 1.35rem',
          background:
            deleteOutcome.state === 'DELETED'
              ? '#0f1712'
              : (deleteOutcome.state === 'REMOVAL_PENDING_CLEANUP' || deleteOutcome.state === 'PENDING DELETION')
                ? '#19150b'
                : '#221111',
          border: `1px solid ${
            deleteOutcome.state === 'DELETED'
              ? '#166534'
              : (deleteOutcome.state === 'REMOVAL_PENDING_CLEANUP' || deleteOutcome.state === 'PENDING DELETION')
                ? '#854d0e'
                : '#7f1d1d'
          }`,
          borderLeft: `4px solid ${
            deleteOutcome.state === 'DELETED'
              ? '#4ade80'
              : (deleteOutcome.state === 'REMOVAL_PENDING_CLEANUP' || deleteOutcome.state === 'PENDING DELETION')
                ? '#fbbf24'
                : '#f87171'
          }`,
          borderRadius: '2px',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '1rem'
        }}>
          <div>
            <div style={{
              fontSize: '0.75rem',
              fontWeight: '900',
              letterSpacing: '0.08em',
              color:
                deleteOutcome.state === 'DELETED'
                  ? '#4ade80'
                  : (deleteOutcome.state === 'REMOVAL_PENDING_CLEANUP' || deleteOutcome.state === 'PENDING DELETION')
                    ? '#fbbf24'
                    : '#f87171',
            }}>
              {deleteOutcome.title}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#e5e5e5', marginTop: '0.25rem', lineHeight: '1.4' }}>
              {deleteOutcome.detail}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDeleteOutcome(null)}
            style={{ background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', padding: '0.2rem' }}
            title="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Outdated Running Backend Detection Banner */}
      {!backendSafeDeleteSupported && deleteLocked && (
        <div style={{
          padding: '0.95rem 1.35rem',
          background: '#19150b',
          border: '1px solid #854d0e',
          borderLeft: '4px solid #fbbf24',
          borderRadius: '2px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.85rem'
        }}>
          <AlertTriangle size={18} color="#fbbf24" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: '0.75rem', color: '#fde68a', lineHeight: '1.45' }}>
            <strong style={{ color: '#fbbf24', letterSpacing: '0.06em' }}>
              BACKEND RESTART REQUIRED FOR SAFE DEVICE DELETION:
            </strong>{' '}
            The running BIOSYNC backend still reports a global delete lock from an earlier build. Restart the backend safely when active automation/recovery is idle to enable immediate idle deletion.
          </div>
        </div>
      )}

      {/* Stage 2 Background Cleanup Pending Banner */}
      {pendingCleanup.length > 0 && (
        <div style={{
          padding: '1rem 1.35rem',
          background: '#19150b',
          border: '1px solid #854d0e',
          borderLeft: '4px solid #fbbf24',
          borderRadius: '2px',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.75rem', fontWeight: '900', color: '#fbbf24', letterSpacing: '0.08em' }}>
            <RefreshCw size={14} className="animate-spin" />
            <span>REMOVAL_PENDING_CLEANUP — DELETED FROM ACTIVE LIST ({pendingCleanup.length} BACKGROUND CLEANUP)</span>
          </div>
          {pendingCleanup.map((pc) => (
            <div
              key={pc.device_id}
              style={{
                background: '#0a0a0a',
                border: '1px solid #33260c',
                padding: '0.6rem 0.9rem',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.65rem'
              }}
            >
              <div style={{ fontSize: '0.72rem', color: '#e5e5e5' }}>
                <strong>{pc.name}</strong>{' '}
                <span style={{ fontFamily: 'monospace', color: '#999' }}>({pc.device_id} • {pc.ip})</span>
                <div style={{ color: '#fbbf24', fontSize: '0.68rem', marginTop: '0.15rem' }}>
                  Removed from active scheduling; finishing active &apos;{pc.operation_source || 'retrieval'}&apos; operation before final internal cleanup.
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCancelPendingDelete(pc)}
                disabled={cancellingId === (pc.device_id || pc.name)}
                style={{
                  padding: '0.3rem 0.7rem',
                  background: '#221807',
                  border: '1px solid #b45309',
                  color: '#fbbf24',
                  fontSize: '0.65rem',
                  fontWeight: '800',
                  borderRadius: '2px',
                  cursor: 'pointer'
                }}
              >
                {cancellingId === (pc.device_id || pc.name) ? 'CANCELLING...' : 'CANCEL DELETE'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Top Controls Bar: Search & Add Device */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        {/* Search Field */}
        <div style={{ position: 'relative', flex: '1 1 340px' }}>
          <Search size={16} color="#666" style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            className="input-tech"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search device, IP address or mapped class..."
            style={{
              paddingLeft: '2.5rem',
              paddingRight: searchQuery ? '2.5rem' : '1rem',
              backgroundColor: '#141414',
              borderColor: '#222',
              fontSize: '0.8rem'
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'transparent',
                border: 'none',
                color: '#666',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                padding: '0.25rem'
              }}
              title="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Add Device Button */}
        <button
          type="button"
          className="btn-solid"
          onClick={handleOpenAddModal}
          style={{
            backgroundColor: '#fff',
            color: '#000',
            border: 'none',
            fontWeight: '900',
            height: '42px',
            padding: '0 1.5rem',
            cursor: 'pointer'
          }}
        >
          <Plus size={16} />
          <span>ADD DEVICE</span>
        </button>
      </div>

      {/* Device Registry Table Card */}
      <div className="ud-card" style={{ padding: '0', border: '1px solid #222', borderRadius: '2px', background: '#141414' }}>
        <div style={{
          padding: '1rem 1.75rem',
          borderBottom: '1px solid #222',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#1a1a1a',
          flexWrap: 'wrap',
          gap: '0.5rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Layers size={16} color="#fff" />
            <h2 style={{ fontSize: '0.8rem', fontWeight: '900', letterSpacing: '0.1em', margin: 0, textTransform: 'uppercase', color: '#fff' }}>
              REGISTERED BIOMETRIC DEVICES
            </h2>
          </div>
          <span style={{ fontSize: '0.65rem', fontWeight: '800', color: '#666', letterSpacing: '0.05em' }}>
            SHOWING {filteredDevices.length} OF {devices.length}
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '5rem', gap: '1rem' }}>
              <RefreshCw className="animate-spin" size={28} color="#fff" />
              <span style={{ fontSize: '0.75rem', fontWeight: '800', letterSpacing: '0.15em', color: '#666' }}>
                LOADING DEVICES...
              </span>
            </div>
          ) : filteredDevices.length === 0 ? (
            <div style={{ padding: '4rem 2rem', textAlign: 'center', color: '#666', fontSize: '0.8rem', fontWeight: '700', letterSpacing: '0.05em' }}>
              {searchQuery ? 'No devices match your search query.' : 'No biometric devices registered.'}
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #222', background: '#111' }}>
                  <th style={{ padding: '0.85rem 1.5rem', color: '#888', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    DEVICE NAME &amp; ID
                  </th>
                  <th style={{ padding: '0.85rem 1.5rem', color: '#888', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    SAVED IP &amp; REVISION
                  </th>
                  <th style={{ padding: '0.85rem 1.5rem', color: '#888', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    PORT
                  </th>
                  <th style={{ padding: '0.85rem 1.5rem', color: '#888', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    MAPPED CLASS / CLASSES
                  </th>
                  <th style={{ padding: '0.85rem 1.5rem', color: '#888', fontSize: '0.7rem', fontWeight: '800', letterSpacing: '0.1em', textTransform: 'uppercase', textAlign: 'right' }}>
                    ACTIONS
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredDevices.map((dev) => {
                  const mappedSheets = Array.isArray(dev.sheet)
                    ? dev.sheet
                    : (dev.sheet ? [dev.sheet] : []);
                  const isPendingDelete = Boolean(dev.pending_deletion);
                  const pendingInfo = dev.pending_deletion_info;
                  const isCancellingThis = cancellingId === (dev.device_id || dev.name);
                  const rev = dev.config_revision ?? 1;
                  const activeOp = dev.active_operation;

                  return (
                    <tr
                      key={dev.device_id || dev.name}
                      style={{
                        borderBottom: '1px solid #1c1c1c',
                        backgroundColor: isPendingDelete ? 'rgba(251, 191, 36, 0.04)' : 'transparent',
                        transition: 'background-color 0.15s ease'
                      }}
                      onMouseOver={(e) => { e.currentTarget.style.backgroundColor = isPendingDelete ? 'rgba(251, 191, 36, 0.07)' : '#181818'; }}
                      onMouseOut={(e) => { e.currentTarget.style.backgroundColor = isPendingDelete ? 'rgba(251, 191, 36, 0.04)' : 'transparent'; }}
                    >
                      {/* Device Name & ID */}
                      <td style={{ padding: '0.9rem 1.5rem', fontWeight: '800', color: '#fff', fontSize: '0.8rem', letterSpacing: '0.05em' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span>{dev.name}</span>
                          {isPendingDelete && (
                            <span style={{
                              background: '#221807',
                              border: '1px solid #b45309',
                              color: '#fbbf24',
                              padding: '0.12rem 0.45rem',
                              borderRadius: '2px',
                              fontSize: '0.6rem',
                              fontWeight: '900',
                              letterSpacing: '0.06em'
                            }}>
                              PENDING DELETION
                            </span>
                          )}
                        </div>
                        {dev.device_id && (
                          <div style={{ fontSize: '0.65rem', fontFamily: 'monospace', color: '#666', fontWeight: '600', marginTop: '0.2rem' }}>
                            {dev.device_id}
                          </div>
                        )}
                      </td>

                      {/* Saved IP, Revision & In-Flight Status */}
                      <td style={{ padding: '0.9rem 1.5rem', fontFamily: 'monospace', color: '#bbb', fontSize: '0.8rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span style={{ color: '#fff', fontWeight: '700' }}>{dev.ip}</span>
                          <span style={{
                            background: '#0a0a0a',
                            border: '1px solid #2b2b2b',
                            color: '#93c5fd',
                            padding: '0.1rem 0.4rem',
                            borderRadius: '2px',
                            fontSize: '0.65rem',
                            fontWeight: '800'
                          }}>
                            v{rev}
                          </span>
                          {isPendingDelete ? (
                            <span style={{
                              background: '#221807',
                              border: '1px solid #854d0e',
                              color: '#fbbf24',
                              padding: '0.1rem 0.45rem',
                              borderRadius: '2px',
                              fontSize: '0.62rem',
                              fontWeight: '800'
                            }}>
                              FINISHING ACTIVE OP • REMOVAL QUEUED
                            </span>
                          ) : dev.using_previous_revision ? (
                            <span style={{
                              background: '#19150b',
                              border: '1px solid #854d0e',
                              color: '#fbbf24',
                              padding: '0.1rem 0.45rem',
                              borderRadius: '2px',
                              fontSize: '0.62rem',
                              fontWeight: '800'
                            }}>
                              SAVED • NEXT ATTEMPT
                            </span>
                          ) : dev.in_flight ? (
                            <span style={{
                              background: '#0f1712',
                              border: '1px solid #166534',
                              color: '#4ade80',
                              padding: '0.1rem 0.45rem',
                              borderRadius: '2px',
                              fontSize: '0.62rem',
                              fontWeight: '800'
                            }}>
                              IN-FLIGHT
                            </span>
                          ) : null}
                        </div>

                        {dev.updated_at && (
                          <div style={{ fontSize: '0.65rem', color: '#666', marginTop: '0.2rem' }}>
                            Updated: {dev.updated_at}
                          </div>
                        )}

                        {isPendingDelete && pendingInfo && (
                          <div style={{ fontSize: '0.65rem', color: '#fbbf24', marginTop: '0.25rem' }}>
                            Requested: {pendingInfo.requested_at} • Will remove once {pendingInfo.operation_source || 'active op'} finishes
                          </div>
                        )}

                        {!isPendingDelete && dev.using_previous_revision && activeOp && (
                          <div style={{ fontSize: '0.65rem', color: '#fbbf24', marginTop: '0.25rem' }}>
                            Active retrieval ({activeOp.source}) still using v{activeOp.config_revision} ({activeOp.ip})
                          </div>
                        )}

                        {dev.adms_verification_required && (
                          <div style={{ fontSize: '0.65rem', color: '#f87171', marginTop: '0.25rem' }}>
                            ADMS pinned IP: {dev.adms_pinned_source_ip} (verify separately)
                          </div>
                        )}
                      </td>

                      {/* Port */}
                      <td style={{ padding: '0.9rem 1.5rem', fontFamily: 'monospace', color: '#888', fontSize: '0.8rem' }}>
                        {dev.port || 4370}
                      </td>

                      {/* Mapped Classes */}
                      <td style={{ padding: '0.9rem 1.5rem' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {mappedSheets.length > 0 ? (
                            mappedSheets.map((sheetName, sIdx) => (
                              <span
                                key={sIdx}
                                style={{
                                  background: '#0a0a0a',
                                  border: '1px solid #2a2a2a',
                                  color: '#ccc',
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '2px',
                                  fontSize: '0.7rem',
                                  fontWeight: '700',
                                  letterSpacing: '0.04em'
                                }}
                              >
                                {sheetName}
                              </span>
                            ))
                          ) : (
                            <span style={{ color: '#555', fontSize: '0.7rem', fontStyle: 'italic' }}>None</span>
                          )}
                        </div>
                      </td>

                      {/* Action Buttons */}
                      <td style={{ padding: '0.9rem 1.5rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(dev)}
                            disabled={isPendingDelete}
                            title={
                              isPendingDelete
                                ? 'Device is pending deletion; cancel pending deletion before editing'
                                : 'Edit device IP & settings'
                            }
                            style={{
                              padding: '0.35rem 0.65rem',
                              background: 'transparent',
                              border: '1px solid #333',
                              color: isPendingDelete ? '#444' : '#bbb',
                              fontSize: '0.7rem',
                              fontWeight: '700',
                              borderRadius: '2px',
                              cursor: isPendingDelete ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              transition: 'all 0.15s ease'
                            }}
                            onMouseOver={(e) => {
                              if (!isPendingDelete) {
                                e.currentTarget.style.color = '#fff';
                                e.currentTarget.style.borderColor = '#555';
                                e.currentTarget.style.background = '#222';
                              }
                            }}
                            onMouseOut={(e) => {
                              if (!isPendingDelete) {
                                e.currentTarget.style.color = '#bbb';
                                e.currentTarget.style.borderColor = '#333';
                                e.currentTarget.style.background = 'transparent';
                              }
                            }}
                          >
                            <Edit2 size={12} />
                            <span>EDIT</span>
                          </button>

                          {isPendingDelete ? (
                            <button
                              type="button"
                              onClick={() => handleCancelPendingDelete(dev)}
                              disabled={isCancellingThis}
                              title="Cancel pending deletion while active operation completes"
                              style={{
                                padding: '0.35rem 0.65rem',
                                background: '#221807',
                                border: '1px solid #b45309',
                                color: '#fbbf24',
                                fontSize: '0.7rem',
                                fontWeight: '800',
                                borderRadius: '2px',
                                cursor: isCancellingThis ? 'not-allowed' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              {isCancellingThis ? <RefreshCw size={12} className="animate-spin" /> : <XCircle size={12} />}
                              <span>{isCancellingThis ? 'CANCELLING...' : 'CANCEL DELETE'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenDelete(dev)}
                              title={
                                dev.in_flight
                                  ? 'Delete device safely (active retrieval will finish first, then remove)'
                                  : 'Delete device immediately'
                              }
                              style={{
                                padding: '0.35rem 0.65rem',
                                background: 'transparent',
                                border: '1px solid #333',
                                color: '#bbb',
                                fontSize: '0.7rem',
                                fontWeight: '700',
                                borderRadius: '2px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                transition: 'all 0.15s ease'
                              }}
                              onMouseOver={(e) => {
                                e.currentTarget.style.color = '#f87171';
                                e.currentTarget.style.borderColor = '#7f1d1d';
                                e.currentTarget.style.background = '#1a0d0d';
                              }}
                              onMouseOut={(e) => {
                                e.currentTarget.style.color = '#bbb';
                                e.currentTarget.style.borderColor = '#333';
                                e.currentTarget.style.background = 'transparent';
                              }}
                            >
                              <Trash2 size={12} />
                              <span>DELETE</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* ADD / EDIT DEVICE MODAL                                        */}
      {/* ============================================================== */}
      {modalMode && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.82)',
          zIndex: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '580px',
            background: '#141414',
            border: '1px solid #333',
            borderRadius: '4px',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.9)',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '92vh',
            overflow: 'hidden'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '1.25rem 1.75rem',
              borderBottom: '1px solid #222',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: '#1a1a1a'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <Network size={18} color="#fff" />
                <h3 style={{ fontSize: '0.85rem', fontWeight: '900', letterSpacing: '0.1em', margin: 0, textTransform: 'uppercase', color: '#fff' }}>
                  {modalMode === 'add' ? 'ADD BIOMETRIC DEVICE' : `EDIT DEVICE // ${editingOriginalName}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                disabled={submitting}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#888',
                  cursor: 'pointer',
                  padding: '0.25rem',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleSubmitForm} style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', overflowY: 'auto' }}>
              {modalMode === 'edit' && (
                <div style={{
                  background: '#0a0a0a',
                  border: '1px solid #222',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '2px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  fontSize: '0.68rem',
                  fontFamily: 'monospace',
                  color: '#888'
                }}>
                  <span>ID: {editingMeta.deviceId || 'ASSIGNED ON SAVE'}</span>
                  <span>REVISION: v{editingMeta.configRevision ?? 1}</span>
                  {editingMeta.updatedAt && <span>UPDATED: {editingMeta.updatedAt}</span>}
                </div>
              )}

              {/* Device Name Field */}
              <div>
                <label className="input-label" htmlFor="device_name_input">
                  DEVICE NAME <span style={{ color: '#f87171' }}>*</span>
                </label>
                <input
                  id="device_name_input"
                  type="text"
                  className="input-tech"
                  value={formData.name}
                  readOnly={modalMode === 'edit' && (automationRunning || historicalRecoveryActive || editingMeta.inFlight)}
                  onChange={(e) => {
                    setFormData({ ...formData, name: e.target.value });
                    if (formErrors.name) setFormErrors({ ...formErrors, name: null });
                  }}
                  placeholder="e.g. II CSE A or III AIML A&B"
                  style={{
                    backgroundColor: (modalMode === 'edit' && (automationRunning || historicalRecoveryActive || editingMeta.inFlight)) ? '#111' : '#0a0a0a',
                    color: (modalMode === 'edit' && (automationRunning || historicalRecoveryActive || editingMeta.inFlight)) ? '#888' : '#fff',
                    borderColor: formErrors.name ? '#7f1d1d' : '#222'
                  }}
                />
                {formErrors.name && (
                  <span style={{ color: '#f87171', fontSize: '0.65rem', fontWeight: '700', marginTop: '0.35rem', display: 'block' }}>
                    {formErrors.name}
                  </span>
                )}
                {modalMode === 'edit' && (automationRunning || historicalRecoveryActive || editingMeta.inFlight) && (
                  <span style={{ color: '#888', fontSize: '0.65rem', fontWeight: '700', marginTop: '0.35rem', display: 'block' }}>
                    Device name/identity stays fixed while automation or recovery is active; IP, port, and class mappings remain editable.
                  </span>
                )}
                {modalMode === 'edit' && !(automationRunning || historicalRecoveryActive || editingMeta.inFlight) && formData.name.trim() !== editingOriginalName && (
                  <span style={{ color: '#fbbf24', fontSize: '0.65rem', fontWeight: '700', marginTop: '0.35rem', display: 'block' }}>
                    NOTE: Renaming will update device name while preserving stable Device ID &quot;{editingMeta.deviceId}&quot;.
                  </span>
                )}
              </div>

              {/* IP Address and Port Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
                {/* IP Address */}
                <div>
                  <label className="input-label" htmlFor="device_ip_input">
                    IP ADDRESS <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <input
                    id="device_ip_input"
                    type="text"
                    className="input-tech"
                    value={formData.ip}
                    onChange={(e) => {
                      setFormData({ ...formData, ip: e.target.value });
                      setConnectionResult(null);
                      if (formErrors.ip) setFormErrors({ ...formErrors, ip: null });
                    }}
                    placeholder="172.16.31.108"
                    style={{
                      backgroundColor: '#0a0a0a',
                      fontFamily: 'monospace',
                      borderColor: formErrors.ip ? '#7f1d1d' : '#222'
                    }}
                  />
                  {formErrors.ip && (
                    <span style={{ color: '#f87171', fontSize: '0.65rem', fontWeight: '700', marginTop: '0.35rem', display: 'block' }}>
                      {formErrors.ip}
                    </span>
                  )}
                </div>

                {/* Port */}
                <div>
                  <label className="input-label" htmlFor="device_port_input">
                    PORT <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <input
                    id="device_port_input"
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
                    placeholder="4370"
                    style={{
                      backgroundColor: '#0a0a0a',
                      fontFamily: 'monospace',
                      borderColor: formErrors.port ? '#7f1d1d' : '#222'
                    }}
                  />
                  {formErrors.port && (
                    <span style={{ color: '#f87171', fontSize: '0.65rem', fontWeight: '700', marginTop: '0.35rem', display: 'block' }}>
                      {formErrors.port}
                    </span>
                  )}
                </div>
              </div>

              {/* Connection Test Section */}
              <div style={{
                background: '#0a0a0a',
                border: '1px solid #222',
                padding: '0.85rem 1rem',
                borderRadius: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {testingConnection ? (
                    <RefreshCw className="animate-spin" size={15} color="#888" />
                  ) : connectionResult ? (
                    connectionResult.online ? (
                      <Wifi size={15} color="#4ade80" />
                    ) : (
                      <WifiOff size={15} color="#f87171" />
                    )
                  ) : (
                    <Activity size={15} color="#666" />
                  )}

                  <span style={{
                    fontSize: '0.7rem',
                    fontWeight: '700',
                    color: connectionResult
                      ? connectionResult.online ? '#4ade80' : '#f87171'
                      : '#888',
                    letterSpacing: '0.04em'
                  }}>
                    {testingConnection
                      ? 'TESTING CONNECTION...'
                      : connectionResult
                        ? connectionResult.message
                        : 'TEST REACHABILITY BEFORE SAVING'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConnection || !formData.ip.trim()}
                  style={{
                    padding: '0.4rem 0.85rem',
                    background: '#1a1a1a',
                    border: '1px solid #333',
                    color: '#fff',
                    fontSize: '0.65rem',
                    fontWeight: '800',
                    letterSpacing: '0.08em',
                    borderRadius: '2px',
                    cursor: testingConnection || !formData.ip.trim() ? 'not-allowed' : 'pointer',
                    opacity: testingConnection || !formData.ip.trim() ? 0.5 : 1
                  }}
                  onMouseOver={(e) => { if (!testingConnection && formData.ip.trim()) e.currentTarget.style.background = '#252525'; }}
                  onMouseOut={(e) => { if (!testingConnection && formData.ip.trim()) e.currentTarget.style.background = '#1a1a1a'; }}
                >
                  TEST CONNECTION
                </button>
              </div>

              {/* Mapped Classes Multi-Select Section */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <label className="input-label" style={{ margin: 0 }}>
                    MAPPED CLASS / CLASSES <span style={{ color: '#f87171' }}>*</span>
                  </label>
                  <span style={{ fontSize: '0.65rem', color: '#888', fontWeight: '700' }}>
                    {formData.selectedSheets.length} SELECTED
                  </span>
                </div>

                {/* Selected Classes Chips Area */}
                <div style={{
                  minHeight: '44px',
                  background: '#0a0a0a',
                  border: `1px solid ${formErrors.sheets ? '#7f1d1d' : '#222'}`,
                  padding: '0.5rem',
                  borderRadius: '2px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.4rem',
                  alignItems: 'center',
                  marginBottom: '0.75rem'
                }}>
                  {formData.selectedSheets.length > 0 ? (
                    formData.selectedSheets.map((s) => (
                      <span
                        key={s}
                        style={{
                          background: '#1a1a1a',
                          border: '1px solid #333',
                          color: '#fff',
                          fontSize: '0.7rem',
                          fontWeight: '700',
                          padding: '0.2rem 0.5rem',
                          borderRadius: '2px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        {s}
                        <button
                          type="button"
                          onClick={() => handleRemoveClass(s)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#888',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center'
                          }}
                          title={`Remove ${s}`}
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
                  <span style={{ color: '#f87171', fontSize: '0.65rem', fontWeight: '700', marginBottom: '0.5rem', display: 'block' }}>
                    {formErrors.sheets}
                  </span>
                )}

                {/* Class Sheet Search Filter */}
                <div style={{ position: 'relative', marginBottom: '0.5rem' }}>
                  <Search size={14} color="#666" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    className="input-tech"
                    value={classFilterQuery}
                    onChange={(e) => setClassFilterQuery(e.target.value)}
                    placeholder="Filter available classes..."
                    style={{
                      paddingLeft: '2.25rem',
                      paddingTop: '0.45rem',
                      paddingBottom: '0.45rem',
                      fontSize: '0.75rem',
                      backgroundColor: '#0f0f0f',
                      borderColor: '#222'
                    }}
                  />
                </div>

                {/* Scrollable Class List */}
                <div style={{
                  maxHeight: '160px',
                  overflowY: 'auto',
                  background: '#0a0a0a',
                  border: '1px solid #222',
                  borderRadius: '2px',
                  padding: '0.4rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.35rem'
                }}>
                  {filteredClassSheets.length > 0 ? (
                    filteredClassSheets.map((sheetName) => {
                      const isSelected = formData.selectedSheets.includes(sheetName);
                      return (
                        <button
                          key={sheetName}
                          type="button"
                          onClick={() => handleToggleClass(sheetName)}
                          style={{
                            padding: '0.3rem 0.55rem',
                            background: isSelected ? '#fff' : '#141414',
                            border: isSelected ? '1px solid #fff' : '1px solid #262626',
                            color: isSelected ? '#000' : '#888',
                            fontSize: '0.7rem',
                            fontWeight: '700',
                            borderRadius: '2px',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {isSelected ? `✓ ${sheetName}` : `+ ${sheetName}`}
                        </button>
                      );
                    })
                  ) : (
                    <div style={{ color: '#555', fontSize: '0.7rem', padding: '0.75rem', width: '100%', textAlign: 'center' }}>
                      {classSheets.length === 0 ? 'Loading available classes...' : 'No matching class sheets.'}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Actions */}
              <div style={{
                display: 'flex',
                gap: '0.75rem',
                justifyContent: 'flex-end',
                paddingTop: '1rem',
                borderTop: '1px solid #222'
              }}>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={submitting}
                  style={{
                    padding: '0.65rem 1.25rem',
                    background: 'transparent',
                    border: '1px solid #333',
                    color: '#bbb',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    borderRadius: '2px',
                    cursor: submitting ? 'not-allowed' : 'pointer'
                  }}
                >
                  CANCEL
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-solid"
                  style={{
                    padding: '0.65rem 1.75rem',
                    background: '#fff',
                    color: '#000',
                    border: 'none',
                    fontSize: '0.75rem',
                    fontWeight: '900',
                    letterSpacing: '0.05em',
                    borderRadius: '2px',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem'
                  }}
                >
                  {submitting && <RefreshCw className="animate-spin" size={14} />}
                  <span>
                    {submitting
                      ? modalMode === 'add' ? 'SAVING...' : 'UPDATING...'
                      : modalMode === 'add' ? 'ADD DEVICE' : 'SAVE CHANGES'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* DELETED DEVICES ARCHIVE (CONTROLLED RESTORATION)               */}
      {/* ============================================================== */}
      {deletedTombstones.length > 0 && (
        <div className="ud-card" style={{ padding: '0', border: '1px solid #222', borderRadius: '2px', background: '#111' }}>
          <div
            onClick={() => setShowArchive((s) => !s)}
            style={{
              padding: '0.9rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              background: '#161616',
              borderBottom: showArchive ? '1px solid #222' : 'none'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <Server size={14} color="#888" />
              <span style={{ fontSize: '0.75rem', fontWeight: '900', letterSpacing: '0.08em', color: '#ccc', textTransform: 'uppercase' }}>
                DELETED DEVICES ARCHIVE ({deletedTombstones.length})
              </span>
              <span style={{ fontSize: '0.65rem', color: '#666', fontWeight: '700' }}>
                Historical attendance &amp; Task 3/ADMS audit records preserved
              </span>
            </div>
            <span style={{ fontSize: '0.65rem', color: '#888', fontWeight: '800' }}>
              {showArchive ? 'HIDE' : 'SHOW ARCHIVE'}
            </span>
          </div>

          {showArchive && (
            <div style={{ padding: '1rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {deletedTombstones.map((tomb) => {
                const tSheets = Array.isArray(tomb.sheet) ? tomb.sheet : tomb.sheet ? [tomb.sheet] : [];
                const isRestoringThis = restoringId === tomb.device_id;
                return (
                  <div
                    key={tomb.device_id}
                    style={{
                      background: '#0a0a0a',
                      border: '1px solid #222',
                      padding: '0.75rem 1rem',
                      borderRadius: '2px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.75rem'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.78rem', fontWeight: '800', color: '#ddd' }}>
                        {tomb.name}{' '}
                        <span style={{ fontSize: '0.65rem', fontFamily: 'monospace', color: '#777', fontWeight: '600' }}>
                          ({tomb.device_id})
                        </span>
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#888', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                        {tomb.ip}:{tomb.port || 4370} • {tSheets.join(', ')} • Removed {tomb.deleted_at} ({tomb.mode})
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreDevice(tomb)}
                      disabled={Boolean(restoringId)}
                      style={{
                        padding: '0.35rem 0.75rem',
                        background: '#141414',
                        border: '1px solid #333',
                        color: '#4ade80',
                        fontSize: '0.68rem',
                        fontWeight: '800',
                        borderRadius: '2px',
                        cursor: restoringId ? 'not-allowed' : 'pointer'
                      }}
                    >
                      {isRestoringThis ? 'RESTORING...' : 'RESTORE DEVICE'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* DELETE CONFIRMATION MODAL                                      */}
      {/* ============================================================== */}
      {deletingDevice && (() => {
        const modalSheets = Array.isArray(deletingDevice.sheet)
          ? deletingDevice.sheet
          : deletingDevice.sheet
            ? [deletingDevice.sheet]
            : [];
        const isDeviceActiveNow = Boolean(deletingDevice.in_flight);
        return (
          <div style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            zIndex: 70,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            backdropFilter: 'blur(3px)'
          }}>
            <div style={{
              width: '100%',
              maxWidth: '540px',
              background: '#160d0d',
              border: `1px solid ${isDeviceActiveNow ? '#854d0e' : '#7f1d1d'}`,
              borderRadius: '4px',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.95)',
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
                <AlertTriangle size={24} color={isDeviceActiveNow ? '#fbbf24' : '#f87171'} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1 }}>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: '900', color: isDeviceActiveNow ? '#fbbf24' : '#f87171', margin: 0, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    {isDeviceActiveNow ? 'SCHEDULE SAFE DEFERRED DELETION?' : 'CONFIRM DEVICE DEREGISTRATION?'}
                  </h3>

                  <div style={{
                    background: '#0a0a0a',
                    border: '1px solid #331a1a',
                    padding: '0.85rem 1rem',
                    borderRadius: '2px',
                    marginTop: '0.75rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ color: '#fff', fontSize: '0.88rem', fontWeight: '800' }}>{deletingDevice.name}</span>
                      <span style={{
                        padding: '0.12rem 0.45rem',
                        borderRadius: '2px',
                        fontSize: '0.62rem',
                        fontWeight: '900',
                        fontFamily: 'monospace',
                        background: isDeviceActiveNow ? '#221807' : '#111',
                        border: `1px solid ${isDeviceActiveNow ? '#b45309' : '#333'}`,
                        color: isDeviceActiveNow ? '#fbbf24' : '#4ade80'
                      }}>
                        {isDeviceActiveNow
                          ? `ACTIVE OP: ${deletingDevice.active_operation?.source || 'IN-FLIGHT'}`
                          : 'DEVICE IDLE'}
                      </span>
                    </div>
                    {deletingDevice.device_id && (
                      <div style={{ color: '#777', fontSize: '0.68rem', fontFamily: 'monospace' }}>
                        ID: {deletingDevice.device_id}
                      </div>
                    )}
                    <div style={{ color: '#bbb', fontSize: '0.75rem', fontFamily: 'monospace' }}>
                      IP: {deletingDevice.ip}:{deletingDevice.port || 4370} • REV: v{deletingDevice.config_revision ?? 1}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.15rem' }}>
                      <span style={{ color: '#888', fontSize: '0.68rem', fontWeight: '700', marginRight: '0.25rem' }}>MAPPED CLASSES:</span>
                      {modalSheets.length > 0 ? modalSheets.map((s) => (
                        <span key={s} style={{ background: '#141414', border: '1px solid #2b2b2b', color: '#ddd', padding: '0.1rem 0.4rem', borderRadius: '2px', fontSize: '0.66rem', fontWeight: '700' }}>
                          {s}
                        </span>
                      )) : <span style={{ color: '#666', fontSize: '0.68rem' }}>None</span>}
                    </div>
                  </div>

                  <div style={{
                    background: isDeviceActiveNow ? '#19150b' : '#141414',
                    border: `1px solid ${isDeviceActiveNow ? '#854d0e' : '#262626'}`,
                    padding: '0.7rem 0.9rem',
                    borderRadius: '2px',
                    marginTop: '0.85rem',
                    fontSize: '0.73rem',
                    color: isDeviceActiveNow ? '#fde68a' : '#d4d4d4',
                    lineHeight: '1.45'
                  }}>
                    <strong>Deletion Mode: </strong>
                    {isDeviceActiveNow
                      ? 'DEFERRED (PENDING DELETION) — This device currently has an active operation. It will NOT be interrupted; its ongoing retrieval will finish normally and the device will then be deregistered automatically.'
                      : 'IMMEDIATE — This device is currently idle. It will be deregistered right away without disturbing other running BIOSYNC devices or automation cycles.'}
                  </div>

                  <div style={{ fontSize: '0.73rem', color: '#4ade80', fontWeight: '700', marginTop: '0.65rem', lineHeight: '1.45' }}>
                    ✓ Existing attendance sheets, student punches, Task 3 historical evidence, and committed ADMS records will NOT be deleted.
                  </div>

                  {deleteModalNotice && (
                    <div style={{
                      background: '#221111',
                      border: '1px solid #7f1d1d',
                      borderLeft: '3px solid #f87171',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '2px',
                      marginTop: '0.75rem',
                      fontSize: '0.73rem',
                      color: '#fca5a5',
                      lineHeight: '1.45'
                    }}>
                      {deleteModalNotice}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', paddingTop: '0.5rem', borderTop: '1px solid #331a1a' }}>
                <button
                  type="button"
                  onClick={() => setDeletingDevice(null)}
                  disabled={deleting}
                  style={{
                    padding: '0.6rem 1.25rem',
                    background: 'transparent',
                    border: '1px solid #444',
                    color: '#bbb',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    borderRadius: '2px',
                    cursor: deleting ? 'not-allowed' : 'pointer'
                  }}
                >
                  CANCEL
                </button>

                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  style={{
                    padding: '0.6rem 1.5rem',
                    background: isDeviceActiveNow ? '#b45309' : '#b91c1c',
                    border: 'none',
                    color: '#fff',
                    fontSize: '0.75rem',
                    fontWeight: '900',
                    letterSpacing: '0.05em',
                    borderRadius: '2px',
                    cursor: deleting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem'
                  }}
                >
                  {deleting && <RefreshCw className="animate-spin" size={14} />}
                  <span>
                    {deleting
                      ? 'PROCESSING...'
                      : isDeviceActiveNow
                        ? 'MARK PENDING DELETION'
                        : 'DELETE DEVICE NOW'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
