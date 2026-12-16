import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  Cpu,
  FileSpreadsheet,
  Fingerprint,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';

export const HOI_NAV_ITEMS = [
  { path: '/hoi', end: true, label: 'Institution Overview', icon: LayoutDashboard },
  { path: '/hoi/academic', label: 'Academic Analytics', icon: GraduationCap },
  { path: '/hoi/hostel', label: 'Hostel Analytics', icon: Building2 },
  { path: '/hoi/students', label: 'Student Intelligence', icon: Users },
  { path: '/hoi/departments', label: 'Department Performance', icon: BarChart3 },
  { path: '/hoi/watchlist', label: 'Attendance Watchlist', icon: AlertTriangle },
  { path: '/hoi/devices', label: 'Device Intelligence', icon: Cpu },
  { path: '/hoi/alerts', label: 'Alerts & Exceptions', icon: Bell },
  { path: '/hoi/reports', label: 'Institutional Reports', icon: FileSpreadsheet },
  { path: '/hoi/observations', label: 'Management Observations', icon: ClipboardList },
  { path: '/hoi/calendar', label: 'Institutional Calendar', icon: CalendarDays },
  { path: '/hoi/system-health', label: 'System Health', icon: Activity },
  { path: '/hoi/settings', label: 'Profile & Settings', icon: Settings },
];

export default function HoiSidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { logout, user } = useHoiAuth();

  return (
    <aside
      className={`hoi-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="HOI Primary Navigation"
    >
      {/* Brand header */}
      <div className="hoi-sidebar-brand">
        <div className="hoi-brand-icon" aria-hidden="true">
          <Fingerprint size={18} />
        </div>
        {!collapsed && (
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: '0.92rem', fontWeight: 900, letterSpacing: '0.18em', color: '#fff' }}>
              BIOSYNC
            </div>
            <div style={{ fontSize: '0.58rem', color: '#777', letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 700 }}>
              HOI Control Panel
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hoi-desktop-only hoi-icon-btn"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="hoi-mobile-only hoi-icon-btn"
          aria-label="Close navigation menu"
        >
          <X size={16} />
        </button>
      </div>

      {/* Navigation items */}
      <nav className="hoi-nav-list">
        {HOI_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              onClick={onCloseMobile}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) => `hoi-nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={16} style={{ flexShrink: 0 }} />
              {!collapsed && <span className="hoi-nav-text">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="hoi-sidebar-footer">
        {!collapsed && user && (
          <div style={{ marginBottom: '0.65rem', padding: '0.55rem 0.65rem', background: '#111', border: '1px solid #222', borderRadius: '3px' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.display_name || user.username}
            </div>
            <div style={{ fontSize: '0.64rem', color: '#888', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              {user.designation || 'HOI Executive'}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="hoi-btn-secondary"
          style={{ width: '100%', justifyContent: 'center' }}
          title="Secure Sign Out"
        >
          <LogOut size={14} />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </aside>
  );
}
