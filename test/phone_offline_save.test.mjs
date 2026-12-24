// Headless phone test with made-up data: a save with no connection says so in plain words
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a save with no connection says so in plain words', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const said = await page.evaluate(() => ['TypeError: Load failed', 'Failed to send a request to the Edge Function'].map(humanSaveError));
    for (const s of said) assert.match(s, /reach the server/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
