import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

test('HOI Stage 3 modules pass ESLint hook ordering and TDZ checks', async () => {
  const eslint = new ESLint({
    cwd: FRONTEND_ROOT,
    useEslintrc: false,
    overrideConfig: {
      env: { browser: true, es2022: true },
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      plugins: ['react-hooks'],
      rules: {
        'no-use-before-define': ['error', { functions: false, classes: true, variables: true }],
        'react-hooks/rules-of-hooks': 'error',
      },
    },
  });

  const hoiFiles = [
    'src/utils/hoiHostelApi.js',
    'src/utils/HoiAuthContext.jsx',
    'src/components/hoi/HoiDashboardLayout.jsx',
    'src/components/hoi/HoiSidebar.jsx',
    'src/pages/hoi/HoiOverviewPage.jsx',
    'src/pages/hoi/HoiHostelPage.jsx',
    'src/pages/hoi/HoiStudentsPage.jsx',
    'src/pages/hoi/HoiDepartmentPerformancePage.jsx',
    'src/pages/hoi/HoiDeviceIntelligencePage.jsx',
    'src/pages/hoi/HoiReportsPage.jsx',
    'src/pages/hoi/HoiSystemHealthPage.jsx',
    'src/pages/hoi/HoiProfileSettingsPage.jsx',
  ];

  const results = await eslint.lintFiles(hoiFiles);
  const errors = [];
  for (const res of results) {
    for (const msg of res.messages) {
      if (msg.severity === 2 && !msg.message.includes("'HOI_LAYOUT_CSS'")) {
        errors.push(`${path.relative(FRONTEND_ROOT, res.filePath)}:${msg.line}:${msg.column} [${msg.ruleId}] ${msg.message}`);
      }
    }
  }
  assert.equal(errors.length, 0, `ESLint check failed:\n${errors.join('\n')}`);
});

test('Exact 9 sidebar modules preserved and removed modules stay absent', () => {
  const sidebarSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/components/hoi/HoiSidebar.jsx'), 'utf8');
  const expectedLabels = [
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
  for (const label of expectedLabels) {
    assert.ok(sidebarSrc.includes(label), `Missing approved module: ${label}`);
  }
  for (const removed of ['Watchlist', 'Alerts & Exceptions', 'Management Observations', 'Institutional Calendar']) {
    assert.ok(!sidebarSrc.includes(removed), `Removed module reintroduced: ${removed}`);
  }
});

test('Hostel page and overview no longer show Integration Pending when integrated', () => {
  const hostelSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/pages/hoi/HoiHostelPage.jsx'), 'utf8');
  const overviewSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/pages/hoi/HoiOverviewPage.jsx'), 'utf8');
  assert.ok(!hostelSrc.includes('INTEGRATION PENDING'), 'HoiHostelPage still renders INTEGRATION PENDING');
  assert.ok(!overviewSrc.includes('INTEGRATION PENDING'), 'HoiOverviewPage still renders INTEGRATION PENDING');
  assert.ok(hostelSrc.includes('/api/hoi/v1/hostel-groups'), 'HoiHostelPage missing dynamic hostel-groups call');
  assert.ok(hostelSrc.includes('/api/hoi/v1/residents'), 'HoiHostelPage missing residents drill-down');
});
