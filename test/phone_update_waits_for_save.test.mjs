// Headless phone test with made-up data: the app does not reload itself under a save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('self-update waits for a save on its way', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      document.activeElement.blur();
      const out = [updSafeToReload()];
      const p = setShowingStatus('s2', 'done'); out.push(updSafeToReload()); await p; out.push(updSafeToReload());
      return out;
    });
    assert.deepEqual(r, [true, false, true]);
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
