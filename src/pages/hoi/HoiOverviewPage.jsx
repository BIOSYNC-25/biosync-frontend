import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Cpu,
  GraduationCap,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import { buildDateQueryParams, formatIstTimestamp, formatNumber, formatPct } from '../../utils/hoiAnalyticsUtils';
import {
  HoiBarChart,
  HoiCard,
  HoiConfidenceBadge,
  HoiConfidenceBanner,
  HoiDoughnutChart,
  HoiEmptyState,
  HoiErrorBanner,
  HoiKpiCard,
  HoiLineChart,
  HoiLoadingState,
  HoiSeverityBadge,
} from '../../components/hoi/HoiShared';

export default function HoiOverviewPage() {
  const { academicApi, dateRange, refreshNonce, markSyncTimestamp } = useHoiAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [weeklyTrend, setWeeklyTrend] = useState(null);
  const [monthlyTrend, setMonthlyTrend] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildDateQueryParams(dateRange).toString();
      const [ov, wk, mo] = await Promise.all([
        academicApi.get(`/api/hoi/v1/overview?${qs}`, { signal }),
        academicApi.get('/api/hoi/v1/attendance/trends?granularity=weekly&date_range=current_semester', { signal }).catch(() => null),
        academicApi.get('/api/hoi/v1/attendance/trends?granularity=monthly&date_range=current_academic_year', { signal }).catch(() => null),
      ]);
      setData(ov);
      setWeeklyTrend(wk);
      setMonthlyTrend(mo);
      markSyncTimestamp(ov?.confidence?.last_verified_sync_ist || new Date().toISOString(), ov?.confidence?.stale ? 'stale' : 'connected');
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setError(err);
      markSyncTimestamp(null, 'offline');
    } finally {
      setLoading(false);
    }
  }, [academicApi, dateRange, markSyncTimestamp]);

  useEffect(() => {
    const controller = new AbortController();
    loadOverview({ signal: controller.signal });
    return () => controller.abort();
  }, [loadOverview, refreshNonce]);

  if (loading && !data) return <HoiLoadingState label="Loading Executive Institutional Overview..." />;

  const acad = data?.academic_summary || {};
  const infra = data?.infrastructure_summary || {};
  const charts = data?.charts || {};
  const daily = charts.daily_trend || [];
  const years = charts.year_comparison || [];
  const depts = charts.department_distribution || [];
  const ver = charts.verification_breakdown || {};
  const devAvail = charts.device_availability || {};
  const alertDist = charts.alert_distribution || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadOverview()} />
      <HoiConfidenceBanner confidence={data?.confidence} />

      {/* Academic Summary Cards */}
      <HoiCard
        title="Academic Summary"
        subtitle="Dynamic metrics sourced exclusively from the Academic backend (Hostel residents are never combined into Academic counts)"
        right={
          <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/academic')}>
            Open Academic Analytics
          </button>
        }
      >
        <div className="hoi-kpi-grid">
          <HoiKpiCard label="Active Academic Students" value={formatNumber(acad.total_active_students)} subtext={`${formatNumber(acad.total_departments)} depts · ${formatNumber(acad.total_active_classes)} classes`} icon={GraduationCap} />
          <HoiKpiCard label="Expected Student-Days" value={formatNumber(acad.expected_student_days)} subtext={`Last retrieval: ${formatIstTimestamp(acad.last_successful_retrieval)}`} icon={Users} />
          <HoiKpiCard label="Recorded Present" value={formatNumber(acad.recorded_present)} subtext={`Recorded %: ${formatPct(acad.recorded_attendance_pct)}`} tone="success" icon={CheckCircle2} />
          <HoiKpiCard label="Recorded Not Present" value={formatNumber(acad.recorded_not_present)} subtext={`Verified Absent: ${acad.verified_absent ?? 'Provisional'}`} tone="danger" />
          <HoiKpiCard label="Pending Verification" value={formatNumber(acad.pending_verification)} subtext="Offline/unmapped device coverage" tone={acad.pending_verification > 0 ? 'warning' : 'default'} />
          <HoiKpiCard label="Verified Attendance %" value={formatPct(acad.verified_attendance_pct)} subtext={`Approved Leave: ${acad.approved_leave_supported ? acad.approved_leave : 'Not Configured'}`} tone="info" />
          <HoiKpiCard label="Students Attention" value={formatNumber(acad.students_requiring_attention)} subtext={`Critical: ${formatNumber(acad.students_critical)}`} tone={acad.students_requiring_attention > 0 ? 'warning' : 'success'} onClick={() => navigate('/hoi/watchlist')} />
          <HoiKpiCard label="Depts Below Target" value={formatNumber(acad.departments_below_target)} subtext="Click to inspect departments" tone={acad.departments_below_target > 0 ? 'warning' : 'success'} onClick={() => navigate('/hoi/departments')} />
        </div>
      </HoiCard>

      {/* Hostel Summary Preparation Card (Zero fabricated metrics) */}
      <HoiCard
        title="Hostel Summary"
        subtitle="Independent Hostel Management Analytics (Stage 3 under BIOSY Windows account)"
        right={<HoiConfidenceBadge status="HOSTEL_PENDING" />}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', padding: '0.75rem', background: '#101010', border: '1px dashed #2e2e2e', borderRadius: '4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Building2 size={20} style={{ color: '#9ca3af' }} />
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#e5e5e5', letterSpacing: '0.06em' }}>
                HOSTEL ANALYTICS — INTEGRATION PENDING
              </div>
              <div style={{ fontSize: '0.75rem', color: '#888', marginTop: '0.15rem' }}>
                Hostel resident population, BH/GH group trends, and Hostel device coverage will populate dynamically once Hostel `/api/hoi/v1/` endpoints are deployed in Stage 3.
              </div>
            </div>
          </div>
          <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/hostel')}>
            View Integration Status
          </button>
        </div>
      </HoiCard>

      {/* Infrastructure Summary */}
      <HoiCard
        title="Biometric & Automation Infrastructure (Academic)"
        subtitle="Passive read-only telemetry from Academic device registry, SDK history, and recovery queues"
        right={
          <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/devices')}>
            Open Device Intelligence
          </button>
        }
      >
        <div className="hoi-kpi-grid">
          <HoiKpiCard label="Registered Academic Devices" value={formatNumber(infra.academic_registered_devices)} subtext="Hostel devices: Integration Pending" icon={Cpu} />
          <HoiKpiCard label="Verified Online" value={formatNumber(infra.verified_online_devices)} tone="success" />
          <HoiKpiCard label="Verified Offline" value={formatNumber(infra.verified_offline_devices)} tone={infra.verified_offline_devices > 0 ? 'danger' : 'default'} />
          <HoiKpiCard label="Maintenance / Excluded" value={`${infra.devices_under_maintenance ?? 0} / ${infra.unauthorized_or_excluded_devices ?? 0}`} subtext={`Unknown/Stale: ${infra.unknown_or_stale_devices ?? 0}`} tone="muted" />
          <HoiKpiCard label="Failed Retrievals / Recovery" value={`${infra.failed_retrieval_operations ?? 0} / ${infra.pending_recovery_jobs ?? 0}`} subtext={`Automation: ${infra.automation_state || 'UNKNOWN'}`} tone={infra.failed_retrieval_operations > 0 ? 'warning' : 'default'} />
          <HoiKpiCard label="Last Automation Run" value={infra.automation_state || 'UNKNOWN'} subtext={formatIstTimestamp(infra.last_successful_automation_execution)} tone="info" />
        </div>
      </HoiCard>

      {/* Executive Insights */}
      <HoiCard title="Deterministic Executive Insights" subtitle="Generated strictly from verified Academic metrics with source and period attribution">
        {!data?.executive_insights?.length ? (
          <HoiEmptyState title="No Active Exception Insights" message="No threshold breaches or device coverage issues flagged for this period." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.75rem' }}>
            {data.executive_insights.map((ins) => (
              <div key={ins.id} style={{ padding: '0.85rem', background: '#101010', border: '1px solid #262626', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <HoiSeverityBadge severity={ins.severity} />
                  <span style={{ fontSize: '0.67rem', color: '#777' }}>{ins.source_system.toUpperCase()} · {ins.period}</span>
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fff' }}>{ins.title}</div>
                <div style={{ fontSize: '0.75rem', color: '#aaa' }}>{ins.detail}</div>
              </div>
            ))}
          </div>
        )}
      </HoiCard>

      {/* Charts Grid */}
      <div className="hoi-grid-2">
        <HoiCard title="Academic Daily Attendance Trend (%)" subtitle="Recorded attendance percentage per observed day">
          <HoiLineChart
            labels={daily.map((d) => d.date)}
            datasets={[
              {
                label: 'Recorded Attendance %',
                data: daily.map((d) => d.recorded_attendance_pct),
                borderColor: '#4ade80',
                backgroundColor: 'rgba(74, 222, 128, 0.12)',
                fill: true,
                tension: 0.25,
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Academic Year-Wise Comparison" subtitle="Recorded attendance % across academic years">
          <HoiBarChart
            labels={years.map((y) => y.name)}
            datasets={[
              {
                label: 'Recorded %',
                data: years.map((y) => y.recorded_attendance_pct ?? 0),
                backgroundColor: '#60a5fa',
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Department-Wise Attendance Distribution" subtitle="Dynamically discovered departments">
          <HoiBarChart
            labels={depts.map((d) => d.id)}
            datasets={[
              {
                label: 'Recorded %',
                data: depts.map((d) => d.recorded_attendance_pct ?? 0),
                backgroundColor: depts.map((d) => (d.below_target ? '#fbbf24' : '#4ade80')),
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Attendance Verification Breakdown" subtitle="Verified vs Pending vs Provisional observations">
          <HoiDoughnutChart
            labels={['Verified Present', 'Verified Absent', 'Pending Verification', 'Provisional Recorded']}
            data={[
              ver.verified_present || 0,
              ver.verified_absent || 0,
              ver.pending_verification || 0,
              ver.provisional_recorded || 0,
            ]}
            colors={['#4ade80', '#f87171', '#fbbf24', '#60a5fa']}
          />
        </HoiCard>

        <HoiCard title="Weekly Attendance Trend" subtitle="Current semester weekly aggregation">
          <HoiLineChart
            labels={(weeklyTrend?.series || []).map((p) => p.period)}
            datasets={[
              {
                label: 'Weekly Recorded %',
                data: (weeklyTrend?.series || []).map((p) => p.recorded_attendance_pct),
                borderColor: '#60a5fa',
                backgroundColor: 'rgba(96, 165, 250, 0.1)',
                fill: true,
                tension: 0.25,
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Monthly Attendance Trend" subtitle="Current academic year monthly aggregation">
          <HoiLineChart
            labels={(monthlyTrend?.series || []).map((p) => p.period)}
            datasets={[
              {
                label: 'Monthly Recorded %',
                data: (monthlyTrend?.series || []).map((p) => p.recorded_attendance_pct),
                borderColor: '#e5e5e5',
                backgroundColor: 'rgba(229, 229, 229, 0.1)',
                fill: true,
                tension: 0.25,
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Device Availability Distribution" subtitle="Academic biometric infrastructure states">
          <HoiDoughnutChart
            labels={['Online', 'Offline', 'Maintenance', 'Excluded/Disabled', 'Stale/Unknown']}
            data={[
              devAvail.online_recently_verified || 0,
              devAvail.offline_recently_verified || 0,
              devAvail.under_maintenance || 0,
              (devAvail.administratively_excluded || 0) + (devAvail.disabled || 0) + (devAvail.unauthorized || 0),
              (devAvail.stale_telemetry || 0) + (devAvail.unknown || 0),
            ]}
            colors={['#4ade80', '#f87171', '#60a5fa', '#6b7280', '#fbbf24']}
          />
        </HoiCard>

        <HoiCard
          title="Critical Alert Distribution"
          subtitle="Unresolved institutional alerts by severity"
          right={<ShieldAlert size={16} style={{ color: '#fbbf24' }} />}
        >
          <HoiDoughnutChart
            labels={['Critical', 'Warning', 'Informational']}
            data={[alertDist.critical || 0, alertDist.warning || 0, alertDist.info || 0]}
            colors={['#f87171', '#fbbf24', '#60a5fa']}
          />
        </HoiCard>
      </div>
    </div>
  );
}
