// Headless phone test with made-up data: saving an empty memory says what is missing
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('saving an empty memory says what is missing', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const said = await page.evaluate(async () => { openMemForm('buyers', 'b1'); await saveMemory(); return document.getElementById('form-err').textContent; });
    assert.match(said, /Type the memory/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
