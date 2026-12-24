// T4 (12/20): buyer line on the match list, built from made-up records: a lease buyer, a buy-and-renting buyer and a buy-only buyer.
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
await page.waitForFunction(() => typeof buyerCritLine === 'function' && typeof DATA === 'object');
const r = await page.evaluate(() => {
  const lessee = { budget_max: '9,000', areas: null, timeline: 'a few months', extra: { lane: 'lease', criteria: { areas: ['Area One', 'Area Two', 'Area Three'] } } };
  const both = { budget_max: '1,200,000', areas: 'Somewhere (Area Three, Area Four)', timeline: 'spring', extra: { lease_search: { rent_max: 7000 } } };
  const buyonly = { budget_max: '900,000', areas: null, timeline: null, extra: {} };
  return [lessee, both, buyonly].map(buyerCritLine);
});
assert.match(r[0], /^Rental · to \$9,000\/mo · Area One, Area Two, Area Three/);
assert.match(r[1], /to \$1,200,000 · Somewhere.*· also renting to \$7,000\/mo ·/);
assert.equal(r[2], 'to $900,000');
await browser.close();
