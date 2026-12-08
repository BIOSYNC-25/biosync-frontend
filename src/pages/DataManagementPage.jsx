import React, { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../utils/api';
import AdmsLiveSyncTab from '../components/AdmsLiveSyncTab';
import {
  Database,
  Users,
  Layers,
  FileSpreadsheet,
  GraduationCap,
  HardDrive,
  History,
  Network,
  Radio,
  Search,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  ArrowRight,
  ShieldCheck,
  Download,
  Check,
  X,
  FileUp,
  RotateCcw,
  Clock,
  Eye,
  Sliders,
  AlertCircle,
  Copy,
  ChevronRight,
  ChevronLeft,
  FileCheck,
  Wrench
} from 'lucide-react';

export default function DataManagementPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [notification, setNotification] = useState({ type: '', text: '' });

  // Overview Data
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  // Student State
  const [students, setStudents] = useState([]);
  const [studentTotal, setStudentTotal] = useState(0);
  const [studentPage, setStudentPage] = useState(1);
  const [studentLimit] = useState(50);
  const [studentSearch, setStudentSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState('');
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentModal, setStudentModal] = useState({ open: false, mode: 'create', student: null });
  const [studentDeleteModal, setStudentDeleteModal] = useState({ open: false, student: null, reason: '' });
  const [studentAttendanceModal, setStudentAttendanceModal] = useState({ open: false, student: null, status: 'Present', punchTime: '', reason: '' });
  const [studentForm, setStudentForm] = useState({ emp_code: '', name: '', class_name: '' });

  const studentTableContainerRef = useRef(null);
  const studentScrollPosRef = useRef(0);
  const studentAbortControllerRef = useRef(null);
  const studentRequestSeqRef = useRef(0);
  const debouncedSearchRef = useRef('');

  // Class State
  const [classes, setClasses] = useState([]);
  const [classLoading, setClassLoading] = useState(false);
  const [classYearFilter, setClassYearFilter] = useState('ALL');
  const [classSearch, setClassSearch] = useState('');
  const [createClassModal, setCreateClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [templateSheet, setTemplateSheet] = useState('');
  const [renameModal, setRenameModal] = useState({ open: false, sheet: null, newName: '' });
  const [deleteClassModal, setDeleteClassModal] = useState({ open: false, sheet: null, force: false, reason: '' });
  const [duplicateModal, setDuplicateModal] = useState({ open: false, sourceSheet: '', newName: '' });

  // Bulk Import State
  const [importStep, setImportStep] = useState(1);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [fileAnalysis, setFileAnalysis] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [selectedSourceSheet, setSelectedSourceSheet] = useState('');
  const [columnMapping, setColumnMapping] = useState({ emp_code: '', name: '', class_name: '' });
  const [targetClassMode, setTargetClassMode] = useState('single');
  const [singleTargetClass, setSingleTargetClass] = useState('');
  const [duplicateStrategy, setDuplicateStrategy] = useState('skip');
  const [importPreview, setImportPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [importResults, setImportResults] = useState(null);

  // Academic Year State
  const [rolloverPreview, setRolloverPreview] = useState(null);
  const [rolloverLoading, setRolloverLoading] = useState(false);
  const [rolloverExecuting, setRolloverExecuting] = useState(false);
  const [rolloverConfirmation, setRolloverConfirmation] = useState('');
  const [rolloverModal, setRolloverModal] = useState(false);

  // Device Sync State
  const [deviceSyncMode, setDeviceSyncMode] = useState('live');
  const [deviceSyncResult, setDeviceSyncResult] = useState(null);
  const [deviceSyncLoading, setDeviceSyncLoading] = useState(false);
  const [deviceSyncFilter, setDeviceSyncFilter] = useState('all');

  // Backups State
  const [backups, setBackups] = useState([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [restoreModal, setRestoreModal] = useState({ open: false, backup: null });
  const [restoring, setRestoring] = useState(false);
  const [manualBackupModal, setManualBackupModal] = useState(false);
  const [manualBackupDesc, setManualBackupDesc] = useState('');
  const [creatingBackup, setCreatingBackup] = useState(false);

  // Audit State
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);

  // Formatting Maintenance State
  const [formatSheet, setFormatSheet] = useState('');
  const [formatValidation, setFormatValidation] = useState(null);
  const [formatValidating, setFormatValidating] = useState(false);
  const [formatRepairModal, setFormatRepairModal] = useState({ open: false, sheetName: '', isAll: false });
  const [formatRepairing, setFormatRepairing] = useState(false);
  const [formatRepairResult, setFormatRepairResult] = useState(null);

  const fileInputRef = useRef(null);
  const deviceFileInputRef = useRef(null);

  const showNotification = (type, text) => {
    setNotification({ type, text });
    setTimeout(() => {
      setNotification((curr) => (curr.text === text ? { type: '', text: '' } : curr));
    }, 6000);
  };

  // 1. Overview Loader
  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const data = await api.get('/data-management/overview');
      setOverview(data);
    } catch (err) {
      showNotification('error', `Failed to load overview: ${err.message}`);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  // 2. Students Loader
  const loadStudents = useCallback(async () => {
    if (studentAbortControllerRef.current) {
      studentAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    studentAbortControllerRef.current = controller;
    const requestSeq = ++studentRequestSeqRef.current;

    setStudentLoading(true);
    try {
      const params = new URLSearchParams();
      if (studentClassFilter) {
        // Class View: continuous list with ALL students in that class
        params.append('class_name', studentClassFilter);
        params.append('all_records', 'true');
        params.append('limit', '0');
      } else {
        // All Classes View: paginated list
        params.append('page', studentPage);
        params.append('limit', studentLimit);
      }
      const normalizedSearch = debouncedSearch.trim();
      if (normalizedSearch) params.append('search', normalizedSearch);
      if (studentStatusFilter) params.append('status', studentStatusFilter);

      const res = await api.get(`/data-management/students?${params.toString()}`, {
        signal: controller.signal,
      });
      if (requestSeq !== studentRequestSeqRef.current) return;
      if (res) {
        setStudents(res.students || []);
        setStudentTotal(res.filtered_count || 0);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      if (requestSeq !== studentRequestSeqRef.current) return;
      showNotification('error', `Failed to load students: ${err.message}`);
    } finally {
      if (requestSeq === studentRequestSeqRef.current) {
        setStudentLoading(false);
      }
    }
  }, [studentPage, studentLimit, debouncedSearch, studentClassFilter, studentStatusFilter]);

  // 3. Classes Loader
  const loadClasses = useCallback(async () => {
    setClassLoading(true);
    try {
      const res = await api.get('/data-management/classes');
      if (res && res.classes) {
        setClasses(res.classes);
        if (!templateSheet && res.classes.length > 0) {
          setTemplateSheet(res.classes[0].name);
        }
      }
    } catch (err) {
      showNotification('error', `Failed to load classes: ${err.message}`);
    } finally {
      setClassLoading(false);
    }
  }, [templateSheet]);

  // 4. Backups Loader
  const loadBackups = useCallback(async () => {
    setBackupLoading(true);
    try {
      const res = await api.get('/data-management/backups');
      if (res && res.backups) {
        setBackups(res.backups);
      }
    } catch (err) {
      showNotification('error', `Failed to load backups: ${err.message}`);
    } finally {
      setBackupLoading(false);
    }
  }, []);

  // 5. Audit Loader
  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({
        limit: 50,
        offset: auditOffset,
      });
      if (auditActionFilter) params.append('action', auditActionFilter);
      if (auditSearch) params.append('search', auditSearch);

      const res = await api.get(`/data-management/audit?${params.toString()}`);
      if (res && res.logs) {
        setAuditLogs(res.logs);
        setAuditTotal(res.total || 0);
      }
    } catch (err) {
      showNotification('error', `Failed to load audit trail: ${err.message}`);
    } finally {
      setAuditLoading(false);
    }
  }, [auditOffset, auditActionFilter, auditSearch]);

  // 6. Rollover Preview Loader
  const loadRolloverPreview = useCallback(async () => {
    setRolloverLoading(true);
    try {
      const res = await api.get('/data-management/academic-year/preview');
      setRolloverPreview(res);
    } catch (err) {
      showNotification('error', `Failed to preview rollover: ${err.message}`);
    } finally {
      setRolloverLoading(false);
    }
  }, []);

  // 7. Format Maintenance Handlers
  const handleValidateFormatting = useCallback(async (targetSheet = formatSheet) => {
    setFormatValidating(true);
    setFormatRepairResult(null);
    try {
      const url = targetSheet
        ? `/data-management/formatting/validate?sheet_name=${encodeURIComponent(targetSheet)}`
        : `/data-management/formatting/validate`;
      const res = await api.get(url);
      setFormatValidation(res);
      showNotification('success', targetSheet ? `Validation complete for ${targetSheet}.` : 'Validation complete for all worksheets.');
    } catch (err) {
      showNotification('error', `Validation failed: ${err.message}`);
    } finally {
      setFormatValidating(false);
    }
  }, [formatSheet]);

  const handleExecuteRepair = async () => {
    setFormatRepairing(true);
    try {
      const targetSheet = formatRepairModal.sheetName;
      const res = await api.post('/data-management/formatting/repair', {
        sheet_name: targetSheet || undefined,
        admin_user: 'ADMIN',
      });
      setFormatRepairResult(res);
      showNotification('success', res.message || 'Formatting repair completed successfully.');
      setFormatRepairModal({ open: false, sheetName: '', isAll: false });
      // Re-run validation immediately to reflect repaired status
      await handleValidateFormatting(targetSheet);
      loadOverview();
      loadClasses();
    } catch (err) {
      showNotification('error', `Repair failed: ${err.message}`);
    } finally {
      setFormatRepairing(false);
    }
  };

  // Trigger loads based on active tab
  useEffect(() => {
    if (activeTab === 'overview') {
      loadOverview();
    } else if (activeTab === 'classes') {
      loadClasses();
    } else if (activeTab === 'import') {
      loadClasses();
    } else if (activeTab === 'rollover') {
      loadRolloverPreview();
    } else if (activeTab === 'formatting') {
      loadClasses();
    } else if (activeTab === 'backups') {
      loadBackups();
    } else if (activeTab === 'audit') {
      loadAudit();
    }
  }, [activeTab, loadOverview, loadClasses, loadRolloverPreview, loadBackups, loadAudit]);

  // Load classes once when entering the Students tab (avoid reloading classes on every search keystroke or page change)
  useEffect(() => {
    if (activeTab === 'students') {
      loadClasses();
    }
  }, [activeTab, loadClasses]);

  // Load students when on Students tab or when student query parameters change
  useEffect(() => {
    if (activeTab === 'students') {
      loadStudents();
    }
    return () => {
      if (studentAbortControllerRef.current) {
        studentAbortControllerRef.current.abort();
      }
    };
  }, [activeTab, loadStudents]);

  // Debounced search for students (normalize whitespace and reset pagination atomically)
  useEffect(() => {
    const normalizedNext = studentSearch.trim().replace(/\s+/g, ' ');
    const timer = setTimeout(() => {
      if (normalizedNext !== debouncedSearchRef.current) {
        debouncedSearchRef.current = normalizedNext;
        setDebouncedSearch(normalizedNext);
        setStudentPage(1);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [studentSearch]);

  // Restore scroll position after students update
  useEffect(() => {
    if (studentScrollPosRef.current > 0 && studentTableContainerRef.current) {
      studentTableContainerRef.current.scrollTop = studentScrollPosRef.current;
      studentScrollPosRef.current = 0;
    }
  }, [students]);

  // Handle Student Actions
  const handleSaveStudent = async (e) => {
    e.preventDefault();
    if (!studentForm.emp_code || !studentForm.name || !studentForm.class_name) {
      showNotification('error', 'All fields are required.');
      return;
    }

    try {
      studentScrollPosRef.current = studentTableContainerRef.current?.scrollTop || 0;
      if (studentModal.mode === 'create') {
        const res = await api.post('/data-management/students', studentForm);
        showNotification('success', res.message || 'Student added successfully.');
      } else {
        const res = await api.put(`/data-management/students/${studentModal.student.emp_code}`, {
          new_emp_code: studentForm.emp_code,
          new_name: studentForm.name,
          destination_sheet: studentForm.class_name,
        });
        showNotification('success', res.message || 'Student updated successfully.');
      }
      setStudentModal({ open: false, mode: 'create', student: null });
      await loadStudents();
      loadOverview();
      loadClasses();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  const handleDeleteStudent = async () => {
    if (!studentDeleteModal.student) return;
    try {
      studentScrollPosRef.current = studentTableContainerRef.current?.scrollTop || 0;
      const res = await api.delete(
        `/data-management/students/${studentDeleteModal.student.emp_code}?class_name=${encodeURIComponent(
          studentDeleteModal.student.sheet
        )}&reason=${encodeURIComponent(studentDeleteModal.reason || 'User requested deletion')}`
      );
      showNotification('success', res.message || 'Student deleted successfully.');
      setStudentDeleteModal({ open: false, student: null, reason: '' });
      await loadStudents();
      loadOverview();
      loadClasses();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  const handleCorrectAttendance = async () => {
    if (!studentAttendanceModal.student) return;
    if (!studentAttendanceModal.reason || studentAttendanceModal.reason.length < 3) {
      showNotification('error', 'Please provide an explicit reason for correcting attendance.');
      return;
    }

    try {
      studentScrollPosRef.current = studentTableContainerRef.current?.scrollTop || 0;
      const res = await api.post(`/data-management/students/${studentAttendanceModal.student.emp_code}/correct-attendance`, {
        class_name: studentAttendanceModal.student.sheet,
        status: studentAttendanceModal.status,
        punch_time: studentAttendanceModal.punchTime || undefined,
        reason: studentAttendanceModal.reason,
      });
      showNotification('success', res.message || 'Attendance corrected.');
      setStudentAttendanceModal({ open: false, student: null, status: 'Present', punchTime: '', reason: '' });
      await loadStudents();
      loadOverview();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Handle Class Actions
  const handleCreateClass = async (e) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      showNotification('error', 'Class name is required.');
      return;
    }
    try {
      const res = await api.post('/data-management/classes', {
        class_name: newClassName.trim(),
        template_sheet: templateSheet || undefined,
      });
      showNotification('success', res.message || 'Class created successfully.');
      setCreateClassModal(false);
      setNewClassName('');
      loadClasses();
      loadOverview();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  const handleRenameClass = async (e) => {
    e.preventDefault();
    if (!renameModal.sheet || !renameModal.newName.trim()) return;
    try {
      const res = await api.put(`/data-management/classes/${encodeURIComponent(renameModal.sheet.name)}/rename`, {
        new_name: renameModal.newName.trim(),
      });
      showNotification('success', res.message || 'Class renamed successfully.');
      setRenameModal({ open: false, sheet: null, newName: '' });
      loadClasses();
      loadOverview();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  const handleDeleteClass = async () => {
    if (!deleteClassModal.sheet) return;
    try {
      const res = await api.delete(
        `/data-management/classes/${encodeURIComponent(deleteClassModal.sheet.name)}?force=${
          deleteClassModal.force
        }&reason=${encodeURIComponent(deleteClassModal.reason || 'Class deleted by admin')}`
      );
      showNotification('success', res.message || 'Class deleted.');
      setDeleteClassModal({ open: false, sheet: null, force: false, reason: '' });
      loadClasses();
      loadOverview();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  const handleDuplicateTemplate = async (e) => {
    e.preventDefault();
    if (!duplicateModal.sourceSheet || !duplicateModal.newName.trim()) return;
    try {
      const res = await api.post('/data-management/classes/duplicate-template', {
        source_sheet: duplicateModal.sourceSheet,
        new_sheet_name: duplicateModal.newName.trim(),
      });
      showNotification('success', res.message || 'Template duplicated successfully.');
      setDuplicateModal({ open: false, sourceSheet: '', newName: '' });
      loadClasses();
      loadOverview();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Handle Bulk Import Flow
  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploadLoading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.postForm('/data-management/import/upload', formData);
      setFileAnalysis(res);
      setUploadedFile(file);
      if (res.sheets && res.sheets.length > 0) {
        setSelectedSourceSheet(res.sheets[0].sheet_name);
        setColumnMapping(res.sheets[0].suggested_mapping || { emp_code: '', name: '', class_name: '' });
      }
      setImportStep(2);
      showNotification('success', `File '${file.name}' uploaded and analyzed successfully.`);
    } catch (err) {
      showNotification('error', `Upload failed: ${err.message}`);
    } finally {
      setUploadLoading(false);
    }
  };

  const handlePreviewImport = async () => {
    if (!fileAnalysis) return;
    setPreviewLoading(true);
    try {
      const payload = {
        file_path: fileAnalysis.staged_file_path,
        source_sheet: selectedSourceSheet || undefined,
        column_mapping: columnMapping,
        target_class_mode: targetClassMode,
        single_target_class: singleTargetClass || undefined,
        duplicate_strategy: duplicateStrategy,
      };
      const res = await api.post('/data-management/import/preview', payload);
      setImportPreview(res);
      setImportStep(3);
    } catch (err) {
      showNotification('error', `Preview failed: ${err.message}`);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCommitImport = async () => {
    if (!fileAnalysis || !importPreview) return;
    setCommitLoading(true);
    try {
      const payload = {
        file_path: fileAnalysis.staged_file_path,
        source_sheet: selectedSourceSheet || undefined,
        column_mapping: columnMapping,
        target_class_mode: targetClassMode,
        single_target_class: singleTargetClass || undefined,
        duplicate_strategy: duplicateStrategy,
      };
      const res = await api.post('/data-management/import/commit', payload);
      setImportResults(res);
      setImportStep(4);
      showNotification('success', res.message || 'Import committed successfully!');
      loadOverview();
      loadClasses();
    } catch (err) {
      showNotification('error', `Commit failed: ${err.message}`);
    } finally {
      setCommitLoading(false);
    }
  };

  // Handle Rollover Execution
  const handleExecuteRollover = async () => {
    if (rolloverConfirmation !== 'CONFIRM_ACADEMIC_YEAR_ROLLOVER') {
      showNotification('error', "Type 'CONFIRM_ACADEMIC_YEAR_ROLLOVER' exactly to execute.");
      return;
    }
    setRolloverExecuting(true);
    try {
      const res = await api.post('/data-management/academic-year/execute', {
        confirmation_token: rolloverConfirmation,
      });
      showNotification('success', res.message || 'Academic year rollover complete!');
      setRolloverModal(false);
      setRolloverConfirmation('');
      loadRolloverPreview();
      loadOverview();
      loadClasses();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setRolloverExecuting(false);
    }
  };

  // Handle Device Sync
  const handleRunLiveDeviceSync = async () => {
    setDeviceSyncLoading(true);
    try {
      const res = await api.get('/data-management/devices/sync-live?timeout=2.0');
      setDeviceSyncResult(res);
      showNotification('success', `Live sync completed: ${res.matched_count} matched.`);
    } catch (err) {
      showNotification('error', `Device check error: ${err.message}`);
    } finally {
      setDeviceSyncLoading(false);
    }
  };

  const handleDeviceFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setDeviceSyncLoading(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await api.postForm('/data-management/devices/sync-upload', formData);
      setDeviceSyncResult(res);
      showNotification('success', `Export comparison complete: ${res.matched_count} matched.`);
    } catch (err) {
      showNotification('error', `Device export check error: ${err.message}`);
    } finally {
      setDeviceSyncLoading(false);
    }
  };

  // Handle Backups & Restore
  const handleCreateManualBackup = async () => {
    if (!manualBackupDesc.trim()) {
      showNotification('error', 'Please enter a description for the backup.');
      return;
    }
    setCreatingBackup(true);
    try {
      const res = await api.post('/data-management/backups/create', { description: manualBackupDesc.trim() });
      showNotification('success', res.message || 'Snapshot created.');
      setManualBackupModal(false);
      setManualBackupDesc('');
      loadBackups();
      loadOverview();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreModal.backup) return;
    setRestoring(true);
    try {
      const res = await api.post('/data-management/backups/restore', { backup_id: restoreModal.backup.backup_id });
      showNotification('success', res.message || 'Backup restored successfully.');
      setRestoreModal({ open: false, backup: null });
      loadBackups();
      loadOverview();
      loadClasses();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div style={{ padding: '2rem', background: '#0e0e0e', minHeight: '100vh', color: '#fff' }}>
      {/* Toast Notification */}
      {notification.text && (
        <div
          style={{
            position: 'fixed',
            top: '1.5rem',
            right: '1.5rem',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '1rem 1.5rem',
            borderRadius: '6px',
            background: notification.type === 'error' ? '#2a1111' : '#112a1a',
            border: `1px solid ${notification.type === 'error' ? '#e53e3e' : '#38a169'}`,
            color: '#fff',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            fontSize: '0.85rem',
            maxWidth: '480px',
          }}
        >
          {notification.type === 'error' ? <AlertTriangle size={18} color="#e53e3e" /> : <CheckCircle2 size={18} color="#38a169" />}
          <span>{notification.text}</span>
          <button
            onClick={() => setNotification({ type: '', text: '' })}
            style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', marginLeft: 'auto' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ padding: '0.5rem', background: '#1e1e1e', borderRadius: '4px', border: '1px solid #333' }}>
              <Database size={24} color="#fff" />
            </div>
            <div>
              <h1 style={{ fontSize: '1.5rem', fontWeight: '800', margin: 0, letterSpacing: '0.05em' }}>DATA MANAGEMENT</h1>
              <span style={{ fontSize: '0.75rem', color: '#888', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Active Workbook & Persistent Roster Control
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={() => {
              if (activeTab === 'overview') loadOverview();
              else if (activeTab === 'students') loadStudents();
              else if (activeTab === 'classes') loadClasses();
              else if (activeTab === 'backups') loadBackups();
              else if (activeTab === 'audit') loadAudit();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1rem',
              background: '#1a1a1a',
              border: '1px solid #333',
              color: '#ccc',
              borderRadius: '4px',
              fontSize: '0.75rem',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} className={overviewLoading || studentLoading || classLoading ? 'spin' : ''} />
            REFRESH
          </button>

          <button
            onClick={() => setManualBackupModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1rem',
              background: '#252525',
              border: '1px solid #444',
              color: '#fff',
              borderRadius: '4px',
              fontSize: '0.75rem',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            <HardDrive size={14} />
            CREATE SNAPSHOT
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div
        style={{
          display: 'flex',
          gap: '0.25rem',
          borderBottom: '1px solid #222',
          marginBottom: '2rem',
          overflowX: 'auto',
          paddingBottom: '2px',
        }}
      >
        {[
          { id: 'overview', label: 'OVERVIEW', icon: <Sliders size={15} /> },
          { id: 'students', label: 'STUDENT MANAGEMENT', icon: <Users size={15} /> },
          { id: 'classes', label: 'CLASS / SHEETS', icon: <Layers size={15} /> },
          { id: 'import', label: 'BULK EXCEL IMPORT', icon: <FileSpreadsheet size={15} /> },
          { id: 'rollover', label: 'ACADEMIC YEAR', icon: <GraduationCap size={15} /> },
          { id: 'device_check', label: 'DEVICE SYNC', icon: <Network size={15} /> },
          { id: 'formatting', label: 'FORMAT MAINTENANCE', icon: <FileCheck size={15} /> },
          { id: 'backups', label: 'BACKUPS & RESTORE', icon: <HardDrive size={15} /> },
          { id: 'audit', label: 'CHANGE HISTORY', icon: <History size={15} /> },
          { id: 'adms_live_sync', label: 'ADMS LIVE SYNC', icon: <Radio size={15} /> },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              padding: '0.8rem 1.2rem',
              background: activeTab === tab.id ? '#1e1e1e' : 'transparent',
              border: 'none',
              borderBottom: activeTab === tab.id ? '2px solid #fff' : '2px solid transparent',
              color: activeTab === tab.id ? '#fff' : '#777',
              fontSize: '0.75rem',
              fontWeight: activeTab === tab.id ? '700' : '600',
              letterSpacing: '0.08em',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.15s ease',
            }}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div>
          {/* Key Metrics Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
            <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '6px', border: '1px solid #222' }}>
              <span style={{ fontSize: '0.7rem', color: '#888', textTransform: 'uppercase', letterSpacing: '0.1em' }}>TOTAL STUDENTS</span>
              <div style={{ fontSize: '2rem', fontWeight: '900', color: '#fff', marginTop: '0.4rem' }}>
                {overview ? overview.total_students.toLocaleString() : '...'}
              </div>
              <span style={{ fontSize: '0.7rem', color: '#555' }}>Across active attendance master</span>
            </div>

            <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '6px', border: '1px solid #222' }}>
              <span style={{ fontSize: '0.7rem', color: '#888', textTransform: 'uppercase', letterSpacing: '0.1em' }}>CLASS WORKSHEETS</span>
              <div style={{ fontSize: '2rem', fontWeight: '900', color: '#fff', marginTop: '0.4rem' }}>
                {overview ? overview.total_classes : '...'}
              </div>
              <span style={{ fontSize: '0.7rem', color: '#555' }}>Fixed 10-column (A:J) structure</span>
            </div>

            <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '6px', border: '1px solid #222' }}>
              <span style={{ fontSize: '0.7rem', color: '#888', textTransform: 'uppercase', letterSpacing: '0.1em' }}>TODAY'S ATTENDANCE</span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', marginTop: '0.4rem' }}>
                <span style={{ fontSize: '2rem', fontWeight: '900', color: '#38a169' }}>
                  {overview ? overview.present_today.toLocaleString() : '...'}
                </span>
                <span style={{ fontSize: '0.85rem', color: '#888' }}>
                  / {overview ? (overview.present_today + overview.absent_today).toLocaleString() : ''}
                </span>
              </div>
              <span style={{ fontSize: '0.7rem', color: '#555' }}>Present punches captured</span>
            </div>

            <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '6px', border: '1px solid #222' }}>
              <span style={{ fontSize: '0.7rem', color: '#888', textTransform: 'uppercase', letterSpacing: '0.1em' }}>LATEST SNAPSHOT</span>
              <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#ddd', marginTop: '0.6rem' }}>
                {overview && overview.latest_backup ? new Date(overview.latest_backup).toLocaleString() : 'None Recorded'}
              </div>
              <span style={{ fontSize: '0.7rem', color: '#555' }}>{overview ? `${overview.backup_count} total backups` : ''}</span>
            </div>
          </div>

          {/* Academic Breakdown Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
            {[
              { year: 'FIRST YEAR (I)', count: overview?.first_year || 0, color: '#4299e1' },
              { year: 'SECOND YEAR (II)', count: overview?.second_year || 0, color: '#48bb78' },
              { year: 'THIRD YEAR (III)', count: overview?.third_year || 0, color: '#ecc94b' },
              { year: 'FOURTH YEAR (IV)', count: overview?.fourth_year || 0, color: '#ed8936' },
            ].map((y) => (
              <div key={y.year} style={{ background: '#141414', padding: '1rem', borderRadius: '4px', border: '1px solid #222' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700', letterSpacing: '0.05em' }}>{y.year}</span>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: y.color }} />
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: '800', marginTop: '0.4rem', color: '#fff' }}>
                  {y.count.toLocaleString()}
                </div>
              </div>
            ))}
          </div>

          {/* Quick Action Navigation Grid */}
          <div style={{ background: '#141414', padding: '1.5rem', borderRadius: '6px', border: '1px solid #222' }}>
            <h3 style={{ fontSize: '0.85rem', fontWeight: '800', letterSpacing: '0.1em', color: '#aaa', margin: '0 0 1rem 0' }}>
              DATA MANAGEMENT ACTIONS
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {[
                { title: 'Student Management', desc: 'Add, search, edit, move, or delete students', tab: 'students', icon: <Users size={18} /> },
                { title: 'Class & Sheet Setup', desc: 'Create, rename, or duplicate class worksheets', tab: 'classes', icon: <Layers size={18} /> },
                { title: 'Smart Bulk Import', desc: 'Import college admission Excel/CSV spreadsheets', tab: 'import', icon: <FileSpreadsheet size={18} /> },
                { title: 'Academic Year Rollover', desc: 'Promote continuing batches and archive graduates', tab: 'rollover', icon: <GraduationCap size={18} /> },
                { title: 'Device Sync Verification', desc: 'Compare enrolled identities with Excel workbook', tab: 'device_check', icon: <Network size={18} /> },
                { title: 'Excel Format Maintenance', desc: 'Verify black borders, column widths, row heights & cell alignments', tab: 'formatting', icon: <FileCheck size={18} /> },
                { title: 'Backup & Restore History', desc: 'Manage snapshots and restore earlier states safely', tab: 'backups', icon: <HardDrive size={18} /> },
                { title: 'ADMS Live Sync (Task 4)', desc: 'Real-time biometric push sync across verified registered devices', tab: 'adms_live_sync', icon: <Radio size={18} /> },
              ].map((act) => (
                <div
                  key={act.title}
                  onClick={() => setActiveTab(act.tab)}
                  style={{
                    background: '#1a1a1a',
                    padding: '1.25rem',
                    borderRadius: '4px',
                    border: '1px solid #282828',
                    cursor: 'pointer',
                    transition: 'border 0.2s ease',
                  }}
                  onMouseOver={(e) => (e.currentTarget.style.borderColor = '#555')}
                  onMouseOut={(e) => (e.currentTarget.style.borderColor = '#282828')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem', color: '#fff' }}>
                    {act.icon}
                    <span style={{ fontWeight: '700', fontSize: '0.85rem' }}>{act.title}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: '#888' }}>{act.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. STUDENT MANAGEMENT TAB */}
      {activeTab === 'students' && (
        <div>
          {/* Controls Bar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '0.75rem', flex: 1, minWidth: '320px' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={16} color="#666" style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder={studentClassFilter ? `Search all students in ${studentClassFilter} (by name or code)...` : "Search by student name or employee code..."}
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.8rem 0.65rem 2.4rem',
                    background: '#161616',
                    border: '1px solid #333',
                    borderRadius: '4px',
                    color: '#fff',
                    fontSize: '0.8rem',
                  }}
                />
              </div>

              {/* Class Filter */}
              <select
                value={studentClassFilter}
                onChange={(e) => {
                  setStudentClassFilter(e.target.value);
                  setStudentPage(1);
                }}
                style={{
                  padding: '0.65rem 1rem',
                  background: '#161616',
                  border: studentClassFilter ? '1px solid #48bb78' : '1px solid #333',
                  borderRadius: '4px',
                  color: '#fff',
                  fontSize: '0.8rem',
                  maxWidth: '220px',
                  fontWeight: studentClassFilter ? '700' : 'normal',
                }}
              >
                <option value="">All Classes (100 Sheets)</option>
                {classes.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.student_count})
                  </option>
                ))}
              </select>

              {/* Status Filter */}
              <select
                value={studentStatusFilter}
                onChange={(e) => {
                  setStudentStatusFilter(e.target.value);
                  setStudentPage(1);
                }}
                style={{
                  padding: '0.65rem 1rem',
                  background: '#161616',
                  border: '1px solid #333',
                  borderRadius: '4px',
                  color: '#fff',
                  fontSize: '0.8rem',
                  maxWidth: '140px',
                }}
              >
                <option value="">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Not Present">Not Present</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setStudentForm({ emp_code: '', name: '', class_name: studentClassFilter || classes[0]?.name || '' });
                setStudentModal({ open: true, mode: 'create', student: null });
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.25rem',
                background: '#fff',
                color: '#000',
                border: 'none',
                borderRadius: '4px',
                fontWeight: '700',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              <Plus size={16} />
              ADD STUDENT
            </button>
          </div>

          {/* Class View Headline & Total Students Banner (Requirement 4) */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.9rem 1.25rem',
              background: '#161616',
              border: '1px solid #282828',
              borderRadius: '6px',
              marginBottom: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div
                style={{
                  padding: '0.45rem',
                  background: studentClassFilter ? '#1e2d24' : '#222',
                  border: `1px solid ${studentClassFilter ? '#2f633f' : '#333'}`,
                  borderRadius: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Layers size={18} color={studentClassFilter ? '#48bb78' : '#aaa'} />
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#fff', letterSpacing: '0.02em', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span>
                    {studentClassFilter
                      ? `${studentClassFilter} — ${studentTotal} Students`
                      : `All Classes — ${studentTotal.toLocaleString()} Students`}
                  </span>
                  {studentClassFilter && (
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        padding: '0.2rem 0.6rem',
                        background: 'rgba(72, 187, 120, 0.15)',
                        border: '1px solid rgba(72, 187, 120, 0.4)',
                        color: '#48bb78',
                        borderRadius: '4px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      Continuous View (Full Class)
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#888', marginTop: '3px' }}>
                  {studentClassFilter
                    ? `Displaying all ${studentTotal} enrolled students in worksheet "${studentClassFilter}" without pagination. Scroll vertically to review.`
                    : `Showing paginated view across all 100 worksheets (Page ${studentPage} of ${Math.max(1, Math.ceil(studentTotal / studentLimit))}). Select a class above for continuous view.`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              {debouncedSearch && (
                <span style={{ fontSize: '0.75rem', color: '#aaa', background: '#222', padding: '0.3rem 0.6rem', borderRadius: '4px', border: '1px solid #333' }}>
                  Filter: &ldquo;{debouncedSearch}&rdquo; ({studentTotal.toLocaleString()} found)
                </span>
              )}
              {studentClassFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setStudentClassFilter('');
                    setStudentPage(1);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.45rem 0.8rem',
                    background: '#222',
                    border: '1px solid #333',
                    color: '#ccc',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                  title="Switch to All Classes view"
                >
                  <X size={13} />
                  Reset Class Filter
                </button>
              )}
            </div>
          </div>

          {/* Students Table with Sticky Header (Requirements 1, 3, 10, 11) */}
          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', overflow: 'hidden' }}>
            <div
              ref={studentTableContainerRef}
              style={{
                maxHeight: '620px',
                overflowY: 'auto',
                overflowX: 'auto',
                position: 'relative',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                <thead>
                  <tr
                    style={{
                      background: '#1a1a1a',
                      borderBottom: '1px solid #333',
                      color: '#888',
                      textTransform: 'uppercase',
                      fontSize: '0.7rem',
                      letterSpacing: '0.08em',
                    }}
                  >
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '60px' }}>SNo.</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '120px' }}>Emp Code</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333' }}>Student Name</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '130px' }}>Class Sheet</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '150px' }}>Last Punch</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '100px' }}>Direction</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '110px' }}>Status</th>
                    <th style={{ position: 'sticky', top: 0, zIndex: 10, background: '#1a1a1a', padding: '0.85rem 1rem', borderBottom: '1px solid #333', width: '130px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {studentLoading ? (
                    <tr>
                      <td colSpan="8" style={{ padding: '3.5rem 1rem', textAlign: 'center', color: '#666' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                          <RefreshCw size={24} className="spin" style={{ animation: 'spin 1s linear infinite' }} />
                          <span>Loading student records from active workbook (attendance_master.xlsx)...</span>
                        </div>
                      </td>
                    </tr>
                  ) : students.length === 0 ? (
                    <tr>
                      <td colSpan="8" style={{ padding: '3.5rem 1rem', textAlign: 'center', color: '#666' }}>
                        No students found matching your search or filters.
                      </td>
                    </tr>
                  ) : (
                    students.map((st) => (
                      <tr
                        key={`${st.sheet}-${st.emp_code}`}
                        style={{ borderBottom: '1px solid #1e1e1e', transition: 'background 0.15s ease' }}
                        onMouseOver={(e) => (e.currentTarget.style.background = '#1a1a1a')}
                        onMouseOut={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td style={{ padding: '0.75rem 1rem', color: '#888', fontFamily: 'monospace' }}>{st.sno}</td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: '700', color: '#fff', fontFamily: 'monospace' }}>
                          {st.emp_code}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: '600' }}>{st.name}</td>
                        <td style={{ padding: '0.75rem 1rem' }}>
                          <span style={{ padding: '0.2rem 0.5rem', background: '#222', borderRadius: '3px', fontSize: '0.75rem', color: '#bbb' }}>
                            {st.sheet}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', color: '#aaa', fontFamily: 'monospace' }}>{st.last_punch || '-'}</td>
                        <td style={{ padding: '0.75rem 1rem', color: '#aaa' }}>{st.direction || '-'}</td>
                        <td style={{ padding: '0.75rem 1rem' }}>
                          <span
                            style={{
                              padding: '0.25rem 0.6rem',
                              borderRadius: '4px',
                              fontSize: '0.7rem',
                              fontWeight: '700',
                              background: st.status.toLowerCase() === 'present' ? 'rgba(56, 161, 105, 0.2)' : 'rgba(229, 62, 62, 0.15)',
                              color: st.status.toLowerCase() === 'present' ? '#48bb78' : '#e53e3e',
                              border: `1px solid ${st.status.toLowerCase() === 'present' ? 'rgba(56, 161, 105, 0.4)' : 'rgba(229, 62, 62, 0.3)'}`,
                            }}
                          >
                            {st.status}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                            <button
                              type="button"
                              title="Correct Attendance"
                              onClick={() => {
                                setStudentAttendanceModal({
                                  open: true,
                                  student: st,
                                  status: st.status,
                                  punchTime: st.last_punch || '',
                                  reason: '',
                                });
                              }}
                              style={{
                                padding: '0.35rem',
                                background: '#252525',
                                border: '1px solid #333',
                                color: '#ccc',
                                borderRadius: '3px',
                                cursor: 'pointer',
                              }}
                            >
                              <ShieldCheck size={14} />
                            </button>

                            <button
                              type="button"
                              title="Edit Student / Move Class"
                              onClick={() => {
                                setStudentForm({ emp_code: st.emp_code, name: st.name, class_name: st.sheet });
                                setStudentModal({ open: true, mode: 'edit', student: st });
                              }}
                              style={{
                                padding: '0.35rem',
                                background: '#252525',
                                border: '1px solid #333',
                                color: '#ccc',
                                borderRadius: '3px',
                                cursor: 'pointer',
                              }}
                            >
                              <Edit2 size={14} />
                            </button>

                            <button
                              type="button"
                              title="Delete Student"
                              onClick={() => {
                                setStudentDeleteModal({ open: true, student: st, reason: '' });
                              }}
                              style={{
                                padding: '0.35rem',
                                background: '#2b1414',
                                border: '1px solid #4a2222',
                                color: '#e53e3e',
                                borderRadius: '3px',
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar vs Class View Footer (Requirement 2 & Requirement 9) */}
            {!studentClassFilter ? (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.8rem 1.25rem',
                  borderTop: '1px solid #222',
                  background: '#161616',
                  fontSize: '0.75rem',
                  color: '#888',
                }}
              >
                <span>
                  Showing {students.length} of {studentTotal.toLocaleString()} students across all classes
                </span>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    disabled={studentPage <= 1}
                    onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                    style={{
                      padding: '0.35rem 0.7rem',
                      background: '#222',
                      border: '1px solid #333',
                      color: studentPage <= 1 ? '#555' : '#fff',
                      borderRadius: '3px',
                      cursor: studentPage <= 1 ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.2rem',
                    }}
                  >
                    <ChevronLeft size={14} /> Prev
                  </button>
                  <span style={{ padding: '0 0.5rem', color: '#ccc', fontWeight: '600' }}>
                    Page {studentPage} of {Math.max(1, Math.ceil(studentTotal / studentLimit))}
                  </span>
                  <button
                    type="button"
                    disabled={studentPage >= Math.ceil(studentTotal / studentLimit)}
                    onClick={() => setStudentPage((p) => p + 1)}
                    style={{
                      padding: '0.35rem 0.7rem',
                      background: '#222',
                      border: '1px solid #333',
                      color: studentPage >= Math.ceil(studentTotal / studentLimit) ? '#555' : '#fff',
                      borderRadius: '3px',
                      cursor: studentPage >= Math.ceil(studentTotal / studentLimit) ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.2rem',
                    }}
                  >
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.8rem 1.25rem',
                  borderTop: '1px solid #222',
                  background: '#161616',
                  fontSize: '0.75rem',
                  color: '#888',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle2 size={14} color="#48bb78" />
                  <span>
                    Showing all <strong>{students.length}</strong> students in <strong>{studentClassFilter}</strong> (Continuous View &mdash; Pagination Controls Disabled)
                  </span>
                </div>
                <span style={{ color: '#666', fontSize: '0.7rem' }}>
                  Complete class roster loaded. Use vertical scroll to navigate.
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. CLASS / SHEET MANAGEMENT TAB */}
      {activeTab === 'classes' && (
        <div>
          {/* Header Controls */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <div style={{ position: 'relative', width: '220px' }}>
                <Search size={14} color="#666" style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Filter classes..."
                  value={classSearch}
                  onChange={(e) => setClassSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.8rem 0.5rem 2.2rem',
                    background: '#161616',
                    border: '1px solid #333',
                    borderRadius: '4px',
                    color: '#fff',
                    fontSize: '0.75rem',
                  }}
                />
              </div>

              {/* Year Filter Buttons */}
              {['ALL', 'I', 'II', 'III', 'IV'].map((yr) => (
                <button
                  key={yr}
                  onClick={() => setClassYearFilter(yr)}
                  style={{
                    padding: '0.5rem 0.8rem',
                    background: classYearFilter === yr ? '#333' : '#1a1a1a',
                    border: `1px solid ${classYearFilter === yr ? '#666' : '#2a2a2a'}`,
                    color: classYearFilter === yr ? '#fff' : '#888',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  {yr === 'ALL' ? 'ALL YEARS' : `YEAR ${yr}`}
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                setNewClassName('');
                setCreateClassModal(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1.25rem',
                background: '#fff',
                color: '#000',
                border: 'none',
                borderRadius: '4px',
                fontWeight: '700',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              <Plus size={16} />
              NEW CLASS SHEET
            </button>
          </div>

          {/* Classes Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
            {classes
              .filter((c) => {
                const matchesYear = classYearFilter === 'ALL' || c.year === classYearFilter;
                const matchesSearch = !classSearch || c.name.toLowerCase().includes(classSearch.toLowerCase());
                return matchesYear && matchesSearch;
              })
              .map((c) => (
                <div
                  key={c.name}
                  style={{
                    background: '#161616',
                    border: '1px solid #282828',
                    borderRadius: '6px',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                      <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: '800', color: '#fff' }}>{c.name}</h4>
                      <span
                        style={{
                          fontSize: '0.65rem',
                          padding: '0.2rem 0.5rem',
                          background: '#222',
                          color: '#aaa',
                          borderRadius: '3px',
                          fontWeight: '700',
                        }}
                      >
                        YEAR {c.year}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem', fontSize: '0.75rem', color: '#888', marginBottom: '1rem' }}>
                      <span>Dept: <strong style={{ color: '#bbb' }}>{c.department}</strong></span>
                      <span>Sec: <strong style={{ color: '#bbb' }}>{c.section || 'None'}</strong></span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.6rem 0.8rem', background: '#1c1c1c', borderRadius: '4px', marginBottom: '1rem' }}>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: '#666' }}>ENROLLED</div>
                        <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#fff' }}>{c.student_count}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: '#666' }}>ATTENDANCE</div>
                        <div style={{ fontSize: '1.1rem', fontWeight: '800', color: c.attendance_percentage > 75 ? '#48bb78' : '#e53e3e' }}>
                          {c.attendance_percentage}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', borderTop: '1px solid #222', paddingTop: '0.75rem' }}>
                    <button
                      onClick={() => setRenameModal({ open: true, sheet: c, newName: c.name })}
                      style={{
                        flex: 1,
                        padding: '0.4rem',
                        background: '#222',
                        border: '1px solid #333',
                        color: '#ccc',
                        borderRadius: '3px',
                        fontSize: '0.7rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      Rename
                    </button>

                    <button
                      onClick={() => setDuplicateModal({ open: true, sourceSheet: c.name, newName: `${c.name} Copy` })}
                      style={{
                        flex: 1,
                        padding: '0.4rem',
                        background: '#222',
                        border: '1px solid #333',
                        color: '#ccc',
                        borderRadius: '3px',
                        fontSize: '0.7rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      Duplicate
                    </button>

                    <button
                      onClick={() => setDeleteClassModal({ open: true, sheet: c, force: false, reason: '' })}
                      style={{
                        padding: '0.4rem 0.6rem',
                        background: '#2b1414',
                        border: '1px solid #4a2222',
                        color: '#e53e3e',
                        borderRadius: '3px',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 4. SMART BULK EXCEL IMPORT TAB */}
      {activeTab === 'import' && (
        <div style={{ maxWidth: '900px', margin: '0 auto' }}>
          {/* Progress Indicator */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2.5rem', position: 'relative' }}>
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
                    background: importStep >= st.num ? '#fff' : '#222',
                    color: importStep >= st.num ? '#000' : '#666',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: '800',
                    fontSize: '0.8rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  {importStep > st.num ? <Check size={16} /> : st.num}
                </div>
                <span style={{ fontSize: '0.75rem', fontWeight: importStep === st.num ? '700' : '500', color: importStep >= st.num ? '#fff' : '#666' }}>
                  {st.title}
                </span>
              </div>
            ))}
          </div>

          {/* STEP 1: UPLOAD */}
          {importStep === 1 && (
            <div style={{ background: '#141414', padding: '2.5rem', borderRadius: '8px', border: '1px solid #222', textAlign: 'center' }}>
              <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept=".xlsx,.xls,.csv" style={{ display: 'none' }} />
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed #333',
                  padding: '3.5rem 2rem',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  transition: 'border 0.2s ease',
                  background: '#161616',
                }}
                onMouseOver={(e) => (e.currentTarget.style.borderColor = '#666')}
                onMouseOut={(e) => (e.currentTarget.style.borderColor = '#333')}
              >
                <div style={{ width: '48px', height: '48px', background: '#222', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem auto' }}>
                  <FileUp size={24} color="#fff" />
                </div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: '700', margin: '0 0 0.5rem 0' }}>Select College Admission Spreadsheet</h3>
                <p style={{ fontSize: '0.8rem', color: '#888', margin: 0, maxWidth: '420px', marginInline: 'auto' }}>
                  Supports XLSX, XLS, and CSV files. Columns will be automatically detected and mapped to BIOSYNC attendance worksheets.
                </p>
                {uploadLoading && <div style={{ marginTop: '1rem', color: '#4299e1', fontSize: '0.8rem' }}>Uploading and inspecting structure...</div>}
              </div>
            </div>
          )}

          {/* STEP 2: MAP COLUMNS */}
          {importStep === 2 && fileAnalysis && (
            <div style={{ background: '#141414', padding: '2rem', borderRadius: '8px', border: '1px solid #222' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: '800', margin: '0 0 0.5rem 0' }}>Column Mapping & Class Assignment</h3>
              <p style={{ fontSize: '0.8rem', color: '#888', margin: '0 0 1.5rem 0' }}>
                Map the columns in '{fileAnalysis.file_name}' to standard BIOSYNC student identity fields.
              </p>

              {/* Source Sheet Selection if multi-sheet */}
              {fileAnalysis.sheets.length > 1 && (
                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: '700', color: '#aaa', display: 'block', marginBottom: '0.5rem' }}>
                    Select Source Sheet in File:
                  </label>
                  <select
                    value={selectedSourceSheet}
                    onChange={(e) => {
                      setSelectedSourceSheet(e.target.value);
                      const sh = fileAnalysis.sheets.find((s) => s.sheet_name === e.target.value);
                      if (sh) setColumnMapping(sh.suggested_mapping);
                    }}
                    style={{ padding: '0.6rem', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '4px', width: '100%' }}
                  >
                    {fileAnalysis.sheets.map((s) => (
                      <option key={s.sheet_name} value={s.sheet_name}>
                        {s.sheet_name} ({s.total_rows} rows)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Mapping Controls */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: '700', color: '#aaa', display: 'block', marginBottom: '0.5rem' }}>
                    Biometric / Employee Code *
                  </label>
                  <select
                    value={columnMapping.emp_code || ''}
                    onChange={(e) => setColumnMapping({ ...columnMapping, emp_code: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                  >
                    <option value="">-- Select Column --</option>
                    {fileAnalysis.sheets[0].headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: '0.7rem', color: '#666', marginTop: '0.25rem', display: 'block' }}>Preserved as text with leading zeros</span>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: '700', color: '#aaa', display: 'block', marginBottom: '0.5rem' }}>
                    Student Full Name *
                  </label>
                  <select
                    value={columnMapping.name || ''}
                    onChange={(e) => setColumnMapping({ ...columnMapping, name: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                  >
                    <option value="">-- Select Column --</option>
                    {fileAnalysis.sheets[0].headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: '0.7rem', color: '#666', marginTop: '0.25rem', display: 'block' }}>Written into column D of attendance master</span>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: '700', color: '#aaa', display: 'block', marginBottom: '0.5rem' }}>
                    Class / Branch Column (Optional)
                  </label>
                  <select
                    value={columnMapping.class_name || ''}
                    onChange={(e) => setColumnMapping({ ...columnMapping, class_name: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                  >
                    <option value="">-- Not in Column --</option>
                    {fileAnalysis.sheets[0].headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Destination Mode */}
              <div style={{ background: '#181818', padding: '1.25rem', borderRadius: '6px', border: '1px solid #282828', marginBottom: '1.5rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#ccc', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.75rem' }}>
                  Target Class Assignment
                </span>
                <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input type="radio" checked={targetClassMode === 'single'} onChange={() => setTargetClassMode('single')} />
                    Import all students into one class
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input type="radio" checked={targetClassMode === 'column'} onChange={() => setTargetClassMode('column')} />
                    Assign class from spreadsheet column
                  </label>
                </div>

                {targetClassMode === 'single' && (
                  <div>
                    <label style={{ fontSize: '0.75rem', color: '#888', display: 'block', marginBottom: '0.4rem' }}>Destination Class Sheet:</label>
                    <select
                      value={singleTargetClass}
                      onChange={(e) => setSingleTargetClass(e.target.value)}
                      style={{ padding: '0.6rem', background: '#141414', border: '1px solid #333', color: '#fff', borderRadius: '4px', width: '280px' }}
                    >
                      <option value="">-- Choose Class --</option>
                      {classes.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Duplicate Strategy */}
              <div style={{ background: '#181818', padding: '1.25rem', borderRadius: '6px', border: '1px solid #282828', marginBottom: '2rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#ccc', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '0.75rem' }}>
                  Duplicate Employee Code Conflict Policy
                </span>
                <div style={{ display: 'flex', gap: '1.5rem' }}>
                  {[
                    { id: 'skip', label: 'Skip existing (Safest)' },
                    { id: 'update', label: 'Update matching student name' },
                    { id: 'reject', label: 'Reject entire import on conflict' },
                  ].map((pol) => (
                    <label key={pol.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                      <input type="radio" checked={duplicateStrategy === pol.id} onChange={() => setDuplicateStrategy(pol.id)} />
                      {pol.label}
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <button
                  onClick={() => setImportStep(1)}
                  style={{ padding: '0.6rem 1.25rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Back
                </button>
                <button
                  onClick={handlePreviewImport}
                  disabled={previewLoading || !columnMapping.emp_code || !columnMapping.name}
                  style={{
                    padding: '0.6rem 1.5rem',
                    background: '#fff',
                    color: '#000',
                    fontWeight: '700',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: previewLoading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {previewLoading ? 'Analyzing...' : 'Preview Validation & Conflicts'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: PREVIEW & VALIDATE */}
          {importStep === 3 && importPreview && (
            <div style={{ background: '#141414', padding: '2rem', borderRadius: '8px', border: '1px solid #222' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: '800', margin: '0 0 1rem 0' }}>Validation Summary & Impact Preview</h3>

              {/* Stat Chips */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                <div style={{ background: '#1a1a1a', padding: '1rem', borderRadius: '4px', border: '1px solid #2a2a2a' }}>
                  <div style={{ fontSize: '0.7rem', color: '#888' }}>TOTAL ROWS</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800' }}>{importPreview.total_rows_detected}</div>
                </div>
                <div style={{ background: '#162b1a', padding: '1rem', borderRadius: '4px', border: '1px solid #285430' }}>
                  <div style={{ fontSize: '0.7rem', color: '#48bb78' }}>VALID STUDENTS</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#48bb78' }}>{importPreview.valid_count}</div>
                </div>
                <div style={{ background: '#2b2216', padding: '1rem', borderRadius: '4px', border: '1px solid #543d28' }}>
                  <div style={{ fontSize: '0.7rem', color: '#ecc94b' }}>DUPLICATES DETECTED</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#ecc94b' }}>{importPreview.duplicate_count}</div>
                </div>
                <div style={{ background: '#2b1616', padding: '1rem', borderRadius: '4px', border: '1px solid #542828' }}>
                  <div style={{ fontSize: '0.7rem', color: '#e53e3e' }}>INVALID ROWS</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#e53e3e' }}>{importPreview.invalid_count}</div>
                </div>
              </div>

              {/* New classes notice */}
              {importPreview.new_classes_to_create.length > 0 && (
                <div style={{ padding: '0.8rem 1rem', background: '#1c222b', border: '1px solid #2b394d', borderRadius: '4px', marginBottom: '1.5rem', fontSize: '0.8rem' }}>
                  <strong style={{ color: '#63b3ed' }}>New Worksheets Will Be Auto-Created:</strong>{' '}
                  {importPreview.new_classes_to_create.join(', ')} (formatted with standard 10-column BIOSYNC template).
                </div>
              )}

              {/* Duplicate Conflicts Display */}
              {importPreview.duplicate_records.length > 0 && (
                <div style={{ marginBottom: '1.5rem' }}>
                  <h4 style={{ fontSize: '0.8rem', color: '#ecc94b', margin: '0 0 0.5rem 0' }}>
                    Duplicate Code Details (Action: {duplicateStrategy.toUpperCase()})
                  </h4>
                  <div style={{ maxHeight: '180px', overflowY: 'auto', background: '#181818', border: '1px solid #282828', borderRadius: '4px', padding: '0.5rem' }}>
                    <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ color: '#888', borderBottom: '1px solid #333' }}>
                          <th style={{ padding: '0.4rem' }}>Row</th>
                          <th style={{ padding: '0.4rem' }}>Code</th>
                          <th style={{ padding: '0.4rem' }}>Name</th>
                          <th style={{ padding: '0.4rem' }}>Target Class</th>
                          <th style={{ padding: '0.4rem' }}>Conflict Detail</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.duplicate_records.map((dup, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #222' }}>
                            <td style={{ padding: '0.4rem', color: '#888' }}>{dup.row_number}</td>
                            <td style={{ padding: '0.4rem', fontWeight: '700' }}>{dup.emp_code}</td>
                            <td style={{ padding: '0.4rem' }}>{dup.name}</td>
                            <td style={{ padding: '0.4rem', color: '#aaa' }}>{dup.target_class}</td>
                            <td style={{ padding: '0.4rem', color: '#ecc94b' }}>{dup.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Sample Valid Records Preview */}
              <h4 style={{ fontSize: '0.8rem', color: '#aaa', margin: '0 0 0.5rem 0' }}>Sample Records To Be Committed:</h4>
              <div style={{ maxHeight: '200px', overflowY: 'auto', background: '#181818', border: '1px solid #282828', borderRadius: '4px', padding: '0.5rem', marginBottom: '2rem' }}>
                <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ color: '#888', borderBottom: '1px solid #333' }}>
                      <th style={{ padding: '0.4rem' }}>Emp Code</th>
                      <th style={{ padding: '0.4rem' }}>Student Name</th>
                      <th style={{ padding: '0.4rem' }}>Assigned Class</th>
                      <th style={{ padding: '0.4rem' }}>Operation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPreview.valid_records_preview.map((rec, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #222' }}>
                        <td style={{ padding: '0.4rem', fontFamily: 'monospace', fontWeight: '700' }}>{rec.emp_code}</td>
                        <td style={{ padding: '0.4rem' }}>{rec.name}</td>
                        <td style={{ padding: '0.4rem', color: '#bbb' }}>{rec.target_class}</td>
                        <td style={{ padding: '0.4rem', color: rec.action === 'UPDATE' ? '#ecc94b' : '#48bb78', fontWeight: '700' }}>
                          {rec.action}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button
                  onClick={() => setImportStep(2)}
                  style={{ padding: '0.6rem 1.25rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Back to Mapping
                </button>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', color: '#888' }}>Automatic safety backup will be taken before commit</span>
                  <button
                    onClick={handleCommitImport}
                    disabled={commitLoading || importPreview.valid_count === 0}
                    style={{
                      padding: '0.65rem 1.75rem',
                      background: '#38a169',
                      color: '#fff',
                      fontWeight: '800',
                      border: 'none',
                      borderRadius: '4px',
                      cursor: commitLoading ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {commitLoading ? 'Committing Batch...' : `Commit Import (${importPreview.valid_count} Students)`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: RESULTS */}
          {importStep === 4 && importResults && (
            <div style={{ background: '#141414', padding: '2.5rem', borderRadius: '8px', border: '1px solid #222', textAlign: 'center' }}>
              <div style={{ width: '56px', height: '56px', background: 'rgba(56, 161, 105, 0.2)', border: '1px solid #38a169', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem auto' }}>
                <CheckCircle2 size={32} color="#48bb78" />
              </div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: '800', margin: '0 0 0.5rem 0' }}>Bulk Import Completed Successfully</h2>
              <p style={{ color: '#888', fontSize: '0.85rem', margin: '0 0 2rem 0' }}>
                Records have been safely written to <code>attendance_master.xlsx</code> and synced to persistent roster.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', maxWidth: '600px', margin: '0 auto 2rem auto', textAlign: 'left' }}>
                <div style={{ background: '#1a1a1a', padding: '1rem', borderRadius: '4px', border: '1px solid #333' }}>
                  <div style={{ fontSize: '0.7rem', color: '#888' }}>NEWLY INSERTED</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#48bb78' }}>{importResults.imported_count}</div>
                </div>
                <div style={{ background: '#1a1a1a', padding: '1rem', borderRadius: '4px', border: '1px solid #333' }}>
                  <div style={{ fontSize: '0.7rem', color: '#888' }}>UPDATED</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#ecc94b' }}>{importResults.updated_count}</div>
                </div>
                <div style={{ background: '#1a1a1a', padding: '1rem', borderRadius: '4px', border: '1px solid #333' }}>
                  <div style={{ fontSize: '0.7rem', color: '#888' }}>SKIPPED</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#888' }}>{importResults.skipped_count}</div>
                </div>
              </div>

              <button
                onClick={() => {
                  setImportStep(1);
                  setUploadedFile(null);
                  setFileAnalysis(null);
                  setImportPreview(null);
                  setImportResults(null);
                  setActiveTab('students');
                }}
                style={{ padding: '0.65rem 1.5rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                View Students Table
              </button>
            </div>
          )}
        </div>
      )}

      {/* 5. ACADEMIC YEAR MANAGEMENT TAB */}
      {activeTab === 'rollover' && (
        <div>
          <div style={{ background: '#141414', padding: '1.5rem', borderRadius: '6px', border: '1px solid #222', marginBottom: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800' }}>Academic Year Progression Control</h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#888' }}>
                  Institutes automatic class advancement: I → II, II → III, III → IV, and IV → Archived Batch.
                </p>
              </div>

              <button
                onClick={() => setRolloverModal(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.65rem 1.25rem',
                  background: '#ed8936',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '4px',
                  fontWeight: '700',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                <GraduationCap size={16} />
                EXECUTE YEAR ROLLOVER
              </button>
            </div>
          </div>

          {rolloverPreview && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
              {/* Continuing Batch Promotions */}
              <div style={{ background: '#161616', border: '1px solid #222', borderRadius: '6px', padding: '1.5rem' }}>
                <h4 style={{ fontSize: '0.85rem', fontWeight: '800', color: '#48bb78', textTransform: 'uppercase', margin: '0 0 1rem 0' }}>
                  Continuing Batch Promotions ({rolloverPreview.total_continuing_students} Students)
                </h4>
                <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: '#888', borderBottom: '1px solid #333' }}>
                        <th style={{ padding: '0.4rem' }}>Current Sheet</th>
                        <th style={{ padding: '0.4rem' }}></th>
                        <th style={{ padding: '0.4rem' }}>Promoted To</th>
                        <th style={{ padding: '0.4rem', textAlign: 'right' }}>Students</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rolloverPreview.promotions.map((p, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #222' }}>
                          <td style={{ padding: '0.4rem', fontWeight: '600' }}>{p.current_sheet}</td>
                          <td style={{ padding: '0.4rem', color: '#555' }}>→</td>
                          <td style={{ padding: '0.4rem', fontWeight: '700', color: '#48bb78' }}>{p.new_sheet}</td>
                          <td style={{ padding: '0.4rem', textAlign: 'right', color: '#aaa' }}>{p.student_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Graduating Classes */}
              <div style={{ background: '#161616', border: '1px solid #222', borderRadius: '6px', padding: '1.5rem' }}>
                <h4 style={{ fontSize: '0.85rem', fontWeight: '800', color: '#ed8936', textTransform: 'uppercase', margin: '0 0 1rem 0' }}>
                  Graduating Classes ({rolloverPreview.total_graduating_students} Students)
                </h4>
                <p style={{ fontSize: '0.75rem', color: '#888', marginBottom: '1rem' }}>
                  Fourth-year students will be safely archived to <code>Graduated_Batch_{new Date().getFullYear()}.xlsx</code>.
                </p>
                <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: '#888', borderBottom: '1px solid #333' }}>
                        <th style={{ padding: '0.4rem' }}>Class Sheet</th>
                        <th style={{ padding: '0.4rem' }}>Destination</th>
                        <th style={{ padding: '0.4rem', textAlign: 'right' }}>Students</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rolloverPreview.graduating_classes.map((g, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #222' }}>
                          <td style={{ padding: '0.4rem', fontWeight: '600' }}>{g.current_sheet}</td>
                          <td style={{ padding: '0.4rem', color: '#aaa' }}>{g.destination}</td>
                          <td style={{ padding: '0.4rem', textAlign: 'right', color: '#aaa' }}>{g.student_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. DEVICE SYNCHRONIZATION CHECK TAB */}
      {activeTab === 'device_check' && (
        <div>
          <div style={{ background: '#141414', padding: '1.5rem', borderRadius: '6px', border: '1px solid #222', marginBottom: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800' }}>Biometric Device vs Excel Synchronization Check</h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#888' }}>
                  Compares registered biometric employee codes on physical devices with active attendance workbook records.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <input type="file" ref={deviceFileInputRef} onChange={handleDeviceFileUpload} accept=".xlsx,.xls,.csv" style={{ display: 'none' }} />
                <button
                  onClick={() => deviceFileInputRef.current?.click()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.65rem 1rem',
                    background: '#222',
                    border: '1px solid #333',
                    color: '#ccc',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  <FileUp size={14} />
                  UPLOAD DEVICE EXPORT
                </button>

                <button
                  onClick={handleRunLiveDeviceSync}
                  disabled={deviceSyncLoading}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.65rem 1.25rem',
                    background: '#fff',
                    color: '#000',
                    border: 'none',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    cursor: deviceSyncLoading ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Network size={14} className={deviceSyncLoading ? 'spin' : ''} />
                  {deviceSyncLoading ? 'CHECKING DEVICES...' : 'RUN LIVE DEVICE SCAN'}
                </button>
              </div>
            </div>
          </div>

          {/* Sync Results Display */}
          {deviceSyncResult ? (
            <div>
              {/* Summary Stats */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
                <div style={{ background: '#161616', padding: '1rem', borderRadius: '4px', border: '1px solid #222' }}>
                  <div style={{ fontSize: '0.7rem', color: '#888' }}>MODE</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: '800', color: '#fff' }}>{deviceSyncResult.mode}</div>
                </div>
                <div style={{ background: '#162b1a', padding: '1rem', borderRadius: '4px', border: '1px solid #285430' }}>
                  <div style={{ fontSize: '0.7rem', color: '#48bb78' }}>MATCHED IN BOTH</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#48bb78' }}>{deviceSyncResult.matched_count}</div>
                </div>
                <div style={{ background: '#2b2216', padding: '1rem', borderRadius: '4px', border: '1px solid #543d28' }}>
                  <div style={{ fontSize: '0.7rem', color: '#ecc94b' }}>IN EXCEL, MISSING IN DEVICE</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#ecc94b' }}>{deviceSyncResult.missing_in_device_count}</div>
                </div>
                <div style={{ background: '#2b1616', padding: '1rem', borderRadius: '4px', border: '1px solid #542828' }}>
                  <div style={{ fontSize: '0.7rem', color: '#e53e3e' }}>IN DEVICE, MISSING IN EXCEL</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#e53e3e' }}>{deviceSyncResult.missing_in_excel_count}</div>
                </div>
              </div>

              {/* Devices Connectivity Status if Live */}
              {deviceSyncResult.mode === 'LIVE_SDK' && (
                <div style={{ background: '#161616', border: '1px solid #222', borderRadius: '6px', padding: '1rem', marginBottom: '2rem' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#888', textTransform: 'uppercase' }}>
                    Device Connectivity ({deviceSyncResult.online_count} Online, {deviceSyncResult.offline_count} Offline / Unreachable)
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
                    {deviceSyncResult.online_devices.map((d) => (
                      <span key={d.name} style={{ padding: '0.25rem 0.5rem', background: '#112a1a', border: '1px solid #38a169', borderRadius: '3px', fontSize: '0.7rem', color: '#48bb78' }}>
                        {d.name} ({d.user_count} users)
                      </span>
                    ))}
                    {deviceSyncResult.offline_devices.map((d) => (
                      <span key={d.name} style={{ padding: '0.25rem 0.5rem', background: '#2a1111', border: '1px solid #e53e3e', borderRadius: '3px', fontSize: '0.7rem', color: '#e53e3e' }}>
                        {d.name} (Offline)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Discrepancies Table */}
              <div style={{ background: '#161616', border: '1px solid #222', borderRadius: '6px', overflow: 'hidden' }}>
                <div style={{ display: 'flex', gap: '1rem', padding: '0.8rem 1rem', background: '#1a1a1a', borderBottom: '1px solid #282828' }}>
                  <button
                    onClick={() => setDeviceSyncFilter('missing_in_device')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: deviceSyncFilter === 'missing_in_device' ? '#fff' : '#888',
                      fontWeight: deviceSyncFilter === 'missing_in_device' ? '700' : '500',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    Missing in Device ({deviceSyncResult.missing_in_device_count})
                  </button>
                  <button
                    onClick={() => setDeviceSyncFilter('missing_in_excel')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: deviceSyncFilter === 'missing_in_excel' ? '#fff' : '#888',
                      fontWeight: deviceSyncFilter === 'missing_in_excel' ? '700' : '500',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    Missing in Excel ({deviceSyncResult.missing_in_excel_count})
                  </button>
                </div>

                <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ color: '#888', borderBottom: '1px solid #282828', background: '#181818' }}>
                        <th style={{ padding: '0.6rem 1rem' }}>Emp Code</th>
                        <th style={{ padding: '0.6rem 1rem' }}>Name</th>
                        <th style={{ padding: '0.6rem 1rem' }}>Class / Device</th>
                        <th style={{ padding: '0.6rem 1rem' }}>Observation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deviceSyncFilter === 'missing_in_device'
                        ? deviceSyncResult.missing_in_device.map((item, i) => (
                            <tr key={i} style={{ borderBottom: '1px solid #202020' }}>
                              <td style={{ padding: '0.6rem 1rem', fontFamily: 'monospace', fontWeight: '700' }}>{item.emp_code}</td>
                              <td style={{ padding: '0.6rem 1rem' }}>{item.name}</td>
                              <td style={{ padding: '0.6rem 1rem', color: '#bbb' }}>{item.sheet}</td>
                              <td style={{ padding: '0.6rem 1rem', color: '#ecc94b' }}>{item.issue}</td>
                            </tr>
                          ))
                        : deviceSyncResult.missing_in_excel.map((item, i) => (
                            <tr key={i} style={{ borderBottom: '1px solid #202020' }}>
                              <td style={{ padding: '0.6rem 1rem', fontFamily: 'monospace', fontWeight: '700' }}>{item.emp_code}</td>
                              <td style={{ padding: '0.6rem 1rem' }}>{item.device_name || '-'}</td>
                              <td style={{ padding: '0.6rem 1rem', color: '#bbb' }}>{(item.devices || []).join(', ')}</td>
                              <td style={{ padding: '0.6rem 1rem', color: '#e53e3e' }}>{item.issue}</td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ background: '#141414', padding: '3rem', borderRadius: '6px', border: '1px solid #222', textAlign: 'center', color: '#666' }}>
              Run a live device scan or upload a biometric export spreadsheet to inspect enrollment discrepancies.
            </div>
          )}
        </div>
      )}

      {/* 7. FORMAT MAINTENANCE TAB */}
      {activeTab === 'formatting' && (
        <div>
          <div style={{ background: '#141414', padding: '1.5rem', borderRadius: '6px', border: '1px solid #222', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', letterSpacing: '0.02em', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <FileCheck size={20} color="#48bb78" />
                  Excel Format Maintenance & Standards Verification
                </h3>
                <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.8rem', color: '#888' }}>
                  Enforces complete black cell borders (A:J), intelligent column widths, centered/left alignments, uniform row heights, and single-line headers.
                </p>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  value={formatSheet}
                  onChange={(e) => {
                    setFormatSheet(e.target.value);
                    setFormatValidation(null);
                  }}
                  style={{
                    padding: '0.65rem 1rem',
                    background: '#161616',
                    border: '1px solid #333',
                    borderRadius: '4px',
                    color: '#fff',
                    fontSize: '0.8rem',
                    minWidth: '220px',
                  }}
                >
                  <option value="">All Worksheets (101 Sheets)</option>
                  {classes.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.student_count} students)
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleValidateFormatting(formatSheet)}
                  disabled={formatValidating}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.65rem 1.1rem',
                    background: '#222',
                    border: '1px solid #444',
                    color: '#fff',
                    borderRadius: '4px',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    cursor: formatValidating ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Search size={14} className={formatValidating ? 'spin' : ''} />
                  {formatValidating
                    ? 'Validating...'
                    : formatSheet
                    ? `VALIDATE ${formatSheet}`
                    : 'VALIDATE ALL SHEETS'}
                </button>

                <button
                  type="button"
                  onClick={() => setFormatRepairModal({ open: true, sheetName: formatSheet, isAll: !formatSheet })}
                  disabled={formatRepairing || formatValidating}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.65rem 1.25rem',
                    background: '#38a169',
                    border: 'none',
                    color: '#fff',
                    borderRadius: '4px',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    cursor: formatRepairing ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Wrench size={14} />
                  {formatSheet ? `REPAIR ${formatSheet}` : 'REPAIR ALL SHEETS'}
                </button>
              </div>
            </div>

            {/* Safety Notice */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.75rem 1rem', background: '#191919', borderRadius: '4px', border: '1px solid #282828', fontSize: '0.75rem', color: '#aaa' }}>
              <ShieldCheck size={16} color="#48bb78" />
              <span>
                <strong>Safety Guarantee:</strong> An automated snapshot backup is recorded before every repair. Student identities, employee codes, attendance records, formulas, and report footers are 100% strictly preserved.
              </span>
            </div>
          </div>

          {/* Validation Results Display */}
          {formatValidation && (
            <div>
              {/* Single Sheet Result */}
              {formatValidation.single_sheet && formatValidation.result && (
                <div>
                  {/* Status Banner */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '1.25rem 1.5rem',
                      background: formatValidation.result.is_valid ? '#112215' : '#221911',
                      border: `1px solid ${formatValidation.result.is_valid ? '#38a169' : '#ecc94b'}`,
                      borderRadius: '6px',
                      marginBottom: '1.5rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      {formatValidation.result.is_valid ? (
                        <CheckCircle2 size={24} color="#48bb78" />
                      ) : (
                        <AlertTriangle size={24} color="#ecc94b" />
                      )}
                      <div>
                        <div style={{ fontSize: '1.1rem', fontWeight: '800', color: '#fff' }}>
                          {formatValidation.result.sheet_name}: {formatValidation.result.is_valid ? '100% Fully Compliant' : `${formatValidation.result.issue_count} Formatting Discrepancies Found`}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#aaa', marginTop: '2px' }}>
                          {formatValidation.result.is_valid
                            ? 'All column headers, widths, cell borders across A:J, and alignments match BIOSYNC standards.'
                            : 'This worksheet requires formatting adjustments to ensure full readability and border coverage.'}
                        </div>
                      </div>
                    </div>

                    {!formatValidation.result.is_valid && (
                      <button
                        type="button"
                        onClick={() => setFormatRepairModal({ open: true, sheetName: formatValidation.result.sheet_name, isAll: false })}
                        style={{
                          padding: '0.6rem 1.25rem',
                          background: '#38a169',
                          color: '#fff',
                          fontWeight: '700',
                          border: 'none',
                          borderRadius: '4px',
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                        }}
                      >
                        Repair This Sheet Now
                      </button>
                    )}
                  </div>

                  {/* Metrics Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                    <div style={{ background: '#161616', padding: '1rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700' }}>CLASS WORKSHEET</span>
                      <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#fff', marginTop: '0.3rem' }}>
                        {formatValidation.result.sheet_name}
                      </div>
                    </div>
                    <div style={{ background: '#161616', padding: '1rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700' }}>STUDENT COUNT</span>
                      <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#fff', marginTop: '0.3rem' }}>
                        {formatValidation.result.student_count}
                      </div>
                    </div>
                    <div style={{ background: '#161616', padding: '1rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700' }}>BLACK BORDER COVERAGE</span>
                      <div style={{ fontSize: '1.25rem', fontWeight: '800', color: formatValidation.result.border_coverage_percent === 100 ? '#48bb78' : '#e53e3e', marginTop: '0.3rem' }}>
                        {formatValidation.result.border_coverage_percent}%
                      </div>
                    </div>
                    <div style={{ background: '#161616', padding: '1rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700' }}>REPORT FOOTER</span>
                      <div style={{ fontSize: '1.25rem', fontWeight: '800', color: formatValidation.result.has_footer ? '#48bb78' : '#aaa', marginTop: '0.3rem' }}>
                        {formatValidation.result.has_footer ? 'Preserved' : 'None Present'}
                      </div>
                    </div>
                  </div>

                  {/* Issues List (if any) */}
                  {formatValidation.result.issues.length > 0 && (
                    <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '6px', border: '1px solid #282828', marginBottom: '1.5rem' }}>
                      <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', fontWeight: '800', color: '#ecc94b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Identified Formatting Discrepancies ({formatValidation.result.issues.length})
                      </h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {formatValidation.result.issues.map((iss, i) => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.8rem', color: '#ddd', padding: '0.4rem 0.6rem', background: '#1a1a1a', borderRadius: '4px', borderLeft: '3px solid #ecc94b' }}>
                            <AlertCircle size={14} color="#ecc94b" />
                            <span>{iss}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Column Widths Inspection Table */}
                  <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '6px', border: '1px solid #282828' }}>
                    <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', fontWeight: '800', color: '#aaa', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Column Widths & Visibility Inspection
                    </h4>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ color: '#888', borderBottom: '1px solid #333', background: '#1a1a1a' }}>
                            <th style={{ padding: '0.5rem 0.75rem' }}>Col</th>
                            <th style={{ padding: '0.5rem 0.75rem' }}>Field</th>
                            <th style={{ padding: '0.5rem 0.75rem' }}>Current Width</th>
                            <th style={{ padding: '0.5rem 0.75rem' }}>Standard Min Width</th>
                            <th style={{ padding: '0.5rem 0.75rem' }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            { col: 'A', name: 'SNo.', min: 8.0 },
                            { col: 'B', name: 'Emp Code', min: 15.0 },
                            { col: 'C', name: 'Blank Separator', min: 6.0 },
                            { col: 'D', name: 'Name', min: 35.0 },
                            { col: 'E', name: 'Last Punch', min: 16.0 },
                            { col: 'F', name: 'Blank Separator', min: 6.0 },
                            { col: 'G', name: 'Direction', min: 15.0 },
                            { col: 'H', name: 'Punch Records', min: 25.0 },
                            { col: 'I', name: 'Blank Separator', min: 6.0 },
                            { col: 'J', name: 'Status', min: 18.0 },
                          ].map((c) => {
                            const cur = formatValidation.result.column_widths[c.col] || 0;
                            const ok = cur >= c.min;
                            return (
                              <tr key={c.col} style={{ borderBottom: '1px solid #202020' }}>
                                <td style={{ padding: '0.5rem 0.75rem', fontWeight: '700', fontFamily: 'monospace' }}>{c.col}</td>
                                <td style={{ padding: '0.5rem 0.75rem', color: '#ccc' }}>{c.name}</td>
                                <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace', color: ok ? '#fff' : '#ecc94b', fontWeight: '700' }}>
                                  {cur}
                                </td>
                                <td style={{ padding: '0.5rem 0.75rem', color: '#888' }}>{c.min}</td>
                                <td style={{ padding: '0.5rem 0.75rem' }}>
                                  <span style={{ padding: '0.15rem 0.5rem', borderRadius: '3px', fontSize: '0.7rem', fontWeight: '700', background: ok ? 'rgba(56, 161, 105, 0.2)' : 'rgba(236, 201, 75, 0.15)', color: ok ? '#48bb78' : '#ecc94b' }}>
                                    {ok ? 'OPTIMAL' : 'BELOW MINIMUM'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* All Sheets Summary Result */}
              {!formatValidation.single_sheet && formatValidation.summary && (
                <div>
                  {/* Summary Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                    <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700', textTransform: 'uppercase' }}>TOTAL WORKSHEETS</span>
                      <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#fff', marginTop: '0.3rem' }}>
                        {formatValidation.summary.total_sheets}
                      </div>
                    </div>
                    <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700', textTransform: 'uppercase' }}>COMPLIANT SHEETS</span>
                      <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#48bb78', marginTop: '0.3rem' }}>
                        {formatValidation.summary.valid_sheets}
                      </div>
                    </div>
                    <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700', textTransform: 'uppercase' }}>NEEDING REPAIR</span>
                      <div style={{ fontSize: '1.8rem', fontWeight: '800', color: formatValidation.summary.invalid_sheets > 0 ? '#ecc94b' : '#48bb78', marginTop: '0.3rem' }}>
                        {formatValidation.summary.invalid_sheets}
                      </div>
                    </div>
                    <div style={{ background: '#161616', padding: '1.25rem', borderRadius: '4px', border: '1px solid #282828' }}>
                      <span style={{ fontSize: '0.7rem', color: '#888', fontWeight: '700', textTransform: 'uppercase' }}>TOTAL DISCREPANCIES</span>
                      <div style={{ fontSize: '1.8rem', fontWeight: '800', color: formatValidation.summary.total_issues > 0 ? '#e53e3e' : '#48bb78', marginTop: '0.3rem' }}>
                        {formatValidation.summary.total_issues}
                      </div>
                    </div>
                  </div>

                  {/* Sheets Table */}
                  <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', overflow: 'hidden' }}>
                    <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #222', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: '800', color: '#fff' }}>Worksheet Compliance Inventory</h4>
                      <span style={{ fontSize: '0.75rem', color: '#888' }}>
                        Click &lsquo;Inspect&rsquo; to examine individual sheet issues or &lsquo;Repair All Sheets&rsquo; to execute complete batch repair.
                      </span>
                    </div>

                    <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
                      <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #333', color: '#888', textTransform: 'uppercase' }}>
                            <th style={{ padding: '0.6rem 1rem' }}>Worksheet</th>
                            <th style={{ padding: '0.6rem 1rem' }}>Students</th>
                            <th style={{ padding: '0.6rem 1rem' }}>Border Coverage</th>
                            <th style={{ padding: '0.6rem 1rem' }}>Discrepancies</th>
                            <th style={{ padding: '0.6rem 1rem' }}>Status</th>
                            <th style={{ padding: '0.6rem 1rem', textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {formatValidation.summary.sheets.map((st) => (
                            <tr key={st.sheet_name} style={{ borderBottom: '1px solid #202020' }}>
                              <td style={{ padding: '0.6rem 1rem', fontWeight: '700', color: '#fff' }}>{st.sheet_name}</td>
                              <td style={{ padding: '0.6rem 1rem', color: '#aaa' }}>{st.student_count}</td>
                              <td style={{ padding: '0.6rem 1rem', color: st.border_coverage_percent === 100 ? '#48bb78' : '#ecc94b', fontWeight: '600' }}>
                                {st.border_coverage_percent}%
                              </td>
                              <td style={{ padding: '0.6rem 1rem', color: st.issue_count === 0 ? '#48bb78' : '#e53e3e', fontWeight: '700' }}>
                                {st.issue_count} issue(s)
                              </td>
                              <td style={{ padding: '0.6rem 1rem' }}>
                                <span
                                  style={{
                                    padding: '0.2rem 0.5rem',
                                    borderRadius: '3px',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    background: st.is_valid ? 'rgba(56, 161, 105, 0.2)' : 'rgba(236, 201, 75, 0.15)',
                                    color: st.is_valid ? '#48bb78' : '#ecc94b',
                                  }}
                                >
                                  {st.is_valid ? 'COMPLIANT' : 'NEEDS REPAIR'}
                                </span>
                              </td>
                              <td style={{ padding: '0.6rem 1rem', textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormatSheet(st.sheet_name);
                                      handleValidateFormatting(st.sheet_name);
                                    }}
                                    style={{
                                      padding: '0.3rem 0.6rem',
                                      background: '#222',
                                      border: '1px solid #333',
                                      color: '#ccc',
                                      borderRadius: '3px',
                                      cursor: 'pointer',
                                      fontSize: '0.7rem',
                                      fontWeight: '600',
                                    }}
                                  >
                                    Inspect
                                  </button>
                                  {!st.is_valid && (
                                    <button
                                      type="button"
                                      onClick={() => setFormatRepairModal({ open: true, sheetName: st.sheet_name, isAll: false })}
                                      style={{
                                        padding: '0.3rem 0.6rem',
                                        background: '#2b1a11',
                                        border: '1px solid #4a2d1a',
                                        color: '#ecc94b',
                                        borderRadius: '3px',
                                        cursor: 'pointer',
                                        fontSize: '0.7rem',
                                        fontWeight: '700',
                                      }}
                                    >
                                      Repair
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Empty Prompt when no validation run yet */}
          {!formatValidation && !formatValidating && (
            <div style={{ background: '#141414', padding: '3.5rem', borderRadius: '6px', border: '1px solid #222', textAlign: 'center', color: '#666' }}>
              <FileCheck size={40} color="#444" style={{ marginBottom: '1rem' }} />
              <h4 style={{ color: '#aaa', margin: '0 0 0.5rem 0' }}>No Format Validation Run Yet</h4>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#777' }}>
                Select a worksheet above (such as <strong>TEST</strong> or <strong>All Worksheets</strong>) and click <strong>VALIDATE</strong> to inspect borders, column widths, row heights, and header visibility.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 8. BACKUPS & RESTORE TAB */}
      {activeTab === 'backups' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800' }}>Snapshots & Disaster Recovery</h3>
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#888' }}>
                Automated snapshots are preserved in <code>C:\AttendanceAutomation\BIOSYNC_DataManagement\backups</code>.
              </p>
            </div>

            <button
              onClick={() => setManualBackupModal(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1.25rem',
                background: '#fff',
                color: '#000',
                border: 'none',
                borderRadius: '4px',
                fontWeight: '700',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              <HardDrive size={16} />
              NEW SNAPSHOT
            </button>
          </div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', overflow: 'hidden' }}>
            <table style={{ width: '100%', fontSize: '0.8rem', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #333', color: '#888', textTransform: 'uppercase', fontSize: '0.7rem' }}>
                  <th style={{ padding: '0.8rem 1rem' }}>Backup ID</th>
                  <th style={{ padding: '0.8rem 1rem' }}>Timestamp</th>
                  <th style={{ padding: '0.8rem 1rem' }}>Operation Type</th>
                  <th style={{ padding: '0.8rem 1rem' }}>Description</th>
                  <th style={{ padding: '0.8rem 1rem' }}>Size</th>
                  <th style={{ padding: '0.8rem 1rem', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {backupLoading ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                      Loading backup inventory...
                    </td>
                  </tr>
                ) : backups.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                      No snapshots found yet. Click 'NEW SNAPSHOT' to create one.
                    </td>
                  </tr>
                ) : (
                  backups.map((bk) => (
                    <tr key={bk.backup_id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                      <td style={{ padding: '0.75rem 1rem', fontFamily: 'monospace', fontWeight: '700' }}>{bk.backup_id}</td>
                      <td style={{ padding: '0.75rem 1rem', color: '#aaa' }}>{new Date(bk.timestamp).toLocaleString()}</td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span style={{ padding: '0.2rem 0.5rem', background: '#222', borderRadius: '3px', fontSize: '0.7rem', color: '#bbb', fontWeight: '600' }}>
                          {bk.operation_type}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: '#ccc' }}>{bk.description}</td>
                      <td style={{ padding: '0.75rem 1rem', color: '#888' }}>{bk.size_mb} MB</td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <button
                          onClick={() => setRestoreModal({ open: true, backup: bk })}
                          style={{
                            padding: '0.4rem 0.8rem',
                            background: '#252525',
                            border: '1px solid #444',
                            color: '#fff',
                            borderRadius: '3px',
                            fontWeight: '600',
                            fontSize: '0.75rem',
                            cursor: 'pointer',
                          }}
                        >
                          Restore
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. CHANGE HISTORY / AUDIT LOGGING TAB */}
      {activeTab === 'audit' && (
        <div>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: '280px' }}>
              <Search size={14} color="#666" style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                placeholder="Search audit trail..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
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
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              style={{ padding: '0.55rem 1rem', background: '#161616', border: '1px solid #333', color: '#fff', borderRadius: '4px', fontSize: '0.75rem' }}
            >
              <option value="">All Actions</option>
              <option value="STUDENT_CREATE">STUDENT_CREATE</option>
              <option value="STUDENT_EDIT">STUDENT_EDIT</option>
              <option value="STUDENT_DELETE">STUDENT_DELETE</option>
              <option value="CLASS_CREATE">CLASS_CREATE</option>
              <option value="CLASS_RENAME">CLASS_RENAME</option>
              <option value="CLASS_DELETE">CLASS_DELETE</option>
              <option value="BULK_IMPORT">BULK_IMPORT</option>
              <option value="ACADEMIC_YEAR_ROLLOVER">ACADEMIC_YEAR_ROLLOVER</option>
              <option value="ATTENDANCE_CORRECTION">ATTENDANCE_CORRECTION</option>
              <option value="BACKUP_RESTORE">BACKUP_RESTORE</option>
            </select>
          </div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: '6px', overflow: 'hidden' }}>
            <table style={{ width: '100%', fontSize: '0.75rem', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#1a1a1a', borderBottom: '1px solid #333', color: '#888', textTransform: 'uppercase' }}>
                  <th style={{ padding: '0.7rem 1rem' }}>ID</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Timestamp</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Admin</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Action</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Target</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Sheet</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Details</th>
                  <th style={{ padding: '0.7rem 1rem' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {auditLoading ? (
                  <tr>
                    <td colSpan="8" style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                      Loading audit logs from audit_log.sqlite3...
                    </td>
                  </tr>
                ) : auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ padding: '3rem', textAlign: 'center', color: '#666' }}>
                      No audit logs found.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} style={{ borderBottom: '1px solid #1e1e1e' }}>
                      <td style={{ padding: '0.65rem 1rem', color: '#666' }}>#{log.id}</td>
                      <td style={{ padding: '0.65rem 1rem', color: '#aaa', fontFamily: 'monospace' }}>
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td style={{ padding: '0.65rem 1rem', fontWeight: '700' }}>{log.admin_user}</td>
                      <td style={{ padding: '0.65rem 1rem' }}>
                        <span style={{ padding: '0.2rem 0.5rem', background: '#222', borderRadius: '3px', fontWeight: '600', color: '#ccc' }}>
                          {log.action}
                        </span>
                      </td>
                      <td style={{ padding: '0.65rem 1rem', fontFamily: 'monospace' }}>{log.target || '-'}</td>
                      <td style={{ padding: '0.65rem 1rem', color: '#bbb' }}>{log.sheet_name || '-'}</td>
                      <td style={{ padding: '0.65rem 1rem', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#888' }}>
                        {JSON.stringify(log.details)}
                      </td>
                      <td style={{ padding: '0.65rem 1rem' }}>
                        <span style={{ color: log.status === 'SUCCESS' ? '#48bb78' : '#e53e3e', fontWeight: '700' }}>
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 9. ADMS LIVE SYNC TAB (TASK 4) */}
      {activeTab === 'adms_live_sync' && (
        <AdmsLiveSyncTab showNotification={showNotification} />
      )}

      {/* ========================================================================= */}
      {/* MODALS */}
      {/* ========================================================================= */}

      {/* Add / Edit Student Modal */}
      {studentModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '1.1rem', fontWeight: '800' }}>
              {studentModal.mode === 'create' ? 'Add Student to Workbook' : 'Edit Student / Move Class'}
            </h3>
            <form onSubmit={handleSaveStudent}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Biometric / Employee Code</label>
                <input
                  type="text"
                  required
                  value={studentForm.emp_code}
                  onChange={(e) => setStudentForm({ ...studentForm, emp_code: e.target.value })}
                  placeholder="e.g. 25148001"
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Student Full Name</label>
                <input
                  type="text"
                  required
                  value={studentForm.name}
                  onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                  placeholder="e.g. John Doe"
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                />
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Class Worksheet</label>
                <select
                  value={studentForm.class_name}
                  onChange={(e) => setStudentForm({ ...studentForm, class_name: e.target.value })}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                >
                  {classes.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setStudentModal({ open: false, mode: 'create', student: null })}
                  style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '0.6rem 1.25rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  {studentModal.mode === 'create' ? 'Add Student' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Student Confirmation Modal */}
      {studentDeleteModal.open && studentDeleteModal.student && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#1a1111', border: '1px solid #552222', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '420px' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem', fontWeight: '800', color: '#e53e3e' }}>Delete Student Record</h3>
            <p style={{ fontSize: '0.8rem', color: '#ccc', margin: '0 0 1rem 0' }}>
              Are you sure you want to remove <strong>{studentDeleteModal.student.name}</strong> ({studentDeleteModal.student.emp_code}) from class <strong>{studentDeleteModal.student.sheet}</strong>?
            </p>
            <div style={{ padding: '0.6rem', background: '#221111', borderRadius: '4px', fontSize: '0.75rem', color: '#aaa', marginBottom: '1rem' }}>
              An automatic safety backup snapshot will be recorded prior to row deletion.
            </div>
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Reason for Deletion *</label>
              <input
                type="text"
                placeholder="e.g. Student transferred or left college"
                value={studentDeleteModal.reason}
                onChange={(e) => setStudentDeleteModal({ ...studentDeleteModal, reason: e.target.value })}
                style={{ width: '100%', padding: '0.6rem', background: '#111', border: '1px solid #442222', color: '#fff', borderRadius: '4px' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setStudentDeleteModal({ open: false, student: null, reason: '' })}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteStudent}
                style={{ padding: '0.6rem 1.25rem', background: '#e53e3e', color: '#fff', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Correction Modal */}
      {studentAttendanceModal.open && studentAttendanceModal.student && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', fontWeight: '800' }}>Attendance Correction</h3>
            <p style={{ fontSize: '0.75rem', color: '#888', margin: '0 0 1.25rem 0' }}>
              Modifies current-day attendance for <strong>{studentAttendanceModal.student.name}</strong> ({studentAttendanceModal.student.emp_code}).
            </p>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Attendance Status</label>
              <select
                value={studentAttendanceModal.status}
                onChange={(e) => setStudentAttendanceModal({ ...studentAttendanceModal, status: e.target.value })}
                style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
              >
                <option value="Present">Present</option>
                <option value="Not Present">Not Present</option>
              </select>
            </div>

            {studentAttendanceModal.status === 'Present' && (
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Punch Time (Optional)</label>
                <input
                  type="text"
                  placeholder="HH:MM:SS (defaults to current time)"
                  value={studentAttendanceModal.punchTime}
                  onChange={(e) => setStudentAttendanceModal({ ...studentAttendanceModal, punchTime: e.target.value })}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                />
              </div>
            )}

            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Reason for Correction *</label>
              <input
                type="text"
                required
                placeholder="e.g. Device failure / Medical on-duty"
                value={studentAttendanceModal.reason}
                onChange={(e) => setStudentAttendanceModal({ ...studentAttendanceModal, reason: e.target.value })}
                style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setStudentAttendanceModal({ open: false, student: null, status: 'Present', punchTime: '', reason: '' })}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleCorrectAttendance}
                style={{ padding: '0.6rem 1.25rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Apply Correction
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Class Modal */}
      {createClassModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '420px' }}>
            <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '1.1rem', fontWeight: '800' }}>Create New Class Sheet</h3>
            <form onSubmit={handleCreateClass}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Class Sheet Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. I CSE D or II AIML C"
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                />
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Formatting Template</label>
                <select
                  value={templateSheet}
                  onChange={(e) => setTemplateSheet(e.target.value)}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                >
                  {classes.map((c) => (
                    <option key={c.name} value={c.name}>
                      Copy structure from {c.name}
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.7rem', color: '#666', marginTop: '0.3rem', display: 'block' }}>
                  Column widths, styles, and headers will be accurately duplicated.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setCreateClassModal(false)}
                  style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '0.6rem 1.25rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Class Modal */}
      {renameModal.open && renameModal.sheet && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '420px' }}>
            <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '1.1rem', fontWeight: '800' }}>Rename Class Sheet</h3>
            <form onSubmit={handleRenameClass}>
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>New Class Name</label>
                <input
                  type="text"
                  required
                  value={renameModal.newName}
                  onChange={(e) => setRenameModal({ ...renameModal, newName: e.target.value })}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                />
                <span style={{ fontSize: '0.7rem', color: '#666', marginTop: '0.3rem', display: 'block' }}>
                  Renames sheet in active Excel workbook, persistent roster, and device registry.
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setRenameModal({ open: false, sheet: null, newName: '' })}
                  style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '0.6rem 1.25rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Save Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Class Modal */}
      {deleteClassModal.open && deleteClassModal.sheet && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#1a1111', border: '1px solid #552222', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem', fontWeight: '800', color: '#e53e3e' }}>Delete Class Worksheet</h3>
            <p style={{ fontSize: '0.8rem', color: '#ccc', margin: '0 0 1rem 0' }}>
              Are you sure you want to delete class sheet <strong>{deleteClassModal.sheet.name}</strong>?
            </p>
            {deleteClassModal.sheet.student_count > 0 && (
              <div style={{ padding: '0.75rem', background: '#2b1414', border: '1px solid #552222', borderRadius: '4px', marginBottom: '1rem' }}>
                <strong style={{ color: '#e53e3e', fontSize: '0.75rem', display: 'block', marginBottom: '0.25rem' }}>
                  WARNING: Non-Empty Worksheet ({deleteClassModal.sheet.student_count} Students)
                </strong>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', color: '#fff', cursor: 'pointer', marginTop: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={deleteClassModal.force}
                    onChange={(e) => setDeleteClassModal({ ...deleteClassModal, force: e.target.checked })}
                  />
                  I confirm deletion of all {deleteClassModal.sheet.student_count} student records in this sheet.
                </label>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setDeleteClassModal({ open: false, sheet: null, force: false, reason: '' })}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteClass}
                disabled={deleteClassModal.sheet.student_count > 0 && !deleteClassModal.force}
                style={{
                  padding: '0.6rem 1.25rem',
                  background: '#e53e3e',
                  color: '#fff',
                  fontWeight: '700',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: deleteClassModal.sheet.student_count > 0 && !deleteClassModal.force ? 'not-allowed' : 'pointer',
                }}
              >
                Delete Class Sheet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Template Modal */}
      {duplicateModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '420px' }}>
            <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '1.1rem', fontWeight: '800' }}>Duplicate Blank Template</h3>
            <form onSubmit={handleDuplicateTemplate}>
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>
                  New Class Name (Cloned from {duplicateModal.sourceSheet})
                </label>
                <input
                  type="text"
                  required
                  value={duplicateModal.newName}
                  onChange={(e) => setDuplicateModal({ ...duplicateModal, newName: e.target.value })}
                  style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setDuplicateModal({ open: false, sourceSheet: '', newName: '' })}
                  style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '0.6rem 1.25rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                  Clone Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rollover Confirmation Modal */}
      {rolloverModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#1a1111', border: '1px solid #552222', padding: '2.5rem', borderRadius: '8px', width: '100%', maxWidth: '500px' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.25rem', fontWeight: '900', color: '#ed8936' }}>Confirm Academic Year Rollover</h3>
            <p style={{ fontSize: '0.8rem', color: '#ccc', margin: '0 0 1rem 0' }}>
              This will advance all student years, archive fourth-year graduates, and prepare fresh empty first-year sheets.
            </p>
            <div style={{ padding: '0.75rem', background: '#221111', borderRadius: '4px', fontSize: '0.75rem', color: '#aaa', marginBottom: '1.25rem' }}>
              A full pre-rollover backup snapshot will be taken automatically.
            </div>
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>
                Type <strong>CONFIRM_ACADEMIC_YEAR_ROLLOVER</strong> to authorize:
              </label>
              <input
                type="text"
                placeholder="CONFIRM_ACADEMIC_YEAR_ROLLOVER"
                value={rolloverConfirmation}
                onChange={(e) => setRolloverConfirmation(e.target.value)}
                style={{ width: '100%', padding: '0.75rem', background: '#111', border: '1px solid #442222', color: '#fff', borderRadius: '4px', fontWeight: '700', letterSpacing: '0.05em' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => {
                  setRolloverModal(false);
                  setRolloverConfirmation('');
                }}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteRollover}
                disabled={rolloverExecuting || rolloverConfirmation !== 'CONFIRM_ACADEMIC_YEAR_ROLLOVER'}
                style={{
                  padding: '0.65rem 1.5rem',
                  background: '#ed8936',
                  color: '#fff',
                  fontWeight: '800',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: rolloverExecuting || rolloverConfirmation !== 'CONFIRM_ACADEMIC_YEAR_ROLLOVER' ? 'not-allowed' : 'pointer',
                }}
              >
                {rolloverExecuting ? 'Executing Rollover...' : 'Authorize Rollover'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Snapshot Modal */}
      {manualBackupModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '420px' }}>
            <h3 style={{ margin: '0 0 1.25rem 0', fontSize: '1.1rem', fontWeight: '800' }}>Create Manual Snapshot</h3>
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#aaa', display: 'block', marginBottom: '0.4rem' }}>Snapshot Description *</label>
              <input
                type="text"
                placeholder="e.g. Prior to term examination or manual adjustments"
                value={manualBackupDesc}
                onChange={(e) => setManualBackupDesc(e.target.value)}
                style={{ width: '100%', padding: '0.65rem', background: '#111', border: '1px solid #333', color: '#fff', borderRadius: '4px' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setManualBackupModal(false)}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleCreateManualBackup}
                disabled={creatingBackup}
                style={{ padding: '0.6rem 1.25rem', background: '#fff', color: '#000', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                {creatingBackup ? 'Creating Snapshot...' : 'Create Snapshot'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Backup Confirmation Modal */}
      {restoreModal.open && restoreModal.backup && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#1a1111', border: '1px solid #552222', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem', fontWeight: '800', color: '#e53e3e' }}>Confirm Workbook Restore</h3>
            <p style={{ fontSize: '0.8rem', color: '#ccc', margin: '0 0 1rem 0' }}>
              Restore state from snapshot <strong>{restoreModal.backup.backup_id}</strong> ({restoreModal.backup.description})?
            </p>
            <div style={{ padding: '0.65rem', background: '#221111', borderRadius: '4px', fontSize: '0.75rem', color: '#aaa', marginBottom: '1.5rem' }}>
              An automated pre-restore snapshot will be saved first so you can revert if needed.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setRestoreModal({ open: false, backup: null })}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleRestoreBackup}
                disabled={restoring}
                style={{ padding: '0.6rem 1.25rem', background: '#e53e3e', color: '#fff', fontWeight: '700', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                {restoring ? 'Restoring Snapshot...' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Format Repair Confirmation Modal */}
      {formatRepairModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#161616', border: '1px solid #333', padding: '2rem', borderRadius: '8px', width: '100%', maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem', fontWeight: '800', color: '#fff' }}>
              {formatRepairModal.isAll ? 'Repair All Worksheets' : `Repair Worksheet: ${formatRepairModal.sheetName}`}
            </h3>
            <p style={{ fontSize: '0.8rem', color: '#ccc', margin: '0 0 1rem 0', lineHeight: '1.4' }}>
              {formatRepairModal.isAll
                ? 'This will enforce the strict BIOSYNC Excel template standards across all active worksheets in the attendance master workbook. Header rows, continuous black borders, column widths, and alignments will be standardized.'
                : `This will repair and standardize formatting for worksheet '${formatRepairModal.sheetName}', ensuring headers, borders, column widths, row heights, and alignments match template standards.`}
            </p>
            <div style={{ padding: '0.65rem', background: '#111', border: '1px solid #222', borderRadius: '4px', fontSize: '0.75rem', color: '#888', marginBottom: '1.5rem' }}>
              🛡️ An automated pre-repair backup snapshot will be captured immediately before changes are saved.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setFormatRepairModal({ open: false, sheetName: '', isAll: false })}
                style={{ padding: '0.6rem 1rem', background: '#222', border: '1px solid #333', color: '#ccc', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteRepair}
                disabled={formatRepairing}
                style={{
                  padding: '0.6rem 1.25rem',
                  background: '#fff',
                  color: '#000',
                  fontWeight: '700',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: formatRepairing ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                {formatRepairing ? 'Repairing Workbook...' : 'Start Format Repair'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
