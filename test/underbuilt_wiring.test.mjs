// Headless test: the listing "Room to build" panel is a thin renderer of the database answer behind switch underbuilt_wiring (packet underbuilt_wiring, v5.260.0).
// Usage: APP=/path/to/index.html node test/underbuilt_wiring.test.mjs   (PLAYWRIGHT_CHROMIUM_PATH optional)
// Every rpc answer is mocked from test/fixtures/underbuilt_wiring/reads.json (shapes copied from fn_listing_build_read; no real owner or address data).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const R = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/underbuilt_wiring/reads.json', import.meta.url)), 'utf8'));
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.addInitScript((R) => {
  const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain });
  window.__rpc = []; window.__upd = []; window.__over = {}; window.__R = R;
  const client = new Proxy(chain, { get: (t, k) => {
    if (k === 'rpc') return (name, args) => { window.__rpc.push({ name, args: args || {} });
      const o = window.__over[name]; if (o === 'throw') return Promise.reject(new Error('boom'));
      return Promise.resolve(o !== undefined ? (typeof o === 'function' ? o(args) : o) : { data: null, error: null }); };
    if (k === 'from') return (tbl) => ({ update: (row) => ({ eq: (c, v) => { window.__upd.push({ tbl, row, id: v }); return Promise.resolve({ error: null }); } }) });
    return k === 'then' ? undefined : chain;
  } });
  window.supabase = { createClient: () => client }; window.__client = client;
}, R);
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof buildablePanel === 'function' && typeof DATA === 'object');
await page.evaluate(() => { sb = window.__client; document.getElementById('screen-app').style.display = 'block'; });

const L = (id, extra, status) => ({ id, address: id + ' Test St', status: status || 'Active', extra: extra || {}, archived: false });
const reset = async (listings, sw) => page.evaluate(([ls, sw]) => { window.__rpc = []; window.__upd = []; window.__over = {}; window.__pwned = undefined; BLD_READ = {}; DATA.listings = ls; _recOfCache = {}; window.SWITCHES = sw; }, [listings, sw]);
const mount = (id) => page.evaluate((id) => { let d = document.getElementById('t-mount'); if (!d) { d = document.createElement('div'); d.id = 't-mount'; document.body.appendChild(d); } d.innerHTML = buildablePanel('listings', id); return d.textContent; }, id);
const reads = () => page.evaluate(() => window.__rpc.filter(c => c.name === 'fn_listing_build_read'));
const settle = () => page.waitForTimeout(150);
const text = () => page.evaluate(() => document.getElementById('t-mount').textContent);
const BLOB = { buildable: { lot_sqft: 45256, existing_sqft: 32000, untapped_sqft: 58512, max_sqft: 90512, underbuilt: true, zone: 'R1', ratio_source: 'estimate' } };

// UB-APP 1. Switch off: today's panel exactly, no database read, farm scan button present
await reset([L('a1', BLOB)], {});
{
  const t = await mount('a1');
  assert.ok(t.includes('Buildable'), '1: old label'); assert.ok(/Recalculate/.test(t) && /Print report/.test(t), '1: old buttons');
  assert.ok(t.includes('58,512') || /58,512/.test(t) || t.includes('Underbuilt'), '1: old stored estimate is shown');
  await settle(); assert.equal((await reads()).length, 0, '1: no fn_listing_build_read with the switch off');
  assert.ok(/Scan farm for underbuilt/.test(await page.evaluate(() => prospectControls([]))), '1: farm scan button present when off');
  await reset([L('a2')], {}); const t2 = await mount('a2'); assert.ok(/Estimate buildable potential/.test(t2), '1: no estimate yet shows the old Estimate button');
}

// UB-APP 2. Switch on: one read by listing id, headline + lines laid out, no calculation or buttons, stored blob ignored
await reset([L('b1', BLOB)], { underbuilt_wiring: true });
await page.evaluate((R) => { window.__over.fn_listing_build_read = { data: R.builtout, error: null }; }, R);
{
  const t0 = await mount('b1'); assert.ok(t0.includes('Room to build') && t0.includes('Loading'), '2: label and loading first');
  await settle();
  const rs = await reads(); assert.equal(rs.length, 1, '2: exactly one read'); assert.deepEqual(rs[0].args, { p_listing_id: 'b1' }, '2: by listing id only');
  const t = await text();
  assert.ok(t.includes('Built out: little or no room to add (zoning not confirmed)'), '2: server headline');
  assert.equal((t.match(/Built out: little or no room to add/g) || []).length, 1, '2: headline not repeated in the lines');
  assert.ok(t.includes('Lot 15,782 sq ft, zone RE40-1-H-HCR') && t.includes('Estimate: verify with the City or an architect.'), '2: server lines');
  assert.ok(!/Estimate buildable|Recalculate|Print report|58,512|Underbuilt/.test(t), '2: no old buttons, no numbers from the stored estimate');
  assert.ok(!/\bFAR\b|ratio|%/.test(t), '2: no jargon');
  const again = await mount('b1'); assert.ok(again.includes('Built out'), '2: a second render uses the cached answer');
  assert.equal((await reads()).length, 1, '2: no second read on re-render');
  assert.ok(!/Scan farm for underbuilt/.test(await page.evaluate(() => prospectControls([]))), '2: farm scan button hidden when on');
}

