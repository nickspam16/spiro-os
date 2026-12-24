// Headless phone test with made-up data: the self-update waits while something typed is unsent
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('the self-update waits while something typed is unsent', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(() => {
      const idle = updSafeToReload();
      document.getElementById('omni-text').value = 'half a thought'; const typed = updSafeToReload();
      document.getElementById('omni-text').value = ''; openMemForm('buyers', 'b1'); const memo = updSafeToReload();
      return { idle, typed, memo };
    });
    assert.deepEqual(r, { idle: true, typed: false, memo: false });
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
