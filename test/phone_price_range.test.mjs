// Headless phone test with made-up data: a typed price range is saved as typed
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a typed price range is saved as typed', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(() => ['1.5-2M', '2M to 3M', '$4,000,000 – $5,000,000', '2.5M', 'up to 4M'].map((s) => {
      const p = buildPayload('offmarket', { address_area: '100 Example St', price: s }, null).payload;
      return [p.price, p.price_num];
    }));
    assert.deepEqual(r, [['1.5-2M', 1500000], ['2M to 3M', 2000000], ['$4,000,000 – $5,000,000', 4000000], ['2,500,000', 2500000], ['4,000,000', 4000000]]);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
