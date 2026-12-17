import React from 'react';
import { RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';

export default function RestoringSessionView({
  status = 'restoring',
  portalLabel = 'Academic Portal',
  notice = null,
  onRetry = null,
  onReturnToLogin = null,
}) {
  const isNetworkError = status === 'network_error';

  return (
    <div
      className="admin-theme"
      role="status"
      aria-live="polite"
      style={{
        minHeight: '100vh',
        background: '#050505',
        color: '#e5e5e5',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        fontFamily: 'Inter, sans-serif',
      }}
    >
      <div
        style={{
          background: '#141414',
          border: `1px solid ${isNetworkError ? '#7f1d1d' : '#262626'}`,
          borderRadius: '4px',
          padding: '2rem 2.25rem',
          textAlign: 'center',
          maxWidth: '440px',
          width: '100%',
          boxShadow: '0 20px 45px rgba(0, 0, 0, 0.5)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '42px',
            height: '42px',
            borderRadius: '4px',
            background: '#1b1b1b',
            border: '1px solid #2d2d2d',
            marginBottom: '1rem',
            color: isNetworkError ? '#f87171' : '#fff',
          }}
        >
          {isNetworkError ? <WifiOff size={20} /> : <ShieldCheck size={20} />}
        </div>

        <div
          style={{
            fontSize: '0.82rem',
            fontWeight: 900,
            letterSpacing: '0.14em',
            color: '#fff',
            textTransform: 'uppercase',
          }}
        >
          {isNetworkError ? 'CONNECTION TEMPORARILY INTERRUPTED' : 'RESTORING SECURE SESSION'}
        </div>

        <div
          style={{
            fontSize: '0.74rem',
            color: '#9ca3af',
            marginTop: '0.6rem',
            lineHeight: 1.5,
            fontFamily: 'monospace',
          }}
        >
          {isNetworkError
            ? notice || `Unable to reach ${portalLabel} authentication service right now.`
            : `Verifying active ${portalLabel} session credentials...`}
        </div>

        {isNetworkError && (
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', marginTop: '1.35rem', flexWrap: 'wrap' }}>
            {typeof onRetry === 'function' && (
              <button
                type="button"
                className="btn-solid"
                onClick={onRetry}
                style={{
                  background: '#fff',
                  color: '#000',
                  fontWeight: 800,
                  fontSize: '0.72rem',
                  padding: '0.55rem 1rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                }}
              >
                <RefreshCw size={14} />
                <span>RETRY VERIFICATION</span>
              </button>
            )}
            {typeof onReturnToLogin === 'function' && (
              <button
                type="button"
                className="btn-solid"
                onClick={onReturnToLogin}
                style={{
                  background: '#222',
                  color: '#e5e5e5',
                  border: '1px solid #333',
                  fontWeight: 700,
                  fontSize: '0.72rem',
                  padding: '0.55rem 1rem',
                }}
              >
                <span>GO TO LOGIN</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
