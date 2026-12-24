// Headless phone test, made-up data: a record sheet closed while its save is out still holds the self-update back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('the app does not reload itself while the save of a closed sheet is still out', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      window.__ms = 500;
      showForm('buyers'); document.getElementById('f_name').value = 'Kilo Sample'; submitForm();
      await new Promise((ok) => setTimeout(ok, 100)); closeForm(); document.activeElement.blur();
      const during = updSafeToReload();
      await new Promise((ok) => setTimeout(ok, 2500));
      return [during, updSafeToReload()];
    });
    assert.deepEqual(r, [false, true]);
  } finally { await browser.close(); }
});
