import React from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import { AlertTriangle, ChevronLeft, ChevronRight, Info, Loader2, RefreshCw } from 'lucide-react';
import { confidenceBadgeMeta, formatIstTimestamp, severityBadgeMeta } from '../../utils/hoiAnalyticsUtils';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export function HoiCard({ title, subtitle, right, children, style = {} }) {
  return (
    <section
      style={{
        background: '#141414',
        border: '1px solid #262626',
        borderRadius: '4px',
        padding: '1.15rem 1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        minWidth: 0,
        ...style,
      }}
    >
      {(title || subtitle || right) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            borderBottom: '1px solid #202020',
            paddingBottom: '0.7rem',
          }}
        >
          <div style={{ minWidth: 0 }}>
            {title && (
              <h2
                style={{
                  margin: 0,
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: '#fff',
                }}
              >
                {title}
              </h2>
            )}
            {subtitle && (
              <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.74rem', color: '#8a8a8a' }}>
                {subtitle}
              </p>
            )}
          </div>
          {right && <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function HoiKpiCard({ label, value, subtext, tone = 'default', icon: Icon, onClick }) {
  const accentMap = {
    default: '#e5e5e5',
    success: '#4ade80',
    danger: '#f87171',
    warning: '#fbbf24',
    info: '#60a5fa',
    muted: '#9ca3af',
  };
  const accent = accentMap[tone] || accentMap.default;

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
      style={{
        background: '#141414',
        border: '1px solid #262626',
        borderRadius: '4px',
        padding: '0.95rem 1.05rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
        cursor: onClick ? 'pointer' : 'default',
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#888',
          }}
        >
          {label}
        </span>
        {Icon && <Icon size={15} style={{ color: accent, flexShrink: 0 }} />}
      </div>
      <div
        style={{
          fontSize: '1.45rem',
          fontWeight: 800,
          color: accent,
          lineHeight: 1.15,
          letterSpacing: '-0.01em',
          wordBreak: 'break-word',
        }}
      >
        {value}
      </div>
      {subtext && (
        <div style={{ fontSize: '0.72rem', color: '#8a8a8a', lineHeight: 1.35 }}>
          {subtext}
        </div>
      )}
    </div>
  );
}

export function HoiBadge({ label, color = '#9ca3af', bg = 'rgba(156, 163, 175, 0.12)', border = 'rgba(156, 163, 175, 0.35)' }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.18rem 0.5rem',
        fontSize: '0.65rem',
        fontWeight: 700,
        letterSpacing: '0.07em',
        textTransform: 'uppercase',
        color,
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: '2px',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

export function HoiConfidenceBadge({ status }) {
  const m = confidenceBadgeMeta(status);
  return <HoiBadge label={m.label} color={m.color} bg={m.bg} border={m.border} />;
}

export function HoiSeverityBadge({ severity }) {
  const m = severityBadgeMeta(severity);
  return <HoiBadge label={m.label} color={m.color} bg={m.bg} border={m.border} />;
}

export function HoiConfidenceBanner({ confidence }) {
  if (!confidence) return null;
  const meta = confidenceBadgeMeta(confidence.verification_status);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        padding: '0.65rem 0.95rem',
        background: '#121212',
        border: `1px solid ${meta.border}`,
        borderRadius: '4px',
        fontSize: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
        <HoiConfidenceBadge status={confidence.verification_status} />
        <span style={{ color: '#d4d4d4' }}>
          Source: <strong style={{ color: '#fff', textTransform: 'uppercase' }}>{confidence.source_system}</strong>
          {' · '}
          Period: <strong style={{ color: '#fff' }}>{confidence.date_range?.start_date} → {confidence.date_range?.end_date}</strong>
          {' · '}
          Coverage: <strong style={{ color: '#fff' }}>{confidence.available_days ?? 0}/{confidence.expected_days ?? 0} expected day(s)</strong>
          {confidence.data_coverage_pct !== null && confidence.data_coverage_pct !== undefined ? ` (${confidence.data_coverage_pct}%)` : ''}
        </span>
      </div>
      <div style={{ color: '#8a8a8a', fontSize: '0.71rem' }}>
        Last Sync: {formatIstTimestamp(confidence.last_verified_sync_ist)} · Policy v{confidence.policy_version ?? 1}
      </div>
    </div>
  );
}

export function HoiErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        flexWrap: 'wrap',
        padding: '0.85rem 1rem',
        background: 'rgba(127, 29, 29, 0.25)',
        border: '1px solid rgba(248, 113, 113, 0.45)',
        borderRadius: '4px',
        color: '#fecaca',
        fontSize: '0.8rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <AlertTriangle size={16} style={{ color: '#f87171', flexShrink: 0 }} />
        <span>{typeof error === 'string' ? error : error.message || 'Unable to load analytics.'}</span>
      </div>
      {onRetry && (
        <button type="button" className="hoi-btn-secondary" onClick={onRetry}>
          <RefreshCw size={13} />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function HoiEmptyState({ title = 'No Records Available', message }) {
  return (
    <div
      style={{
        padding: '2rem 1.25rem',
        textAlign: 'center',
        border: '1px dashed #2b2b2b',
        borderRadius: '4px',
        color: '#888',
      }}
    >
      <Info size={20} style={{ color: '#666', marginBottom: '0.45rem' }} />
      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#ccc', marginBottom: '0.25rem' }}>
        {title}
      </div>
      {message && <div style={{ fontSize: '0.76rem', color: '#888' }}>{message}</div>}
    </div>
  );
}

export function HoiLoadingState({ label = 'Loading verified analytics...' }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.65rem',
        padding: '2.5rem 1rem',
        color: '#aaa',
        fontSize: '0.8rem',
        letterSpacing: '0.05em',
      }}
    >
      <Loader2 size={18} className="hoi-spin" />
      <span>{label}</span>
    </div>
  );
}

