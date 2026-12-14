import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  FileSpreadsheet,
  HardDrive,
  History,
  Layers,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import { useHostelSyncMonitor } from '../../utils/useHostelSyncMonitor';
import { HostelAlert } from '../../components/HostelShared';
import HostelDataOverviewTab from '../../components/hostel/HostelDataOverviewTab';
import HostelStudentsTab from '../../components/hostel/HostelStudentsTab';
import HostelClassesTab from '../../components/hostel/HostelClassesTab';
import HostelBulkImportTab from '../../components/hostel/HostelBulkImportTab';
import HostelAuditHistoryTab from '../../components/hostel/HostelAuditHistoryTab';

const TABS = [
  { id: 'overview', label: 'OVERVIEW', icon: Database },
  { id: 'students', label: 'STUDENT MANAGEMENT', icon: Users },
  { id: 'classes', label: 'CLASS / SHEETS', icon: Layers },
  { id: 'import', label: 'BULK EXCEL IMPORT', icon: FileSpreadsheet },
  { id: 'audit', label: 'CHANGE HISTORY', icon: History },
];

export default function HostelDataManagementPage() {
  const { hostelApi } = useHostelAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [alertError, setAlertError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [snapshotLoading, setSnapshotLoading] = useState(false);

  const [hostelGroups, setHostelGroups] = useState([]);
  const [worksheets, setWorksheets] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [classesLoading, setClassesLoading] = useState(false);

  const [students, setStudents] = useState([]);
  const [studentTotal, setStudentTotal] = useState(0);
  const [studentPage, setStudentPage] = useState(1);
  const studentLimit = 50;
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentFilters, setStudentFilters] = useState({
    search: '',
    hostel_group: '',
    department: '',
    worksheet_name: '',
    academic_year_id: '',
    attendance_status: '',
    include_inactive: false,
  });
  const [debouncedStudentSearch, setDebouncedStudentSearch] = useState('');

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const auditLimit = 50;
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditFilters, setAuditFilters] = useState({
    search: '',
    action: '',
    status: '',
    date_from: '',
    date_to: '',
  });
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedStudentSearch(studentFilters.search), 250);
    return () => clearTimeout(t);
  }, [studentFilters.search]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedAuditSearch(auditFilters.search), 250);
    return () => clearTimeout(t);
  }, [auditFilters.search]);

  const loadReferenceData = useCallback(async () => {
    setClassesLoading(true);
    try {
      const [hgRes, wsRes, deptRes, ayRes] = await Promise.all([
        hostelApi.get('/api/data/hostels'),
        hostelApi.get('/api/data/worksheets'),
        hostelApi.get('/api/data/departments'),
        hostelApi.get('/api/data/academic-years'),
      ]);
      setHostelGroups(hgRes.items || []);
      setWorksheets(wsRes.items || []);
      setDepartments(deptRes.items || []);
      setAcademicYears(ayRes.items || []);
    } catch (err) {
      setAlertError(err);
    } finally {
      setClassesLoading(false);
    }
  }, [hostelApi]);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const res = await hostelApi.get('/api/data/overview');
      setOverview(res);
    } catch (err) {
      setAlertError(err);
    } finally {
      setOverviewLoading(false);
    }
  }, [hostelApi]);

  const loadStudents = useCallback(async () => {
    setStudentsLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(studentLimit),
        offset: String((studentPage - 1) * studentLimit),
      });
      if (studentFilters.include_inactive) {
        params.set('include_inactive', 'true');
      } else {
        params.set('is_active', 'true');
      }
      if (debouncedStudentSearch.trim()) params.set('search', debouncedStudentSearch.trim());
      if (studentFilters.hostel_group) params.set('hostel_group', studentFilters.hostel_group);
      if (studentFilters.department) params.set('department', studentFilters.department);
      if (studentFilters.worksheet_name) params.set('worksheet_name', studentFilters.worksheet_name);
      if (studentFilters.academic_year_id) params.set('academic_year_id', studentFilters.academic_year_id);
      if (studentFilters.attendance_status) params.set('attendance_status', studentFilters.attendance_status);

      const res = await hostelApi.get(`/api/data/residents?${params.toString()}`);
      setStudents(res.items || []);
      setStudentTotal(res.total || 0);
    } catch (err) {
      setAlertError(err);
    } finally {
      setStudentsLoading(false);
    }
  }, [
    hostelApi,
    studentPage,
    studentLimit,
    debouncedStudentSearch,
    studentFilters.hostel_group,
    studentFilters.department,
    studentFilters.worksheet_name,
    studentFilters.academic_year_id,
    studentFilters.attendance_status,
    studentFilters.include_inactive,
  ]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(auditLimit),
        offset: String((auditPage - 1) * auditLimit),
      });
      if (debouncedAuditSearch.trim()) params.set('search', debouncedAuditSearch.trim());
      if (auditFilters.action) params.set('action', auditFilters.action);
      if (auditFilters.status) params.set('status', auditFilters.status);
      if (auditFilters.date_from) params.set('date_from', auditFilters.date_from);
      if (auditFilters.date_to) params.set('date_to', auditFilters.date_to);

      const res = await hostelApi.get(`/api/data/audit?${params.toString()}`);
      setAuditLogs(res.items || []);
      setAuditTotal(res.total || 0);
    } catch (err) {
      setAlertError(err);
    } finally {
      setAuditLoading(false);
    }
  }, [
    hostelApi,
    auditPage,
    auditLimit,
    debouncedAuditSearch,
    auditFilters.action,
    auditFilters.status,
    auditFilters.date_from,
    auditFilters.date_to,
  ]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    if (activeTab === 'overview') loadOverview();
    else if (activeTab === 'students') loadStudents();
    else if (activeTab === 'classes') loadReferenceData();
    else if (activeTab === 'audit') loadAudit();
  }, [activeTab, loadOverview, loadStudents, loadReferenceData, loadAudit]);

  const handleRefresh = useCallback(() => {
    setAlertError(null);
    loadReferenceData();
    if (activeTab === 'overview') loadOverview();
    else if (activeTab === 'students') loadStudents();
    else if (activeTab === 'audit') loadAudit();
  }, [activeTab, loadReferenceData, loadOverview, loadStudents, loadAudit]);

  const { syncStatus, syncingNow, triggerSyncNow } = useHostelSyncMonitor({
    hostelApi,
    enabled: true,
    onRevisionChanged: () => {
      loadReferenceData();
      if (activeTab === 'overview') loadOverview();
      else if (activeTab === 'students') loadStudents();
      else if (activeTab === 'audit') loadAudit();
    },
  });

  const handleSyncNow = async () => {
    setAlertError(null);
    setNotice(null);
    try {
      const res = await triggerSyncNow();
      const sm = res?.summary;
      if (sm) {
        setNotice(
          `Excel master synchronized (${sm.workbook_residents} residents across ${sm.workbook_sheets} sheets; +${sm.additions} / ~${sm.updates + sm.transfers} / -${sm.deactivations}).`
        );
      } else {
        setNotice('Authoritative Excel master synchronization completed.');
      }
      handleRefresh();
    } catch (err) {
      setAlertError(err);
    }
  };

  const handleCreateSnapshot = async () => {
    if (snapshotLoading) return;
    setSnapshotLoading(true);
    setAlertError(null);
    setNotice(null);
    try {
      const res = await hostelApi.post('/api/data/backups/create', {
        backup_type: 'FULL_OPERATIONAL',
        retention_classification: 'MANUAL_SNAPSHOT',
      });
      setNotice(`Verified operational snapshot created (${res.backup?.id || 'completed'}).`);
      loadOverview();
    } catch (err) {
      setAlertError(err);
    } finally {
      setSnapshotLoading(false);
    }
  };

  const refreshAfterMutation = async (msg) => {
    setNotice(msg);
    await Promise.all([loadReferenceData(), loadOverview()]);
    if (activeTab === 'students') await loadStudents();
    if (activeTab === 'audit') await loadAudit();
  };

  const handleInspectFile = async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return hostelApi.post(`/api/data/import/inspect?filename=${encodeURIComponent(file.name)}`, fd, {
      timeoutMs: 60000,
    });
  };

  const handleExportWorkbook = async () => {
    try {
      const q = studentFilters.worksheet_name
        ? `?worksheets=${encodeURIComponent(studentFilters.worksheet_name)}`
        : '';
      await hostelApi.downloadBlob(`/api/data/export${q}`);
      setNotice('Canonical resident workbook export downloaded.');
    } catch (err) {
      setAlertError(err);
    }
  };

  const disabledFlags = [];

  return (
    <div style={{ padding: '0.25rem 0 2rem' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '6px',
              background: '#222',
              border: '1px solid #333',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Database size={20} color="#fff" />
          </div>
          <div>
            <h2
              style={{
                fontSize: '1.25rem',
                fontWeight: 900,
                margin: 0,
                letterSpacing: '0.06em',
                color: '#fff',
              }}
            >
              DATA MANAGEMENT
            </h2>
            <div style={{ fontSize: '0.7rem', color: '#888', letterSpacing: '0.1em', textTransform: 'uppercase', marginTop: '0.15rem' }}>
              ACTIVE WORKBOOK & PERSISTENT ROSTER CONTROL
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={syncingNow}
            onClick={handleSyncNow}
            title="Synchronize authoritative Excel master workbooks and SQLite now"
            style={{
              padding: '0.52rem 0.95rem',
              background: '#171717',
              border: '1px solid #3a3a3a',
              color: '#fff',
              borderRadius: '4px',
              cursor: syncingNow ? 'wait' : 'pointer',
              fontSize: '0.76rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <RefreshCw size={14} className={syncingNow ? 'hostel-spin' : ''} />
            <span>{syncingNow ? 'SYNCING...' : 'SYNC NOW'}</span>
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            style={{
              padding: '0.52rem 0.95rem',
              background: '#1e1e1e',
              border: '1px solid #333',
              color: '#fff',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '0.76rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <RefreshCw size={14} />
            <span>REFRESH</span>
          </button>
          <button
            type="button"
            disabled={snapshotLoading}
            onClick={handleCreateSnapshot}
            style={{
              padding: '0.52rem 1.05rem',
              background: '#fff',
              color: '#000',
              border: 'none',
              borderRadius: '4px',
              cursor: snapshotLoading ? 'not-allowed' : 'pointer',
              fontSize: '0.76rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <HardDrive size={14} />
            <span>{snapshotLoading ? 'CREATING...' : 'CREATE SNAPSHOT'}</span>
          </button>
        </div>
      </div>

      <HostelAlert error={alertError} notice={notice} onDismiss={() => { setAlertError(null); setNotice(null); }} />

      {/* 5-Tab Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.2rem',
          borderBottom: '1px solid #222',
          marginBottom: '1.5rem',
        }}
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '0.65rem 0.9rem',
                background: active ? '#1e1e1e' : 'transparent',
                border: 'none',
                borderBottom: active ? '2px solid #fff' : '2px solid transparent',
                color: active ? '#fff' : '#777',
                fontSize: '0.74rem',
                fontWeight: active ? 700 : 600,
                letterSpacing: '0.06em',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                whiteSpace: 'nowrap',
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <HostelDataOverviewTab
          overview={overview}
          loading={overviewLoading}
          syncStatus={syncStatus}
          onSyncNow={handleSyncNow}
          syncingNow={syncingNow}
          onSelectTab={setActiveTab}
        />
      )}

      {activeTab === 'students' && (
        <HostelStudentsTab
          students={students}
          total={studentTotal}
          page={studentPage}
          limit={studentLimit}
          loading={studentsLoading}
          worksheets={worksheets}
          departments={departments}
          academicYears={academicYears}
          hostelGroups={hostelGroups}
          filters={studentFilters}
          onChangeFilters={(next) => {
            setStudentPage(1);
            setStudentFilters(next);
          }}
          onChangePage={setStudentPage}
          onCreateStudent={async (payload) => {
            const created = await hostelApi.post('/api/data/residents', payload);
            await refreshAfterMutation(`Added student '${created.full_name}' to DB & active workbook.`);
          }}
          onUpdateStudent={async (id, payload) => {
            const updated = await hostelApi.put(`/api/data/residents/${id}`, payload);
            await refreshAfterMutation(`Updated student '${updated.full_name}' (Rev ${updated.revision}).`);
          }}
          onTransferStudent={async (id, payload) => {
            const transferred = await hostelApi.post(`/api/data/residents/${id}/transfer`, payload);
            await refreshAfterMutation(
              `Transferred '${transferred.full_name}' to ${transferred.current_worksheet_name}.`
            );
          }}
          onDeactivateStudent={async (id, payload) => {
            const deact = await hostelApi.post(`/api/data/residents/${id}/deactivate`, payload);
            await refreshAfterMutation(`Deactivated '${deact.full_name}' and removed from active sheet.`);
          }}
          onFetchHistory={(id) => hostelApi.get(`/api/data/residents/${id}/history`)}
          onExportWorkbook={handleExportWorkbook}
        />
      )}

      {activeTab === 'classes' && (
        <HostelClassesTab
          worksheets={worksheets}
          hostelGroups={hostelGroups}
          loading={classesLoading}
          onPreviewWorksheet={(payload) => hostelApi.post('/api/data/worksheets/preview', payload)}
          onApplyWorksheet={async (payload) => {
            const res = await hostelApi.post('/api/data/worksheets/apply', payload);
            await refreshAfterMutation(
              `Worksheet action ${payload.action} completed for '${res.worksheet?.worksheet_name || payload.worksheet_name}'.`
            );
          }}
        />
      )}

      {activeTab === 'import' && (
        <HostelBulkImportTab
          hostelGroups={hostelGroups}
          worksheets={worksheets}
          departments={departments}
          academicYears={academicYears}
          onInspectFile={handleInspectFile}
          onPreviewMapped={(payload) => hostelApi.post('/api/data/import/preview-mapped', payload)}
          onApplyImport={async (importId, payload) => {
            const res = await hostelApi.post(`/api/data/import/${importId}/apply`, payload, {
              timeoutMs: 60000,
            });
            await refreshAfterMutation(
              `Bulk import committed: ${res.created ?? 0} created, ${res.updated ?? 0} updated.`
            );
            return res;
          }}
          onDownloadOnboarding={(importId) =>
            hostelApi.downloadBlob(`/api/data/import/${importId}/download-onboarding`)
          }
          onDownloadResult={(importId) =>
            hostelApi.downloadBlob(`/api/data/import/${importId}/download-result`)
          }
          onDownloadTemplate={() => hostelApi.downloadBlob('/api/data/import/template')}
          onGoToStudents={() => setActiveTab('students')}
        />
      )}

      {activeTab === 'audit' && (
        <HostelAuditHistoryTab
          logs={auditLogs}
          total={auditTotal}
          page={auditPage}
          limit={auditLimit}
          loading={auditLoading}
          filters={auditFilters}
          onChangeFilters={(next) => {
            setAuditPage(1);
            setAuditFilters(next);
          }}
          onChangePage={setAuditPage}
          onRefresh={loadAudit}
        />
      )}
    </div>
  );
}
