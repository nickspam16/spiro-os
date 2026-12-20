// LOOP-48 Import MLS file: client tests C1-C9 (Fable-authored spec in the Loop row).
// Pure logic (C1-C3) runs the real mls-import.js in a bare VM; screen behaviour (C4-C8) renders the real
// index.html in headless Chromium with window.supabase.createClient stubbed FIRST (a recording rpc).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, copyFileSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { app } from './_lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const JS_PATH = join(ROOT, 'mls-import.js');
const JS = readFileSync(JS_PATH, 'utf8');
const fx = (n) => readFileSync(join(HERE, 'fixtures', n), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));

function loadLib() {
  const win = {};
  vm.runInNewContext(JS, { window: win, Intl, Map, Array, JSON, Promise, setTimeout, Math, String, Date });
  return win.MlsImport;
}

// ---------- C1 ----------
test('C1 build() matches the hand-derived expectations (edge-function rules)', () => {
  const M = loadLib();
  for (const n of ['mls-basic', 'mls-hash', 'mls-both']) {
    assert.deepEqual(plain(M.build(fx(n + '.csv'))), JSON.parse(fx(n + '.expected.json')), n);
  }
});

// ---------- C2 ----------
test('C2 1,201 listings go out as 5 calls of at most 250, in order, same batch name', async () => {
  const M = loadLib();
  const rows = Array.from({ length: 1201 }, (_, i) => ({ MLS: 'M' + i, a: 'x' }));
  const calls = [];
  const sb = { rpc: async (name, args) => { calls.push({ name, args }); return { data: { ok: true, added: args.p_rows.length, changed: 0, unchanged: 0, run_total: calls.reduce((n, c) => n + c.args.p_rows.length, 0) }, error: null }; } };
  const s = await M.importFile(sb, 'f.csv', '2026-12-12-import', rows);
  assert.equal(calls.length, 5);
  assert.ok(calls.every(c => c.name === 'fn_mls_file_import' && c.args.p_run_tag === '2026-12-12-import' && c.args.p_rows.length <= 250));
  assert.deepEqual(plain(calls.flatMap(c => c.args.p_rows)), rows);
  assert.equal(s.error, null);
  assert.equal(s.added, 1201);
});

// ---------- C3 ----------
test('C3 batch naming: one file keeps the name; several are numbered in natural order', () => {
  const M = loadLib();
  assert.deepEqual(plain(M.tagsFor('2026-12-12-import', ['x.csv'])), [{ file: 'x.csv', tag: '2026-12-12-import' }]);
  const t = M.tagsFor('2026-12-12-import', ['b.csv', 'a.csv', 'a10.csv', 'a2.csv']);
  assert.deepEqual(plain(t), [
    { file: 'a.csv', tag: '2026-12-12-import-01' }, { file: 'a2.csv', tag: '2026-12-12-import-02' },
    { file: 'a10.csv', tag: '2026-12-12-import-03' }, { file: 'b.csv', tag: '2026-12-12-import-04' }]);
});

