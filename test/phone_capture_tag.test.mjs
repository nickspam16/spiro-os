// Headless phone test with made-up data: the capture strip shows a plain filed-to label, never a record key
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('the capture strip shows a plain filed-to label, never a record key', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const tag = await page.locator('#omni-recent .pill.ok').first().innerText();
    assert.doesNotMatch(tag, /[0-9a-f]{8}-|offmarket:|dedupe|no new insert/i);
    assert.match(tag, /already on file/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
