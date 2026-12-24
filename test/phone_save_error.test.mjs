// Headless phone test with made-up data: a failed note or link save explains itself in plain words
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a failed note or link save explains itself in plain words', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const fx = fixtures();
    fx.writeError = 'new row violates row-level security policy for table "memories"';
    const { page, log } = await openPhone(browser, stageApp(), { fx });
    const said = await page.evaluate(async () => {
      memTarget = { table: 'buyers', id: 'b1' };
      for (const [id, tag] of [['mem_content', 'textarea'], ['mem_kind', 'input'], ['form-err', 'div']]) {
        if (!document.getElementById(id)) { const e = document.createElement(tag); e.id = id; document.body.appendChild(e); }
      }
      document.getElementById('mem_content').value = 'made-up note';
      await saveMemory();
      return document.getElementById('form-err').textContent;
    });
    assert.doesNotMatch(said, /row-level|violates|table/);
    assert.match(said, /sign-in may have expired/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
