import React, { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, Layers, RefreshCw, Server } from 'lucide-react';
import { useHostelAuth } from '../../utils/HostelAuthContext';

export default function HostelCombinePage() {
  const { hostelApi } = useHostelAuth();
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState({
    type: '',
    text: '',
    details: null,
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

  const pollUntilComplete = async (jobId) => {
    const deadline = Date.now() + 120000;
    while (!unmountedRef.current && Date.now() < deadline) {
      const job = await hostelApi.get(`/api/reports/combine-sheets/${encodeURIComponent(jobId)}`);
      if (unmountedRef.current) return null;

      if (job.status === 'COMPLETED' || job.status === 'FAILED') {
        return job;
      }

      setStatus({
        type: 'info',
        text: `COMPILING REPORTS... ${job.progress_percent ?? 0}% (${job.current_stage || 'RUNNING'})`,
        details: null,
        completedAt: null,
        restriction: '',
        warnings: [],
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    throw new Error('TIMED OUT WAITING FOR COMBINE SHEETS COMPLETION');
  };

  const handleRunCombine = async () => {
    if (running) return;
    try {
      setRunning(true);
      setStatus({
        type: 'info',
        text: 'INITIALIZING DATA COMPILATION...',
        details: null,
        completedAt: null,
        restriction: '',
        warnings: [],
      });

      const started = await hostelApi.post('/api/reports/combine-sheets', {
        force_regenerate: false,
      });

      const finalJob =
        started.status === 'COMPLETED' || started.status === 'FAILED'
          ? started
          : await pollUntilComplete(started.job_id);

      if (!finalJob || unmountedRef.current) return;

      if (finalJob.status === 'FAILED') {
        setStatus({
          type: 'error',
          text: `FAULT DETECTED: ${finalJob.error_summary || 'COMPILATION SEQUENCE FAILED'}`,
          details: null,
          completedAt: finalJob.completed_at || null,
          restriction: '',
          warnings: [],
        });
        return;
      }

      const generated = Number(finalJob.generated_count || 0);
      const updated = Number(finalJob.updated_count || 0);
      const unchanged = Number(finalJob.unchanged_count || 0);
      const failed = Number(finalJob.failed_count || 0);
      const dateWarnings = (finalJob.results || [])
        .filter((r) => r.error)
        .map((r) => `${r.attendance_date} (${r.source_filename}): ${r.error}`);

      setStatus({
        type: failed > 0 ? 'warning' : 'success',
        text:
          failed > 0
            ? `COMPILATION COMPLETED WITH WARNINGS: ${generated + updated} WRITTEN, ${failed} FAILED`
            : 'COMPILATION SEQUENCE COMPLETE: TEXT REPORT FILES READY',
        details: `GENERATED: ${generated} • UPDATED: ${updated} • UNCHANGED: ${unchanged} • FAILED: ${failed}`,
        completedAt: finalJob.completed_at || null,
        restriction: finalJob.publication_restricted
          ? finalJob.publication_restriction_reason ||
            'REPORT_PUBLICATION_ENABLED=FALSE: GENERATED IN PROTECTED STAGING ONLY'
          : '',
        warnings: finalJob.error_summary ? [finalJob.error_summary, ...dateWarnings] : dateWarnings,
      });
    } catch (err) {
      if (!unmountedRef.current) {
        setStatus({
          type: 'error',
          text: `FAULT DETECTED: ${err?.message || 'PROCESS INTERRUPTED'}`,
          details: null,
          completedAt: null,
          restriction: '',
          warnings: [],
        });
      }
    } finally {
      if (!unmountedRef.current) {
        setRunning(false);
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
