// Headless test: both showing-outcome taps go through the one database door (packet showing_outcomes).
// Usage: APP=/path/to/index.html node test/showing_outcomes.test.mjs   (NODE_PATH=/usr/local/lib/node_modules_global; PLAYWRIGHT_CHROMIUM_PATH optional)
// Every rpc answer is mocked; any direct write to showings or signals from the page fails the test.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.addInitScript(() => {
  const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain });
  window.__rpc = []; window.__writes = []; window.__over = {};
  const mk = () => { const pr = Promise.resolve({ data: [], error: null }); return new Proxy(function () {}, { get: (t, k) => k === 'then' ? pr.then.bind(pr) : k === 'catch' ? pr.catch.bind(pr) : () => mk() }); };
  const wr = (tbl, op) => () => { window.__writes.push({ tbl, op }); return mk(); };
  const client = new Proxy(chain, { get: (t, k) => {
    if (k === 'rpc') return (name, args) => { window.__rpc.push({ name, args: args || {} });
      const o = window.__over[name]; if (o === 'throw') return Promise.reject(new Error('boom'));
      return Promise.resolve(o !== undefined ? (typeof o === 'function' ? o(args) : o) : { data: { ok: true }, error: null }); };
    if (k === 'from') return (tbl) => ({ update: wr(tbl, 'update'), insert: wr(tbl, 'insert'), upsert: wr(tbl, 'upsert'), delete: wr(tbl, 'delete'), select: () => chain });
    return k === 'then' ? undefined : chain;
  } });
  window.supabase = { createClient: () => client }; window.__client = client;
});
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof mtdShowing === 'function' && typeof dfShowing === 'function' && typeof showingDoor === 'function' && typeof DATA === 'object');
await page.evaluate(() => { sb = window.__client; document.getElementById('screen-app').style.display = 'block'; });

const iso = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const reset = () => page.evaluate((t) => {
  window.__rpc = []; window.__writes = []; window.__over = {};
  DATA.showings = [{ id: 'sh-1', buyer_id: 'b-1', property_id: 'p-1', side: 'buy', outcome: null, status: 'confirmed', showing_ts: t, property_ref: '12 Test St, Los Angeles', client_name: 'Test Buyer' }];
  MT_DECK.shDone = {}; MT_DECK.shBusy = {}; MT_DECK.shMsg = {};
  DF.items = []; DF.busy = {}; DF.msg = {}; DF.day = mtdToday(); DF.loaded = true; DF.closed = false;
}, iso(5));
const doors = () => page.evaluate(() => window.__rpc.filter(c => c.name === 'fn_showing_outcome'));
const acts = () => page.evaluate(() => window.__rpc.filter(c => c.name === 'fn_daily_five_act'));
const writes = () => page.evaluate(() => window.__writes.filter(w => w.tbl === 'showings' || w.tbl === 'signals'));
const settle = () => page.waitForTimeout(200);

// 1. deck tap: one door call, no direct writes, card gone
await reset();
assert.equal(await page.evaluate(() => mtdShowings().length), 1, '1: the card is there before the tap');
await page.evaluate(() => mtdShowing(0, 'loved')); await settle();
{
  const d = await doors();
  assert.equal(d.length, 1, '1: exactly one door call');
  assert.deepEqual(d[0].args, { p_showing: 'sh-1', p_outcome: 'loved', p_source: 'deck' }, '1: ids and answer only');
  assert.deepEqual(await writes(), [], '1: the page wrote nothing itself (no showings or signals write)');
  assert.equal(await page.evaluate(() => mtdShowings().length), 0, '1: the card is gone');
  assert.equal(await page.evaluate(() => DATA.showings[0].outcome), 'loved', '1: local row shows the answer');
}

// 2. door fails (rpc error, then ok:false): nothing half-written, card stays, retry works and writes once
for (const [label, over] of [['error', { data: null, error: { message: 'db down' } }], ['refused', { data: { ok: false, why: 'not linked' }, error: null }], ['thrown', 'throw']]) {
  await reset();
  await page.evaluate((o) => { window.__over.fn_showing_outcome = o; }, over);
  await page.evaluate(() => mtdShowing(0, 'pass').catch(() => {})); await settle();
  assert.equal((await doors()).length, 1, '2 ' + label + ': one attempt');
  assert.deepEqual(await writes(), [], '2 ' + label + ': no direct writes');
  assert.equal(await page.evaluate(() => mtdShowings().length), 1, '2 ' + label + ': card still there');
  assert.equal(await page.evaluate(() => DATA.showings[0].outcome), null, '2 ' + label + ': local row unchanged');
  if (label !== 'thrown') assert.ok(/save/i.test(await page.evaluate(() => MT_DECK.shMsg['sh-1'] || '')), '2 ' + label + ': retry message shown');
}
await page.evaluate(() => { window.__over = {}; MT_DECK.shBusy = {}; });
await page.evaluate(() => mtdShowing(0, 'pass')); await settle();
assert.equal(await page.evaluate(() => mtdShowings().length), 0, '2: retry succeeds and the card goes');

