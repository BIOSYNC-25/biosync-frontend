import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

async function main() {
  // 1. Verify static no-use-before-define (catches TDZ crashes like activeOrLatestJob) & hook ordering across Hostel pages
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

  const targetFiles = [
    'src/components/HostelDashboardLayout.jsx',
    'src/pages/hostel/HostelOverviewPage.jsx',
    'src/pages/hostel/HostelDevicesPage.jsx',
    'src/pages/hostel/HostelCombinePage.jsx',
    'src/pages/hostel/HostelAutomationPage.jsx',
    'src/pages/hostel/HostelDataManagementPage.jsx',
    'src/pages/hostel/HostelSyncPage.jsx',
  ];

  const results = await eslint.lintFiles(targetFiles);
  const errors = [];
  for (const res of results) {
    for (const msg of res.messages) {
      if (msg.severity === 2) {
        errors.push(`${path.relative(FRONTEND_ROOT, res.filePath)}:${msg.line}:${msg.column} [${msg.ruleId}] ${msg.message}`);
      }
    }
  }
  assert.equal(errors.length, 0, `ESLint initialization/hook check failed:\n${errors.join('\n')}`);

  // 2. Verify HostelOverviewPage declares activeOrLatestJob before executionSummary and keeps hooks unconditional
  const overviewSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, 'src/pages/hostel/HostelOverviewPage.jsx'),
    'utf8'
  );
  const activeDeclIdx = overviewSrc.indexOf('const activeOrLatestJob =');
  const execSummaryIdx = overviewSrc.indexOf('const executionSummary =');
  const loadingReturnIdx = overviewSrc.indexOf('if (loading && !savedConfig)');
  const refreshHookIdx = overviewSrc.indexOf('const refreshIssueDevicesForDate = useCallback(');
  assert.ok(activeDeclIdx !== -1, 'activeOrLatestJob declaration missing');
  assert.ok(execSummaryIdx !== -1, 'executionSummary declaration missing');
  assert.ok(
    activeDeclIdx < execSummaryIdx,
    `activeOrLatestJob (${activeDeclIdx}) must be declared before executionSummary (${execSummaryIdx})`
  );
  assert.ok(
    refreshHookIdx !== -1 && loadingReturnIdx !== -1 && refreshHookIdx < loadingReturnIdx,
    'useCallback hooks must appear unconditionally before conditional loading return'
  );

  // 3. Verify HostelDashboardLayout wraps Outlet in HostelRouteErrorBoundary
  const layoutSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, 'src/components/HostelDashboardLayout.jsx'),
    'utf8'
  );
  assert.ok(
    layoutSrc.includes('HostelRouteErrorBoundary') && layoutSrc.includes('<Outlet />'),
    'HostelDashboardLayout must wrap <Outlet /> in HostelRouteErrorBoundary'
  );

  // 4. Verify index.html has no /vite.svg 404 reference
  const indexHtml = fs.readFileSync(path.join(FRONTEND_ROOT, 'index.html'), 'utf8');
  assert.ok(!indexHtml.includes('/vite.svg'), 'index.html must not reference missing /vite.svg');

  console.log('PASS: HostelOverviewPage initialization, React hooks ordering, ErrorBoundary, and favicon checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
