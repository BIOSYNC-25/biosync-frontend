import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../utils/AuthContext';
import { useHostelAuth } from '../utils/HostelAuthContext';
import { useHoiAuth } from '../utils/HoiAuthContext';
import { api } from '../utils/api';
import { LogIn, Fingerprint, ChevronDown, ArrowLeft } from 'lucide-react';

export default function LoginPage() {
  const location = useLocation();
  const [role, setRole] = useState(() => {
    const pref = location.state?.preferredRole;
    if (['admin', 'hostel_admin', 'hoi', 'department', 'parent'].includes(pref)) {
      return pref;
    }
    return 'admin';
  }); // 'admin' | 'hostel_admin' | 'hoi' | 'department' | 'parent'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const auth = useAuth();
  const { login } = auth;
  const hostelAuth = useHostelAuth();
  const hoiAuth = useHoiAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const pref = location.state?.preferredRole;
    if (['admin', 'hostel_admin', 'hoi', 'department', 'parent'].includes(pref)) {
      setRole(pref);
    }
  }, [location.state]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (role === 'hoi') {
      try {
        const loggedInUser = await hoiAuth.login(username.trim(), password);
        setPassword('');
        const nextPath = location.state?.from?.pathname;
        const defaultLanding = loggedInUser?.default_landing_page;
        const safeLanding = defaultLanding && defaultLanding.startsWith('/hoi') ? defaultLanding : '/hoi';
        navigate(nextPath && nextPath.startsWith('/hoi') ? nextPath : safeLanding, { replace: true });
      } catch (err) {
        setPassword('');
        setError(err?.message || 'HOI authentication failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (role === 'hostel_admin') {
      try {
        await hostelAuth.login(username.trim(), password);
        setPassword('');
        const nextPath = location.state?.from?.pathname;
        navigate(nextPath && nextPath.startsWith('/hostel') ? nextPath : '/hostel', { replace: true });
      } catch (err) {
        setPassword('');
        setError(err?.message || 'Hostel administrator authentication failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const nextPath = location.state?.from?.pathname;
      if (role === 'admin') {
        const response = await api.post('/admin/login', { username, password }, { skipAuth: true, credentials: 'include' });
        if (!response?.access_token) {
          throw new Error('Missing portal authorization token.');
        }
        const adminProfile = response.user || { role: 'admin', username, display_name: username };
        setPassword('');
        login(role, response.access_token, adminProfile, response.expires_at_utc, response.session_expires_at_utc);
        const safeAdminPaths = ['/', '/combine', '/report', '/automation', '/devices', '/integrity', '/data-management'];
        const target = nextPath && safeAdminPaths.includes(nextPath) ? nextPath : '/';
        navigate(target, { replace: true });
      } else if (role === 'department') {
        const response = await api.post('/department/login', { username, password }, { skipAuth: true, credentials: 'include' });
        if (!response?.access_token) {
          throw new Error('Missing department authorization token.');
        }
        const deptProfile = response.user || {
          role: response?.role || 'department',
          department: response?.department || '',
          display_name: response?.display_name || response?.department || '',
          username,
        };
        setPassword('');
        login(role, response.access_token, deptProfile, response.expires_at_utc, response.session_expires_at_utc);
        const target = nextPath && nextPath.startsWith('/department') ? nextPath : '/department/dashboard';
        navigate(target, { replace: true });
      } else if (role === 'parent') {
        const response = await api.post('/parent/login', { username, password }, { skipAuth: true, credentials: 'include' });
        if (!response?.access_token) {
          throw new Error('Missing parental authorization token.');
        }
        const parentProfile = response.user || {
          role: 'parent',
          username,
          bound_reg_no: response?.bound_reg_no || null,
          display_name: username,
        };
        setPassword('');
        login(role, response.access_token, parentProfile, response.expires_at_utc, response.session_expires_at_utc);
        const target = nextPath && nextPath.startsWith('/parent') ? nextPath : '/parent/dashboard';
        navigate(target, { replace: true });
      } else {
        throw new Error('Unsupported terminal role.');
      }
    } catch (err) {
      setPassword('');
      setError(err?.message || 'Invalid username or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: '#0a0a0a',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1.5rem',
      fontFamily: 'Inter, sans-serif'
    }}>
      
      <div className="glass-card" style={{
        width: '100%',
        maxWidth: '400px',
        padding: '3rem 2.5rem',
        backgroundColor: '#141414',
        border: '1px solid #222',
        borderRadius: '2px',
        boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
        display: 'flex',
        flexDirection: 'column',
        gap: '2rem'
      }}>
        
        {/* Navigation to Public Website */}
        <div style={{ marginBottom: '-1rem' }}>
          <button 
            type="button"
            onClick={() => navigate('/')} 
            style={{ 
              background: 'transparent',
              border: 'none', 
              color: '#888', 
              fontSize: '0.75rem', 
              fontWeight: '600', 
              textTransform: 'uppercase', 
              letterSpacing: '0.05em', 
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.5rem', 
              padding: 0,
              transition: 'color 0.2s'
            }}
            onMouseOver={(e) => e.target.style.color = '#fff'}
            onMouseOut={(e) => e.target.style.color = '#888'}
          >
            <ArrowLeft size={14} style={{ pointerEvents: 'none' }} /> Back to Website
          </button>
        </div>

        {/* Brand Area */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ 
            display: 'inline-flex',
            alignItems: 'center', 
            justifyContent: 'center',
            marginBottom: '1.5rem',
            color: '#fff'
          }}>
            <Fingerprint size={48} strokeWidth={1.5} />
          </div>
          <h1 style={{ 
            fontSize: '1.25rem', 
            fontWeight: '800', 
            letterSpacing: '0.2em', 
            color: '#fff', 
            textTransform: 'uppercase',
            margin: '0 0 0.5rem 0' 
          }}>
            BIOSYNC
          </h1>
          <p style={{ 
            color: '#888', 
            fontSize: '0.75rem', 
            textTransform: 'uppercase', 
            letterSpacing: '0.1em',
            fontWeight: '600',
            margin: 0 
          }}>
            Secure Biometric Platform
          </p>
        </div>

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {(error ||
            (role === 'hostel_admin' && hostelAuth.sessionNotice) ||
            (role === 'hoi' && hoiAuth.sessionNotice) ||
            (['admin', 'department', 'parent'].includes(role) && auth.sessionNotice)) && (
            <div style={{ 
              padding: '0.75rem', 
              background: '#2a0000', 
              borderLeft: '2px solid #ff4444',
              color: '#ffaaaa',
              fontSize: '0.75rem',
              fontWeight: '600',
              textTransform: 'uppercase',
              letterSpacing: '0.05em'
            }}>
              {error ||
                (role === 'hostel_admin'
                  ? hostelAuth.sessionNotice
                  : role === 'hoi'
                    ? hoiAuth.sessionNotice
                    : auth.sessionNotice)}
            </div>
          )}
          
          {/* Role Selector */}
          <div>
            <label className="input-label" htmlFor="role">Terminal Access</label>
            <div style={{ position: 'relative' }}>
              <select 
                id="role"
                className="input-tech"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                style={{ 
                  appearance: 'none', 
                  cursor: 'pointer',
                  backgroundColor: '#0f0f0f',
                  border: '1px solid #222',
                  fontSize: '0.875rem'
                }}
              >
                <option value="admin">System Administrator</option>
                <option value="hostel_admin">Hostel Management Administrator</option>
                <option value="hoi">Head of the Institution (HOI)</option>
                <option value="department">Departmental User</option>
                <option value="parent">Parental User</option>
              </select>
              <ChevronDown size={16} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#666' }} />
            </div>
            {role === 'hoi' && (
              <div style={{ marginTop: '0.4rem', fontSize: '0.7rem', color: '#888' }}>
                Direct route available at{' '}
                <button
                  type="button"
                  onClick={() => navigate('/hoi/login')}
                  style={{ background: 'none', border: 'none', color: '#60a5fa', cursor: 'pointer', padding: 0, fontSize: '0.7rem', fontWeight: 700 }}
                >
                  /hoi/login
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="input-label" htmlFor="username">Identification</label>
            <input
              id="username"
              type="text"
              className="input-tech"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username / ID"
              style={{ backgroundColor: '#0f0f0f', border: '1px solid #222', fontSize: '0.875rem' }}
              required
            />
          </div>
          
          <div>
            <label className="input-label" htmlFor="password">Security Code</label>
            <input
              id="password"
              type="password"
              className="input-tech"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{ backgroundColor: '#0f0f0f', border: '1px solid #222', fontSize: '0.875rem' }}
              required
            />
          </div>
          
          <button 
            type="submit" 
            className="btn-solid" 
            style={{ 
              marginTop: '1rem',
              backgroundColor: '#fff',
              color: '#000',
              border: 'none',
              height: '48px',
              fontSize: '0.875rem',
              fontWeight: '800'
            }}
            disabled={loading}
          >
            {loading ? 'VERIFYING...' : 'INITIALIZE LOGIN'}
          </button>
        </form>

        <div style={{ textAlign: 'center', borderTop: '1px solid #222', paddingTop: '1.5rem' }}>
          <p style={{ color: '#444', fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
            Authorized Access Only. All transactions recorded.
          </p>
        </div>
      </div>
    </div>
  );
}
