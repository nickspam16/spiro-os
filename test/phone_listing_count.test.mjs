// Headless phone test with made-up data: the Listings tab and the Listings view chip show the same count
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('the Listings tab and the Listings view chip show the same count', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const tab = await page.locator('#tabs .tab', { hasText: 'Listings' }).innerText();
    const chip = await page.locator('.filter-chip', { hasText: /^Listings/ }).first().innerText();
    assert.equal(tab.match(/\d+/)[0], chip.match(/\d+/)[0]);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
