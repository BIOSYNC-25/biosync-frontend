import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, Layers, RefreshCw, Server } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';
import { useHostelRealtime } from '../../utils/HostelRealtimeContext';
import { useAdaptivePolling } from '../../utils/useAdaptivePolling';

function formatIstTimestamp(isoStr) {
  if (!isoStr) return '';
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return String(isoStr);
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return `${fmt.format(dt)} IST`;
  } catch {
    return String(isoStr);
  }
}

export default function HostelCombinePage() {
  const { hostelApi } = useHostelAuth();
  const realtime = useHostelRealtime();
  const [running, setRunning] = useState(false);
  const [trackedJobId, setTrackedJobId] = useState(null);
  const [status, setStatus] = useState({
    type: '',
    text: '',
    details: null,
    reportMeta: '',
    outputSummary: '',
    completedAt: null,
    restriction: '',
    warnings: [],
  });
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const applySettledJob = useCallback((finalJob) => {
    if (!finalJob || unmountedRef.current) return;
    setTrackedJobId(null);
    setRunning(false);

    if (finalJob.status === 'FAILED') {
      setStatus({
        type: 'error',
        text: `FAULT DETECTED: ${finalJob.error_summary || 'COMPILATION SEQUENCE FAILED'}`,
        details: null,
        reportMeta: finalJob.report_date ? `REPORT_DATE: ${finalJob.report_date}` : '',
        outputSummary: '',
        completedAt: finalJob.completed_at ? formatIstTimestamp(finalJob.completed_at) : null,
        restriction: '',
        warnings: [],
      });
      return;
    }

    const generated = Number(finalJob.generated_count || 0);
    const updated = Number(finalJob.updated_count || 0);
    const unchanged = Number(finalJob.unchanged_count || 0);
    const failed = Number(finalJob.failed_count || 0);
    const pubStatus = finalJob.publication_status || (finalJob.publication_restricted ? 'STAGING_ONLY' : 'PUBLISHED');
    const pubFailed = pubStatus === 'COMPILED_PUBLICATION_FAILED';
    const dateWarnings = (finalJob.results || [])
      .filter((r) => r.error)
      .map((r) => `${r.attendance_date} (${r.source_filename}): ${r.error}`);

    let statusType = 'success';
    let headline = 'COMPILATION SEQUENCE COMPLETE: TEXT REPORT FILES READY';
    if (pubFailed) {
      statusType = 'warning';
      headline = 'COMPILED — PUBLICATION FAILED';
    } else if (failed > 0) {
      statusType = 'warning';
      headline = `COMPILATION COMPLETED WITH WARNINGS: ${generated + updated} WRITTEN, ${failed} FAILED`;
    }

    const outputSummaryParts = [];
    if (finalJob.latest_output_filename) {
      outputSummaryParts.push(`REPORT: ${finalJob.latest_output_filename}`);
    }
    if (finalJob.combined_excel_path) {
      outputSummaryParts.push('COMBINED_XLSX: READY');
    }

    setStatus({
      type: statusType,
      text: headline,
      details: `GENERATED: ${generated} • UPDATED: ${updated} • UNCHANGED: ${unchanged} • FAILED: ${failed}`,
      reportMeta: `REPORT_DATE: ${finalJob.report_date || 'N/A'} • VERIFICATION: ${finalJob.verification_status || 'N/A'} • PUBLICATION: ${pubStatus}`,
      outputSummary: outputSummaryParts.join(' • '),
      completedAt: finalJob.completed_at ? formatIstTimestamp(finalJob.completed_at) : null,
      restriction: finalJob.publication_restricted
        ? finalJob.publication_restriction_reason ||
          'REPORT_PUBLICATION_ENABLED=FALSE: GENERATED IN PROTECTED STAGING ONLY'
        : finalJob.publication_restriction_reason || '',
      warnings: finalJob.error_summary ? [finalJob.error_summary, ...dateWarnings] : dateWarnings,
    });
  }, []);

  const pollCombineJob = useCallback(
    async ({ signal } = {}) => {
      if (!trackedJobId) return null;
      const job = await hostelApi.get(
        `/api/reports/combine-sheets/${encodeURIComponent(trackedJobId)}`,
        { signal }
      );
      if (unmountedRef.current || !job) return job;

      if (job.status === 'COMPLETED' || job.status === 'FAILED') {
        applySettledJob(job);
      } else {
        setStatus({
          type: 'info',
          text: `COMPILING REPORTS... ${job.progress_percent ?? 0}% (${job.current_stage || 'RUNNING'})`,
          details: null,
          reportMeta: '',
          outputSummary: '',
          completedAt: null,
          restriction: '',
          warnings: [],
        });
      }
      return job;
    },
    [hostelApi, trackedJobId, applySettledJob]
  );

  const { connectionState: combinePollConnection } = useAdaptivePolling({
    fetcher: pollCombineJob,
    getIntervalMs: () => (realtime?.connectionMode === 'SSE_LIVE' ? 15000 : 5000),
    enabled: Boolean(trackedJobId),
    runImmediately: false,
    pauseWhenHidden: true,
    baseBackoffMs: 10000,
    maxBackoffMs: 120000,
  });

  useEffect(() => {
    if (!trackedJobId || !realtime?.subscribe) return undefined;
    return realtime.subscribe(['REPORT_UPDATED'], ({ payload }) => {
      if (!payload?.job_id || payload.job_id === trackedJobId) {
        pollCombineJob();
      }
    });
  }, [trackedJobId, realtime, pollCombineJob]);

  const handleRunCombine = async () => {
    if (running || trackedJobId) return;
    try {
      setRunning(true);
      setStatus({
        type: 'info',
        text: 'INITIALIZING DATA COMPILATION...',
        details: null,
        reportMeta: '',
        outputSummary: '',
        completedAt: null,
        restriction: '',
        warnings: [],
      });

      const started = await hostelApi.post('/api/reports/combine-sheets', {
        force_regenerate: false,
      });

      if (!unmountedRef.current) {
        if (started.status === 'COMPLETED' || started.status === 'FAILED') {
          applySettledJob(started);
        } else {
          setStatus({
            type: 'info',
            text: `COMPILING REPORTS... ${started.progress_percent ?? 0}% (${started.current_stage || 'QUEUED'})`,
            details: null,
            reportMeta: '',
            outputSummary: '',
            completedAt: null,
            restriction: '',
            warnings: [],
          });
          setTrackedJobId(started.job_id);
        }
      }
    } catch (err) {
      if (!unmountedRef.current) {
        setRunning(false);
        setTrackedJobId(null);
        setStatus({
          type: 'error',
          text: `FAULT DETECTED: ${err?.message || 'PROCESS INTERRUPTED'}`,
          details: null,
          reportMeta: '',
          outputSummary: '',
          completedAt: null,
          restriction: '',
          warnings: [],
        });
      }
    }
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      {/* Header Info */}
      <div style={{ marginBottom: '3rem', borderBottom: '1px solid #222', paddingBottom: '2rem' }}>
        <h1
          style={{
            fontSize: '1.25rem',
            fontWeight: '900',
            color: '#fff',
            marginBottom: '0.5rem',
            textTransform: 'uppercase',
            letterSpacing: '0.15em',
            marginTop: 0,
          }}
        >
          DATA_COMPILATION_UTILITY
        </h1>
        <p
          style={{
            color: '#6b7280',
            fontSize: '0.75rem',
            fontWeight: '700',
            margin: 0,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          CONSOLIDATE HOSTEL ATTENDANCE DATA INTO STRUCTURED REPORT FILES.
        </p>
      </div>

      <div
        className="ud-card"
        style={{
          padding: '0',
          border: '1px solid #222',
          borderRadius: '2px',
          background: '#141414',
        }}
      >
        {/* Header Bar */}
        <div
          style={{
            padding: '1.25rem 2rem',
            borderBottom: '1px solid #222',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#1a1a1a',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Layers size={18} color="#fff" />
            <h2
              style={{
                fontSize: '0.875rem',
                fontWeight: '900',
                letterSpacing: '0.1em',
                margin: 0,
                textTransform: 'uppercase',
                color: '#fff',
              }}
            >
              COMPILATION_INTERFACE
            </h2>
          </div>
        </div>

        <div style={{ padding: '3rem 2.5rem', textAlign: 'center', background: '#141414' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '2px',
              background: '#0a0a0a',
              border: '1px solid #222',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 2rem auto',
              color: '#fff',
            }}
          >
            <FileSpreadsheet size={32} />
          </div>

          <p
            style={{
              color: '#888',
              lineHeight: '1.6',
              fontSize: '0.875rem',
              maxWidth: '460px',
              margin: '0 auto 3rem auto',
              fontWeight: '500',
            }}
          >
            This operation compiles approved hostel attendance Excel data into structured text report
            files compatible with BIOSYNC WhatsApp reporting.
          </p>

          {status.text && (
            <div
              role={status.type === 'error' ? 'alert' : 'status'}
              style={{
                padding: '1rem 1.5rem',
                marginBottom: '2.5rem',
                background:
                  status.type === 'error'
                    ? '#221111'
                    : status.type === 'warning'
                    ? '#1c180e'
                    : status.type === 'success'
                    ? '#111'
                    : '#1a1a1a',
                borderLeft: `2px solid ${
                  status.type === 'error'
                    ? '#f87171'
                    : status.type === 'warning'
                    ? '#fbbf24'
                    : status.type === 'success'
                    ? '#fff'
                    : '#444'
                }`,
                color:
                  status.type === 'error'
                    ? '#f87171'
                    : status.type === 'warning'
                    ? '#fde68a'
                    : '#fff',
                fontSize: '0.75rem',
                fontWeight: '700',
                textAlign: 'left',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    flexShrink: 0,
                    background:
                      status.type === 'error'
                        ? '#f87171'
                        : status.type === 'warning'
                        ? '#fbbf24'
                        : '#fff',
                  }}
                />
                <span>{status.text}</span>
              </div>
              {status.details && (
                <div style={{ color: '#d1d5db', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  {status.details}
                </div>
              )}
              {status.reportMeta && (
                <div style={{ color: '#e5e7eb', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  {status.reportMeta}
                </div>
              )}
              {status.outputSummary && (
                <div style={{ color: '#9ca3af', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  {status.outputSummary}
                </div>
              )}
              {status.completedAt && (
                <div style={{ color: '#9ca3af', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  COMPLETED_AT: {status.completedAt}
                </div>
              )}
              {status.restriction && (
                <div style={{ color: '#fbbf24', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  {status.restriction}
                </div>
              )}
              {status.warnings.length > 0 && (
                <div style={{ color: '#fca5a5', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  {status.warnings.join(' | ')}
                </div>
              )}
              {combinePollConnection.isStale && trackedJobId && (
                <div style={{ color: '#fbbf24', paddingLeft: '1.1rem', fontWeight: 600 }}>
                  CONNECTION INTERRUPTED — RETAINING JOB {trackedJobId} (RETRY ~
                  {combinePollConnection.nextRetryMs
                    ? Math.round(combinePollConnection.nextRetryMs / 1000)
                    : 10}
                  S)
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn-solid"
            onClick={handleRunCombine}
            disabled={running}
            style={{
              width: '100%',
              height: '56px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '1rem',
              fontSize: '0.875rem',
              fontWeight: '900',
              backgroundColor: '#fff',
              color: '#000',
              border: 'none',
              borderRadius: '2px',
              opacity: running ? 0.85 : 1,
            }}
          >
            {running ? (
              <>
                <RefreshCw className="hostel-combine-spin" size={18} />
                COMPILING_REPORTS...
              </>
            ) : (
              <>
                <Server size={18} />
                EXECUTE_COMBINE_PROCEDURE
              </>
            )}
          </button>
        </div>
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes hostelCombineSpin {
              from { transform: rotate(0deg); }
              to { transform: rotate(360deg); }
            }
            .hostel-combine-spin {
              animation: hostelCombineSpin 1s linear infinite;
            }
          `,
        }}
      />
    </div>
  );
}