// 3. a double tap while busy sends one call
await reset();
await page.evaluate(() => { window.__over.fn_showing_outcome = () => new Promise(r => setTimeout(() => r({ data: { ok: true }, error: null }), 120)); });
await page.evaluate(() => { mtdShowing(0, 'fine'); mtdShowing(0, 'fine'); }); await page.waitForTimeout(400);
assert.equal((await doors()).length, 1, '3: double tap = one door call');

// 4. daily five, recent card: door then log with the same answer
const item = (extra) => ({ item_key: 'showing:sh-1', kind: 'showing', title: '12 Test St', rank: 1, action: null, payload: Object.assign({ showing_id: 'sh-1', buyer_id: 'b-1', property_ref: '12 Test St' }, extra || {}),
  actions: [{ id: 'loved', label: 'Loved' }, { id: 'fine', label: 'Fine' }, { id: 'pass', label: 'Pass' }, { id: 'no_show', label: 'Did not happen' }] });
await reset();
await page.evaluate((it) => { DF.items = [it]; dfRender && dfRender(); }, item());
await page.evaluate(() => dfAct(0, 0)); await settle();
{
  const d = await doors(), a = await acts();
  assert.equal(d.length, 1); assert.deepEqual(d[0].args, { p_showing: 'sh-1', p_outcome: 'loved', p_source: 'daily-five' });
  assert.equal(a.length, 1); assert.equal(a[0].args.p_action, 'loved'); assert.equal(a[0].args.p_item_key, 'showing:sh-1');
  assert.deepEqual(await writes(), [], '4: no direct writes');
  assert.equal(await page.evaluate(() => DF.items[0].action), 'loved');
}

// 5. daily five, old card with "Don't remember": door gets unknown, the log gets done + the reason, no lean written by the page
await reset();
await page.evaluate((it) => { DF.items = [it]; }, item({ backlog: true }));
await page.evaluate(() => { DF.items[0].actions.push({ id: 'unknown', label: 'Don’t remember' }); });
{
  const html = await page.evaluate(() => dfItemHtml(DF.items[0], 0));
  assert.ok(/Don(&#39;|&rsquo;|’|')t remember/.test(html) || html.includes('remember'), '5: the fifth button is drawn from the server list');
}
await page.evaluate(() => dfAct(0, 4)); await settle();
{
  const d = await doors(), a = await acts();
  assert.deepEqual(d[0].args, { p_showing: 'sh-1', p_outcome: 'unknown', p_source: 'daily-five-old' });
  assert.equal(a[0].args.p_action, 'done'); assert.equal(a[0].args.p_value, 'dont_remember');
  assert.deepEqual(await writes(), [], '5: no direct writes');
  assert.equal(await page.evaluate(() => DF.items[0].action), 'done');
}

// 6. daily five failure leaves the item open and unlogged
await reset();
await page.evaluate((it) => { DF.items = [it]; window.__over.fn_showing_outcome = { data: null, error: { message: 'nope' } }; }, item());
await page.evaluate(() => dfAct(0, 2)); await settle();
assert.equal((await acts()).length, 0, '6: nothing logged when the door fails');
assert.equal(await page.evaluate(() => DF.items[0].action), null, '6: item still open');
assert.deepEqual(await writes(), [], '6: no direct writes');

// 7. the file itself no longer writes showing outcomes or the showing.outcome signal
const src = readFileSync(APP, 'utf8');
assert.ok(!/from\('showings'\)\.update\(\{ outcome:/.test(src), '7: no direct outcome update left');
assert.ok(!/signal: 'showing\.outcome'/.test(src), '7: no direct showing.outcome insert left');
const realErrs = errs.filter(e => !/getSession/.test(e)); /* the mock client has no auth session; unrelated boot noise */
assert.deepEqual(realErrs, [], 'no page errors: ' + realErrs.join(' | '));
await browser.close();
console.log('showing_outcomes app test: all assertions passed');
