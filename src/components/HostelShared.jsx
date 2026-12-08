import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Lock, Loader2, X } from 'lucide-react';

export function HostelBadge({ tone = 'neutral', children }) {
  const styles = {
    success: { bg: 'rgba(74, 222, 128, 0.12)', border: 'rgba(74, 222, 128, 0.35)', color: '#4ade80' },
    warning: { bg: 'rgba(251, 191, 36, 0.12)', border: 'rgba(251, 191, 36, 0.35)', color: '#fbbf24' },
    error: { bg: 'rgba(248, 113, 113, 0.12)', border: 'rgba(248, 113, 113, 0.35)', color: '#f87171' },
    info: { bg: 'rgba(148, 163, 184, 0.14)', border: 'rgba(148, 163, 184, 0.35)', color: '#e2e8f0' },
    neutral: { bg: '#222', border: '#333', color: '#bdbdbd' },
  };
  const s = styles[tone] || styles.neutral;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        padding: '0.2rem 0.55rem',
        borderRadius: '3px',
        fontSize: '0.7rem',
        fontWeight: 700,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        background: s.bg,
        border: `1px solid ${s.border}`,
        color: s.color,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

export function HostelPageHeader({ title, subtitle, actions = null }) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '1rem',
        marginBottom: '1.5rem',
      }}
    >
      <div>
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, letterSpacing: '0.05em', color: '#fff' }}>
          {title}
        </h2>
        {subtitle && (
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', color: '#bdbdbd', maxWidth: '72ch' }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>{actions}</div>}
    </div>
  );
}

export function HostelSafetyBanner({ flags = [], title = 'Production Safety Gate Active' }) {
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.85rem',
        padding: '0.9rem 1.1rem',
        marginBottom: '1.25rem',
        background: '#191610',
        border: '1px solid #4d3b14',
        borderLeft: '3px solid #fbbf24',
        borderRadius: '4px',
        color: '#f5e1a4',
      }}
    >
      <Lock size={18} style={{ color: '#fbbf24', flexShrink: 0, marginTop: '2px' }} />
      <div style={{ fontSize: '0.82rem', lineHeight: 1.45 }}>
        <div style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#fbbf24' }}>
          {title}
        </div>
        <div style={{ color: '#e5d4a6', marginTop: '0.2rem' }}>
          {flags.length > 0
            ? `Restricted by persistent backend policy flags currently set to false (${flags.join(', ')}). Read-only previews remain available.`
            : 'All write or live-execution safety gates are enforced server-side.'}
        </div>
      </div>
    </div>
  );
}

export function HostelAlert({ error, notice, onDismiss }) {
  if (!error && !notice) return null;
  if (error) {
    const isConflict = error.isRevisionConflict;
    const isRate = error.isRateLimited;
    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '1rem',
          padding: '0.85rem 1rem',
          marginBottom: '1.25rem',
          background: '#241212',
          border: '1px solid #5c2323',
          borderLeft: '3px solid #f87171',
          borderRadius: '4px',
          color: '#fecaca',
          fontSize: '0.84rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
          <AlertTriangle size={17} style={{ color: '#f87171', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <div style={{ fontWeight: 700 }}>
              {error.errorCode || 'ERROR'}{' '}
              {error.status ? <span style={{ opacity: 0.75 }}>({error.status})</span> : null}
            </div>
            <div style={{ marginTop: '0.2rem' }}>{error.message}</div>
            {isRate && error.retryAfter ? (
              <div style={{ marginTop: '0.25rem', fontSize: '0.78rem', color: '#fde68a' }}>
                Rate limit active. Retry after {error.retryAfter} seconds.
              </div>
            ) : null}
            {isConflict ? (
              <div style={{ marginTop: '0.25rem', fontSize: '0.78rem', color: '#fde68a' }}>
                Record revision changed concurrently. Refresh data before retrying your edit.
              </div>
            ) : null}
            {error.correlationId ? (
              <div style={{ marginTop: '0.25rem', fontSize: '0.72rem', opacity: 0.75 }}>
                Correlation ID: <code>{error.correlationId}</code>
              </div>
            ) : null}
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={onDismiss}
            style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer', padding: '0.2rem' }}
          >
            <X size={16} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        padding: '0.8rem 1rem',
        marginBottom: '1.25rem',
        background: '#122217',
        border: '1px solid #1f4d2e',
        borderLeft: '3px solid #4ade80',
        borderRadius: '4px',
        color: '#bbf7d0',
        fontSize: '0.84rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
        <CheckCircle2 size={17} style={{ color: '#4ade80', flexShrink: 0 }} />
        <span>{notice}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          aria-label="Dismiss notice"
          onClick={onDismiss}
          style={{ background: 'transparent', border: 'none', color: '#86efac', cursor: 'pointer', padding: '0.2rem' }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export function HostelLoading({ label = 'Loading hostel backend data...' }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '2rem 1.25rem',
        color: '#bdbdbd',
        fontSize: '0.875rem',
      }}
    >
      <Loader2 size={18} className="hostel-spin" />
      <span>{label}</span>
    </div>
  );
}

export function HostelEmpty({ title = 'No records available', detail = '' }) {
  return (
    <div
      style={{
        padding: '2rem 1.25rem',
        textAlign: 'center',
        background: '#161616',
        border: '1px dashed #2e2e2e',
        borderRadius: '4px',
        color: '#9ca3af',
      }}
    >
      <Info size={20} style={{ marginBottom: '0.5rem', color: '#737373' }} />
      <div style={{ fontWeight: 700, color: '#e5e7eb', fontSize: '0.9rem' }}>{title}</div>
      {detail && <div style={{ fontSize: '0.8rem', marginTop: '0.3rem', color: '#9ca3af' }}>{detail}</div>}
    </div>
  );
}

export function HostelMetricCard({ label, value, sublabel = null, tone = 'neutral' }) {
  const accent =
    tone === 'success' ? '#4ade80' : tone === 'warning' ? '#fbbf24' : tone === 'error' ? '#f87171' : '#ffffff';
  return (
    <div
      className="ud-card"
      style={{
        padding: '1.1rem 1.2rem',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '0.4rem',
      }}
    >
      <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#9ca3af' }}>
        {label}
      </div>
      <div style={{ fontSize: '1.55rem', fontWeight: 800, color: accent, lineHeight: 1.15 }}>{value}</div>
      {sublabel && <div style={{ fontSize: '0.76rem', color: '#bdbdbd' }}>{sublabel}</div>}
    </div>
  );
}

export function HostelModal({ open, title, onClose, children, maxWidth = '560px' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        background: 'rgba(0, 0, 0, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#161616',
          border: '1px solid #333',
          borderRadius: '4px',
          padding: '1.4rem',
          boxShadow: '0 24px 48px rgba(0,0,0,0.65)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #262626',
            paddingBottom: '0.85rem',
            marginBottom: '1.1rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#fff', letterSpacing: '0.04em' }}>
            {title}
          </h3>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: '#9ca3af', cursor: 'pointer', padding: '0.2rem' }}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Confirmation modal supporting explicit text confirmation and inline re-authentication
 * when calling REAUTH_MAX_AGE_SECONDS (900s) protected backend routes.
 */
