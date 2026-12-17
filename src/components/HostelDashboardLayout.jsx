import React, { Component, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { AlertTriangle, Menu, RefreshCw, Shield, User } from 'lucide-react';
import HostelSidebar, { HOSTEL_NAV_ITEMS } from './HostelSidebar';
import { useHostelAuth } from '../utils/HostelAuthContext';
import HostelRealtimeStatusBadge from './HostelRealtimeStatusBadge';
import { HostelBadge } from './HostelShared';

class HostelRouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error in Hostel view.',
    };
  }

  componentDidCatch(error, errorInfo) {
    if (typeof console !== 'undefined' && console.error) {
      console.error('[HostelRouteErrorBoundary]', error, errorInfo);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            maxWidth: '720px',
            margin: '2rem auto',
            padding: '1.75rem',
            background: '#141414',
            border: '1px solid #7f1d1d',
            borderRadius: '2px',
            color: '#f3f4f6',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.85rem', color: '#f87171' }}>
            <AlertTriangle size={18} />
            <strong style={{ fontSize: '0.85rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              HOSTEL INTERFACE RENDER ERROR
            </strong>
          </div>
          <p style={{ margin: '0 0 1.25rem 0', fontFamily: 'monospace', fontSize: '0.82rem', color: '#fca5a5' }}>
            {this.state.errorMessage}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-solid"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              style={{ background: '#fff', color: '#000', fontWeight: 800 }}
            >
              <RefreshCw size={14} />
              <span>RETRY VIEW</span>
            </button>
            <button
              type="button"
              className="btn-solid"
              onClick={() => window.location.reload()}
              style={{ background: '#222', color: '#fff', border: '1px solid #333' }}
            >
              <span>RELOAD PAGE</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const PRESERVED_ROUTE_LABELS = {
  '/hostel/sync': 'ATTENDANCE SYNC',
  '/hostel/quarantine': 'QUARANTINE',
  '/hostel/integrity': 'DATA INTEGRITY',
  '/hostel/residents': 'RESIDENT MANAGEMENT',
  '/hostel/import-export': 'IMPORT / EXPORT',
  '/hostel/reports': 'REPORTS',
  '/hostel/automation': 'AUTOMATION',
  '/hostel/backups': 'BACKUPS',
};

export default function HostelDashboardLayout() {
  const { isAuthenticated, isRestoring, admin, baseUrl, recentAuthSecondsRemaining } = useHostelAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [reauthLeft, setReauthLeft] = useState(() => recentAuthSecondsRemaining());

  useEffect(() => {
    const tick = () => setReauthLeft(recentAuthSecondsRemaining());
    tick();
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, [recentAuthSecondsRemaining]);

  if (isRestoring) {
    return (
      <div
        className="admin-theme hostel-shell"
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
            Verifying active Hostel administrator session...
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || admin?.role !== 'hostel_admin') {
    return <Navigate to="/login" replace state={{ from: location, preferredRole: 'hostel_admin' }} />;
  }

  const matchedNav = HOSTEL_NAV_ITEMS.find((item) =>
    item.end ? location.pathname === item.path : location.pathname.startsWith(item.path)
  );
  const preservedLabel = Object.entries(PRESERVED_ROUTE_LABELS).find(([path]) =>
    location.pathname.startsWith(path)
  )?.[1];
  const headerLabel = matchedNav?.topbarTitle || matchedNav?.label || preservedLabel || HOSTEL_NAV_ITEMS[0].label;

  return (
    <div className="admin-theme hostel-shell">
      {mobileOpen && (
        <div
          className="hostel-mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <HostelSidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <main className="hostel-main">
        <header className="hostel-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <button
              type="button"
              className="hostel-mobile-only"
              aria-label="Open hostel navigation menu"
              onClick={() => setMobileOpen(true)}
              style={{
                background: '#222',
                border: '1px solid #333',
                borderRadius: '4px',
                color: '#fff',
                cursor: 'pointer',
                padding: '0.45rem',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <Menu size={18} />
            </button>
            <div>
              <h1
                style={{
                  fontSize: '0.95rem',
                  fontWeight: 800,
                  color: '#fff',
                  margin: 0,
                  textTransform: 'uppercase',
                  letterSpacing: '0.09em',
                }}
              >
                {headerLabel}
              </h1>
              <div style={{ fontSize: '0.7rem', color: '#888', marginTop: '0.15rem' }}>
                Independent Backend: <code>{baseUrl}</code>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <HostelRealtimeStatusBadge />
            <HostelBadge tone={reauthLeft > 0 ? 'info' : 'warning'}>
              <Shield size={12} />
              {reauthLeft > 0 ? `Recent Auth: ${Math.ceil(reauthLeft / 60)}m` : 'Re-auth Required for Apply'}
            </HostelBadge>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                padding: '0.35rem 0.85rem',
                background: '#222',
                borderRadius: '3px',
                border: '1px solid #333',
                fontSize: '0.8rem',
              }}
            >
              <User size={15} style={{ color: '#bdbdbd' }} />
              <div>
                <div style={{ fontWeight: 700, color: '#fff', lineHeight: 1.1 }}>{admin?.username}</div>
                <div style={{ fontSize: '0.66rem', color: '#9ca3af', textTransform: 'uppercase' }}>
                  {admin?.role}
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="hostel-content">
          <HostelRouteErrorBoundary key={location.pathname}>
            <Outlet />
          </HostelRouteErrorBoundary>
        </div>
      </main>
    </div>
  );
}
