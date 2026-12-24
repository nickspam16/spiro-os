// Values that come from saved records show on screen as plain text.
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
await page.waitForFunction(() => typeof tcDocumentsHtml === 'function' && typeof portalStatusHtml === 'function' && typeof DATA === 'object');
const out = await page.evaluate(() => {
  const T = '<b class="mk">x</b>';
  const count = (html) => { const d = document.createElement('template'); d.innerHTML = html; return d.content.querySelectorAll('.mk').length; };
  DATA.transaction_documents = [
    { id: 'd1', transaction_id: 's1', label: T, category: T, status: 'required' },
    { id: 'd2', transaction_id: 's1', label: 'Plain', category: 'report', status: T }];
  const docs = tcDocumentsHtml({ id: 's1', deal_kind: 'sale' });
  photoLinksAt = Date.now(); PHOTOLINKS = {}; PHOTOLINKS[portalRef('listings', 'l1')] = { status: T, buyer_names: [T] };
  return { listed: /File complete/.test(docs), docs: count(docs), portal: count(portalStatusHtml('listings', 'l1')), row: count(tcDocRowHtml(DATA.transaction_documents[1])) };
});
assert.deepEqual(out, { listed: true, docs: 0, portal: 0, row: 0 });
await browser.close();
