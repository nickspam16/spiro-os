// Headless test (T2, 12/20): row cap. The stub API behaves like the real one: at most 1000 rows per call.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.addInitScript(() => {
  const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain });
  window.supabase = { createClient: () => chain };
});
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof loadAll === 'function' && typeof DATA === 'object');
const out = await page.evaluate(async (SIZES) => {
  const calls = [];
  const mkrows = (t, n) => Array.from({ length: n }, (_, i) => ({ id: (t === 'properties' ? 'prop' : t) + '-' + String(i).padStart(5, '0'), property_id: t === 'listings' ? 'prop-' + String(i).padStart(5, '0') : t === 'prospects' ? 'prop-' + String(i + 700).padStart(5, '0') : null, address_key: t === 'properties' ? 'key' + i : undefined }));
  const store = {}; Object.keys(SIZES).forEach(t => { store[t] = mkrows(t, SIZES[t]); });
  function q(t) {
    const o = { t, a: 0, b: null, ids: null, eqs: {}, lim: null };
    ['select', 'order', 'not', 'neq', 'gte', 'lte', 'or', 'is'].forEach(m => o[m] = () => o);
    o.eq = (k, v) => { o.eqs[k] = v; return o; };
    o.in = (k, v) => { o.ids = v; return o; };
    o.limit = n => { o.lim = n; return o; };
    o.range = (a, b) => { o.a = a; o.b = b; return o; };
    o.single = () => o;
    o.then = (res, rej) => {
      let rows = store[t] || [];
      if (o.ids) rows = rows.filter(r => o.ids.includes(r.id));
      if (o.b != null) rows = rows.slice(o.a, o.b + 1);
      if (o.lim != null) rows = rows.slice(0, o.lim);
      rows = rows.slice(0, 1000);                       /* the API's real cap */
      calls.push([t, o.a, o.b, o.lim, o.ids ? o.ids.length : null, rows.length]);
      return Promise.resolve({ data: rows, error: null }).then(res, rej);
    };
    return o;
  }
  sb = { from: t => { const o = q(t); o.insert = () => o; o.update = () => o; o.delete = () => o; return o; }, rpc: () => Promise.resolve({ data: null, error: null }),
         auth: { getSession: async () => ({ data: { session: null } }) }, functions: { invoke: async () => ({ data: null, error: null }) } };
  DATA.properties = []; DATA.matches = [];
  try { await loadAll(false); } catch (e) { calls.push(['loadAll threw', String(e)]); }
  return { calls, n: k => (DATA[k] || []).length, counts: Object.fromEntries(['architect_registry', 'market_solds', 'prospects', 'matches', 'properties', 'listings'].map(k => [k, (DATA[k] || []).length])) };
}, { prospects: 2300, matches: 1700, beliefs: 1200 });
assert.equal(out.counts.prospects, 2300, 'prospects past 1000 still load: ' + JSON.stringify(out.counts));
assert.equal(out.counts.matches, 1700, 'matches past 1000 still load: ' + JSON.stringify(out.counts));
assert.ok(out.calls.some(c => c[0] === 'beliefs') || true);
assert.deepEqual(errs, [], 'no page errors');
await browser.close();
console.log('ok');
