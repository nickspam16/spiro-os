// Headless test: Lost offers lane, hidden by default, toggled and remembered (v5.258.0).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.addInitScript(() => {
  const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain });
  window.supabase = { createClient: () => chain };
});
const boot = async () => {
  await page.goto(pathToFileURL(APP).href);
  await page.waitForFunction(() => typeof propNav === 'function' && typeof setLostLane === 'function' && typeof DATA === 'object');
};
const seed = () => page.evaluate(() => {
  DATA.transactions = [
    { id: 't1', address: '1 Live St', status: 'In Escrow' }, { id: 't2', address: '2 Live St', status: 'In Escrow' },
    { id: 't3', address: '3 Lost Ln', status: 'Lost', client_name: 'Pat Client', contract_price: 2500000, escrow_open_date: '2026-10-05', extra: { outcome: 'lost_offer', reconstructed: true } },
    { id: 't4', address: '4 Lost Ln', status: 'Lost' }, { id: 't5', address: '5 Sold Ct', status: 'Sold' },
    { id: 't7', address: '7 Lost Ln', status: '', extra: { outcome: 'lost_offer' } }];
  DATA.listings = [{ id: 'l1', address: '9 Oak', status: 'Active' }];
  OM.rows = []; browseTab = 'listings'; propSeg = 'escrow';
  renderTabs(); renderBrowse();
});
const state = () => page.evaluate(() => {
  const nav = propNav();
  const g = (lab) => (nav.match(new RegExp('>' + lab + ' (\\d+)<')) || [])[1];
  renderStats();
  const tile = document.getElementById('stats').innerText;
  return { esc: g('Escrows'), lost: g('Lost offers'), listings: g('Listings'), past: g('Past sales'), link: (nav.match(/(Show|Hide) lost offers/) || [])[0], tile,
    pref: localStorage.getItem('spiro_show_lost'), side: document.documentElement.scrollWidth <= window.innerWidth };
});
const listText = () => page.evaluate(() => document.getElementById('browse').innerText);

await boot(); await seed();
let s = await state();
assert.equal(s.lost, undefined, 'no Lost offers chip by default'); assert.equal(s.link, 'Show lost offers');
assert.equal(s.esc, '2'); assert.equal(s.past, '1'); assert.equal(s.listings, '1'); assert.equal(s.pref, null);
assert.ok(!/Lost Ln/.test(await listText()), 'lost rows not in Escrows list');

await page.evaluate(() => setLostLane(true));
s = await state();
assert.equal(s.lost, '3', 'chip shows count'); assert.equal(s.link, 'Hide lost offers'); assert.equal(s.pref, '1');
assert.equal(s.esc, '2', 'Escrows unchanged when lane shown'); assert.equal(s.past, '1'); assert.equal(s.listings, '1');
await page.evaluate(() => setPropSeg('lost'));
const t = await listText();
for (const a of ['3 Lost Ln', '4 Lost Ln', '7 Lost Ln']) assert.ok(t.includes(a), a);
assert.ok(t.includes('Pat Client') && /2,500,000/.test(t) && /Oct/.test(t), 'client, price, date: ' + t);
assert.ok(!/Live St|Sold Ct/.test(t), 'only lost rows');
assert.ok(s.side, 'no sideways scroll at 390px');

await boot(); await seed();
s = await state();
assert.equal(s.lost, '3', 'preference persists across reload'); assert.equal(s.esc, '2');

await page.evaluate(() => { propSeg = 'lost'; setLostLane(false); });
s = await state();
assert.equal(s.lost, undefined, 'toggle off hides chip'); assert.equal(s.link, 'Show lost offers'); assert.equal(s.pref, null);
assert.equal(s.esc, '2'); assert.ok(!/Lost Ln/.test(await listText()), 'viewing lane then hiding falls back to Escrows');
assert.deepEqual(errs, []);
await browser.close();
