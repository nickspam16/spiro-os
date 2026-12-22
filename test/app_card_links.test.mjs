// T1 (12/20, row 178): every listing card opens the listing or says why it cannot.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.addInitScript(() => { const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain }); window.supabase = { createClient: () => chain }; });
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof omRowHtml === 'function' && typeof cardLinkHtml === 'function');
const out = await page.evaluate(async () => {
  // the view read (stubbed): fetchOmLinks fills the map
  sb = { from: (t) => ({ select: () => ({ order: () => ({ range: async () => ({ data: t === 'v_om_card_link' ? [
    { id: 't1', source: 'tan', link_url: 'https://topagentnetwork.app/properties/101595', link_kind: 'tan_page' },
    { id: 't2', source: 'tan', link_url: null, link_kind: 'tan_no_page' },
    { id: 'r1', source: 'rebingy', link_url: null, link_kind: 'private_pocket' }] : [], error: null }) }) }) }) };
  await fetchOmLinks(true);
  const base = { deal_type: 'sale', price_period: null, list_price: 1000000, status: 'broadcast', neighborhood: 'X', city: 'LA', address: '1 A St', first_seen_at: '2026-12-01' };
  const card = (r) => { const d = document.createElement('div'); d.innerHTML = omRowHtml(Object.assign({}, base, r), {}); return d; };
  const tan = card({ id: 't1', source: 'tan' }), tan0 = card({ id: 't2', source: 'tan' }), reb = card({ id: 'r1', source: 'rebingy' }), lease = card({ id: 'l1', source: 'mls_lease', deal_type: 'lease', price_period: 'month' });
  const a = tan.querySelector('a.om-open');
  // deck / Today through the match's own target
  DATA.matches = [{ id: 'm1', target_type: 'off_market_listings', target_id: 't1', match_source: 'offmkt-feed-v1' }, { id: 'm2', target_type: 'market_events', target_id: 'e1', target_ref: '26100000' }, { id: 'm3', target_type: 'off_market_listings', target_id: 'l9', match_source: 'lease-feed-v1' }];
  const d = (h) => { const x = document.createElement('div'); x.innerHTML = h; return x; };
  return {
    tanHref: a && a.getAttribute('href'), tanTarget: a && a.target, tanRel: a && a.rel,
    tan0: tan0.querySelector('a.om-open') === null && /No TAN page/.test(tan0.textContent),
    reb: reb.querySelector('a.om-open') === null && /private/.test(reb.textContent),
    lease: lease.querySelector('a.om-open') === null && /No MLS page/.test(lease.textContent),
    m1: d(cardLinkForMatch('m1')).querySelector('a') && d(cardLinkForMatch('m1')).querySelector('a').href,
    m2: d(cardLinkForMatch('m2')).textContent, m3: d(cardLinkForMatch('m3')).textContent,
    today: (() => { const h = dfItemHtml({ item_key: 'k', kind: 'house', title: 'T', payload: { match_id: 'm1' }, actions: [] }, 0); return /href="https:\/\/topagentnetwork\.app\/properties\/101595"/.test(h); })(),
    // before links load, say nothing (never a false "no page")
    unloaded: (() => { OMLINK.ok = false; return cardLinkHtml('t1'); })(),
  };
});
assert.equal(out.tanHref, 'https://topagentnetwork.app/properties/101595');
assert.equal(out.tanTarget, '_blank'); assert.match(out.tanRel, /noopener/);
assert.ok(out.tan0 && out.reb && out.lease);
assert.equal(out.m1, 'https://topagentnetwork.app/properties/101595');
assert.match(out.m2, /No MLS page address/); assert.match(out.m3, /No MLS page address/);
assert.ok(out.today); assert.equal(out.unloaded, '');
await browser.close();
