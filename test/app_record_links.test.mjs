// Links saved on records open only when they are web addresses, in a detached tab.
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
await page.waitForFunction(() => typeof pressMentionsHtml === 'function' && typeof listingMarketingUrlHtml === 'function' && typeof DATA === 'object');
const out = await page.evaluate(() => {
  const d = (h) => { const t = document.createElement('template'); t.innerHTML = h; return t.content; };
  const run = (u) => {
    DATA.listings = [{ id: 'l1', extra: { marketing_url: u, press_mentions: [{ outlet: 'O', url: u }] } }];
    const a = d(listingMarketingUrlHtml('l1')).querySelector('a');
    const q = d(pressMentionsHtml('listings', 'l1')).querySelector('.qi');
    return { href: a ? a.getAttribute('href') : null, click: (q && q.getAttribute('onclick')) || null };
  };
  return { web: run('https://example.com/a'), bare: run('www.example.com'), other: run('javascript:void(1)') };
});
assert.equal(out.web.href, 'https://example.com/a');
assert.match(out.web.click, /noopener/);
assert.equal(out.bare.href, 'https://www.example.com');
assert.deepEqual(out.other, { href: null, click: null });
await browser.close();
