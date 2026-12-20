// T4 (12/20): a draft refused by the Canyon Line hold says why, not "try again".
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
await page.waitForFunction(() => typeof tclDraft === 'function' && typeof DATA === 'object');
const out = await page.evaluate(async () => {
  TCL_LAST = [{ id: 'h1', address: '1 Held Way', market_status: 'off' }];
  sb = { rpc: async () => ({ data: null, error: { message: 'canyon_hold: house h1 is held (seller_lead); seller leads never enter Canyon Line drafts' } }) };
  await tclDraft(0); const held = document.getElementById('toast').textContent;
  sb = { rpc: async () => ({ data: null, error: { message: 'timeout' } }) };
  await tclDraft(0); const other = document.getElementById('toast').textContent;
  return { held, other };
});
assert.match(out.held, /Held/); assert.doesNotMatch(out.held, /try again/);
assert.match(out.other, /try again/);
await browser.close();
