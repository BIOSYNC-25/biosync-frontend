import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './utils/AuthContext';
import { HostelAuthProvider } from './utils/HostelAuthContext';
import { HostelRealtimeProvider } from './utils/HostelRealtimeContext';
import { HoiAuthProvider } from './utils/HoiAuthContext';
import HoiDashboardLayout from './components/hoi/HoiDashboardLayout';
import HoiLoginPage from './pages/hoi/HoiLoginPage';
import HoiOverviewPage from './pages/hoi/HoiOverviewPage';
import HoiAcademicPage from './pages/hoi/HoiAcademicPage';
import HoiHostelPage from './pages/hoi/HoiHostelPage';
import HoiStudentsPage from './pages/hoi/HoiStudentsPage';
import HoiDepartmentPerformancePage from './pages/hoi/HoiDepartmentPerformancePage';
import HoiWatchlistPage from './pages/hoi/HoiWatchlistPage';
import HoiDeviceIntelligencePage from './pages/hoi/HoiDeviceIntelligencePage';
import HoiAlertsPage from './pages/hoi/HoiAlertsPage';
import HoiReportsPage from './pages/hoi/HoiReportsPage';
import HoiObservationsPage from './pages/hoi/HoiObservationsPage';
import HoiCalendarPage from './pages/hoi/HoiCalendarPage';
import HoiSystemHealthPage from './pages/hoi/HoiSystemHealthPage';
import HoiProfileSettingsPage from './pages/hoi/HoiProfileSettingsPage';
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
  const { isAuthenticated, userRole } = useAuth();
  const location = useLocation();

  if (location.pathname === '/') {
    if (!isAuthenticated) return <HomePage />;
    if (userRole === 'admin') return <DashboardLayout />;
    return <HomePage />;
  }

  if (!isAuthenticated || userRole !== 'admin') {
    return <Navigate to="/" replace />;
  }

  return <DashboardLayout />;
};

const DepartmentDashboardLayoutWrapper = () => {
  const { isAuthenticated, userRole } = useAuth();
  if (!isAuthenticated || userRole !== 'department') {
    return <Navigate to="/" replace />;
  }
  return <DepartmentDashboardLayout />;
};

const ParentRouteWrapper = ({ children }) => {
  const { isAuthenticated, userRole } = useAuth();
  if (!isAuthenticated || userRole !== 'parent') {
    return <Navigate to="/" replace />;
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
          <Route path="/hoi/login" element={<HoiLoginPage />} />
          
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
          <Route path="/hoi" element={<HoiDashboardLayout />}>
            <Route index element={<HoiOverviewPage />} />
            <Route path="academic" element={<HoiAcademicPage />} />
            <Route path="hostel" element={<HoiHostelPage />} />
            <Route path="students" element={<HoiStudentsPage />} />
            <Route path="students/:empCode" element={<HoiStudentsPage />} />
            <Route path="departments" element={<HoiDepartmentPerformancePage />} />
            <Route path="watchlist" element={<HoiWatchlistPage />} />
            <Route path="devices" element={<HoiDeviceIntelligencePage />} />
            <Route path="alerts" element={<HoiAlertsPage />} />
            <Route path="reports" element={<HoiReportsPage />} />
            <Route path="observations" element={<HoiObservationsPage />} />
            <Route path="calendar" element={<HoiCalendarPage />} />
            <Route path="system-health" element={<HoiSystemHealthPage />} />
            <Route path="settings" element={<HoiProfileSettingsPage />} />
          </Route>

        </Routes>
        </HoiAuthProvider>
        </HostelAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
