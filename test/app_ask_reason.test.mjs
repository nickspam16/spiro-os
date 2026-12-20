// Headless test: T1 (12/20). A 502 from `ask` must show ONE plain reason on the Today cards, not the generic
// supabase-js text, and must send the server's own words to client_errors.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.addInitScript(() => {
  const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain });
  window.supabase = { createClient: () => chain };
});
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof fetchBrief === 'function' && typeof fetchAiFocus === 'function' && typeof askFailureAsync === 'function');

const run = (msg, status) => page.evaluate(async ({ msg, status }) => {
  try { localStorage.clear(); } catch (e) {}
  const logged = [];
  document.body.insertAdjacentHTML('beforeend', '<div id="brief-body"></div><div id="ai-focus-body"></div>');
  const mk = () => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: new Response(JSON.stringify({ error: msg }), { status }) } });
  sb = { functions: { invoke: async () => mk() },
         from: (t) => ({ insert: (row) => { logged.push(row); return Promise.resolve({ error: null }); } }) };
  _errSeen = {}; _errCount = 0;
  await fetchBrief(true);
  const brief = document.getElementById('brief-body').textContent;
  const f = await askFailureAsync('focus', mk(), 'FALLBACK');
  return { brief, f, logged: logged.map(r => r.message) };
}, { msg, status });

let r = await run('Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.', 502);
assert.match(r.brief, /out of credit or at its usage limit/, 'credit reason is plain: ' + r.brief);
assert.doesNotMatch(r.brief, /non-2xx/, 'generic supabase-js text is gone');
assert.ok(r.logged.some(m => /HTTP 502: Your credit balance/.test(m)), 'client_errors carries the server words: ' + JSON.stringify(r.logged));

r = await run('invalid x-api-key', 401);
assert.match(r.brief, /key was rejected/);
r = await run('model: claude-haiku-4-5', 404);
assert.match(r.brief, /model name is not recognised/);
r = await run('Overloaded', 529);
assert.match(r.brief, /busy right now/);
r = await run('something odd', 502);
assert.match(r.f, /^FALLBACK \(something odd\)$/, 'unknown reason keeps fallback + the words');
r = await run('', 502);
assert.match(r.f, /service returned an error \(502\)/);
assert.deepEqual(errs, []);
await browser.close();
console.log('ok');
