import React from 'react';
import { Building2, CheckCircle2, Clock } from 'lucide-react';
import { HoiCard, HoiConfidenceBadge } from '../../components/hoi/HoiShared';
import { isHostelHoiFeatureEnabled } from '../../utils/hoiHostelApi';

export default function HoiHostelPage() {
  const enabled = isHostelHoiFeatureEnabled();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <HoiCard
        title="HOSTEL ANALYTICS — INTEGRATION PENDING"
        subtitle="Independent Hostel HOI backend endpoints (/api/hoi/v1/* on port 8001) are scheduled for Stage 3 under the authorized BIOSY account."
        right={<HoiConfidenceBadge status="HOSTEL_PENDING" />}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', padding: '1rem', background: '#101010', border: '1px solid #262626', borderRadius: '4px' }}>
          <Building2 size={26} style={{ color: '#9ca3af', flexShrink: 0, marginTop: '0.15rem' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#fff' }}>
              Stage 1 Frontend Architecture Prepared — Zero Fabricated Hostel Data
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#aaa', lineHeight: 1.5 }}>
              Per BIOSYNC data integrity policy, no synthetic resident totals, BH/GH attendance percentages, or mock Hostel charts are rendered prior to live Hostel HOI backend verification. Feature flag <code>VITE_HOI_HOSTEL_ENABLED</code> is currently <strong>{enabled ? 'ENABLED' : 'DISABLED'}</strong>, preventing unnecessary network calls to unimplemented Hostel endpoints.
            </p>
          </div>
        </div>

        <div className="hoi-grid-2">
          <div style={{ padding: '0.9rem', background: '#111', border: '1px solid #242424', borderRadius: '4px' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#fff', marginBottom: '0.55rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <CheckCircle2 size={14} style={{ color: '#4ade80' }} /> Completed in Stage 1
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.77rem', color: '#bbb', lineHeight: 1.7 }}>
              <li>Ed25519 asymmetric SSO issuer (`aud=&quot;biosync-hostel-hoi&quot;`) &amp; `/api/hoi/v1/auth/jwks` public key endpoint.</li>
              <li>Isolated `hoiHostelApi.js` client with ETag 304 caching and memory-only bearer token binding.</li>
              <li>Independent Hostel calendar policy baseline (`system_scope=&quot;hostel&quot;`, Mon–Sun).</li>
              <li>Cross-system verified identity review table &amp; API (`hoi_identity_mappings`).</li>
            </ul>
          </div>

          <div style={{ padding: '0.9rem', background: '#111', border: '1px solid #242424', borderRadius: '4px' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#fff', marginBottom: '0.55rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Clock size={14} style={{ color: '#fbbf24' }} /> Scheduled for Stage 3 (BIOSY Account)
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.77rem', color: '#bbb', lineHeight: 1.7 }}>
              <li>Dynamic Hostel group discovery (BH1, BH2, BH3, GH1, GH2, future groups).</li>
              <li>Hostel → Department → Worksheet → Resident drill-down endpoints.</li>
              <li>Hostel device intelligence, SDK retrieval telemetry, and scoped HOI SSE updates.</li>
              <li>Cross-system Academic vs Hostel verification &amp; identity reconciliation.</li>
            </ul>
          </div>
        </div>
      </HoiCard>
    </div>
  );
}