// ---------- browser ----------
let chromium = null;
try { ({ chromium } = await import('playwright')); } catch { /* next */ }
if (!chromium) { try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* none */ } }
const CHROME = [process.env.PLAYWRIGHT_CHROMIUM_PATH, '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(p => p && existsSync(p));
const launchOpts = CHROME ? { executablePath: CHROME } : {};
const runnable = !!app && !!chromium;
const skip = runnable ? false : 'playwright not installed (see the failing guard test)';

test('the MLS import tests can actually run (playwright resolvable)', () => {
  assert.ok(runnable, 'Playwright is not resolvable, so C4-C8 would SKIP. npm i -D playwright && npx playwright install chromium');
});

// The stub goes in as supabase.js FIRST: index.html does `var sb = supabase.createClient(...)` at top level, and
// anything after a failed line silently stays undefined. rpc is recorded and answered by window.__rpcImpl.
const STUB = `window.supabase = { createClient: function () {
  var q = function () { return chain; };
  var chain = { select:q, insert:q, update:q, delete:q, upsert:q, eq:q, neq:q, in:q, is:q, not:q, gte:q, lte:q, gt:q, lt:q,
    or:q, order:q, limit:q, range:q, single:q, maybeSingle:q, then: function (res) { return Promise.resolve({ data: [], error: null }).then(res); } };
  window.__calls = []; window.__n = 0;
  return { from: function () { return chain; },
    rpc: function (name, args) {
      if (name === 'fn_mls_file_import') { window.__n++; window.__calls.push({ name: name, args: args, n: window.__n }); }
      try { return Promise.resolve(window.__rpcImpl ? window.__rpcImpl(name, args, window.__n) : { data: null, error: null }); }
      catch (e) { return Promise.reject(e); } },
    functions: { invoke: function () { return Promise.resolve({ data: null, error: { message: 'stub' } }); } },
    storage: { from: function () { return { remove: function () { return Promise.resolve({ error: null }); }, upload: function () { return Promise.resolve({ error: null }); }, getPublicUrl: function () { return { data: { publicUrl: '' } }; } }; } },
    auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 't', user: { email: 'o@example.com' } } } }); },
      onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
      signOut: function () { return Promise.resolve({}); }, signInWithOtp: function () { return Promise.resolve({ error: null }); },
      verifyOtp: function () { return Promise.resolve({ error: null }); } } };
} };`;

function stage() {
  const dir = mkdtempSync(join(tmpdir(), 'spiro-mls-'));
  copyFileSync(join(ROOT, 'index.html'), join(dir, 'index.html'));
  copyFileSync(JS_PATH, join(dir, 'mls-import.js'));
  writeFileSync(join(dir, 'supabase.js'), STUB);
  return join(dir, 'index.html');
}
const STAGED = runnable ? stage() : null;

// Server stand-in: tracks rows per batch the way the real function does (added/changed/unchanged/run_total).
const GOOD_IMPL = `(function (name, args) {
  if (name === 'fn_app_switches') return { data: window.__switches, error: null };
  if (name !== 'fn_mls_file_import') return { data: null, error: null };
  window.__tot = window.__tot || {}; var t = window.__tot[args.p_run_tag] = window.__tot[args.p_run_tag] || {};
  var a = 0, u = 0; args.p_rows.forEach(function (r) { var k = r.MLS || r['MLS #'] || r['MLS Number']; if (t[k]) u++; else { t[k] = 1; a++; } });
  return { data: { ok: true, run_tag: args.p_run_tag, received: args.p_rows.length, added: a, changed: 0, unchanged: u, run_total: Object.keys(t).length }, error: null };
})`;

async function withPage(opts, fn) {
  const browser = await chromium.launch(launchOpts);
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  await page.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/auth/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/functions/v1/**', r => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"stub"}' }));
  await page.addInitScript(({ impl, switches, hash }) => {
    window.__switches = switches;
    window.__rpcImpl = eval(impl);
    if (hash) location.hash = hash;
  }, { impl: opts.impl || GOOD_IMPL, switches: opts.switches === undefined ? { mls_file_import: true } : opts.switches, hash: opts.hash || '' });
  await page.goto('file://' + STAGED);
  await page.waitForTimeout(900);
  try { return await fn(page, errors, requests); } finally { await browser.close(); }
}
const openScreen = (page) => page.evaluate(() => { menuShowMlsImport(); });
const csv = (n, extra = '') => 'MLS,Address\n' + Array.from({ length: n }, (_, i) => `${100000 + i},${i} Test St${extra}`).join('\n') + '\n';
const buf = (s) => Buffer.from(s, 'utf8');
const lineText = (page, name) => page.evaluate((n) => { const e = document.querySelector('[data-file="' + n + '"]'); return e ? { state: e.dataset.state, text: e.innerText } : null; }, name);
const waitDone = (page, name, states = ['done', 'error']) => page.waitForFunction(({ n, st }) => { const e = document.querySelector('[data-file="' + n + '"]'); return e && st.includes(e.dataset.state); }, { n: name, st: states }, { timeout: 15000 });

// ---------- C4 ----------
test('C4 each bad file is refused on its own line with 0 calls, and a good file alongside still imports', { skip }, async () => {
  const big = Buffer.alloc(10 * 1024 * 1024 + 1, 97);
  const files = [
    { name: 'notes.txt', mimeType: 'text/plain', buffer: buf('MLS\n1\n'), msg: "This isn't a CSV file." },
    { name: 'zip.csv', mimeType: 'text/csv', buffer: Buffer.concat([buf('PK'), Buffer.from([3, 4, 0, 0])]), msg: "This isn't a CSV file." },
    { name: 'pdf.csv', mimeType: 'text/csv', buffer: buf('%PDF-1.4 stuff'), msg: "This isn't a CSV file." },
    { name: 'nul.csv', mimeType: 'text/csv', buffer: Buffer.concat([buf('MLS,A\n1,'), Buffer.from([0]), buf('\n')]), msg: "This isn't a CSV file." },
    { name: 'huge.csv', mimeType: 'text/csv', buffer: big, msg: 'This file is too large (limit 10 MB).' },
    { name: 'nomls.csv', mimeType: 'text/csv', buffer: buf('Address,Price\n1 A St,5\n'), msg: "This doesn't look like an MLS export: there's no MLS number column." },
    { name: 'header.csv', mimeType: 'text/csv', buffer: buf('MLS,Address\n'), msg: 'No listings in this file.' },
    { name: 'many.csv', mimeType: 'text/csv', buffer: buf(csv(5001)), msg: 'Too many listings in one file (limit 5,000).' },
  ];
  const r = await withPage({}, async (page, errors) => {
    await openScreen(page);
    await page.setInputFiles('#mls-import-files', [...files.map(f => ({ name: f.name, mimeType: f.mimeType, buffer: f.buffer })), { name: 'good.csv', mimeType: 'text/csv', buffer: buf(csv(3)) }]);
    await page.waitForFunction(() => document.querySelectorAll('[data-file]').length === 9, null, { timeout: 15000 });
    const texts = {};
    for (const f of files) texts[f.name] = await lineText(page, f.name);
    const callsBefore = await page.evaluate(() => window.__calls.length);
    await page.click('#mls-import-go');
    await waitDone(page, 'good.csv');
    return { texts, callsBefore, good: await lineText(page, 'good.csv'), calls: await page.evaluate(() => window.__calls), errors };
  });
  for (const f of files) {
    assert.equal(r.texts[f.name].state, 'error', f.name);
    assert.ok(r.texts[f.name].text.includes(f.msg), `${f.name}: got "${r.texts[f.name].text}"`);
  }
  assert.equal(r.callsBefore, 0);
  assert.equal(r.calls.length, 1, 'only the good file may make a call');
  assert.equal(r.calls[0].args.p_rows.length, 3);
  assert.equal(r.calls[0].args.p_run_tag, r.calls[0].args.p_run_tag.match(/^\d{4}-\d{2}-\d{2}-import$/)[0], 'a lone good file keeps the plain batch name');
  assert.equal(r.good.state, 'done');
  assert.deepEqual(r.errors, []);
});

// ---------- C3 (screen half): an invalid name disables Import ----------
test('C3b an invalid batch name disables Import with a plain message', { skip }, async () => {
  const r = await withPage({}, async (page) => {
    await openScreen(page);
    await page.setInputFiles('#mls-import-files', { name: 'a.csv', mimeType: 'text/csv', buffer: buf(csv(2)) });
    await page.waitForSelector('[data-file="a.csv"][data-state="ready"]');
    const okEnabled = await page.evaluate(() => !document.getElementById('mls-import-go').disabled);
    await page.fill('#mls-import-name', 'Bad Name');
    return { okEnabled, disabled: await page.evaluate(() => document.getElementById('mls-import-go').disabled), msg: await page.evaluate(() => document.getElementById('mls-import-nameerr').innerText) };
  });
  assert.ok(r.okEnabled); assert.ok(r.disabled); assert.match(r.msg, /lowercase letters, numbers and dashes/);
});

// ---------- C5 ----------
test('C5 a server answer of added 0 reads "nothing new" and last[] matches it', { skip }, async () => {
  const impl = `(function (n, a) { if (n === 'fn_app_switches') return { data: { mls_file_import: true }, error: null };
    return { data: { ok: true, added: 0, changed: 0, unchanged: a.p_rows.length, run_total: 7 }, error: null }; })`;
  const r = await withPage({ impl }, async (page) => {
    await openScreen(page);
    await page.setInputFiles('#mls-import-files', { name: 'a.csv', mimeType: 'text/csv', buffer: buf(csv(7)) });
    await page.waitForSelector('[data-file="a.csv"][data-state="ready"]');
    await page.click('#mls-import-go'); await waitDone(page, 'a.csv');
    return { line: await lineText(page, 'a.csv'), last: await page.evaluate(() => JSON.parse(JSON.stringify(window.MlsImport.last))) };
  });
  assert.equal(r.line.state, 'done');
  assert.ok(r.line.text.includes('Done: nothing new, all 7 were already there'), r.line.text);
  assert.equal(r.last.length, 1);
  assert.deepEqual(r.last[0], { file: 'a.csv', run_tag: r.last[0].run_tag, listings: 7, added: 0, changed: 0, unchanged: 7, run_total: 7, error: null });
});

// ---------- C6 ----------
test('C6 a failing call stops partway; Try again resends the file and finishes; server messages are not retried', { skip }, async () => {
  const impl = `(function (name, args, n) {
    if (name === 'fn_app_switches') return { data: { mls_file_import: true }, error: null };
    if (window.__fail && window.__fail.indexOf(n) >= 0) return { data: null, error: { message: 'Failed to fetch' } };
    if (window.__server) return { data: null, error: { message: window.__server } };
    window.__tot = window.__tot || {}; var t = window.__tot[args.p_run_tag] = window.__tot[args.p_run_tag] || {}; var a = 0, u = 0;
    args.p_rows.forEach(function (r) { if (t[r.MLS]) u++; else { t[r.MLS] = 1; a++; } });
    return { data: { ok: true, added: a, changed: 0, unchanged: u, run_total: Object.keys(t).length }, error: null }; })`;
  const r = await withPage({ impl }, async (page) => {
    await openScreen(page);
    await page.waitForFunction(() => !!window.MlsImport);
    await page.evaluate(() => { window.MlsImport.LIMITS.backoffMs = [1, 1]; window.__fail = [2, 3, 4]; });
    await page.setInputFiles('#mls-import-files', { name: 'a.csv', mimeType: 'text/csv', buffer: buf(csv(300)) });
    await page.waitForSelector('[data-file="a.csv"][data-state="ready"]');
    await page.click('#mls-import-go'); await waitDone(page, 'a.csv', ['error']);
    const stopped = await lineText(page, 'a.csv'); const callsStopped = await page.evaluate(() => window.__calls.length);
    await page.click('[data-retry]'); await waitDone(page, 'a.csv', ['done']);
    const finished = await lineText(page, 'a.csv'); const last = await page.evaluate(() => JSON.parse(JSON.stringify(window.MlsImport.last)));
    // server message: shown plainly, one call, no retry
    await page.evaluate(() => { window.__server = 'owner only'; window.__calls.length = 0; window.__n = 0; });
    await page.setInputFiles('#mls-import-files', { name: 'b.csv', mimeType: 'text/csv', buffer: buf(csv(5)) });
    await page.waitForSelector('[data-file="b.csv"][data-state="ready"]');
    await page.click('#mls-import-go'); await waitDone(page, 'b.csv', ['error']);
    return { stopped, callsStopped, finished, last, server: await lineText(page, 'b.csv'), serverCalls: await page.evaluate(() => window.__calls.length) };
  });
  assert.equal(r.stopped.state, 'error');
  assert.ok(r.stopped.text.includes('Stopped partway. Try again: nothing will be duplicated.'), r.stopped.text);
  assert.equal(r.callsStopped, 4, '1 good call + the failed call and its 2 retries');
  assert.equal(r.finished.state, 'done');
  assert.ok(r.finished.text.includes('Done: 300 added'), r.finished.text);
  assert.equal(r.last[0].run_total, 300); assert.equal(r.last[0].error, null);
  assert.equal(r.server.state, 'error'); assert.ok(r.server.text.includes('owner only'));
  assert.equal(r.serverCalls, 1, 'a server message must not be retried');
});

// ---------- C7 ----------
test('C7 the link and screen exist only while the switch is on', { skip }, async () => {
  const hiddenCase = async (opts) => withPage(opts, async (page, errors, requests) => {
    const linkShown = await page.evaluate(() => getComputedStyle(document.getElementById('more-menu-mlsimport')).display !== 'none');
    await page.evaluate(() => { menuShowMlsImport(); location.hash = '#import-mls'; });
    await page.waitForTimeout(300);
    return { linkShown, panel: await page.evaluate(() => document.getElementById('panel-slot').children.length), loaded: requests.some(u => u.includes('mls-import.js')) || await page.evaluate(() => !!window.MlsImport) };
  });
  const erroring = `(function (n) { if (n === 'fn_app_switches') throw new Error('boom'); return { data: null, error: null }; })`;
  const errReturn = `(function (n) { if (n === 'fn_app_switches') return { data: null, error: { message: 'owner only' } }; return { data: null, error: null }; })`;
  for (const [label, opts] of [['false', { switches: { mls_file_import: false } }], ['missing', { switches: {} }], ['throws', { impl: erroring }], ['error', { impl: errReturn }]]) {
    const r = await hiddenCase(opts);
    assert.deepEqual(r, { linkShown: false, panel: 0, loaded: false }, label);
  }
  const on = await withPage({ hash: '#import-mls' }, async (page, errors, requests) => {
    await page.waitForSelector('#mls-import-files', { state: 'visible', timeout: 5000 });
    return { link: await page.evaluate(() => getComputedStyle(document.getElementById('more-menu-mlsimport')).display !== 'none'),
      box: await page.locator('#mls-import-files').boundingBox(), requested: requests.some(u => u.includes('mls-import.js')), errors };
  });
  assert.ok(on.link); assert.ok(on.box && on.box.width > 0 && on.box.height > 0); assert.ok(on.requested); assert.deepEqual(on.errors, []);
});

// ---------- C8 ----------
test('C8 picking files alone shows previews; no page errors, no sideways scroll at 390 px, no plumbing words', { skip }, async () => {
  const r = await withPage({}, async (page, errors) => {
    await openScreen(page);
    await page.setInputFiles('#mls-import-files', { name: 'basic.csv', mimeType: 'text/csv', buffer: Buffer.from(fx('mls-basic.csv'), 'utf8') });
    await page.waitForSelector('[data-file="basic.csv"][data-state="ready"]');
    return { line: await lineText(page, 'basic.csv'), over: await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      text: await page.evaluate(() => document.getElementById('mls-import-card').innerText), errors };
  });
  assert.ok(r.line.text.includes('4 listings · 2 incomplete lines skipped · 1 repeat merged'), r.line.text);
  assert.ok(r.over <= 0, 'horizontal overflow ' + r.over);
  for (const w of ['sync', 'database', 'run tag', 'chunk', 'upsert', 'ingest', 'rpc', 'jsonb']) assert.ok(!r.text.toLowerCase().includes(w), 'plumbing word on screen: ' + w);
  assert.deepEqual(r.errors, []);
});

// ---------- C9 ----------
test('C9 no ingest key or token machinery in the browser files', () => {
  for (const [name, src] of [['mls-import.js', JS], ['index.html', app]]) {
    for (const bad of ['x-ingest-key', 'ingest_tokens', 'mls-csv-ingest']) assert.ok(!src.includes(bad), `${name} contains ${bad}`);
  }
});
