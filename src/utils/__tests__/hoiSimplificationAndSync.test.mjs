import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '..', '..');

const EXPECTED_SIDEBAR_LABELS = [
  'Institution Overview',
  'Academic Analytics',
  'Hostel Analytics',
  'Student Intelligence',
  'Department Performance',
  'Device Intelligence',
  'Institutional Reports',
  'System Health',
  'Profile & Settings',
];

const EXPECTED_SIDEBAR_PATHS = [
  '/hoi',
  '/hoi/academic',
  '/hoi/hostel',
  '/hoi/students',
  '/hoi/departments',
  '/hoi/devices',
  '/hoi/reports',
  '/hoi/system-health',
  '/hoi/settings',
];

test('HoiSidebar retains exactly the 9 approved modules in required order', () => {
  const sidebarSrc = fs.readFileSync(path.join(srcRoot, 'components', 'hoi', 'HoiSidebar.jsx'), 'utf8');
  const labelMatches = [...sidebarSrc.matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]);
  const pathMatches = [...sidebarSrc.matchAll(/path:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(labelMatches, EXPECTED_SIDEBAR_LABELS);
  assert.deepEqual(pathMatches, EXPECTED_SIDEBAR_PATHS);
});

test('Deleted module page files do not exist and App.jsx redirects obsolete paths to /hoi', () => {
  for (const deletedFile of [
    'HoiWatchlistPage.jsx',
    'HoiAlertsPage.jsx',
    'HoiObservationsPage.jsx',
    'HoiCalendarPage.jsx',
  ]) {
    assert.equal(fs.existsSync(path.join(srcRoot, 'pages', 'hoi', deletedFile)), false, `${deletedFile} must be removed`);
  }
  const appSrc = fs.readFileSync(path.join(srcRoot, 'App.jsx'), 'utf8');
  for (const obsolete of ['watchlist', 'alerts', 'observations', 'calendar']) {
    assert.match(appSrc, new RegExp(`<Route\\s+path="${obsolete}"\\s+element=\\{<Navigate\\s+to="/hoi"\\s+replace\\s*/>\\}`), `App.jsx should redirect /hoi/${obsolete}`);
  }
});

test('HOI frontend sources contain zero obsolete API requests and wire SSE + ETag live auto-sync', () => {
  const filesToScan = [
    path.join(srcRoot, 'utils', 'hoiAcademicApi.js'),
    path.join(srcRoot, 'utils', 'HoiAuthContext.jsx'),
    path.join(srcRoot, 'components', 'hoi', 'HoiDashboardLayout.jsx'),
    ...fs.readdirSync(path.join(srcRoot, 'pages', 'hoi')).map((f) => path.join(srcRoot, 'pages', 'hoi', f)),
  ];

  for (const fp of filesToScan) {
    const content = fs.readFileSync(fp, 'utf8');
    assert.equal(content.includes('/api/hoi/v1/alerts'), false, `${path.basename(fp)} must not call /alerts`);
    assert.equal(content.includes('/api/hoi/v1/observations'), false, `${path.basename(fp)} must not call /observations`);
    assert.equal(content.includes('/api/hoi/v1/calendar'), false, `${path.basename(fp)} must not call /calendar`);
    assert.equal(content.includes('/api/hoi/v1/attendance/watchlist'), false, `${path.basename(fp)} must not call /watchlist`);
    assert.equal(content.includes('/eligibility'), false, `${path.basename(fp)} must not call /eligibility`);
  }

  const ctxSrc = fs.readFileSync(path.join(srcRoot, 'utils', 'HoiAuthContext.jsx'), 'utf8');
  assert.match(ctxSrc, /\/api\/hoi\/v1\/events\/stream/);
  assert.match(ctxSrc, /\/api\/hoi\/v1\/sync\/revision/);
  assert.match(ctxSrc, /visibilitychange/);
  assert.match(ctxSrc, /attendanceSyncNonce/);
  assert.match(ctxSrc, /deviceSyncNonce/);
});
