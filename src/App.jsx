import React, { Component, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './utils/AuthContext';
import { HostelAuthProvider } from './utils/HostelAuthContext';
import { HostelRealtimeProvider } from './utils/HostelRealtimeContext';
import { HoiAuthProvider } from './utils/HoiAuthContext';
import RestoringSessionView from './components/RestoringSessionView';

const HoiDashboardLayout = lazy(() => import('./components/hoi/HoiDashboardLayout'));
const HoiLoginPage = lazy(() => import('./pages/hoi/HoiLoginPage'));
const HoiOverviewPage = lazy(() => import('./pages/hoi/HoiOverviewPage'));
const HoiAcademicPage = lazy(() => import('./pages/hoi/HoiAcademicPage'));
const HoiHostelPage = lazy(() => import('./pages/hoi/HoiHostelPage'));
const HoiStudentsPage = lazy(() => import('./pages/hoi/HoiStudentsPage'));
const HoiDepartmentPerformancePage = lazy(() => import('./pages/hoi/HoiDepartmentPerformancePage'));
const HoiDeviceIntelligencePage = lazy(() => import('./pages/hoi/HoiDeviceIntelligencePage'));
const HoiReportsPage = lazy(() => import('./pages/hoi/HoiReportsPage'));
const HoiSystemHealthPage = lazy(() => import('./pages/hoi/HoiSystemHealthPage'));
const HoiProfileSettingsPage = lazy(() => import('./pages/hoi/HoiProfileSettingsPage'));

class HoiChunkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Failed to load HOI module chunk.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" style={{ minHeight: '100vh', background: '#0f0f0f', color: '#fecaca', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
          <div style={{ maxWidth: '460px', background: '#141414', border: '1px solid #7f1d1d', borderRadius: '4px', padding: '1.5rem' }}>
            <div style={{ fontWeight: 800, marginBottom: '0.5rem', letterSpacing: '0.06em' }}>HOI MODULE LOAD ERROR</div>
            <div style={{ fontSize: '0.82rem', marginBottom: '1rem' }}>{this.state.message}</div>
            <button type="button" className="btn-solid" onClick={() => window.location.reload()} style={{ background: '#fff', color: '#000' }}>
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const HoiRouteSuspense = ({ children }) => (
  <HoiChunkErrorBoundary>
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', background: '#0f0f0f', color: '#aaa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.82rem', letterSpacing: '0.08em' }}>
          LOADING HOI MODULE...
        </div>
      }
    >
      {children}
    </Suspense>
  </HoiChunkErrorBoundary>
);
import HostelDashboardLayout from './components/HostelDashboardLayout';
import HostelOverviewPage from './pages/hostel/HostelOverviewPage';
import HostelSyncPage from './pages/hostel/HostelSyncPage';
import HostelQuarantinePage from './pages/hostel/HostelQuarantinePage';
import HostelDevicesPage from './pages/hostel/HostelDevicesPage';
import HostelCombinePage from './pages/hostel/HostelCombinePage';
import HostelIntegrityPage from './pages/hostel/HostelIntegrityPage';
import HostelResidentsPage from './pages/hostel/HostelResidentsPage';
import HostelImportExportPage from './pages/hostel/HostelImportExportPage';
import HostelReportsPage from './pages/hostel/HostelReportsPage';
import HostelAutomationPage from './pages/hostel/HostelAutomationPage';
import HostelBackupsPage from './pages/hostel/HostelBackupsPage';
import HostelDataManagementPage from './pages/hostel/HostelDataManagementPage';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import DashboardLayout from './components/DashboardLayout';
import SdkControlPage from './pages/SdkControlPage';
import CombinePage from './pages/CombinePage';
import RangeReportPage from './pages/RangeReportPage';
import AutomationPage from './pages/AutomationPage';
import DeviceManagementPage from './pages/DeviceManagementPage';
import DataIntegrityPage from './pages/DataIntegrityPage';
import DataManagementPage from './pages/DataManagementPage';

// Department Portal imports
import DepartmentDashboardLayout from './components/DepartmentDashboardLayout';
import DepartmentDashboardPage from './pages/DepartmentDashboardPage';
import DepartmentRangeReportPage from './pages/DepartmentRangeReportPage';

// User Dashboard imports
import UserDashboardLayout from './components/UserDashboardLayout';
import UserDashboardPage from './pages/UserDashboardPage';
import UserHistoricalPage from './pages/UserHistoricalPage';
import UserDownloadPage from './pages/UserDownloadPage';
import UserDailyPage from './pages/UserDailyPage';

import ParentDashboardPage from './pages/ParentDashboardPage';

const DashboardLayoutWrapper = () => {
  const { isAuthenticated, isRestoring, authStatus, userRole, sessionNotice, retryRestore } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isRestoring) {
    return <RestoringSessionView status="restoring" portalLabel="Academic Administrator" />;
  }

  if (location.pathname === '/') {
    if (isAuthenticated && userRole === 'admin') return <DashboardLayout />;
    return <HomePage />;
  }

  if (authStatus === 'network_error' && !isAuthenticated) {
    return (
      <RestoringSessionView
        status="network_error"
        portalLabel="Academic Administrator"
        notice={sessionNotice}
        onRetry={retryRestore}
        onReturnToLogin={() => navigate('/login', { replace: true, state: { from: location, preferredRole: 'admin' } })}
      />
    );
  }

  if (!isAuthenticated || userRole !== 'admin') {
    return <Navigate to="/login" replace state={{ from: location, preferredRole: 'admin' }} />;
  }

  return <DashboardLayout />;
};

