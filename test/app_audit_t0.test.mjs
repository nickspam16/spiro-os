// Headless test: 12/14 app-audit tier-0 display fixes (v5.257.0).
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
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof fetchOffMarket === 'function' && typeof propNav === 'function' && typeof DATA === 'object');

// ---- 1+2. Off-market paging, TAN / pocket / lease counts, labels ----
const om = await page.evaluate(async () => {
  const rows = [];
  for (let i = 0; i < 6200; i++) rows.push({ id: 'id' + String(i).padStart(5, '0'), source: i % 4 === 0 ? 'tan' : i % 4 === 1 ? 'rebingy' : 'mls_lease', address: i + ' Test St', status: 'off_mls', deal_type: i % 4 === 2 || i % 4 === 3 ? 'lease' : 'sale', price_period: i % 4 >= 2 ? 'month' : null, list_price: 5000 });
  const pages = [];
  sb = { from: (t) => { const o = {}; ['select', 'order'].forEach(m => o[m] = () => o); o.range = (a, b) => { if (t === 'v_om_card_link') return Promise.resolve({ data: [], error: null }); pages.push([a, b]); return Promise.resolve({ data: rows.slice(a, Math.min(b, a + 999) + 1).slice(0, 1000), error: null }); }; return o; } };
  OM.rows = []; OM.at = 0;
  document.getElementById('offmkt-card').style.display = '';
  await fetchOffMarket(true);
  const n = OM.rows.length;
  OM.seg = 'all'; const all = omRows().length;
  omRender();
  const html = document.getElementById('om-body').innerHTML;
  const chip = (k) => (html.match(new RegExp("omSet\\('seg','" + k + "'\\)\">[^<]*", 'i')) || [''])[0].replace(/.*">/, '');
  const chips = { all: chip('all'), pocket: chip('pocket'), tan: chip('tan'), lease: chip('lease') };
  OM.seg = 'lease'; const leases = omRows().length;
  const lbl = omSrcLabel(rows[2]);
  const card = omRowHtml(rows[2], {});
  OM.seg = 'all';
  return { n, pages: pages.length, all, chips, leases, lbl, rawWord: /mls_lease/.test(card + html) };
});
assert.equal(om.n, 6200, 'all 6,200 rows load across pages'); assert.equal(om.pages, 7, '7 pages (6 full + 1 short)');
assert.equal(om.all, 6200);
assert.deepEqual(om.chips, { all: 'All 6200', pocket: 'Pockets 1550', tan: 'TAN 1550', lease: 'Leases 3100' });
assert.equal(om.leases, 3100); assert.equal(om.lbl, 'MLS lease'); assert.equal(om.rawWord, false, 'no raw mls_lease on screen');

// ---- 3+4. Escrows exclude lost offers; Listings count = rows shown ----
const L = await page.evaluate(() => {
  DATA.transactions = [
    { id: 't1', status: 'In Escrow' }, { id: 't2', status: 'In Escrow' },
    { id: 't3', status: 'Lost', extra: { outcome: 'lost_offer', reconstructed: true } },
    { id: 't4', status: 'Lost' }, { id: 't5', status: 'Sold' }, { id: 't6', status: 'Closed' },
    { id: 't7', status: '', extra: { outcome: 'lost_offer' } }];
  const st = ['Active', 'Active', 'Pending', 'Coming Soon', 'Off Market', 'Off Market', 'Sold', 'Expired', 'Withdrawn', 'Prep'];
  DATA.listings = st.map((s, i) => ({ id: 'l' + i, address: i + ' Oak', status: s }));
  OM.rows = [];
  const nav = propNav();
  const g = (lab) => (nav.match(new RegExp('>' + lab + ' (\\d+)<')) || [])[1];
  propSeg = 'active'; browseTab = 'listings';
  const tile = (() => { renderStats(); return document.getElementById('stats').innerText.replace(/\s+/g, ' ').replace(/(\d)([A-Za-z])/g, '$1 $2'); })();
  return { esc: g('Escrows'), listings: g('Listings'), prep: g('Prep'), past: g('Past sales'), tile, shown: DATA.listings.filter(isShownListing).length };
});
assert.equal(L.esc, '2', 'lost offers are not escrows'); assert.equal(L.listings, '6'); assert.equal(L.shown, 6); assert.equal(L.prep, '1');
assert.equal(L.past, '2');
assert.match(L.tile, /6\s*Listings/, 'stat tile counts what the list shows: ' + L.tile);

// ---- 5. Seller leads: watch folds into To review, totals add up ----
const P = await page.evaluate(() => {
  const mk = (t, i) => ({ id: 'p' + i + t, address: i + ' Elm', status: 'lead_draft', extra: t ? { triage: t } : {} });
  const all = [...Array(5).keys()].map(i => mk(null, i)).concat([mk('pursue', 10), mk('pursue', 11), mk('pass', 12), mk('watch', 13)]);
  const c = { new: 0, pursue: 0, pass: 0 }; all.forEach(x => c[triageOf(x)]++);
  prospectSeg = 'new';
  const ctl = prospectControls(all).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  return { c, total: all.length, ctl };
});
assert.deepEqual(P.c, { new: 6, pursue: 2, pass: 1 }); assert.equal(P.c.new + P.c.pursue + P.c.pass, P.total);

// ---- 6. Today: no Automation health block / job names / http codes ----
const T = await page.evaluate(() => {
  DATA.feedHealth = [{ feed: 'cron-load-guard', problem: 'errored', detail: 'last run x, status error, http 500' }, { feed: 'bldg-watch-daily', problem: 'stale', detail: 'http 500' }];
  DATA.followups = []; DATA.dupContacts = []; DATA.addrCandidates = [];
  document.getElementById('queue') ? 0 : 0;
  renderQueue();
  const el = document.getElementById('queue-list') || document.getElementById('queue') || document.body;
  renderSystemLine();
  return { today: document.getElementById('queue').textContent, queue: document.getElementById('queue').textContent, sys: (document.getElementById('syshealth') || {}).innerText || '' };
});
assert.ok(!/Automation health/.test(T.today), 'no Automation health block');
assert.ok(!/cron-load-guard|bldg-watch-daily|http 500/.test(T.queue), 'no raw job names outside the plain-English alarm line');

// ---- version + phone width ----
const ver = await page.evaluate(() => APP_VERSION); assert.match(ver, /^v\d+\.\d+\.\d+$/);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
assert.ok(overflow <= 0, 'no sideways scroll at 390px, overflow=' + overflow);
assert.deepEqual(errs, [], 'page errors: ' + errs.join('; '));
await browser.close();
console.log('app_audit_t0: all cases pass');
