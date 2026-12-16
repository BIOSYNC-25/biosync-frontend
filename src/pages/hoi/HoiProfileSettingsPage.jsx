import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Save, ShieldCheck } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { DATE_RANGE_PRESETS, formatIstTimestamp } from '../../utils/hoiAnalyticsUtils';
import { HoiBadge, HoiCard, HoiErrorBanner, HoiLoadingState } from '../../components/hoi/HoiShared';

export default function HoiProfileSettingsPage() {
  const { user, academicApi, sessionExpiresAtUtc, accessExpiresAtUtc, logout } = useHoiAuth();
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState(null);

  const loadPrefs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await academicApi.get('/api/hoi/v1/preferences');
      setPrefs(res?.preferences || {});
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi]);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  const savePrefs = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError(null);
    try {
      const res = await academicApi.put('/api/hoi/v1/preferences', prefs);
      setPrefs(res.preferences);
      setSavedMsg('Analytics preferences saved.');
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !prefs) return <HoiLoadingState label="Loading Profile & Preferences..." />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={loadPrefs} />

      <div className="hoi-grid-2">
        <HoiCard title="Authenticated HOI Profile" right={<HoiBadge label="Ed25519 SSO" color="#4ade80" />}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.8rem' }}>
            <div>Display Name: <strong style={{ color: '#fff' }}>{user?.display_name}</strong></div>
            <div>Username: <strong style={{ color: '#fff' }}>{user?.username}</strong></div>
            <div>Designation: <strong style={{ color: '#fff' }}>{user?.designation}</strong></div>
            <div>Role: <HoiBadge label={String(user?.role || 'hoi').toUpperCase()} /></div>
            <div>Access Token Expiry: <strong style={{ color: '#ccc' }}>{formatIstTimestamp(accessExpiresAtUtc)}</strong></div>
            <div>Session Expiry: <strong style={{ color: '#ccc' }}>{formatIstTimestamp(sessionExpiresAtUtc)}</strong></div>
            <div>
              Authorized Scopes:
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                {Array.from(new Set(user?.scopes || [])).map((sc) => <HoiBadge key={sc} label={sc} />)}
              </div>
            </div>
            <div style={{ marginTop: '0.6rem', padding: '0.65rem', background: '#101010', border: '1px solid #252525', borderRadius: '3px', fontSize: '0.73rem', color: '#9a9a9a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <ShieldCheck size={14} style={{ color: '#4ade80' }} />
              Tokens are held strictly in volatile browser memory (`useRef`), never `localStorage`.
            </div>
            <div>
              <button type="button" className="hoi-btn-secondary" onClick={logout}>
                <LogOut size={13} /> Terminate HOI Session
              </button>
            </div>
          </div>
        </HoiCard>

        <HoiCard title="Executive Analytics Preferences">
          {prefs && (
            <form onSubmit={savePrefs} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: '#ccc' }}>
                <input
                  type="checkbox"
                  checked={Boolean(prefs.auto_refresh_enabled)}
                  onChange={(e) => setPrefs((p) => ({ ...p, auto_refresh_enabled: e.target.checked }))}
                />
                Enable adaptive conditional refresh
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: '#ccc' }}>
                <input
                  type="checkbox"
                  checked={Boolean(prefs.compact_tables)}
                  onChange={(e) => setPrefs((p) => ({ ...p, compact_tables: e.target.checked }))}
                />
                Compact executive tables
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button type="submit" className="hoi-btn-primary" disabled={saving}>
                  <Save size={13} /> {saving ? 'Saving...' : 'Save Preferences'}
                </button>
                {savedMsg && <span style={{ fontSize: '0.75rem', color: '#4ade80' }}>{savedMsg}</span>}
              </div>
            </form>
          )}
        </HoiCard>
      </div>
    </div>
  );
}