// UB-APP 3. Underbuilt: highlighted, and the prep checklist gets one task once (Prep listing); a removed task stays removed
await reset([L('c1', {}, 'Prep'), L('c2', {}, 'Active')], { underbuilt_wiring: true });
await page.evaluate((R) => { window.__over.fn_listing_build_read = { data: R.flat, error: null }; }, R);
{
  await mount('c1'); await settle();
  assert.ok((await text()).includes('About 1,900 sq ft more could be added'), '3: flat headline');
  assert.equal(await page.evaluate(() => !!document.querySelector('#t-mount .qi.deadline')), true, '3: underbuilt row highlighted');
  const u = await page.evaluate(() => window.__upd.filter(x => x.tbl === 'listings'));
  assert.equal(u.length, 1, '3: one listing update'); assert.equal(u[0].id, 'c1');
  const tasks = u[0].row.extra.prep_tasks; const room = tasks.filter(t => /^Room to build: confirm with the City or an architect before it goes in the marketing$/.test(t.label));
  assert.equal(room.length, 1, '3: exactly one room-to-build task'); assert.equal(room[0].cat, 'marketing'); assert.equal(tasks.length, 14, '3: template (13) + 1');
  assert.equal(u[0].row.extra.room_task, true, '3: flag recorded so a removed task stays removed');
  // not a Prep listing with no history: no task, no write
  await mount('c2'); await settle();
  assert.equal((await page.evaluate(() => window.__upd.filter(x => x.id === 'c2'))).length, 0, '3: non-Prep listing is not written');
  // flag already set: no second add
  await reset([L('c3', { room_task: true, prep_tasks: [{ id: 'p0', cat: 'logistics', label: 'x', due: null, done: false }] }, 'Prep')], { underbuilt_wiring: true });
  await page.evaluate((R) => { window.__over.fn_listing_build_read = { data: R.flat, error: null }; }, R);
  await mount('c3'); await settle();
  assert.equal((await page.evaluate(() => window.__upd.length)), 0, '3: flagged listing is never re-added');
}

// UB-APP 4. Unit, no parcel, no house: the server's words, never a claim
for (const [k, want] of [['unit', 'Belongs to the building, not this unit'], ['noparcel', 'No county parcel tied to this house yet'], ['nohouse', 'No house record on this listing yet']]) {
  await reset([L('d_' + k)], { underbuilt_wiring: true });
  await page.evaluate(([R, k]) => { window.__over.fn_listing_build_read = { data: R[k], error: null }; }, [R, k]);
  await mount('d_' + k); await settle();
  const t = await text(); assert.ok(t.includes(want), '4: ' + k + ' headline');
  assert.equal(await page.evaluate(() => !!document.querySelector('#t-mount .qi.deadline')), false, '4: ' + k + ' not highlighted');
  assert.ok(!/sq ft more|underbuilt/i.test(t), '4: ' + k + ' makes no addition claim');
}

// UB-APP 5. Failure is loud and retryable (never a blank, never the old numbers); a throw is the same
await reset([L('e1', BLOB)], { underbuilt_wiring: true });
await page.evaluate(() => { window.__over.fn_listing_build_read = { data: null, error: { message: 'owner only' } }; });
{
  await mount('e1'); await settle();
  assert.ok((await text()).includes("Couldn't load room to build."), '5: error text');
  assert.ok(!/58,512/.test(await text()), '5: no fallback to the stored estimate');
  await page.evaluate((R) => { window.__over.fn_listing_build_read = { data: R.flat, error: null }; document.querySelector('#t-mount button').click(); }, R);
  await settle(); assert.ok((await text()).includes('About 1,900 sq ft'), '5: Retry loads the answer'); assert.equal((await reads()).length, 2, '5: Retry made a second read');
  await reset([L('e2')], { underbuilt_wiring: true }); await page.evaluate(() => { window.__over.fn_listing_build_read = 'throw'; });
  await mount('e2'); await settle(); assert.ok((await text()).includes("Couldn't load room to build."), '5: a thrown error shows the same message');
  const hit = await page.evaluate(() => document.querySelector('#t-mount button').getBoundingClientRect().height); assert.ok(hit >= 44, '5: Retry tap target is 44px');
}

// UB-APP 6. Server text is data, never markup
await reset([L('f1')], { underbuilt_wiring: true });
await page.evaluate((R) => { window.__over.fn_listing_build_read = { data: R.xss, error: null }; }, R);
{
  await mount('f1'); await settle();
  assert.equal(await page.evaluate(() => window.__pwned), undefined, '6: nothing executed');
  assert.ok((await text()).includes('<img src=x onerror=window.__pwned=1>'), '6: shown as text');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#t-mount img, #t-mount script').length), 0, '6: no injected elements');
}
assert.deepEqual(errs.filter(e => !/Failed to fetch|net::/.test(e)), [], 'no page errors');
await browser.close();
console.log('underbuilt_wiring: UB-APP 1-6 pass');
