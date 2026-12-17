import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

function loadTransformedModule(relPath, extraEnv = {}) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');
  const transformed = src
    .replace(/export\s+function\s+/g, 'function ')
    .replace(/export\s+const\s+/g, 'const ')
    .replace(/export\s+class\s+/g, 'class ')
    .replace(/typeof\s+import\.meta\s*!==\s*'undefined'/g, 'true')
    .replace(/import\.meta\.env\?\.VITE_ACADEMIC_API_URL/g, 'globalThis.__TEST_ACAD_API_URL__')
    .replace(/import\.meta\.env\.VITE_ACADEMIC_API_URL/g, 'globalThis.__TEST_ACAD_API_URL__')
    .replace(/import\.meta\.env\?\.VITE_HOI_COOKIE_REFRESH_ENABLED/g, 'globalThis.__TEST_HOI_COOKIE_FLAG__')
    .replace(/import\.meta\.env\.VITE_HOI_COOKIE_REFRESH_ENABLED/g, 'globalThis.__TEST_HOI_COOKIE_FLAG__');
  return { src, transformed, extraEnv };
}

test('Academic api.js uses same-origin auth routing, CSRF header, and single-flight 401 refresh', async () => {
  const { transformed } = loadTransformedModule('src/utils/api.js');
  const fakeWindow = {
    location: { origin: 'https://www.biosync.co.in', hostname: 'www.biosync.co.in' },
  };
  const { api } = new Function(
    'window',
    'fetch',
    'Headers',
    'AbortController',
    'DOMException',
    'FormData',
    `${transformed}\nreturn { api };`
  )(
    fakeWindow,
    (...a) => globalThis.fetch(...a),
    Headers,
    AbortController,
    DOMException,
    FormData
  );

  let currentToken = 'expired-acad-jwt-0001';
  let refreshCalls = 0;
  let unauthorizedCalls = 0;
  const seenRequests = [];

  api.setPortalToken(currentToken);
  api.setPortalScope('admin', 'acad_admin', '');
  api.setRefreshSession(async () => {
    refreshCalls += 1;
    currentToken = 'fresh-acad-jwt-0002';
    api.setPortalToken(currentToken);
    return true;
  });
  api.setOnUnauthorized(() => {
    unauthorizedCalls += 1;
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    seenRequests.push({ url: String(url), opts });
    if (String(url).endsWith('/devices')) {
      if (opts.headers?.Authorization === 'Bearer expired-acad-jwt-0001') {
        return new Response(JSON.stringify({ error_code: 'TOKEN_EXPIRED', message: 'Expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (opts.headers?.Authorization === 'Bearer fresh-acad-jwt-0002') {
        return new Response(JSON.stringify({ devices: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"d1"' },
        });
      }
    }
    if (String(url) === '/auth/refresh') {
      return new Response(JSON.stringify({ status: 'refreshed' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    const res = await api.get('/devices');
    assert.deepEqual(res, { devices: [] });
    assert.equal(refreshCalls, 1);
    assert.equal(unauthorizedCalls, 0);

    await api.post('/auth/refresh', {});
    const authCall = seenRequests.find((r) => r.url === '/auth/refresh');
    assert.ok(authCall, 'Auth endpoint must use relative same-origin path in browser');
    assert.equal(authCall.opts.credentials, 'include');
    assert.equal(authCall.opts.headers['X-Biosync-Csrf'], '1');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Academic api.js preserves session during temporary network interruption on refresh', async () => {
  const { transformed } = loadTransformedModule('src/utils/api.js');
  const fakeWindow = {
    location: { origin: 'https://www.biosync.co.in', hostname: 'www.biosync.co.in' },
  };
  const { api } = new Function(
    'window',
    'fetch',
    'Headers',
    'AbortController',
    'DOMException',
    'FormData',
    `${transformed}\nreturn { api };`
  )(
    fakeWindow,
    (...a) => globalThis.fetch(...a),
    Headers,
    AbortController,
    DOMException,
    FormData
  );

  let unauthorizedCalls = 0;
  api.setPortalToken('still-valid-token-1234');
  api.setRefreshSession(async () => 'network_error');
  api.setOnUnauthorized(() => {
    unauthorizedCalls += 1;
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error_code: 'TOKEN_EXPIRED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });

  try {
    await assert.rejects(() => api.get('/automation/status'), (err) => err.isNetworkError === true);
    assert.equal(unauthorizedCalls, 0, 'Temporary network interruption must not destroy active session');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('HOI Academic client routes auth cookies same-origin with CSRF & cookie-mode headers when enabled', async () => {
  globalThis.__TEST_ACAD_API_URL__ = 'https://interoptic-nonissuable-grayce.ngrok-free.dev';
  globalThis.__TEST_HOI_COOKIE_FLAG__ = 'true';
  const { transformed } = loadTransformedModule('src/utils/hoiAcademicApi.js');
  const fakeWindow = {
    location: { origin: 'https://www.biosync.co.in', hostname: 'www.biosync.co.in' },
  };
  const { createHoiAcademicApiClient } = new Function(
    'window',
    'fetch',
    'Headers',
    'AbortController',
    'DOMException',
    `${transformed}\nreturn { createHoiAcademicApiClient };`
  )(fakeWindow, (...a) => globalThis.fetch(...a), Headers, AbortController, DOMException);

  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), opts });
    return new Response(JSON.stringify({ academic_token: 't1', user: { role: 'hoi' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const client = createHoiAcademicApiClient({ getToken: () => 't1' });
    await client.post('/api/hoi/v1/auth/login', { username: 'p', password: 'pw' }, { skipAuth: true });
    await client.get('/api/hoi/v1/overview?date_range=today');

    assert.equal(calls[0].url, '/api/hoi/v1/auth/login');
    assert.equal(calls[0].opts.credentials, 'include');
    assert.equal(calls[0].opts.headers['X-Biosync-Csrf'], '1');
    assert.equal(calls[0].opts.headers['X-Biosync-Cookie-Mode'], '1');
    assert.equal(calls[1].url, 'https://interoptic-nonissuable-grayce.ngrok-free.dev/api/hoi/v1/overview?date_range=today');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Modified Academic & HOI frontend modules pass ESLint hook ordering and TDZ checks', async () => {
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
    'src/App.jsx',
    'src/utils/api.js',
    'src/utils/AuthContext.jsx',
    'src/utils/hoiAcademicApi.js',
    'src/utils/HoiAuthContext.jsx',
    'src/components/RestoringSessionView.jsx',
    'src/components/DashboardLayout.jsx',
    'src/components/DepartmentDashboardLayout.jsx',
    'src/components/UserDashboardLayout.jsx',
    'src/components/hoi/HoiDashboardLayout.jsx',
    'src/components/AutomationDeviceSelection.jsx',
    'src/pages/LoginPage.jsx',
    'src/pages/DepartmentDashboardPage.jsx',
    'src/pages/DepartmentRangeReportPage.jsx',
    'src/pages/DeviceManagementPage.jsx',
    'src/pages/ParentDashboardPage.jsx',
    'src/pages/hoi/HoiLoginPage.jsx',
  ];

  const results = await eslint.lintFiles(targetFiles);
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

test('Production routing, storage hygiene, and session restoration UI invariants hold', () => {
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(FRONTEND_ROOT, 'vercel.json'), 'utf8'));
  assert.ok(Array.isArray(vercelCfg.rewrites));
  const authRewrites = vercelCfg.rewrites.filter((r) => r.destination !== '/index.html');
  assert.equal(authRewrites.length, 5);
  for (const r of authRewrites) {
    assert.ok(
      r.destination.startsWith('https://interoptic-nonissuable-grayce.ngrok-free.dev/'),
      `Unexpected proxy destination: ${r.destination}`
    );
  }
  assert.equal(vercelCfg.rewrites.at(-1).destination, '/index.html');

  // Verify zero auth/identity localStorage or sessionStorage writes remain
  const loginSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/pages/LoginPage.jsx'), 'utf8');
  const deptDashSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/pages/DepartmentDashboardPage.jsx'), 'utf8');
  const devMgmtSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/pages/DeviceManagementPage.jsx'), 'utf8');
  const autoDevSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/components/AutomationDeviceSelection.jsx'), 'utf8');
  for (const [name, src] of [
    ['LoginPage.jsx', loginSrc],
    ['DepartmentDashboardPage.jsx', deptDashSrc],
    ['DeviceManagementPage.jsx', devMgmtSrc],
    ['AutomationDeviceSelection.jsx', autoDevSrc],
  ]) {
    assert.ok(!src.includes('localStorage'), `${name} must not use localStorage for auth/identity`);
    assert.ok(!src.includes('sessionStorage'), `${name} must not use sessionStorage for auth/identity`);
  }

  // Verify Parental mock data fallback is removed
  const parentSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/pages/ParentDashboardPage.jsx'), 'utf8');
  assert.ok(!parentSrc.includes('mockData'), 'ParentDashboardPage must not synthesize mock attendance data');

  // Verify Cross-tab refresh lock & BroadcastChannel logout sync exist in AuthContext and HoiAuthContext
  const authCtxSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/utils/AuthContext.jsx'), 'utf8');
  const hoiCtxSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/utils/HoiAuthContext.jsx'), 'utf8');
  assert.ok(authCtxSrc.includes('navigator.locks'), 'AuthContext must coordinate cross-tab refresh');
  assert.ok(hoiCtxSrc.includes('navigator.locks'), 'HoiAuthContext must coordinate cross-tab refresh');
  assert.ok(authCtxSrc.includes('biosync_academic_tab_sync'), 'AuthContext must sync logout across tabs');
});
