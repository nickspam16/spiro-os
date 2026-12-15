// Headless Playwright test for the date_state client patch (MLS debuts tab).
// Usage: APP_HTML=/path/to/patched/index.html PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome node app_date_state.test.mjs
// The stub of window.supabase.createClient is installed FIRST (init script + supabase.js is replaced by it), per CLAUDE.md section 4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const HTML = readFileSync(process.env.APP_HTML || new URL('../index.html', import.meta.url).pathname, 'utf8');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const STUB = `window.supabase = { createClient: function () {
  var chain; var q = function () { return chain; };
  chain = { select:q, insert:q, update:q, upsert:q, delete:q, eq:q, neq:q, in:q, is:q, gte:q, lte:q, gt:q, lt:q, or:q, not:q, order:q, limit:q, range:q, single:q, maybeSingle:q,
            then: function (r) { return Promise.resolve({ data: [], error: null }).then(r); } };
  var auth = { getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
               onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
               getUser: function () { return Promise.resolve({ data: { user: null }, error: null }); } };
  return { from: function () { return chain; }, rpc: function () { return Promise.resolve({ data: null, error: null }); }, auth: auth,
           channel: function () { var c = { on: function () { return c; }, subscribe: function () { return c; } }; return c; }, removeChannel: function () {} };
} };`;

// today is frozen so labels are deterministic; ids: a..e
const ROWS = [
  { id: 'a', expected_mls_date: '2026-12-20', list_price: 3000000, address: '1 Live Rd', source: 'tan', status: 'broadcast' },
  { id: 'b', expected_mls_date: '2026-12-15', list_price: 2000000, address: '2 Soon St', source: 'tan', status: 'broadcast' },
  { id: 'c', expected_mls_date: '2026-05-01', list_price: 9000000, address: '3 Passed Ave', source: 'tan', status: 'broadcast' },   // old date, big price: legacy put it first
  { id: 'd', expected_mls_date: '2026-12-10', list_price: 1000000, address: '4 Recent Pl', source: 'tan', status: 'broadcast' },
  { id: 'e', expected_mls_date: '2026-12-01', list_price: 1500000, address: '5 Mls Ln', source: 'tan', status: 'on_mls', on_mls: true },
];
const SERVER = [   // what fn_date_state_debuts returns (already ordered by sort_key)
  { id: 'b', expected_mls_date: '2026-12-15', time_state: 'upcoming', sort_key: 10000001, age_label: 'debuts tomorrow', days_delta: 1, backlog: false },
  { id: 'a', expected_mls_date: '2026-12-20', time_state: 'upcoming', sort_key: 10000006, age_label: 'debuts Dec 20', days_delta: 6, backlog: false },
  { id: 'd', expected_mls_date: '2026-12-10', time_state: 'lapsed', sort_key: 20000004, age_label: 'passed 4 d - check', days_delta: -4, backlog: false },
  { id: 'c', expected_mls_date: '2026-05-01', time_state: 'lapsed', sort_key: 20000227, age_label: 'passed 7 mo - check', days_delta: -227, backlog: true },
  { id: 'e', expected_mls_date: '2026-12-01', time_state: 'done', sort_key: 30000013, age_label: 'on MLS', days_delta: -13, backlog: false },
];

async function run({ switchOn, rpcFails = false }) {
  const browser = await chromium.launch(CHROME && existsSync(CHROME) ? { executablePath: CHROME } : {});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (u === 'https://app.test/index.html') return route.fulfill({ contentType: 'text/html', body: HTML });
      if (u.endsWith('/supabase.js')) return route.fulfill({ contentType: 'text/javascript', body: STUB });   // stub BEFORE any app script runs
      return route.abort();
    });
    await page.addInitScript(STUB);
    await page.goto('https://app.test/index.html');
    const out = await page.evaluate(async ({ ROWS, SERVER, switchOn, rpcFails }) => {
      window.todayIso = function () { return '2026-12-14'; };            // freeze the device clock the legacy code uses
      window.SWITCHES = { date_state: switchOn };
      var calls = [];
      window.sb = { rpc: function (name) { calls.push(name); return Promise.resolve(rpcFails ? { data: null, error: { message: 'boom' } } : { data: SERVER, error: null }); },
                    from: function () { var c = {}; ['select','order','range','eq','gte','lte'].forEach(function (k) { c[k] = function () { return c; }; }); c.then = function (r) { return Promise.resolve({ data: [], error: null }).then(r); }; return c; } };
      OM.rows = ROWS; OM.at = Date.now(); OM.seg = 'debut'; OM.ds = null; OM.dsTried = false;
      var html = omDebutHtml();
      var first = html;
      if (switchOn) { await new Promise(function (r) { setTimeout(r, 100); }); html = omDebutHtml(); }   /* first render kicks off the one fetch, second shows it */
      var d = document.createElement('div'); d.innerHTML = html;
      var order = Array.prototype.map.call(d.querySelectorAll('.om-title'), function (n) { return n.textContent.trim(); });
      var det = d.querySelectorAll('details.om-passed');
      return { first: first, order: order, calls: calls, detailsN: det.length,
               passedTitles: det[0] ? Array.prototype.map.call(det[0].querySelectorAll('.om-title'), function (n) { return n.textContent.trim(); }) : [],
               passedOpen: det[0] ? det[0].hasAttribute('open') : null,
               summary: det[0] ? det[0].querySelector('summary').textContent : '',
               labels: Array.prototype.map.call(d.querySelectorAll('.om-date'), function (n) { return n.textContent; }),
               dayHeads: Array.prototype.map.call(d.querySelectorAll('summary ~ .x, .om-dayh'), function (n) { return n.textContent; }),
               hint: (d.querySelector('.hint') || {}).textContent };
    }, { ROWS, SERVER, switchOn, rpcFails });
    return { out, errors };
  } finally { await browser.close(); }
}

test('switch ON: live debuts first by server order, passed dates collapsed in one group, labels from the server', async () => {
  const { out, errors } = await run({ switchOn: true });
  assert.deepEqual(errors, [], 'page errors: ' + errors.join(' | '));
  assert.match(out.first, /Loading/, 'first render shows loading while the server order is fetched');
  assert.deepEqual(out.calls, ['fn_date_state_debuts'], 'exactly one fetch');
  assert.deepEqual(out.order.slice(0, 2), ['2 Soon St', '1 Live Rd'], 'upcoming first, soonest first');
  assert.equal(out.detailsN, 2, 'passed group + on-MLS group');
  assert.deepEqual(out.passedTitles, ['4 Recent Pl', '3 Passed Ave'], 'passed: newest first, not the big-price old one first');
  assert.equal(out.passedOpen, false, 'collapsed by default');
  assert.match(out.summary, /Date passed/);
  assert.ok(out.labels.includes('passed 7 mo - check') && out.labels.includes('passed 4 d - check'), 'server age labels shown: ' + out.labels);
  assert.match(out.hint, /2 off-market listings with an upcoming MLS debut/);
  assert.match(out.hint, /2 more have a date that has passed/);
});

test('switch OFF: legacy order (passed dates first) is untouched and no rpc is made', async () => {
  const { out, errors } = await run({ switchOn: false });
  assert.deepEqual(errors, []);
  assert.deepEqual(out.calls, []);
  assert.equal(out.detailsN, 0);
  assert.equal(out.order[0], '3 Passed Ave', 'legacy: oldest date first (this is the bug the switch fixes)');
});

test('switch ON but rpc fails: falls back to legacy, no page error', async () => {
  const { out, errors } = await run({ switchOn: true, rpcFails: true });
  assert.deepEqual(errors, []);
  assert.equal(out.detailsN, 0);
  assert.equal(out.order[0], '3 Passed Ave');
});
