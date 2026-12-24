// Headless phone test with made-up data: the app opens even when the outside library host never answers
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, fixtures } from './_phone.mjs';

test('the app is usable while the map and photo libraries are still loading', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await context.route(/^https?:/, (route) => { if (!/cdnjs\./.test(route.request().url())) route.fulfill({ status: 200, body: '' }); /* library requests are left hanging */ });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((f) => { window.__FX = f; window.__SIGNED_OUT = false; }, fixtures());
    await page.goto('file://' + stageApp(), { waitUntil: 'commit' });
    await page.waitForFunction(() => { try { return lastLoad > 0; } catch { return false; } }, null, { timeout: 8000 });
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});
