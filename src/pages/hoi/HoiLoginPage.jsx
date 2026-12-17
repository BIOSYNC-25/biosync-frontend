import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import RestoringSessionView from '../../components/RestoringSessionView';

export default function HoiLoginPage() {
  const { isAuthenticated, isRestoring, user, login, sessionNotice } = useHoiAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (isRestoring) {
    return <RestoringSessionView status="restoring" portalLabel="HOI Control Panel" />;
  }

  if (isAuthenticated && user?.role === 'hoi') {
    const dest = location.state?.from?.pathname;
    return <Navigate to={dest && dest.startsWith('/hoi') ? dest : '/hoi'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedIn = await login(username, password);
      setPassword('');
      const dest = location.state?.from?.pathname;
      const prefDest = loggedIn?.default_landing_page;
      const safePref = prefDest && prefDest.startsWith('/hoi') ? prefDest : '/hoi';
      navigate(dest && dest.startsWith('/hoi') ? dest : safePref, { replace: true });
    } catch (err) {
      setPassword('');
      setError(err?.message || 'HOI authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="admin-theme"
      style={{
        minHeight: '100vh',
        backgroundColor: '#000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          background: '#141414',
          border: '1px solid #262626',
          borderRadius: '4px',
          padding: '2.5rem 2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => navigate('/login')}
            style={{
              background: 'none',
              border: 'none',
              color: '#888',
              cursor: 'pointer',
              fontSize: '0.74rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: 0,
            }}
          >
            <ArrowLeft size={14} /> Terminal Selector
          </button>
          <span style={{ fontSize: '0.65rem', color: '#4ade80', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontWeight: 700, letterSpacing: '0.08em' }}>
            <ShieldCheck size={13} /> Ed25519 SSO
          </span>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', color: '#fff', marginBottom: '0.85rem' }}>
            <Fingerprint size={44} strokeWidth={1.5} />
          </div>
          <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, letterSpacing: '0.18em', color: '#fff', textTransform: 'uppercase' }}>
            BIOSYNC HOI
          </h1>
          <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.72rem', color: '#888', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 600 }}>
            Head of the Institution · V.S.B. Engineering College
          </p>
        </div>

        {(error || sessionNotice) && (() => {
          const isError = Boolean(error);
          const isPositiveNotice = !isError && /updated|changed|signed out|revoked/i.test(String(sessionNotice || ''));
          return (
            <div
              role="alert"
              style={{
                padding: '0.75rem',
                background: isPositiveNotice ? '#082012' : '#2a0000',
                borderLeft: `3px solid ${isPositiveNotice ? '#4ade80' : '#f87171'}`,
                color: isPositiveNotice ? '#bbf7d0' : '#fecaca',
                fontSize: '0.76rem',
                fontWeight: 600,
              }}
            >
              {error || sessionNotice}
            </div>
          );
        })()}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div>
            <label className="input-label" htmlFor="hoi-username">HOI Identification (Principal / Vice Principal)</label>
            <input
              id="hoi-username"
              type="text"
              className="input-tech"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. principal"
              autoComplete="username"
              style={{ backgroundColor: '#0f0f0f', border: '1px solid #262626', fontSize: '0.875rem' }}
              required
            />
          </div>

          <div>
            <label className="input-label" htmlFor="hoi-password">Security Code</label>
            <input
              id="hoi-password"
              type="password"
              className="input-tech"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              autoComplete="current-password"
              style={{ backgroundColor: '#0f0f0f', border: '1px solid #262626', fontSize: '0.875rem' }}
              required
            />
          </div>

          <button
            type="submit"
            className="btn-solid"
            disabled={loading}
            style={{
              marginTop: '0.5rem',
              backgroundColor: '#fff',
              color: '#000',
              height: '46px',
              fontSize: '0.82rem',
              fontWeight: 800,
              letterSpacing: '0.1em',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
            }}
          >
            <Lock size={15} />
            <span>{loading ? 'AUTHENTICATING...' : 'SIGN IN TO HOI CONTROL PANEL'}</span>
          </button>
        </form>

        <div style={{ borderTop: '1px solid #222', paddingTop: '1rem', textAlign: 'center', fontSize: '0.67rem', color: '#555', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          Authorized Executive Access Only · Sessions Audited
        </div>
      </div>
    </div>
  );
}
