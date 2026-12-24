// Headless phone test with made-up data: screens use plain words for updates and the portal
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('screens use plain words for updates and the portal', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const seen = [];
    for (const go of ["", "jumpToRecord('buyers','b1')", 'menuShowCoverage()', 'menuShowClimate()']) {
      if (go) await page.evaluate(go).catch(() => {});
      await page.waitForTimeout(300);
      seen.push(await page.locator('#screen-app').innerText());
    }
    assert.doesNotMatch(seen.join('\n'), /\bsync(ed|ing)?\b/i);
    assert.match(seen[0], /Updated just now/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
