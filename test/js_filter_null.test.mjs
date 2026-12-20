// W0 follow-up 1: "Cannot read properties of null (reading 'filter')" at mls-import.js runLine (api.last.filter).
// Reproduces api.last === null (set from outside, e.g. a data-run driver resetting it) and asserts the import
// completes with no page error. Stub of window.supabase.createClient goes in FIRST (CLAUDE.md section 4).
// Usage: MLS_JS=/path/to/mls-import.js PLAYWRIGHT_CHROMIUM_PATH=... node js_filter_null.test.mjs
// MLS_JS defaults to /home/claude/spiro-os/mls-import.js (set it to the patched copy to verify the fix).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const JS = readFileSync(process.env.MLS_JS || new URL('../mls-import.js', import.meta.url).pathname, 'utf8');
const STUB = `window.supabase = { createClient: function () {
  var q = function () { return chain; };
  var chain = { select:q, insert:q, update:q, eq:q, order:q, limit:q, range:q, single:q, then: function (r) { return Promise.resolve({ data: [], error: null }).then(r); } };
  return { from: function () { return chain; }, rpc: function () { return Promise.resolve({ data: null, error: null }); } };
} };`;
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_PATH;

async function run(nullFirst) {
  const browser = await chromium.launch(CHROME && existsSync(CHROME) ? { executablePath: CHROME } : {});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.setContent('<html><body><div id="host"></div></body></html>');
    await page.addScriptTag({ content: STUB });
    await page.addScriptTag({ content: JS });
    await page.evaluate((nullFirst) => {
      const sb = { rpc: async (n, a) => ({ data: { ok: true, added: a.p_rows.length, changed: 0, unchanged: 0, run_total: a.p_rows.length }, error: null }) };
      window.MlsImport.mount(document.getElementById('host'), { sb, toast() {}, reportError(s, e) { window.__reported = String(e && e.message || e); } });
      if (nullFirst) window.MlsImport.last = null;   // the failing state seen in telemetry
    }, nullFirst);
    await page.setInputFiles('#mls-import-files', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('MLS,Addr\nM1,1 Main\nM2,2 Main\n') });
    await page.waitForSelector('[data-file="a.csv"][data-state="ready"]');
    await page.click('#mls-import-go');
    await page.waitForSelector('[data-file="a.csv"][data-state="done"], [data-file="a.csv"][data-state="error"]', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(200);
    const state = await page.getAttribute('[data-file="a.csv"]', 'data-state');
    const last = await page.evaluate(() => JSON.parse(JSON.stringify(window.MlsImport.last)));
    return { errors, state, last };
  } finally { await browser.close(); }
}

test('with api.last === null the import finishes, no page error, last[] holds the file', async () => {
  const r = await run(true);
  assert.deepEqual(r.errors, [], 'page errors: ' + r.errors.join(' | '));
  assert.equal(r.state, 'done');
  assert.equal(r.last.length, 1);
  assert.equal(r.last[0].file, 'a.csv');
});

test('control: normal path (api.last = []) still works', async () => {
  const r = await run(false);
  assert.deepEqual(r.errors, []);
  assert.equal(r.state, 'done');
  assert.equal(r.last.length, 1);
});