export function HostelConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm Action',
  requireText = null,
  requireRecentAuth = false,
  recentAuthSecondsLeft = 900,
  onReauth = null,
  adminUsername = '',
  busy = false,
  onCancel,
  onConfirm,
}) {
  const [typedText, setTypedText] = useState('');
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState('');

  useEffect(() => {
    if (open) {
      setTypedText('');
      setReauthPassword('');
      setReauthError('');
    }
  }, [open]);

  const needsReauthNow = requireRecentAuth && recentAuthSecondsLeft <= 0;
  const textMatches = !requireText || typedText.trim() === requireText;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setReauthError('');
    if (needsReauthNow) {
      if (!reauthPassword || !onReauth) {
        setReauthError('Enter current hostel administrator password to re-authenticate.');
        return;
      }
      try {
        await onReauth(adminUsername, reauthPassword);
        setReauthPassword('');
      } catch (err) {
        setReauthError(err?.message || 'Re-authentication failed.');
        return;
      }
    }
    onConfirm();
  };

  return (
    <HostelModal open={open} title={title} onClose={onCancel} maxWidth="480px">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <p style={{ margin: 0, fontSize: '0.86rem', color: '#d1d5db', lineHeight: 1.5 }}>{description}</p>
        {requireText && (
          <div>
            <label className="input-label" htmlFor="confirm-phrase-input">
              Type <code>{requireText}</code> to confirm
            </label>
            <input
              id="confirm-phrase-input"
              className="input-tech"
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              required
            />
          </div>
        )}
        {needsReauthNow && (
          <div style={{ padding: '0.85rem', background: '#1e1912', border: '1px solid #4d3b14', borderRadius: '4px' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#fbbf24', marginBottom: '0.5rem' }}>
              RECENT AUTHENTICATION EXPIRED (&gt; 15 MIN) — PASSWORD REQUIRED
            </div>
            <input
              type="password"
              className="input-tech"
              placeholder="Re-enter hostel admin password"
              value={reauthPassword}
              onChange={(e) => setReauthPassword(e.target.value)}
              required
            />
            {reauthError && (
              <div style={{ marginTop: '0.45rem', color: '#f87171', fontSize: '0.78rem' }}>{reauthError}</div>
            )}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.35rem' }}>
          <button type="button" className="btn-solid" style={{ background: '#1f1f1f' }} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn-solid"
            disabled={busy || !textMatches}
            style={{
              background: '#fff',
              color: '#000',
              opacity: busy || !textMatches ? 0.55 : 1,
            }}
          >
            {busy ? 'Executing...' : confirmLabel}
          </button>
        </div>
      </form>
    </HostelModal>
  );
}
