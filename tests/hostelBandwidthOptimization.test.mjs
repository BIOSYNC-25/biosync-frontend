import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

// 1. Run existing initialization/hook-order/favicon regression checks
execFileSync(process.execPath, [path.join(__dirname, 'hostelOverviewRegression.test.mjs')], {
  cwd: repoRoot,
  stdio: 'inherit',
});

// 2. Verify Academic files stay intact & Hostel uses adaptive polling with required intervals
const pollingFiles = [
  'src/pages/hostel/HostelOverviewPage.jsx',
  'src/pages/hostel/HostelAutomationPage.jsx',
  'src/pages/hostel/HostelCombinePage.jsx',
  'src/pages/hostel/HostelSyncPage.jsx',
];

for (const rel of pollingFiles) {
  const full = path.join(repoRoot, rel);
  const src = fs.readFileSync(full, 'utf8');
  assert.match(src, /useAdaptivePolling/, `${rel} must use useAdaptivePolling`);
  assert.doesNotMatch(src, /\bsetInterval\s*\(/, `${rel} must not use fixed setInterval polling`);
}

const autoSrc = fs.readFileSync(path.join(repoRoot, 'src/pages/hostel/HostelAutomationPage.jsx'), 'utf8');
assert.ok(autoSrc.includes('return 5000;'), 'Active automation must poll at 5s');
assert.ok(autoSrc.includes('return 60000;'), 'Recovery wait must poll at 60s');
assert.ok(autoSrc.includes('return 180000;'), 'Idle automation must poll at 180s');

const combineSrc = fs.readFileSync(path.join(repoRoot, 'src/pages/hostel/HostelCombinePage.jsx'), 'utf8');
assert.ok(
  combineSrc.includes("realtime?.connectionMode === 'SSE_LIVE' ? 15000 : 5000") ||
    combineSrc.includes('getIntervalMs: () => 5000'),
  'Active report compilation must use 5s fallback (15s when SSE_LIVE)'
);

const sdkSrc = fs.readFileSync(path.join(repoRoot, 'src/pages/hostel/HostelOverviewPage.jsx'), 'utf8');
assert.ok(
  sdkSrc.includes("realtime?.connectionMode === 'SSE_LIVE' ? 15000 : 3500") ||
    sdkSrc.includes('getIntervalMs: () => 3500'),
  'Active SDK pull must use 3.5s fallback (15s when SSE_LIVE)'
);

// 3. Dynamically test createHostelApiClient + getHostelBaseUrl (ETag/304, dedupe, abort, invalidation, isolation)
const hostelApiCode = fs.readFileSync(path.join(repoRoot, 'src/utils/hostelApi.js'), 'utf8');
assert.doesNotMatch(hostelApiCode, /localStorage/, 'hostelApi.js must not rely on localStorage overrides');
assert.match(hostelApiCode, /interoptic-nonissuable-grayce\.ngrok-free\.dev/, 'Must block Academic ngrok domain');

// Strip ESM export / import.meta.env for isolated Node evaluation
const transformed = hostelApiCode
  .replace(/export\s+function\s+/g, 'function ')
  .replace(/export\s+const\s+/g, 'const ')
  .replace(/export\s+class\s+/g, 'class ')
  .replace(/import\.meta\.env\.VITE_HOSTEL_API_URL/g, 'globalThis.__TEST_VITE_HOSTEL_API_URL__')
  .replace(/import\.meta\.env\.DEV/g, 'false');

const fnFactory = new Function(
  'fetch',
  'Headers',
  'AbortController',
  'DOMException',
  'URL',
  `${transformed}\nreturn { getHostelBaseUrl, HostelApiError, createHostelApiClient };`
);

const runClientTests = async () => {
  globalThis.__TEST_VITE_HOSTEL_API_URL__ = 'https://nonvitally-unfrosty-sindy.ngrok-free.dev';
  globalThis.window = {
    location: { protocol: 'https:', hostname: 'www.biosync.co.in' },
  };

  let fetchCalls = [];
  let nextMode = 'initial';
  let currentToken = 'tok_admin_A';

  const mockFetch = async (url, init = {}) => {
    fetchCalls.push({ url, method: init.method || 'GET', headers: { ...(init.headers || {}) }, signal: init.signal });
    const inm = init.headers?.['If-None-Match'];

    if (url.endsWith('/api/devices')) {
      if (nextMode === 'initial' && inm === 'W/"dev-v1"') {
        return {
          status: 304,
          ok: false,
          headers: new Headers({ etag: 'W/"dev-v1"' }),
          json: async () => null,
          text: async () => '',
        };
      }
      if (nextMode === 'mutated' && inm === 'W/"dev-v1"') {
        return {
          status: 200,
          ok: true,
          headers: new Headers({ 'content-type': 'application/json', etag: 'W/"dev-v2"' }),
          json: async () => ({ items: [{ name: 'BH1 GF' }, { name: 'BH1 SF' }], total: 2 }),
        };
      }
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'content-type': 'application/json', etag: nextMode === 'mutated' ? 'W/"dev-v2"' : 'W/"dev-v1"' }),
        json: async () =>
          nextMode === 'mutated'
            ? { items: [{ name: 'BH1 GF' }, { name: 'BH1 SF' }], total: 2 }
            : { items: [{ name: 'BH1 GF' }], total: 1 },
      };
    }

    if (url.endsWith('/api/slow')) {
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => {
          resolve({
            status: 200,
            ok: true,
            headers: new Headers({ 'content-type': 'application/json', etag: 'W/"slow-v1"' }),
            json: async () => ({ ok: true }),
          });
        }, 40);
        init.signal?.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    }

    if (url.endsWith('/api/post-action')) {
      return {
        status: 201,
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ created: true }),
      };
    }

    return {
      status: 200,
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({}),
    };
  };

  const { getHostelBaseUrl, HostelApiError, createHostelApiClient } = fnFactory(
    mockFetch,
    Headers,
    AbortController,
    DOMException,
    URL
  );

  // Verify base URL enforcement & Academic isolation
  assert.equal(getHostelBaseUrl(), 'https://nonvitally-unfrosty-sindy.ngrok-free.dev');

  globalThis.__TEST_VITE_HOSTEL_API_URL__ = 'https://interoptic-nonissuable-grayce.ngrok-free.dev';
  assert.throws(() => getHostelBaseUrl(), (err) => err instanceof HostelApiError && err.errorCode === 'HOSTEL_API_URL_ISOLATION_ERROR');

  globalThis.__TEST_VITE_HOSTEL_API_URL__ = '';
  assert.throws(() => getHostelBaseUrl(), (err) => err instanceof HostelApiError && err.errorCode === 'HOSTEL_API_URL_NOT_CONFIGURED');

  globalThis.__TEST_VITE_HOSTEL_API_URL__ = 'https://nonvitally-unfrosty-sindy.ngrok-free.dev';

  const client = createHostelApiClient({ getToken: () => currentToken });

  // ETag 200 -> 304 round-trip
  const d1 = await client.get('/api/devices');
  assert.equal(d1.total, 1);
  const d2 = await client.get('/api/devices');
  assert.equal(d2.total, 1);
  assert.equal(fetchCalls[1].headers['If-None-Match'], 'W/"dev-v1"');

  // Cache invalidation after POST on /api/devices/123 -> clears /api/devices cache
  nextMode = 'mutated';
  await client.post('/api/devices', { name: 'BH1 SF' });
  const d3 = await client.get('/api/devices');
  assert.equal(d3.total, 2);
  assert.equal(fetchCalls[3].headers['If-None-Match'], undefined);

  // Token change / session swap automatically isolates cache
  const callsBeforeTokenSwap = fetchCalls.length;
  currentToken = 'tok_admin_B';
  await client.get('/api/devices');
  assert.equal(fetchCalls[callsBeforeTokenSwap].headers['If-None-Match'], undefined);

  // Simultaneous GET deduplication + single-consumer AbortSignal isolation
  const beforeDedupe = fetchCalls.length;
  const c1 = new AbortController();
  const c2 = new AbortController();
  const p1 = client.get('/api/slow', { signal: c1.signal });
  const p2 = client.get('/api/slow', { signal: c2.signal });
  assert.equal(fetchCalls.length - beforeDedupe, 1, 'Simultaneous identical GETs must share 1 fetch');
  c1.abort();
  await assert.rejects(p1, (e) => e.name === 'AbortError');
  const slowRes = await p2;
  assert.equal(slowRes.ok, true);

  // Independent Hostel Group Registry & Optional Device Mapping regression checks
  const devicesPageSrc = fs.readFileSync(path.join(repoRoot, 'src/pages/hostel/HostelDevicesPage.jsx'), 'utf8');
  assert.ok(devicesPageSrc.includes('/api/data/hostels?scope=device_assignment'), 'Device Management must load assignable groups independently of active Excel worksheets');
  assert.ok(devicesPageSrc.includes('MANAGE GROUPS'), 'Device Management must provide inline Manage Groups control');
  assert.ok(devicesPageSrc.includes('UNMAPPED'), 'Device Management must display UNMAPPED badge cleanly');
  assert.doesNotMatch(devicesPageSrc, /Select at least one mapped class sheet/, 'Device registration must not enforce mandatory class sheet mapping');

  console.log('PASS: Hostel bandwidth optimization frontend checks (adaptive polling, ETag 304, dedupe, isolation, group decoupling) passed.');
};

await runClientTests();
