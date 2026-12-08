import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Clock,
  Combine,
  Cpu,
  Database,
  Fingerprint,
  LogOut,
  Network,
  X,
} from 'lucide-react';
import { useHostelAuth } from '../utils/HostelAuthContext';

export const HOSTEL_NAV_ITEMS = [
  { path: '/hostel', end: true, label: 'SDK PULL CONTROL', icon: Cpu },
  { path: '/hostel/devices', label: 'DEVICE MANAGEMENT', icon: Network },
  { path: '/hostel/combine', label: 'COMBINE SHEETS', topbarTitle: 'COMBINE MONTHLY SHEETS', icon: Combine },
  { path: '/hostel/automation', label: 'AUTOMATION', topbarTitle: 'AUTOMATION CONTROL', icon: Clock },
  { path: '/hostel/data-management', label: 'DATA MANAGEMENT', topbarTitle: 'DATA MANAGEMENT', icon: Database },
];

export default function HostelSidebar({ mobileOpen, onCloseMobile }) {
  const { logout } = useHostelAuth();

  return (
    <aside className={`hostel-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Hostel Management navigation">
      <div
        style={{
          padding: '1.75rem 1.35rem',
          borderBottom: '1px solid #222',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '2px',
              background: '#fff',
              color: '#000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Fingerprint size={20} />
          </div>
          <div>
            <h2
              style={{
                fontSize: '0.95rem',
                fontWeight: 900,
                margin: 0,
                letterSpacing: '0.18em',
                color: '#fff',
              }}
            >
              BIOSYNC
            </h2>
            <span
              style={{
                fontSize: '0.6rem',
                color: '#888',
                textTransform: 'uppercase',
                letterSpacing: '0.13em',
                fontWeight: 700,
              }}
            >
              Hostel Control Panel
            </span>
          </div>
        </div>

        <button
          type="button"
          className="hostel-mobile-only"
          aria-label="Close navigation menu"
          onClick={onCloseMobile}
          style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer', padding: '0.25rem' }}
        >
          <X size={18} />
        </button>
      </div>

      <nav
        style={{
          flex: 1,
          padding: '1rem 0.85rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.3rem',
          overflowY: 'auto',
        }}
      >
        {HOSTEL_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={Boolean(item.end)}
              onClick={onCloseMobile}
              className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div style={{ padding: '1rem', borderTop: '1px solid #222' }}>
        <button
          type="button"
          onClick={logout}
          className="btn-solid"
          style={{
            width: '100%',
            justifyContent: 'center',
            background: '#1a1a1a',
            color: '#e5e7eb',
            fontSize: '0.75rem',
            padding: '0.65rem 1rem',
          }}
        >
          <LogOut size={15} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
