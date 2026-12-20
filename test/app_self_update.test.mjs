// Headless Playwright test for the self-update check (B0, 2026-12-20).
// Run: APP_HTML=... PLAYWRIGHT_CHROMIUM_PATH=... node --test test/app_self_update.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const HTML = readFileSync(process.env.APP_HTML || new URL('../index.html', import.meta.url).pathname, 'utf8');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const STUB = `window.supabase = { createClient: function () {
  var chain; var q = function () { return chain; };
  chain = { select:q, insert:q, update:q, upsert:q, delete:q, eq:q, neq:q, in:q, is:q, gte:q, lte:q, gt:q, lt:q, or:q, not:q, order:q, limit:q, range:q, single:q, maybeSingle:q,
            then: function (r) { return Promise.resolve({ data: [], error: null }).then(r); } };
  var auth = { getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
               onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
               getUser: function () { return Promise.resolve({ data: { user: null }, error: null }); } };
  return { from: function () { return chain; }, rpc: function () { return Promise.resolve({ data: null, error: null }); }, auth: auth,
           channel: function () { var c = { on: function () { return c; }, subscribe: function () { return c; } }; return c; }, removeChannel: function () {} };
} };`;

// freshBuild: after the first page load the server hands out the NEW build (as a real deploy does); without it the
// server keeps serving the old file while version.json already names the new one (a stale CDN).
const HTML_NEW = HTML.replace(/var APP_VERSION = 'v[0-9.]+'/, "var APP_VERSION = 'v5.999.0'");
async function session(serverVersion, scenario, freshBuild) {
  const browser = await chromium.launch(CHROME && existsSync(CHROME) ? { executablePath: CHROME } : {});
  try {
    const page = await browser.newPage();
    let loads = 0, probes = 0;
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (u.startsWith('https://app.test/index.html')) {
        const isDoc = route.request().resourceType() === 'document';
        const body = (freshBuild && (loads >= 1)) ? HTML_NEW : HTML;
        if (isDoc) loads++;
        return route.fulfill({ contentType: 'text/html', body });
      }
      if (u.includes('/version.json')) { probes++; return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: serverVersion }) }); }
      if (u.endsWith('/supabase.js')) return route.fulfill({ contentType: 'text/javascript', body: STUB });
      return route.abort();
    });
    await page.addInitScript(STUB);
    await page.goto('https://app.test/index.html');
    const mine = await page.evaluate(() => APP_VERSION);
    await scenario(page, () => ({ loads, probes }), mine);
  } finally { await browser.close(); }
}
const tick = (page) => page.evaluate(() => updCheck('test'));
const settle = (page) => page.waitForTimeout(600);

test('version compare: newer only, never on equal/older/garbage', async () => {
  await session('v5.261.0', async (page) => {
    const r = await page.evaluate(() => [verNewer('v5.262.0','v5.261.0'), verNewer('v5.261.0','v5.261.0'), verNewer('v5.260.9','v5.261.0'), verNewer('v6.0.0','v5.999.9'), verNewer(null,'v5.261.0'), verNewer('junk','v5.261.0')]);
    assert.deepEqual(r, [true, false, false, true, false, false]);
  });
});

test('same version: no reload, no bar', async () => {
  await session('v5.261.0', async (page, c) => {
    await tick(page); await settle(page);
    assert.equal(c().loads, 1, 'must not reload');
    assert.equal(await page.locator('#upd-bar').count(), 0);
  });
});

test('newer version deployed, safe: reloads once onto the new build, then is quiet (no loop)', async () => {
  await session('v5.999.0', async (page, c) => {
    await page.evaluate(() => { try { localStorage.removeItem('spiro_upd_tried'); } catch (e) {} });
    await Promise.all([page.waitForNavigation({ timeout: 8000 }), tick(page)]);
    assert.equal(c().loads, 2, 'one reload');
    assert.equal(await page.evaluate(() => APP_VERSION), 'v5.999.0', 'the reload landed on the new build');
    assert.equal(await page.evaluate(() => localStorage.getItem('spiro_upd_tried')), 'v5.999.0');
    await tick(page); await settle(page);
    assert.equal(c().loads, 2, 'no further reload');
    assert.equal(await page.locator('#upd-bar').count(), 0, 'no bar once current');
  }, true);
});

test('version file is ahead of the served app (stale CDN): never reloads, shows the bar, no loop', async () => {
  await session('v5.999.0', async (page, c) => {
    await page.evaluate(() => { try { localStorage.removeItem('spiro_upd_tried'); } catch (e) {} });
    await tick(page); await settle(page);
    assert.equal(c().loads, 1, 'must not reload onto the same old build');
    assert.equal(await page.locator('#upd-bar').count(), 1, 'bar shown instead');
    await tick(page); await settle(page);
    assert.equal(c().loads, 1, 'still no reload on the next check');
  }, false);
});

test('storage unavailable: no automatic reload (the loop guard cannot be kept), bar shown', async () => {
  await session('v5.999.0', async (page, c) => {
    await page.evaluate(() => { Storage.prototype.setItem = function () { throw new Error('blocked'); }; });
    await tick(page); await settle(page);
    assert.equal(c().loads, 1, 'no automatic reload without a stored guard');
    assert.equal(await page.locator('#upd-bar').count(), 1);
  }, true);
});

test('newer version while typing in a field: defers, shows the bar, then reloads on the next safe return', async () => {
  await session('v5.999.0', async (page, c) => {
    await page.evaluate(() => { try { localStorage.removeItem('spiro_upd_tried'); } catch (e) {} var i = document.createElement('input'); i.id = 'tmp-in'; document.body.appendChild(i); i.focus(); });
    await tick(page); await settle(page);
    assert.equal(c().loads, 1, 'must not reload while typing');
    assert.equal(await page.locator('#upd-bar').count(), 1);
    assert.match(await page.locator('#ver').textContent(), /newer v5\.999\.0 ready/);
    await page.evaluate(() => document.getElementById('tmp-in').blur());
    await Promise.all([page.waitForNavigation({ timeout: 8000 }), tick(page)]);
    assert.equal(c().loads, 2);
    assert.equal(await page.evaluate(() => APP_VERSION), 'v5.999.0');
  }, true);
});

test('foreground return runs the check', async () => {
  await session('v5.261.0', async (page, c) => {
    const before = c().probes;
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await settle(page);
    assert.ok(c().probes > before, 'version.json was probed on foreground return');
  });
});