const DepartmentDashboardLayoutWrapper = () => {
  const { isAuthenticated, isRestoring, authStatus, userRole, sessionNotice, retryRestore } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isRestoring) {
    return <RestoringSessionView status="restoring" portalLabel="Department Portal" />;
  }

  if (authStatus === 'network_error' && !isAuthenticated) {
    return (
      <RestoringSessionView
        status="network_error"
        portalLabel="Department Portal"
        notice={sessionNotice}
        onRetry={retryRestore}
        onReturnToLogin={() => navigate('/login', { replace: true, state: { from: location, preferredRole: 'department' } })}
      />
    );
  }

  if (!isAuthenticated || userRole !== 'department') {
    return <Navigate to="/login" replace state={{ from: location, preferredRole: 'department' }} />;
  }
  return <DepartmentDashboardLayout />;
};

const ParentRouteWrapper = ({ children }) => {
  const { isAuthenticated, isRestoring, authStatus, userRole, sessionNotice, retryRestore } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isRestoring) {
    return <RestoringSessionView status="restoring" portalLabel="Parental Portal" />;
  }

  if (authStatus === 'network_error' && !isAuthenticated) {
    return (
      <RestoringSessionView
        status="network_error"
        portalLabel="Parental Portal"
        notice={sessionNotice}
        onRetry={retryRestore}
        onReturnToLogin={() => navigate('/login', { replace: true, state: { from: location, preferredRole: 'parent' } })}
      />
    );
  }

  if (!isAuthenticated || userRole !== 'parent') {
    return <Navigate to="/login" replace state={{ from: location, preferredRole: 'parent' }} />;
  }
  return children;
};

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <HostelAuthProvider>
        <HoiAuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/hoi/login" element={<HoiRouteSuspense><HoiLoginPage /></HoiRouteSuspense>} />
          
          {/* Protected Admin Dashboard Routes */}
          <Route path="/" element={<DashboardLayoutWrapper />}>
            <Route index element={<SdkControlPage />} />
            <Route path="combine" element={<CombinePage />} />
            <Route path="report" element={<RangeReportPage />} />
            <Route path="automation" element={<AutomationPage />} />
            <Route path="devices" element={<DeviceManagementPage />} />
            <Route path="integrity" element={<DataIntegrityPage />} />
            <Route path="data-management" element={<DataManagementPage />} />
          </Route>

          {/* Protected Department Portal Routes */}
          <Route path="/department" element={<DepartmentDashboardLayoutWrapper />}>
            <Route index element={<DepartmentDashboardPage />} />
            <Route path="dashboard" element={<DepartmentDashboardPage />} />
            <Route path="range-report" element={<DepartmentRangeReportPage />} />
          </Route>

          {/* Protected Parent Portal Route */}
          <Route path="/parent/dashboard" element={
            <ParentRouteWrapper>
              <ParentDashboardPage />
            </ParentRouteWrapper>
          } />

          {/* Protected User Dashboard Routes */}
          <Route path="/user" element={<UserDashboardLayout />}>
            <Route index element={<UserDashboardPage />} />
            <Route path="daily" element={<UserDailyPage />} />
            <Route path="historical" element={<UserHistoricalPage />} />
            <Route path="download" element={<UserDownloadPage />} />
            {/* Redirect / Profile to Dashboard for now as placeholders */}
            <Route path="*" element={<UserDashboardPage />} />
          </Route>

          {/* Protected Hostel Management Administrator Routes */}
          <Route
            path="/hostel"
            element={
              <HostelRealtimeProvider>
                <HostelDashboardLayout />
              </HostelRealtimeProvider>
            }
          >
            <Route index element={<HostelOverviewPage />} />
            <Route path="sync" element={<HostelSyncPage />} />
            <Route path="quarantine" element={<HostelQuarantinePage />} />
            <Route path="devices" element={<HostelDevicesPage />} />
            <Route path="combine" element={<HostelCombinePage />} />
            <Route path="integrity" element={<HostelIntegrityPage />} />
            <Route path="residents" element={<HostelResidentsPage />} />
            <Route path="import-export" element={<HostelImportExportPage />} />
            <Route path="reports" element={<HostelReportsPage />} />
            <Route path="automation" element={<HostelAutomationPage />} />
            <Route path="data-management" element={<HostelDataManagementPage />} />
            <Route path="backups" element={<HostelBackupsPage />} />
          </Route>

          {/* Protected Head of the Institution (HOI) Control Panel Routes */}
          <Route path="/hoi" element={<HoiRouteSuspense><HoiDashboardLayout /></HoiRouteSuspense>}>
            <Route index element={<HoiOverviewPage />} />
            <Route path="academic" element={<HoiAcademicPage />} />
            <Route path="hostel" element={<HoiHostelPage />} />
            <Route path="students" element={<HoiStudentsPage />} />
            <Route path="students/hostel/:residentId" element={<HoiStudentsPage />} />
            <Route path="students/:empCode" element={<HoiStudentsPage />} />
            <Route path="departments" element={<HoiDepartmentPerformancePage />} />
            <Route path="watchlist" element={<Navigate to="/hoi" replace />} />
            <Route path="devices" element={<HoiDeviceIntelligencePage />} />
            <Route path="alerts" element={<Navigate to="/hoi" replace />} />
            <Route path="reports" element={<HoiReportsPage />} />
            <Route path="observations" element={<Navigate to="/hoi" replace />} />
            <Route path="calendar" element={<Navigate to="/hoi" replace />} />
            <Route path="system-health" element={<HoiSystemHealthPage />} />
            <Route path="settings" element={<HoiProfileSettingsPage />} />
            <Route path="*" element={<Navigate to="/hoi" replace />} />
          </Route>

        </Routes>
        </HoiAuthProvider>
        </HostelAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