export function HoiPagination({ pagination, onPageChange }) {
  if (!pagination || pagination.total <= pagination.page_size) return null;
  const totalPages = pagination.total_pages || Math.max(1, Math.ceil(pagination.total / pagination.page_size));
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        paddingTop: '0.75rem',
        borderTop: '1px solid #222',
        fontSize: '0.75rem',
        color: '#888',
      }}
    >
      <span>
        Page <strong style={{ color: '#fff' }}>{pagination.page}</strong> of{' '}
        <strong style={{ color: '#fff' }}>{totalPages}</strong> ({pagination.total.toLocaleString('en-IN')} records)
      </span>
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        <button
          type="button"
          className="hoi-btn-secondary"
          disabled={pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <button
          type="button"
          className="hoi-btn-secondary"
          disabled={pagination.page >= totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

const BASE_CHART_OPTIONS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      labels: { color: '#bdbdbd', font: { size: 11 } },
    },
    tooltip: {
      backgroundColor: '#111',
      borderColor: '#333',
      borderWidth: 1,
      titleColor: '#fff',
      bodyColor: '#e5e5e5',
    },
  },
  scales: {
    x: {
      ticks: { color: '#8a8a8a', font: { size: 10 }, maxRotation: 45, autoSkip: true },
      grid: { color: 'rgba(255,255,255,0.05)' },
    },
    y: {
      ticks: { color: '#8a8a8a', font: { size: 10 } },
      grid: { color: 'rgba(255,255,255,0.06)' },
    },
  },
};

export function HoiLineChart({ labels, datasets, height = 240, yMax = 100 }) {
  if (!labels?.length) {
    return <HoiEmptyState title="No Trend Data" message="No verified observations exist in the selected period." />;
  }
  const options = {
    ...BASE_CHART_OPTIONS,
    scales: {
      ...BASE_CHART_OPTIONS.scales,
      y: { ...BASE_CHART_OPTIONS.scales.y, min: 0, max: yMax },
    },
  };
  return (
    <div style={{ height: `${height}px`, position: 'relative', width: '100%' }}>
      <Line data={{ labels, datasets }} options={options} />
    </div>
  );
}

export function HoiBarChart({ labels, datasets, height = 250, yMax = 100 }) {
  if (!labels?.length) {
    return <HoiEmptyState title="No Comparison Data" message="No records available for the selected filters." />;
  }
  const options = {
    ...BASE_CHART_OPTIONS,
    scales: {
      ...BASE_CHART_OPTIONS.scales,
      y: { ...BASE_CHART_OPTIONS.scales.y, min: 0, ...(yMax ? { max: yMax } : {}) },
    },
  };
  return (
    <div style={{ height: `${height}px`, position: 'relative', width: '100%' }}>
      <Bar data={{ labels, datasets }} options={options} />
    </div>
  );
}

export function HoiDoughnutChart({ labels, data, colors, height = 220 }) {
  const sum = (data || []).reduce((acc, v) => acc + (Number(v) || 0), 0);
  if (!labels?.length || sum === 0) {
    return <HoiEmptyState title="No Distribution Data" message="All counts are zero or unavailable." />;
  }
  return (
    <div style={{ height: `${height}px`, position: 'relative', width: '100%' }}>
      <Doughnut
        data={{
          labels,
          datasets: [
            {
              data,
              backgroundColor: colors,
              borderColor: '#141414',
              borderWidth: 2,
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: '#bdbdbd', font: { size: 11 }, boxWidth: 12 },
            },
            tooltip: BASE_CHART_OPTIONS.plugins.tooltip,
          },
        }}
      />
    </div>
  );
}
