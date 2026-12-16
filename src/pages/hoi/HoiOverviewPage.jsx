import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Cpu,
  GraduationCap,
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
  const {
    academicApi,
    hostelApi,
    hostelEnabled,
    dateRange,
    refreshNonce,
    attendanceSyncNonce,
    deviceSyncNonce,
    hostelAttendanceSyncNonce,
    hostelDeviceSyncNonce,
    markSyncTimestamp,
    markHostelSyncTimestamp,
  } = useHoiAuth();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [weeklyTrend, setWeeklyTrend] = useState(null);
  const [monthlyTrend, setMonthlyTrend] = useState(null);
  const [acadLoading, setAcadLoading] = useState(true);
  const [acadError, setAcadError] = useState(null);

  const [hostelData, setHostelData] = useState(null);
  const [hostelWeekly, setHostelWeekly] = useState(null);
  const [hostelLoading, setHostelLoading] = useState(hostelEnabled);
  const [hostelError, setHostelError] = useState(null);
  const [hostelStaleAt, setHostelStaleAt] = useState(null);

  const lastAcadSyncRef = useRef({ att: attendanceSyncNonce, dev: deviceSyncNonce });
  const lastHostelSyncRef = useRef({ att: hostelAttendanceSyncNonce, dev: hostelDeviceSyncNonce });

  const loadAcademic = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setAcadLoading(true);
    setAcadError(null);
    try {
      const qs = buildDateQueryParams(dateRange).toString();
      const [ov, wk, mo] = await Promise.all([
        academicApi.get(`/api/hoi/v1/overview?${qs}`, { signal }),
        academicApi.get('/api/hoi/v1/attendance/trends?granularity=weekly&date_range=current_semester', { signal }).catch(() => null),
        academicApi.get('/api/hoi/v1/attendance/trends?granularity=monthly&date_range=current_academic_year', { signal }).catch(() => null),
      ]);
      if (signal?.aborted) return;
      setData(ov);
      setWeeklyTrend(wk);
      setMonthlyTrend(mo);
      markSyncTimestamp(
        ov?.confidence?.last_verified_sync_ist || new Date().toISOString(),
        ov?.confidence?.stale ? 'stale' : 'connected'
      );
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setAcadError(err);
      markSyncTimestamp(null, 'offline');
    } finally {
      if (!signal?.aborted) setAcadLoading(false);
    }
  }, [academicApi, dateRange, markSyncTimestamp]);

  const loadHostel = useCallback(async ({ signal, silent = false } = {}) => {
    if (!hostelEnabled) {
      setHostelLoading(false);
      return;
    }
    if (!silent) setHostelLoading(true);
    setHostelError(null);
    try {
      const qs = buildDateQueryParams(dateRange).toString();
      const [ov, wk] = await Promise.all([
        hostelApi.get(`/api/hoi/v1/overview?${qs}`, { signal }),
        hostelApi.get('/api/hoi/v1/attendance/trends?granularity=weekly&date_range=last_30_days', { signal }).catch(() => null),
      ]);
      if (signal?.aborted) return;
      setHostelData(ov);
      setHostelWeekly(wk);
      setHostelStaleAt(null);
      markHostelSyncTimestamp(
        ov?.confidence?.last_verified_sync_ist || new Date().toISOString(),
        ov?.confidence?.stale ? 'stale' : 'connected'
      );
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setHostelError(err);
      setHostelStaleAt((prev) => prev || new Date().toISOString());
      markHostelSyncTimestamp(null, 'offline');
    } finally {
      if (!signal?.aborted) setHostelLoading(false);
    }
  }, [hostelApi, hostelEnabled, dateRange, markHostelSyncTimestamp]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastAcadSyncRef.current.att !== attendanceSyncNonce || lastAcadSyncRef.current.dev !== deviceSyncNonce;
    lastAcadSyncRef.current = { att: attendanceSyncNonce, dev: deviceSyncNonce };
    loadAcademic({ signal: controller.signal, silent: isAutoOnly && Boolean(data) });
    return () => controller.abort();
  }, [loadAcademic, refreshNonce, attendanceSyncNonce, deviceSyncNonce]);

  useEffect(() => {
    const controller = new AbortController();
    const isAutoOnly =
      lastHostelSyncRef.current.att !== hostelAttendanceSyncNonce ||
      lastHostelSyncRef.current.dev !== hostelDeviceSyncNonce;
    lastHostelSyncRef.current = { att: hostelAttendanceSyncNonce, dev: hostelDeviceSyncNonce };
    loadHostel({ signal: controller.signal, silent: isAutoOnly && Boolean(hostelData) });
    return () => controller.abort();
  }, [loadHostel, refreshNonce, hostelAttendanceSyncNonce, hostelDeviceSyncNonce]);

  if (acadLoading && !data && (!hostelEnabled || (hostelLoading && !hostelData))) {
    return <HoiLoadingState label="Loading Executive Institutional Overview..." />;
  }

  const acad = data?.academic_summary || {};
  const infra = data?.infrastructure_summary || {};
  const charts = data?.charts || {};
  const daily = charts.daily_trend || [];
  const years = charts.year_comparison || [];
  const depts = charts.department_distribution || [];
  const ver = charts.verification_breakdown || {};
  const devAvail = charts.device_availability || {};

  const hSum = hostelData?.hostel_summary || {};
  const hInfra = hostelData?.infrastructure_summary || {};
  const hCharts = hostelData?.charts || {};
  const hDaily = hCharts.daily_trend || [];
  const hGroups = hCharts.group_comparison || [];
  const hVer = hCharts.verification_breakdown || {};
  const hDevAvail = hCharts.device_availability || {};

  const verifiedSubtext =
    acad.verified_attendance_pct !== null && acad.verified_attendance_pct !== undefined
      ? `Subset: ${formatNumber(acad.verified_present)} / ${formatNumber(acad.verified_denominator)} verified (${formatPct(acad.student_verification_coverage_pct, '0.00%')} coverage)`
      : 'Unavailable — no verified denominator';
  const expectedSubtext = acad.is_multi_day_range
    ? `${formatNumber(acad.date_span_days)}-day student-day aggregate · Sync: ${formatIstTimestamp(acad.last_successful_retrieval)}`
    : `Single-day student-days · Sync: ${formatIstTimestamp(acad.last_successful_retrieval)}`;

  const hostelVerifiedSubtext =
    hSum.verified_attendance_pct !== null && hSum.verified_attendance_pct !== undefined
      ? `Subset: ${formatNumber(hSum.verified_present)} / ${formatNumber(hSum.verified_denominator)} verified (${formatPct(hSum.student_verification_coverage_pct, '0.00%')} coverage)`
      : 'Unavailable — no verified denominator';
  const hostelExpectedSubtext = hSum.is_multi_day_range
    ? `${formatNumber(hSum.date_span_days)}-day resident-day aggregate · Sync: ${formatIstTimestamp(hSum.last_successful_retrieval)}`
    : `Single-day resident-days · Sync: ${formatIstTimestamp(hSum.last_successful_retrieval)}`;

  const combinedInsights = [
    ...(data?.executive_insights || []),
    ...(hostelData?.executive_insights || []),
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={acadError} onRetry={() => loadAcademic()} />
      {data?.confidence && <HoiConfidenceBanner confidence={data.confidence} />}

      {/* Academic Summary Cards — Balanced 4x2 Executive Grid */}
      <HoiCard
        title="Academic Summary"
        subtitle="Factual Academic metrics sourced exclusively from the Academic backend (port 8000)"
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {data?.confidence?.verification_status && (
              <HoiConfidenceBadge status={data.confidence.verification_status} />
            )}
            <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/academic')}>
              Open Academic Analytics
            </button>
          </div>
        }
      >
        {!data && acadError ? (
          <HoiEmptyState
            title="Academic Backend Unavailable"
            message="Academic metrics cannot be retrieved right now. Hostel analytics continue operating independently below."
          />
        ) : (
          <div className="hoi-kpi-grid-4">
            <HoiKpiCard label="Active Academic Students" value={formatNumber(acad.total_active_students)} subtext={`${formatNumber(acad.total_departments)} depts · ${formatNumber(acad.total_active_classes)} classes`} icon={GraduationCap} />
            <HoiKpiCard label="Expected Student-Days" value={formatNumber(acad.expected_student_days)} subtext={expectedSubtext} icon={Users} />
            <HoiKpiCard label="Recorded Present" value={formatNumber(acad.recorded_present)} subtext={acad.is_multi_day_range ? 'Recorded present student-days' : 'Recorded present on selected date'} tone="success" icon={CheckCircle2} />
            <HoiKpiCard label="Recorded Not Present" value={formatNumber(acad.recorded_not_present)} subtext="Includes pending verification & verified absent" tone="danger" />
            <HoiKpiCard label="Verified Absent" value={acad.verified_absent !== null && acad.verified_absent !== undefined ? formatNumber(acad.verified_absent) : 'UNAVAILABLE'} subtext={acad.verified_absent !== null && acad.verified_absent !== undefined ? 'Confirmed absent from completed devices' : 'Verified absence subset unavailable for history'} />
            <HoiKpiCard label="Pending Verification" value={formatNumber(acad.pending_verification)} subtext="Offline/incomplete retrieval — not marked absent" tone={acad.pending_verification > 0 ? 'warning' : 'success'} />
            <HoiKpiCard label="Recorded Attendance Percentage" value={formatPct(acad.recorded_attendance_pct)} subtext={`${formatNumber(acad.recorded_present)} / ${formatNumber(acad.expected_student_days)} expected student-days`} tone="info" />
            <HoiKpiCard label="Verified Attendance Percentage" value={formatPct(acad.verified_attendance_pct)} subtext={verifiedSubtext} tone="info" />
          </div>
        )}
      </HoiCard>

      {/* Independent Hostel Summary Section */}
      {hostelError && (
        <HoiErrorBanner
          error={{
            message: `Hostel backend interruption: ${hostelError.message}${hostelStaleAt && hostelData ? ` (showing last verified snapshot before ${formatIstTimestamp(hostelStaleAt)})` : ''}`,
          }}
          onRetry={() => loadHostel()}
        />
      )}
      {hostelData?.confidence && <HoiConfidenceBanner confidence={hostelData.confidence} />}

      <HoiCard
        title="Hostel Summary"
        subtitle="Factual Hostel metrics sourced exclusively from the Hostel backend (port 8001) — displayed separately from Academic headcounts"
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {hostelEnabled && hostelData?.confidence?.verification_status ? (
              <HoiConfidenceBadge status={hostelData.confidence.verification_status} />
            ) : (
              !hostelEnabled && <HoiConfidenceBadge status="HOSTEL_PENDING" />
            )}
            <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/hostel')}>
              Open Hostel Analytics
            </button>
          </div>
        }
      >
        {!hostelEnabled ? (
          <HoiEmptyState
            title="Hostel Feature Disabled"
            message="Enable VITE_HOI_HOSTEL_ENABLED to display Hostel attendance metrics from port 8001."
          />
        ) : hostelLoading && !hostelData ? (
          <HoiLoadingState label="Loading Hostel Overview from Port 8001..." />
        ) : !hostelData ? (
          <HoiEmptyState
            title="Hostel Backend Unavailable"
            message="Unable to load Hostel summary. Unavailable metrics are never displayed as zero attendance."
          />
        ) : (
          <div className="hoi-kpi-grid-4">
            <HoiKpiCard label="Active Hostel Residents" value={formatNumber(hSum.total_active_residents)} subtext={`${formatNumber(hSum.total_hostel_groups)} hostel groups · ${formatNumber(hSum.total_active_worksheets)} worksheets`} icon={Building2} />
            <HoiKpiCard label="Expected Resident-Days" value={formatNumber(hSum.expected_resident_days)} subtext={hostelExpectedSubtext} icon={Users} />
            <HoiKpiCard label="Recorded Present" value={formatNumber(hSum.recorded_present)} subtext={hSum.is_multi_day_range ? 'Recorded present resident-days' : 'Recorded present on selected date'} tone="success" icon={CheckCircle2} />
            <HoiKpiCard label="Recorded Not Present" value={formatNumber(hSum.recorded_not_present)} subtext="Includes pending verification & verified absent" tone="danger" />
            <HoiKpiCard label="Verified Absent" value={hSum.verified_absent !== null && hSum.verified_absent !== undefined ? formatNumber(hSum.verified_absent) : 'UNAVAILABLE'} subtext={hSum.verified_absent !== null && hSum.verified_absent !== undefined ? 'Confirmed absent from completed Hostel devices' : 'Verified absence subset unavailable'} />
            <HoiKpiCard label="Pending Verification" value={formatNumber(hSum.pending_verification)} subtext="Offline/excluded Hostel retrieval — not marked absent" tone={hSum.pending_verification > 0 ? 'warning' : 'success'} />
            <HoiKpiCard label="Recorded Attendance Percentage" value={formatPct(hSum.recorded_attendance_pct)} subtext={`${formatNumber(hSum.recorded_present)} / ${formatNumber(hSum.expected_resident_days)} expected resident-days`} tone="info" />
            <HoiKpiCard label="Verified Attendance Percentage" value={formatPct(hSum.verified_attendance_pct)} subtext={hostelVerifiedSubtext} tone="info" />
          </div>
        )}
      </HoiCard>

      {/* Independent Biometric & Automation Infrastructure Summaries */}
      <div className="hoi-grid-2">
        <HoiCard
          title="Biometric & Automation Infrastructure (Academic)"
          subtitle="Passive read-only telemetry from Academic backend (port 8000)"
          right={
            <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/devices')}>
              Device Intelligence
            </button>
          }
        >
          <div className="hoi-kpi-grid">
            <HoiKpiCard label="Registered Devices" value={formatNumber(infra.academic_registered_devices)} icon={Cpu} />
            <HoiKpiCard label="Verified Online" value={formatNumber(infra.verified_online_devices)} tone="success" />
            <HoiKpiCard label="Verified Offline" value={formatNumber(infra.verified_offline_devices)} tone={infra.verified_offline_devices > 0 ? 'danger' : 'default'} />
            <HoiKpiCard label="Maint. / Excluded" value={`${infra.devices_under_maintenance ?? 0} / ${infra.unauthorized_or_excluded_devices ?? 0}`} subtext={`Stale/Unknown: ${infra.unknown_or_stale_devices ?? 0}`} tone="muted" />
            <HoiKpiCard label="Failed / Recovery" value={`${infra.failed_retrieval_operations ?? 0} / ${infra.pending_recovery_jobs ?? 0}`} tone={infra.failed_retrieval_operations > 0 ? 'warning' : 'default'} />
            <HoiKpiCard label="Automation State" value={infra.automation_state || 'UNKNOWN'} subtext={`Last run: ${formatIstTimestamp(infra.last_successful_automation_execution)}`} tone="info" />
          </div>
        </HoiCard>

        <HoiCard
          title="Biometric & Automation Infrastructure (Hostel)"
          subtitle="Passive read-only telemetry from Hostel backend (port 8001)"
          right={
            <button type="button" className="hoi-btn-secondary" onClick={() => navigate('/hoi/devices')}>
              Inspect Hostel Devices
            </button>
          }
        >
          {!hostelData ? (
            <HoiEmptyState title="Hostel Telemetry Unavailable" message="Hostel infrastructure telemetry will render once port 8001 responds." />
          ) : (
            <div className="hoi-kpi-grid">
              <HoiKpiCard label="Registered Devices" value={formatNumber(hInfra.hostel_registered_devices)} subtext={`${hInfra.authorized_devices ?? 0} auth · ${hInfra.unauthorized_devices ?? 0} unauth`} icon={Cpu} />
              <HoiKpiCard label="Verified Online" value={formatNumber(hInfra.verified_online_devices)} tone="success" />
              <HoiKpiCard label="Verified Offline" value={formatNumber(hInfra.verified_offline_devices)} tone={hInfra.verified_offline_devices > 0 ? 'danger' : 'default'} />
              <HoiKpiCard label="Excluded / Maint." value={formatNumber(hInfra.maintenance_or_excluded_devices)} subtext={`Stale/Unknown: ${hInfra.unknown_or_stale_devices ?? 0}`} tone="muted" />
              <HoiKpiCard label="Recovery Queue" value={formatNumber(hInfra.pending_recovery_jobs)} subtext={`Report: ${hSum.report_verification_status || 'NONE'}`} tone={hInfra.pending_recovery_jobs > 0 ? 'warning' : 'default'} />
              <HoiKpiCard label="Automation State" value={hInfra.automation_state || 'UNKNOWN'} subtext={`Last run: ${formatIstTimestamp(hInfra.last_successful_automation_execution)}`} tone="info" />
            </div>
          )}
        </HoiCard>
      </div>

      {/* Deterministic Executive Insights */}
      <HoiCard title="Deterministic Executive Insights" subtitle="Factual operational & coverage summaries from Academic and Hostel sources">
        {!combinedInsights.length ? (
          <HoiEmptyState title="No Active Coverage Notices" message="All discovered Academic and Hostel sources have complete retrieval coverage for this period." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.75rem' }}>
            {combinedInsights.map((ins) => (
              <div key={`${ins.source_system}-${ins.id}`} style={{ padding: '0.85rem', background: '#101010', border: '1px solid #262626', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <HoiSeverityBadge severity={ins.severity} />
                  <span style={{ fontSize: '0.67rem', color: '#777' }}>{String(ins.source_system || '').toUpperCase()} · {ins.period}</span>
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fff' }}>{ins.title}</div>
                <div style={{ fontSize: '0.75rem', color: '#aaa' }}>{ins.detail}</div>
              </div>
            ))}
          </div>
        )}
      </HoiCard>

      {/* Academic & Hostel Charts Grid */}
      <div className="hoi-grid-2">
        <HoiCard title="Academic Daily Attendance Trend (%)" subtitle="Recorded attendance percentage per observed day">
          <HoiLineChart
            labels={daily.map((d) => d.date)}
            datasets={[
              {
                label: 'Academic Recorded %',
                data: daily.map((d) => d.recorded_attendance_pct),
                borderColor: '#4ade80',
                backgroundColor: 'rgba(74, 222, 128, 0.12)',
                fill: true,
                tension: 0.25,
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Hostel Daily Attendance Trend (%)" subtitle="Hostel recorded attendance % across active resident pool">
          <HoiLineChart
            labels={hDaily.map((d) => d.date)}
            datasets={[
              {
                label: 'Hostel Recorded %',
                data: hDaily.map((d) => d.recorded_attendance_pct),
                borderColor: '#60a5fa',
                backgroundColor: 'rgba(96, 165, 250, 0.12)',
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

        <HoiCard title="Hostel Group Distribution & Comparison" subtitle="Dynamically discovered Hostel groups (BH1, BH2, BH3, custom)">
          <HoiBarChart
            labels={hGroups.map((g) => g.id)}
            datasets={[
              {
                label: 'Recorded %',
                data: hGroups.map((g) => g.recorded_attendance_pct ?? 0),
                backgroundColor: '#4ade80',
              },
              {
                label: 'Verified % (Subset)',
                data: hGroups.map((g) => g.verified_attendance_pct ?? 0),
                backgroundColor: '#60a5fa',
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Academic Department Distribution" subtitle="Dynamically discovered Academic departments">
          <HoiBarChart
            labels={depts.map((d) => d.id)}
            datasets={[
              {
                label: 'Recorded %',
                data: depts.map((d) => d.recorded_attendance_pct ?? 0),
                backgroundColor: '#60a5fa',
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Hostel Verification Breakdown" subtitle="Verified vs Pending Verification observations">
          <HoiDoughnutChart
            labels={['Verified Present', 'Verified Absent', 'Pending Verification', 'Provisional Recorded']}
            data={[
              hVer.verified_present || 0,
              hVer.verified_absent || 0,
              hVer.pending_verification || 0,
              hVer.provisional_recorded || 0,
            ]}
            colors={['#4ade80', '#f87171', '#fbbf24', '#60a5fa']}
          />
        </HoiCard>

        <HoiCard title="Weekly Attendance Trends (Academic vs Hostel)" subtitle="Independent trend series shown cleanly without mixing denominators">
          <HoiLineChart
            labels={(weeklyTrend?.series || hostelWeekly?.series || []).map((p) => p.period)}
            datasets={[
              {
                label: 'Academic Weekly %',
                data: (weeklyTrend?.series || []).map((p) => p.recorded_attendance_pct),
                borderColor: '#4ade80',
                tension: 0.25,
              },
              {
                label: 'Hostel Trend %',
                data: (hostelWeekly?.series || []).map((p) => p.recorded_attendance_pct),
                borderColor: '#60a5fa',
                tension: 0.25,
              },
            ]}
          />
        </HoiCard>

        <HoiCard title="Device Availability (Academic & Hostel)" subtitle="Verified online vs offline vs excluded hardware states">
          <HoiBarChart
            labels={['Online', 'Offline', 'Excluded/Maint.', 'Disabled/Unauth', 'Stale/Unknown']}
            datasets={[
              {
                label: 'Academic Devices',
                data: [
                  devAvail.online_recently_verified || 0,
                  devAvail.offline_recently_verified || 0,
                  devAvail.under_maintenance || 0,
                  (devAvail.administratively_excluded || 0) + (devAvail.disabled || 0) + (devAvail.unauthorized || 0),
                  (devAvail.stale_telemetry || 0) + (devAvail.unknown || 0),
                ],
                backgroundColor: '#4ade80',
              },
              {
                label: 'Hostel Devices',
                data: [
                  hDevAvail.online_recently_verified || 0,
                  hDevAvail.offline_recently_verified || 0,
                  (hDevAvail.administratively_excluded || 0) + (hDevAvail.under_maintenance || 0),
                  (hDevAvail.disabled || 0) + (hDevAvail.unauthorized || 0),
                  (hDevAvail.stale_telemetry || 0) + (hDevAvail.unknown || 0),
                ],
                backgroundColor: '#60a5fa',
              },
            ]}
          />
        </HoiCard>
      </div>
    </div>
  );
}
