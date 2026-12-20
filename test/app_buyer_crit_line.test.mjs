// T4 (12/20): buyer line on the match list, built from records of Becky & Avi (lease), Victoria & Doni (buy + renting) and Tommy (buy).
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
  const becky = { budget_max: '11,000', areas: null, timeline: '2–3 months (from 12/14/2026)', extra: { lane: 'lease', criteria: { areas: ['Los Feliz', 'Silver Lake', 'Studio City'] } } };
  const vic = { budget_max: '2,500,000', areas: 'Valley, south of the Boulevard (Studio City, Sherman Oaks, Encino)', timeline: 'Baby due May 2027', extra: { lease_search: { rent_max: 18000 } } };
  const tom = { budget_max: '6,000,000', areas: null, timeline: null, extra: {} };
  return [becky, vic, tom].map(buyerCritLine);
});
assert.match(r[0], /^Rental · to \$11,000\/mo · Los Feliz, Silver Lake, Studio City/);
assert.match(r[1], /to \$2,500,000 · Valley.*· also renting to \$18,000\/mo ·/);
assert.equal(r[2], 'to $6,000,000');
await browser.close();
