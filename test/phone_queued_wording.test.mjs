// Headless phone test with made-up data: a capture kept after a server failure does not blame the connection
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a capture kept after a server failure does not blame the connection', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const said = await page.evaluate(() => { queueOffline('made-up note'); return document.getElementById('toast').textContent; });
    assert.doesNotMatch(said, /No connection/);
    assert.match(said, /saved on this device/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
