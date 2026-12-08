import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Menu, Shield, User } from 'lucide-react';
import HostelSidebar, { HOSTEL_NAV_ITEMS } from './HostelSidebar';
import { useHostelAuth } from '../utils/HostelAuthContext';
import { HostelBadge } from './HostelShared';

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
  const { isAuthenticated, admin, baseUrl, recentAuthSecondsRemaining } = useHostelAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [reauthLeft, setReauthLeft] = useState(() => recentAuthSecondsRemaining());

  useEffect(() => {
    const tick = () => setReauthLeft(recentAuthSecondsRemaining());
    tick();
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, [recentAuthSecondsRemaining]);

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
          <Outlet />
        </div>
      </main>
    </div>
  );
}
