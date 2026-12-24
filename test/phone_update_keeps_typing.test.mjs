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

test('the self-update also waits for other boxes and for words typed during the download', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      const box = document.createElement('textarea'); document.body.appendChild(box); box.value = 'made-up draft';
      const other = updSafeToReload(); box.remove();
      document.getElementById('ask-input').value = 'half a question'; const ask = updSafeToReload(); document.getElementById('ask-input').value = '';
      let release; window.fetch = () => new Promise((ok) => { release = () => ok({ ok: true, text: async () => "APP_VERSION = '9.9.9'" }); });
      const p = updReload('9.9.9'); document.getElementById('omni-text').value = 'typed meanwhile'; release();
      return { other, ask, reloaded: await p };
    });
    assert.deepEqual(r, { other: false, ask: false, reloaded: false });
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
