import React, { Component, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import HoiSidebar, { HOI_NAV_ITEMS } from './HoiSidebar';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { DATE_RANGE_PRESETS, formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import { HoiBadge } from './HoiShared';

class HoiRouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err) {
    return { hasError: true, message: err?.message || 'Unexpected rendering error in HOI view.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" style={{ padding: '1.5rem', background: '#141414', border: '1px solid #7f1d1d', borderRadius: '4px', color: '#fecaca' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, marginBottom: '0.5rem' }}>
            <AlertTriangle size={16} /> HOI INTERFACE RENDER ERROR
          </div>
          <p style={{ fontSize: '0.82rem', marginBottom: '1rem' }}>{this.state.message}</p>
          <button type="button" className="hoi-btn-primary" onClick={() => this.setState({ hasError: false, message: '' })}>
            Retry View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function HoiDashboardLayout() {
  const {
    isAuthenticated,
    isRestoring,
    user,
    academicConnection,
    hostelConnection,
    dateRange,
    setDateRange,
    triggerGlobalRefresh,
    lastVerifiedSyncIst,
    liveSyncState,
    hostelLiveSyncState,
    logout,
  } = useHoiAuth();

  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (isRestoring) {
    return (
      <div
        className="admin-theme"
        style={{
          minHeight: '100vh',
          background: '#000',
          color: '#e5e5e5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem',
        }}
      >
        <div
          style={{
            background: '#141414',
            border: '1px solid #262626',
            borderRadius: '4px',
            padding: '1.75rem 2.25rem',
            textAlign: 'center',
            maxWidth: '420px',
            width: '100%',
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 900, letterSpacing: '0.14em', color: '#fff' }}>
            AUTHENTICATION RESTORING
          </div>
          <div style={{ fontSize: '0.72rem', color: '#888', marginTop: '0.5rem', fontFamily: 'monospace' }}>
            Verifying active HOI institutional session...
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== 'hoi') {
    return <Navigate to="/hoi/login" replace state={{ from: location }} />;
  }

  const matchedNav = HOI_NAV_ITEMS.find((item) =>
    item.end ? location.pathname === item.path : location.pathname.startsWith(item.path)
  );
  const pageTitle = matchedNav?.label || 'HOI Control Panel';

  const acadBadge =
    academicConnection === 'connected'
      ? { label: 'Academic: Online', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)', border: 'rgba(74, 222, 128, 0.35)' }
      : academicConnection === 'stale'
        ? { label: 'Academic: Stale', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' }
        : { label: 'Academic: Offline', color: '#f87171', bg: 'rgba(248, 113, 113, 0.12)', border: 'rgba(248, 113, 113, 0.35)' };

  const hostelBadge =
    hostelConnection === 'connected'
      ? { label: 'Hostel: Online', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)', border: 'rgba(74, 222, 128, 0.35)' }
      : hostelConnection === 'stale'
        ? { label: 'Hostel: Stale', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)' }
        : hostelConnection === 'pending_integration'
          ? { label: 'Hostel: Disabled', color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.12)', border: 'rgba(156, 163, 175, 0.35)' }
          : { label: 'Hostel: Offline', color: '#f87171', bg: 'rgba(248, 113, 113, 0.12)', border: 'rgba(248, 113, 113, 0.35)' };

  return (
    <div className={`hoi-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      {mobileOpen && (
        <div
          className="hoi-mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <HoiSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <main className="hoi-main">
        <header className="hoi-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <button
              type="button"
              className="hoi-mobile-only hoi-icon-btn"
              aria-label="Open HOI navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={18} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.67rem', color: '#777', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                <Link to="/hoi" style={{ color: '#888', textDecoration: 'none' }}>BIOSYNC HOI</Link>
                {' / '}
                <span style={{ color: '#ccc' }}>{pageTitle}</span>
              </div>
              <h1 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#fff', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {pageTitle}
              </h1>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {/* Independent Backend Connection Indicators */}
            <HoiBadge {...acadBadge} />
            <HoiBadge {...hostelBadge} />

            {/* Date Range Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: '#111', border: '1px solid #2b2b2b', borderRadius: '4px', padding: '0.25rem 0.5rem' }}>
              <Calendar size={13} style={{ color: '#888' }} />
              <select
                aria-label="Global Date Range"
                value={dateRange.preset}
                onChange={(e) => setDateRange((prev) => ({ ...prev, preset: e.target.value }))}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {DATE_RANGE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value} style={{ background: '#141414', color: '#fff' }}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {dateRange.preset === 'custom' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="date"
                  aria-label="Custom start date"
                  className="hoi-input-sm"
                  value={dateRange.startDate}
                  onChange={(e) => setDateRange((prev) => ({ ...prev, startDate: e.target.value }))}
                />
                <span style={{ color: '#666', fontSize: '0.75rem' }}>to</span>
                <input
                  type="date"
                  aria-label="Custom end date"
                  className="hoi-input-sm"
                  value={dateRange.endDate}
                  onChange={(e) => setDateRange((prev) => ({ ...prev, endDate: e.target.value }))}
                />
              </div>
            )}

            <button
              type="button"
              className="hoi-btn-secondary"
              onClick={triggerGlobalRefresh}
              title="Refresh verified analytics"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>

            <span
              title={`Academic Sync: ${liveSyncState?.mode || 'sse'} | Hostel Sync: ${hostelLiveSyncState?.mode || 'idle'}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.67rem',
                fontWeight: 700,
                padding: '0.25rem 0.5rem',
                borderRadius: '3px',
                border: '1px solid #262626',
                background: '#111',
                color:
                  liveSyncState?.isUpdating || hostelLiveSyncState?.isUpdating ? '#60a5fa' :
                  liveSyncState?.mode === 'paused' || liveSyncState?.mode === 'disabled' ? '#9ca3af' :
                  liveSyncState?.mode === 'offline' && hostelLiveSyncState?.mode === 'offline' ? '#f87171' : '#4ade80',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              {liveSyncState?.isUpdating || hostelLiveSyncState?.isUpdating
                ? 'Syncing...'
                : liveSyncState?.mode === 'paused'
                ? 'Sync Paused'
                : liveSyncState?.mode === 'disabled'
                ? 'Manual Sync'
                : liveSyncState?.mode === 'offline' && hostelLiveSyncState?.mode === 'offline'
                ? 'Sync Reconnecting'
                : 'Auto-Sync Live'}
            </span>

            <button
              type="button"
              onClick={() => navigate('/hoi/settings')}
              title="Open HOI Profile & Settings"
              aria-label="Open HOI Profile and Settings"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.72rem',
                color: '#d4d4d4',
                padding: '0.28rem 0.58rem',
                background: '#111',
                border: '1px solid #2b2b2b',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              <User size={13} />
              <span>{user?.display_name || user?.designation || 'HOI'}</span>
              <ShieldCheck size={13} style={{ color: '#4ade80' }} />
            </button>

            <button
              type="button"
              className="hoi-btn-secondary"
              onClick={logout}
              title="Secure Sign Out"
              aria-label="Sign out"
            >
              <LogOut size={13} />
            </button>
          </div>
        </header>

        <div style={{ padding: '0.4rem 1.5rem', borderBottom: '1px solid #1d1d1d', background: '#101010', fontSize: '0.69rem', color: '#777', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span>HEAD OF THE INSTITUTION — HOI CONTROL PANEL · V.S.B. Engineering College</span>
          <span>Last Verified Sync: {formatIstTimestamp(lastVerifiedSyncIst)} (Asia/Kolkata)</span>
        </div>

        <div className="hoi-workspace">
          <HoiRouteErrorBoundary key={location.pathname}>
            <Outlet />
          </HoiRouteErrorBoundary>
        </div>
      </main>

      <style dangerouslySetInnerHTML={{ __html: HOI_LAYOUT_CSS }} />
    </div>
  );
}

const HOI_LAYOUT_CSS = `
  .hoi-shell {
    min-height: 100vh;
    background: #0f0f0f;
    color: #fff;
    display: flex;
  }
  .hoi-sidebar {
    width: 256px;
    background: #141414;
    border-right: 1px solid #222;
    display: flex;
    flex-direction: column;
    height: 100vh;
    position: fixed;
    left: 0;
    top: 0;
    z-index: 45;
    transition: width 0.2s ease, transform 0.2s ease;
  }
  .hoi-sidebar.collapsed {
    width: 68px;
  }
  .hoi-sidebar-brand {
    padding: 1rem 0.9rem;
    border-bottom: 1px solid #222;
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }
  .hoi-brand-icon {
    width: 32px;
    height: 32px;
    border-radius: 3px;
    background: #fff;
    color: #000;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .hoi-nav-list {
    flex: 1;
    overflow-y: auto;
    padding: 0.75rem 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .hoi-nav-link {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.58rem 0.72rem;
    border-radius: 4px;
    text-decoration: none;
    color: #9a9a9a;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    border-left: 2px solid transparent;
    transition: background 0.15s ease, color 0.15s ease;
  }
  .hoi-nav-link:hover:not(.active) {
    background: #1b1b1b;
    color: #e5e5e5;
  }
  .hoi-nav-link.active {
    background: #1e1e1e;
    color: #fff;
    border-left-color: #fff;
    font-weight: 700;
  }
  .hoi-nav-text {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hoi-sidebar-footer {
    padding: 0.8rem 0.7rem;
    border-top: 1px solid #222;
  }
  .hoi-main {
    flex: 1;
    margin-left: 256px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    transition: margin-left 0.2s ease;
  }
  .hoi-shell.sidebar-collapsed .hoi-main {
    margin-left: 68px;
  }
  .hoi-topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    background: #121212;
    border-bottom: 1px solid #222;
    padding: 0.75rem 1.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.9rem;
    flex-wrap: wrap;
  }
  .hoi-workspace {
    padding: 1.25rem 1.5rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    max-width: 100%;
    overflow-x: hidden;
  }
  .hoi-kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
    gap: 0.8rem;
  }
  .hoi-kpi-grid-4 {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.85rem;
  }
  @media (max-width: 1180px) {
    .hoi-kpi-grid-4 {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 640px) {
    .hoi-kpi-grid-4 {
      grid-template-columns: 1fr;
    }
  }
  .hoi-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  .hoi-table-wrap {
    width: 100%;
    overflow-x: auto;
  }
  .hoi-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.78rem;
  }
  .hoi-table th {
    text-align: left;
    padding: 0.6rem 0.65rem;
    background: #1a1a1a;
    border-bottom: 1px solid #2c2c2c;
    color: #aaa;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .hoi-table td {
    padding: 0.6rem 0.65rem;
    border-bottom: 1px solid #202020;
    color: #e5e5e5;
    vertical-align: middle;
  }
  .hoi-table tr:hover td {
    background: #191919;
  }
  .hoi-btn-primary {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.48rem 0.85rem;
    background: #fff;
    color: #000;
    border: 1px solid #fff;
    border-radius: 3px;
    font-size: 0.74rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .hoi-btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
  .hoi-btn-secondary {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.42rem 0.72rem;
    background: #191919;
    color: #e5e5e5;
    border: 1px solid #303030;
    border-radius: 3px;
    font-size: 0.73rem;
    font-weight: 600;
    cursor: pointer;
  }
  .hoi-btn-secondary:hover:not(:disabled) {
    background: #242424;
    border-color: #444;
    color: #fff;
  }
  .hoi-btn-secondary:disabled { opacity: 0.45; cursor: not-allowed; }
  .hoi-tabs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .hoi-tab {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.44rem 0.8rem;
    background: #161616;
    color: #b5b5b5;
    border: 1px solid #2b2b2b;
    border-radius: 3px;
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    cursor: pointer;
    transition: background 0.12s, color 0.12s, border-color 0.12s;
  }
  .hoi-tab:hover {
    background: #222;
    border-color: #444;
    color: #fff;
  }
  .hoi-tab.active {
    background: #fff;
    color: #000;
    border-color: #fff;
    font-weight: 800;
  }
  .hoi-icon-btn {
    background: #1c1c1c;
    border: 1px solid #2e2e2e;
    color: #ccc;
    border-radius: 3px;
    padding: 0.35rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
  }
  .hoi-link-btn {
    background: none;
    border: none;
    color: #60a5fa;
    cursor: pointer;
    font-size: 0.74rem;
    font-weight: 700;
    padding: 0;
  }
  .hoi-input, .hoi-select {
    background: #101010;
    border: 1px solid #2c2c2c;
    border-radius: 3px;
    color: #fff;
    padding: 0.48rem 0.65rem;
    font-size: 0.78rem;
  }
  .hoi-input-sm {
    background: #101010;
    border: 1px solid #2c2c2c;
    border-radius: 3px;
    color: #fff;
    padding: 0.25rem 0.4rem;
    font-size: 0.72rem;
  }
  .hoi-popover {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    width: 320px;
    max-width: 90vw;
    background: #161616;
    border: 1px solid #333;
    border-radius: 4px;
    padding: 0.85rem;
    z-index: 60;
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.75);
  }
  .hoi-spin {
    animation: hoiSpin 1s linear infinite;
  }
  @keyframes hoiSpin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  .hoi-mobile-only { display: none; }
  .hoi-mobile-backdrop { display: none; }

  @media (max-width: 1024px) {
    .hoi-grid-2 { grid-template-columns: 1fr; }
    .hoi-desktop-only { display: none !important; }
    .hoi-mobile-only { display: inline-flex !important; }
    .hoi-sidebar {
      transform: translateX(-100%);
      width: 256px !important;
    }
    .hoi-sidebar.mobile-open {
      transform: translateX(0);
    }
    .hoi-main, .hoi-shell.sidebar-collapsed .hoi-main {
      margin-left: 0;
    }
    .hoi-mobile-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.65);
      z-index: 40;
    }
    .hoi-workspace { padding: 1rem; }
    .hoi-topbar { padding: 0.7rem 1rem; }
  }
`;
