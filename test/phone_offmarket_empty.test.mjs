// Headless phone test with made-up data: an off-market list with no rows says so instead of loading forever
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('an off-market list with no rows says so instead of loading forever', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const fx = fixtures();
    fx.tables.off_market_listings = [];
    const { page, log } = await openPhone(browser, stageApp(), { fx });
    await page.evaluate(() => menuGoOffMarket());
    await page.waitForFunction(() => /No off-market listings yet/.test(document.getElementById('om-body').innerText), null, { timeout: 4000 });
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
