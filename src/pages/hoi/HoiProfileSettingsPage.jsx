import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Monitor,
  RefreshCw,
  Save,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { DATE_RANGE_PRESETS, formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import { HOI_NAV_ITEMS } from '../../components/hoi/HoiSidebar';
import { HoiBadge, HoiCard, HoiErrorBanner, HoiLoadingState } from '../../components/hoi/HoiShared';

const DESIGNATION_OPTIONS = [
  'Head of the Institution',
  'HOI',
  'Principal',
  'Vice Principal',
  'Authorized HOI',
];

function PasswordField({ id, label, value, onChange, show, onToggleShow, placeholder, autoComplete }) {
  return (
    <label htmlFor={id} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.75rem', color: '#bbb' }}>
      <span>{label}</span>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          className="hoi-input"
          style={{ width: '100%', paddingRight: '2.25rem' }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
          style={{
            position: 'absolute',
            right: '0.5rem',
            background: 'none',
            border: 'none',
            color: '#888',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            padding: '0.2rem',
          }}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
    </label>
  );
}

export default function HoiProfileSettingsPage() {
  const {
    user,
    academicApi,
    sessionExpiresAtUtc,
    accessExpiresAtUtc,
    logout,
    updateUserInSession,
    updatePreferencesInSession,
    forceRelogin,
  } = useHoiAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [profile, setProfile] = useState(null);
  const [profileForm, setProfileForm] = useState({
    display_name: '',
    designation: 'Head of the Institution',
    contact_email: '',
    contact_phone: '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [prefs, setPrefs] = useState(null);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState('');
  const [prefsErr, setPrefsErr] = useState('');

  const [usernameForm, setUsernameForm] = useState({ new_username: '', current_password: '' });
  const [showUsernamePwd, setShowUsernamePwd] = useState(false);
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameErr, setUsernameErr] = useState('');

  const [pwdForm, setPwdForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [showPwd, setShowPwd] = useState({ cur: false, next: false, confirm: false });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdErr, setPwdErr] = useState('');

  const [sessions, setSessions] = useState([]);
  const [sessionBusyId, setSessionBusyId] = useState(null);
  const [sessionsMsg, setSessionsMsg] = useState('');
  const [activityLogs, setActivityLogs] = useState([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profRes, prefRes, sessRes, actRes] = await Promise.all([
        academicApi.get('/api/hoi/v1/profile', { bypassEtag: true }),
        academicApi.get('/api/hoi/v1/preferences', { bypassEtag: true }),
        academicApi.get('/api/hoi/v1/auth/sessions', { bypassEtag: true }),
        academicApi.get('/api/hoi/v1/profile/security-activity?page=1&page_size=20', { bypassEtag: true }),
      ]);
      const p = profRes?.profile || null;
      setProfile(p);
      if (p) {
        setProfileForm({
          display_name: p.display_name || '',
          designation: p.designation || 'Head of the Institution',
          contact_email: p.contact_email || '',
          contact_phone: p.contact_phone || '',
        });
      }
      setPrefs(prefRes?.preferences || {});
      setSessions(sessRes?.sessions || []);
      setActivityLogs(actRes?.logs || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      const payload = {
        display_name: profileForm.display_name.trim(),
        designation: profileForm.designation,
        contact_email: profileForm.contact_email.trim(),
        contact_phone: profileForm.contact_phone.trim(),
      };
      const res = await academicApi.patch('/api/hoi/v1/profile', payload);
      const updated = res?.profile || null;
      if (updated) {
        setProfile(updated);
        updateUserInSession(updated);
      }
      setProfileMsg('Profile information persisted to permanent institutional store.');
      const actRes = await academicApi.get('/api/hoi/v1/profile/security-activity?page=1&page_size=20', { bypassEtag: true });
      setActivityLogs(actRes?.logs || []);
    } catch (err) {
      setProfileErr(err?.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    if (!prefs) return;
    setPrefsSaving(true);
    setPrefsMsg('');
    setPrefsErr('');
    try {
      const payload = {
        default_landing_page: prefs.default_landing_page || '/hoi',
        default_date_range: prefs.default_date_range || 'today',
        default_department: prefs.default_department || '',
        default_year: prefs.default_year || '',
        default_hostel_group: prefs.default_hostel_group || '',
        default_page_size: Number(prefs.default_page_size ?? 50),
        auto_refresh_enabled: Boolean(prefs.auto_refresh_enabled),
        notifications_enabled: Boolean(prefs.notifications_enabled ?? true),
        compact_tables: Boolean(prefs.compact_tables),
      };
      const res = await academicApi.patch('/api/hoi/v1/preferences', payload);
      setPrefs(res?.preferences || payload);
      updatePreferencesInSession(res?.preferences || payload);
      setPrefsMsg('Dashboard preferences saved independently of credentials.');
    } catch (err) {
      setPrefsErr(err?.message || 'Failed to save preferences.');
    } finally {
      setPrefsSaving(false);
    }
  };

  const handleChangeUsername = async (e) => {
    e.preventDefault();
    setUsernameErr('');
    const nextUser = usernameForm.new_username.trim();
    if (!nextUser || !usernameForm.current_password) {
      setUsernameErr('Enter the new username and your current password.');
      return;
    }
    setUsernameSaving(true);
    try {
      await academicApi.post('/api/hoi/v1/profile/change-username', {
        new_username: nextUser,
        current_password: usernameForm.current_password,
      });
      setUsernameForm({ new_username: '', current_password: '' });
      forceRelogin(`Username updated to "${nextUser}". Sign in with your updated username.`);
    } catch (err) {
      setUsernameErr(err?.message || 'Failed to update username.');
    } finally {
      setUsernameSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdErr('');
    if (!pwdForm.current_password || !pwdForm.new_password || !pwdForm.confirm_password) {
      setPwdErr('Complete all password fields.');
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      setPwdErr('New password and confirmation do not match.');
      return;
    }
    if (pwdForm.new_password.length < 8) {
      setPwdErr('New password must be at least 8 characters.');
      return;
    }
    setPwdSaving(true);
    try {
      await academicApi.post('/api/hoi/v1/profile/change-password', {
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password,
        confirm_password: pwdForm.confirm_password,
      });
      setPwdForm({ current_password: '', new_password: '', confirm_password: '' });
      forceRelogin('Password changed securely and previous sessions revoked. Sign in with your new password.');
    } catch (err) {
      setPwdErr(err?.message || 'Failed to change password.');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleRevokeSession = async (sessionId) => {
    setSessionBusyId(sessionId);
    setSessionsMsg('');
    const wasCurrent = Boolean(sessions.find((s) => s.session_id === sessionId)?.is_current);
    try {
      const res = await academicApi.del(`/api/hoi/v1/auth/sessions/${encodeURIComponent(sessionId)}`);
      if (wasCurrent || res?.revoked_current) {
        forceRelogin('Current session was revoked. Please sign in again.');
        return;
      }
      setSessionsMsg('Selected session revoked.');
      const sessRes = await academicApi.get('/api/hoi/v1/auth/sessions', { bypassEtag: true });
      setSessions(sessRes?.sessions || []);
    } catch (err) {
      setSessionsMsg(err?.message || 'Unable to revoke session.');
    } finally {
      setSessionBusyId(null);
    }
  };

  const handleLogoutAll = async () => {
    setSessionBusyId('ALL');
    try {
      await academicApi.post('/api/hoi/v1/auth/logout-all', {});
    } catch {
      // Clear local session regardless
    } finally {
      setSessionBusyId(null);
      forceRelogin('Signed out from all devices. Active sessions revoked.');
    }
  };

  if (loading && !profile && !prefs) {
    return <HoiLoadingState label="Loading Profile, Security Settings & Sessions..." />;
  }

  const activeProf = profile || user || {};
  const scopesList = Array.from(new Set(activeProf.scopes || user?.scopes || []));
  const pwdHasLen = pwdForm.new_password.length >= 8;
  const pwdHasUpper = /[A-Z]/.test(pwdForm.new_password);
  const pwdHasLower = /[a-z]/.test(pwdForm.new_password);
  const pwdHasNumOrSym = /[^A-Za-z]/.test(pwdForm.new_password);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <HoiErrorBanner error={error} onRetry={loadAll} />

      <div className="hoi-grid-2">
        {/* Account Information */}
        <HoiCard
          title="Account Information"
          right={
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <HoiBadge
                label={activeProf.is_active === false ? 'DISABLED' : 'ACTIVE'}
                color={activeProf.is_active === false ? '#f87171' : '#4ade80'}
              />
              <HoiBadge label="Ed25519 SSO" color="#60a5fa" />
            </div>
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.55rem 0.9rem', fontSize: '0.78rem', marginBottom: '0.9rem', padding: '0.75rem', background: '#101010', border: '1px solid #242424', borderRadius: '4px' }}>
            <div><span style={{ color: '#777' }}>Internal ID:</span> <code style={{ color: '#e5e5e5' }}>{activeProf.user_id || '—'}</code></div>
            <div><span style={{ color: '#777' }}>Username:</span> <strong style={{ color: '#fff' }}>{activeProf.username || '—'}</strong></div>
            <div><span style={{ color: '#777' }}>Role:</span> <strong style={{ color: '#fff' }}>{String(activeProf.role || 'HOI').toUpperCase()}</strong></div>
            <div><span style={{ color: '#777' }}>Institution:</span> <strong style={{ color: '#fff' }}>{activeProf.institution || 'V.S.B. Engineering College'}</strong></div>
            <div><span style={{ color: '#777' }}>Created:</span> <span style={{ color: '#ccc' }}>{formatIstTimestamp(activeProf.created_at_utc)}</span></div>
            <div><span style={{ color: '#777' }}>Last Login:</span> <span style={{ color: '#ccc' }}>{formatIstTimestamp(activeProf.last_login_utc)}</span></div>
            <div><span style={{ color: '#777' }}>Profile Updated:</span> <span style={{ color: '#ccc' }}>{formatIstTimestamp(activeProf.last_profile_update_utc)}</span></div>
            <div><span style={{ color: '#777' }}>Password Changed:</span> <span style={{ color: '#ccc' }}>{formatIstTimestamp(activeProf.last_password_change_utc)}</span></div>
            <div><span style={{ color: '#777' }}>Username Changed:</span> <span style={{ color: '#ccc' }}>{formatIstTimestamp(activeProf.last_username_change_utc)}</span></div>
            <div><span style={{ color: '#777' }}>Session Expiry:</span> <span style={{ color: '#ccc' }}>{formatIstTimestamp(sessionExpiresAtUtc)}</span></div>
          </div>

          <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="hoi-grid-2">
              <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                Display Name
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  className="hoi-input"
                  style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                  value={profileForm.display_name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, display_name: e.target.value }))}
                />
              </label>

              <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                Authorized Designation Display
                <select
                  className="hoi-select"
                  style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                  value={profileForm.designation}
                  onChange={(e) => setProfileForm((p) => ({ ...p, designation: e.target.value }))}
                >
                  {DESIGNATION_OPTIONS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="hoi-grid-2">
              <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                Official Email (Optional)
                <input
                  type="email"
                  maxLength={160}
                  className="hoi-input"
                  style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                  value={profileForm.contact_email}
                  onChange={(e) => setProfileForm((p) => ({ ...p, contact_email: e.target.value }))}
                  placeholder="principal@vsbec.edu"
                />
              </label>

              <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                Contact Number (Optional)
                <input
                  type="text"
                  maxLength={30}
                  className="hoi-input"
                  style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                  value={profileForm.contact_phone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, contact_phone: e.target.value }))}
                  placeholder="+91 ..."
                />
              </label>
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', color: '#888', marginBottom: '0.35rem' }}>
                Granted Read-Only & Management Scopes (Institution & Role Protected)
              </div>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {scopesList.map((sc) => <HoiBadge key={sc} label={sc} />)}
              </div>
            </div>

            {profileErr && <div style={{ fontSize: '0.75rem', color: '#f87171' }}>{profileErr}</div>}
            {profileMsg && (
              <div style={{ fontSize: '0.75rem', color: '#4ade80', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <CheckCircle2 size={14} /> {profileMsg}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <button type="submit" className="hoi-btn-primary" disabled={profileSaving}>
                <Save size={13} /> {profileSaving ? 'Saving Profile...' : 'Save Account Information'}
              </button>
              <button type="button" className="hoi-btn-secondary" onClick={loadAll}>
                <RefreshCw size={13} /> Reload Profile
              </button>
            </div>
          </form>
        </HoiCard>

        {/* Dashboard Preferences */}
        <HoiCard title="Executive Dashboard Preferences" right={<UserCheck size={15} style={{ color: '#888' }} />}>
          {prefs && (
            <form onSubmit={handleSavePrefs} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div className="hoi-grid-2">
                <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  Default Landing Module
                  <select
                    className="hoi-select"
                    style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                    value={prefs.default_landing_page || '/hoi'}
                    onChange={(e) => setPrefs((p) => ({ ...p, default_landing_page: e.target.value }))}
                  >
                    {HOI_NAV_ITEMS.map((item) => (
                      <option key={item.path} value={item.path}>{item.label}</option>
                    ))}
                  </select>
                </label>

                <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  Default Date Range Preset
                  <select
                    className="hoi-select"
                    style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                    value={prefs.default_date_range || 'today'}
                    onChange={(e) => setPrefs((p) => ({ ...p, default_date_range: e.target.value }))}
                  >
                    {DATE_RANGE_PRESETS.filter((d) => d.value !== 'custom').map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="hoi-grid-2">
                <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  Default Department Filter
                  <input
                    type="text"
                    maxLength={40}
                    className="hoi-input"
                    style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                    value={prefs.default_department || ''}
                    onChange={(e) => setPrefs((p) => ({ ...p, default_department: e.target.value }))}
                    placeholder="All Departments"
                  />
                </label>

                <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  Default Academic Year
                  <select
                    className="hoi-select"
                    style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                    value={prefs.default_year || ''}
                    onChange={(e) => setPrefs((p) => ({ ...p, default_year: e.target.value }))}
                  >
                    <option value="">All Academic Years</option>
                    <option value="I">First Year (I)</option>
                    <option value="II">Second Year (II)</option>
                    <option value="III">Third Year (III)</option>
                    <option value="IV">Fourth Year (IV)</option>
                  </select>
                </label>
              </div>

              <div className="hoi-grid-2">
                <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  Default Hostel Group (Future Integration)
                  <input
                    type="text"
                    maxLength={40}
                    className="hoi-input"
                    style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                    value={prefs.default_hostel_group || ''}
                    onChange={(e) => setPrefs((p) => ({ ...p, default_hostel_group: e.target.value }))}
                    placeholder="All Hostels (Integration Pending)"
                  />
                </label>

                <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
                  Default Table Page Size (10–200)
                  <input
                    type="number"
                    min={10}
                    max={200}
                    className="hoi-input"
                    style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                    value={prefs.default_page_size ?? 50}
                    onChange={(e) => setPrefs((p) => ({ ...p, default_page_size: Number(e.target.value) }))}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.77rem', color: '#ccc' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.auto_refresh_enabled)}
                    onChange={(e) => setPrefs((p) => ({ ...p, auto_refresh_enabled: e.target.checked }))}
                  />
                  Enable adaptive conditional ETag refresh
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.77rem', color: '#ccc' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.notifications_enabled ?? true)}
                    onChange={(e) => setPrefs((p) => ({ ...p, notifications_enabled: e.target.checked }))}
                  />
                  Show executive header alert notifications
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.77rem', color: '#ccc' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.compact_tables)}
                    onChange={(e) => setPrefs((p) => ({ ...p, compact_tables: e.target.checked }))}
                  />
                  Use compact executive table density
                </label>
              </div>

              {prefsErr && <div style={{ fontSize: '0.75rem', color: '#f87171' }}>{prefsErr}</div>}
              {prefsMsg && <div style={{ fontSize: '0.75rem', color: '#4ade80' }}>{prefsMsg}</div>}

              <div>
                <button type="submit" className="hoi-btn-primary" disabled={prefsSaving}>
                  <Save size={13} /> {prefsSaving ? 'Saving Preferences...' : 'Save Preferences'}
                </button>
              </div>
            </form>
          )}
        </HoiCard>
      </div>

      {/* Security Settings: Change Username & Change Password */}
      <div className="hoi-grid-2">
        <HoiCard title="Change Username" right={<KeyRound size={15} style={{ color: '#888' }} />}>
          <form onSubmit={handleChangeUsername} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
              Current Username (Read-Only)
              <input
                type="text"
                readOnly
                className="hoi-input"
                style={{ display: 'block', width: '100%', marginTop: '0.3rem', opacity: 0.7 }}
                value={activeProf.username || ''}
              />
            </label>

            <label style={{ fontSize: '0.75rem', color: '#bbb' }}>
              New Username (2–40 chars: letters, digits, . _ -)
              <input
                id="hoi-new-username"
                type="text"
                required
                minLength={2}
                maxLength={40}
                className="hoi-input"
                style={{ display: 'block', width: '100%', marginTop: '0.3rem' }}
                value={usernameForm.new_username}
                onChange={(e) => setUsernameForm((p) => ({ ...p, new_username: e.target.value }))}
                placeholder="Enter new username"
                autoComplete="username"
              />
            </label>

            <PasswordField
              id="hoi-username-cur-pwd"
              label="Current Password (Verification Required)"
              value={usernameForm.current_password}
              onChange={(val) => setUsernameForm((p) => ({ ...p, current_password: val }))}
              show={showUsernamePwd}
              onToggleShow={() => setShowUsernamePwd((s) => !s)}
              placeholder="Enter current password"
              autoComplete="current-password"
            />

            <div style={{ fontSize: '0.71rem', color: '#888' }}>
              Preserves immutable ID (<code>{activeProf.user_id}</code>) and all historical observations/logs; revokes active sessions upon commit.
            </div>

            {usernameErr && <div style={{ fontSize: '0.75rem', color: '#f87171' }}>{usernameErr}</div>}

            <div>
              <button type="submit" className="hoi-btn-primary" disabled={usernameSaving}>
                {usernameSaving ? 'Updating Username...' : 'Update Username'}
              </button>
            </div>
          </form>
        </HoiCard>

        <HoiCard title="Change Password" right={<ShieldCheck size={15} style={{ color: '#4ade80' }} />}>
          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <PasswordField
              id="hoi-pwd-current"
              label="Current Password"
              value={pwdForm.current_password}
              onChange={(val) => setPwdForm((p) => ({ ...p, current_password: val }))}
              show={showPwd.cur}
              onToggleShow={() => setShowPwd((s) => ({ ...s, cur: !s.cur }))}
              placeholder="Enter current password"
              autoComplete="current-password"
            />

            <PasswordField
              id="hoi-pwd-new"
              label="New Password (Special chars such as @ supported; exact characters preserved)"
              value={pwdForm.new_password}
              onChange={(val) => setPwdForm((p) => ({ ...p, new_password: val }))}
              show={showPwd.next}
              onToggleShow={() => setShowPwd((s) => ({ ...s, next: !s.next }))}
              placeholder="Minimum 8 characters"
              autoComplete="new-password"
            />

            <PasswordField
              id="hoi-pwd-confirm"
              label="Confirm New Password"
              value={pwdForm.confirm_password}
              onChange={(val) => setPwdForm((p) => ({ ...p, confirm_password: val }))}
              show={showPwd.confirm}
              onToggleShow={() => setShowPwd((s) => ({ ...s, confirm: !s.confirm }))}
              placeholder="Re-enter new password"
              autoComplete="new-password"
            />

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.68rem' }}>
              <HoiBadge label="8+ chars" color={pwdHasLen ? '#4ade80' : '#888'} />
              <HoiBadge label="Uppercase" color={pwdHasUpper ? '#4ade80' : '#888'} />
              <HoiBadge label="Lowercase" color={pwdHasLower ? '#4ade80' : '#888'} />
              <HoiBadge label="Digit / Symbol (@)" color={pwdHasNumOrSym ? '#4ade80' : '#888'} />
            </div>

            {pwdErr && <div style={{ fontSize: '0.75rem', color: '#f87171' }}>{pwdErr}</div>}

            <div>
              <button type="submit" className="hoi-btn-primary" disabled={pwdSaving}>
                {pwdSaving ? 'Updating Password...' : 'Change Password & Revoke Sessions'}
              </button>
            </div>
          </form>
        </HoiCard>
      </div>

      {/* Active Sessions & Sign Out Everywhere */}
      <HoiCard
        title={`Active Authentication Sessions (${sessions.length})`}
        right={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="hoi-btn-secondary" onClick={logout}>
              <LogOut size={13} /> Sign Out This Session
            </button>
            <button
              type="button"
              className="hoi-btn-secondary"
              style={{ borderColor: '#7f1d1d', color: '#fca5a5' }}
              disabled={sessionBusyId === 'ALL'}
              onClick={handleLogoutAll}
            >
              <LogOut size={13} /> {sessionBusyId === 'ALL' ? 'Revoking All...' : 'Sign Out From All Devices'}
            </button>
          </div>
        }
      >
        <div style={{ fontSize: '0.73rem', color: '#888', marginBottom: '0.65rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span>Access Token Expiry: {formatIstTimestamp(accessExpiresAtUtc)} · Volatile memory only (`useRef`), never `localStorage`</span>
          {sessionsMsg && <span style={{ color: '#4ade80' }}>{sessionsMsg}</span>}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="hoi-table">
            <thead>
              <tr>
                <th>Session</th>
                <th>Device / Browser</th>
                <th>Created (IST)</th>
                <th>Last Active</th>
                <th>Expires (IST)</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {sessions.length === 0 ? (
                <tr><td colSpan={7} style={{ color: '#888' }}>No active sessions reported.</td></tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.session_id}>
                    <td>
                      <code style={{ color: '#ccc' }}>{String(s.session_id).slice(0, 10)}…</code>
                      {s.is_current && <span style={{ marginLeft: '0.4rem' }}><HoiBadge label="CURRENT" color="#4ade80" /></span>}
                    </td>
                    <td style={{ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <Monitor size={12} style={{ marginRight: '0.35rem', verticalAlign: 'middle' }} />
                      {s.user_agent || s.client_ip || 'Browser Session'}
                    </td>
                    <td>{formatIstTimestamp(s.issued_at_utc)}</td>
                    <td>{formatIstTimestamp(s.last_seen_utc || s.issued_at_utc)}</td>
                    <td>{formatIstTimestamp(s.expires_at_utc)}</td>
                    <td><HoiBadge label={String(s.status || 'active').toUpperCase()} color="#60a5fa" /></td>
                    <td>
                      <button
                        type="button"
                        className="hoi-btn-secondary"
                        disabled={sessionBusyId === s.session_id}
                        onClick={() => handleRevokeSession(s.session_id)}
                      >
                        {sessionBusyId === s.session_id ? 'Revoking...' : 'Revoke'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </HoiCard>

      {/* Recent Security Activity */}
      <HoiCard title="Recent Security Activity" right={<Activity size={15} style={{ color: '#888' }} />}>
        <div style={{ overflowX: 'auto' }}>
          <table className="hoi-table">
            <thead>
              <tr>
                <th>Timestamp (IST)</th>
                <th>Action</th>
                <th>Username Snapshot</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {activityLogs.length === 0 ? (
                <tr><td colSpan={4} style={{ color: '#888' }}>No recorded security events yet.</td></tr>
              ) : (
                activityLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{log.timestamp_ist || formatIstTimestamp(log.timestamp_utc)}</td>
                    <td><HoiBadge label={log.action} /></td>
                    <td>{log.actor_username || activeProf.username}</td>
                    <td style={{ fontSize: '0.73rem', color: '#aaa' }}>{log.details_json || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </HoiCard>
    </div>
  );
}
