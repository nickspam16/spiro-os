// After sign-out begins, a pending save does not rewrite the offline copy.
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
await page.waitForFunction(() => typeof saveBootCache === 'function');
const out = await page.evaluate(async () => {
  let puts = 0; window.idbPut = () => { puts++; return Promise.resolve(); };
  const save = async () => { saveBootCache(true); await new Promise(r => setTimeout(r, 600)); return puts; };
  const before = await save();
  window.signingOut = true;
  return { before, after: await save() };
});
assert.deepEqual(out, { before: 1, after: 1 });
await browser.close();
