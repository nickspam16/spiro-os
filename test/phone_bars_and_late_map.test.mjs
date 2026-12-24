// Headless phone test with made-up data: the update bar leaves the check-in tappable, and a late or missing map is said plainly
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('with the update bar up, the buyer check-in buttons can still be tapped', async () => {
  const browser = await playwright.chromium.launch();
  try {
    for (const width of [390, 320]) {
      const { page, ctx } = await openPhone(browser, stageApp());
      await page.setViewportSize({ width, height: 700 });
      const ok = await page.evaluate(() => {
        updShowBar('9.9.9'); RC.offered = false; RC.judged = 5;
        const b = document.createElement('div'); b.id = 'rc-banner';
        b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:72px;z-index:60;height:110px';
        b.innerHTML = '<button style="margin-top:60px;height:44px">Start</button>'; document.body.appendChild(b);
        const btn = b.querySelector('button'), r = btn.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === btn;
      });
      assert.ok(ok, 'tappable at ' + width);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

test('the walk-by screen lists its pockets and says so when the map library is not there', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    let release;
    const late = new Promise((ok) => { release = ok; });
    await context.route(/^https?:/, async (route) => {
      const u = route.request().url();
      if (/leaflet.*\.js$/.test(u)) { await late; return route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.__made=0;var c=new Proxy(function(){return c},{get:function(t,k){if(k==="map")return function(){window.__made++;return c};return k==="then"?undefined:c},apply:function(){return c}});window.L=c;' }); }
      return route.fulfill({ status: 200, contentType: /css$/.test(u) ? 'text/css' : 'application/javascript', body: '' });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((f) => { window.__FX = f; window.__SIGNED_OUT = false; }, fixtures());
    await page.goto('file://' + stageApp(), { waitUntil: 'commit' });
    await page.waitForFunction(() => { try { return lastLoad > 0; } catch { return false; } }, null, { timeout: 8000 });
    const early = await page.evaluate(() => { menuShowFarming(); return document.getElementById('farming-map').textContent; });
    assert.match(early, /map hasn.t loaded/);
    release();
    await page.waitForFunction(() => window.__made === 1, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => document.getElementById('farming-map').textContent.trim()), '');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});
