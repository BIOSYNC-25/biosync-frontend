import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useHoiAuth } from '../../utils/HoiAuthContext';
import {
  HoiBadge,
  HoiCard,
  HoiEmptyState,
  HoiErrorBanner,
  HoiLoadingState,
} from '../../components/hoi/HoiShared';

export default function HoiCalendarPage() {
  const { academicApi, refreshNonce } = useHoiAuth();
  const [scopeTab, setScopeTab] = useState('academic');
  const [bundle, setBundle] = useState({ policies: [], events: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // New event form
  const [eventDate, setEventDate] = useState('');
  const [eventType, setEventType] = useState('institutional_holiday');
  const [eventTitle, setEventTitle] = useState('');
  const [deptScope, setDeptScope] = useState('');

  // New policy version form
  const [effFrom, setEffFrom] = useState('2026-12-16');
  const [acadYear, setAcadYear] = useState('2026-2027');
  const [critPct, setCritPct] = useState(65);
  const [warnPct, setWarnPct] = useState(75);
  const [deptPct, setDeptPct] = useState(80);
  const [consecDays, setConsecDays] = useState(3);

  const loadCalendar = useCallback(async ({ signal } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const res = await academicApi.get(`/api/hoi/v1/calendar?system_scope=${scopeTab}`, { signal });
      setBundle(res || { policies: [], events: [] });
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err);
    } finally {
      setLoading(false);
    }
  }, [academicApi, scopeTab]);

  useEffect(() => {
    const controller = new AbortController();
    loadCalendar({ signal: controller.signal });
    return () => controller.abort();
  }, [loadCalendar, refreshNonce]);

  const addEvent = async (e) => {
    e.preventDefault();
    try {
      await academicApi.post('/api/hoi/v1/calendar/events', {
        system_scope: scopeTab,
        event_date: eventDate,
        event_type: eventType,
        title: eventTitle,
        affects_expected_attendance: eventType !== 'special_working_day',
        department_scope: deptScope.trim() || null,
      });
      setEventDate('');
      setEventTitle('');
      setDeptScope('');
      await loadCalendar();
    } catch (err) {
      setError(err);
    }
  };

  const removeEvent = async (eventId) => {
    try {
      await academicApi.del(`/api/hoi/v1/calendar/events/${encodeURIComponent(eventId)}`);
      await loadCalendar();
    } catch (err) {
      setError(err);
    }
  };

  const addPolicy = async (e) => {
    e.preventDefault();
    try {
      await academicApi.post('/api/hoi/v1/calendar/policies', {
        system_scope: scopeTab,
        effective_from: effFrom,
        academic_year_label: acadYear,
        working_weekdays: scopeTab === 'hostel' ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5],
        thresholds: {
          critical_attendance_pct: Number(critPct),
          warning_attendance_pct: Number(warnPct),
          department_target_pct: Number(deptPct),
          consecutive_absence_days: Number(consecDays),
        },
        notes: `Configured by HOI for ${scopeTab}`,
      });
      await loadCalendar();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiErrorBanner error={error} onRetry={() => loadCalendar()} />

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className={scopeTab === 'academic' ? 'hoi-btn-primary' : 'hoi-btn-secondary'} onClick={() => setScopeTab('academic')}>
          Academic Calendar &amp; Policy
        </button>
        <button type="button" className={scopeTab === 'hostel' ? 'hoi-btn-primary' : 'hoi-btn-secondary'} onClick={() => setScopeTab('hostel')}>
          Hostel Calendar &amp; Policy (Independent)
        </button>
      </div>

      {loading && !bundle.policies.length ? <HoiLoadingState /> : (
        <>
          <HoiCard title={`Configure ${scopeTab.toUpperCase()} Attendance Policy Version`} subtitle="Changes affect analytics thresholds and expected-day denominators without modifying operational SDK schedules">
            <form onSubmit={addPolicy} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label style={{ fontSize: '0.72rem', color: '#aaa' }}>Effective From
                <input type="date" className="hoi-input" style={{ display: 'block', marginTop: '0.25rem' }} value={effFrom} onChange={(e) => setEffFrom(e.target.value)} required />
              </label>
              <label style={{ fontSize: '0.72rem', color: '#aaa' }}>Academic Year
                <input className="hoi-input" style={{ display: 'block', marginTop: '0.25rem', width: '115px' }} value={acadYear} onChange={(e) => setAcadYear(e.target.value)} required />
              </label>
              <label style={{ fontSize: '0.72rem', color: '#aaa' }}>Critical %
                <input type="number" className="hoi-input" style={{ display: 'block', marginTop: '0.25rem', width: '80px' }} value={critPct} onChange={(e) => setCritPct(e.target.value)} />
              </label>
              <label style={{ fontSize: '0.72rem', color: '#aaa' }}>Warning %
                <input type="number" className="hoi-input" style={{ display: 'block', marginTop: '0.25rem', width: '80px' }} value={warnPct} onChange={(e) => setWarnPct(e.target.value)} />
              </label>
              <label style={{ fontSize: '0.72rem', color: '#aaa' }}>Dept Target %
                <input type="number" className="hoi-input" style={{ display: 'block', marginTop: '0.25rem', width: '90px' }} value={deptPct} onChange={(e) => setDeptPct(e.target.value)} />
              </label>
              <label style={{ fontSize: '0.72rem', color: '#aaa' }}>Consec. Days
                <input type="number" className="hoi-input" style={{ display: 'block', marginTop: '0.25rem', width: '85px' }} value={consecDays} onChange={(e) => setConsecDays(e.target.value)} />
              </label>
              <button type="submit" className="hoi-btn-primary">Save Policy Version</button>
            </form>

            <div className="hoi-table-wrap">
              <table className="hoi-table">
                <thead><tr><th>Ver.</th><th>Effective From</th><th>Academic Year</th><th>Thresholds</th><th>Source</th><th>Updated By</th></tr></thead>
                <tbody>
                  {bundle.policies.map((p) => (
                    <tr key={p.version_id}>
                      <td>v{p.version_id}</td>
                      <td>{p.effective_from}</td>
                      <td>{p.academic_year_label}</td>
                      <td>Crit {p.thresholds.critical_attendance_pct}% / Warn {p.thresholds.warning_attendance_pct}% / Dept {p.thresholds.department_target_pct}% / Streak {p.thresholds.consecutive_absence_days}d</td>
                      <td><HoiBadge label={p.policy_source} /></td>
                      <td>{p.updated_by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </HoiCard>

          <HoiCard title="Calendar Events (Holidays, Exams, Special Working Days, Semester Boundaries)">
            <form onSubmit={addEvent} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <input type="date" className="hoi-input" value={eventDate} onChange={(e) => setEventDate(e.target.value)} required />
              <select className="hoi-select" value={eventType} onChange={(e) => setEventType(e.target.value)}>
                <option value="public_holiday">Public Holiday</option>
                <option value="institutional_holiday">Institutional Holiday</option>
                <option value="examination">Examination Period</option>
                <option value="special_working_day">Special Working Day</option>
                <option value="semester_start">Semester Start</option>
                <option value="semester_end">Semester End</option>
                <option value="exemption">Attendance Exemption</option>
              </select>
              <input className="hoi-input" placeholder="Event title" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} required />
              <input className="hoi-input" placeholder="Optional Dept (all if blank)" value={deptScope} onChange={(e) => setDeptScope(e.target.value)} />
              <button type="submit" className="hoi-btn-primary">Add Event</button>
            </form>

            {!bundle.events.length ? (
              <HoiEmptyState title="No Calendar Events Configured" message="Add holidays, exam windows, or semester boundaries above." />
            ) : (
              <div className="hoi-table-wrap">
                <table className="hoi-table">
                  <thead><tr><th>Date</th><th>Type</th><th>Title</th><th>Scope</th><th>Dept</th><th>Action</th></tr></thead>
                  <tbody>
                    {bundle.events.map((ev) => (
                      <tr key={ev.event_id}>
                        <td><strong>{ev.event_date}</strong></td>
                        <td><HoiBadge label={ev.event_type} /></td>
                        <td>{ev.title}</td>
                        <td>{ev.system_scope}</td>
                        <td>{ev.department_scope || 'All'}</td>
                        <td>
                          <button type="button" className="hoi-btn-secondary" onClick={() => removeEvent(ev.event_id)} aria-label="Delete calendar event">
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </HoiCard>
        </>
      )}
    </div>
  );
}
