// Headless phone test with made-up data: a double tap saves or dismisses once
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a double tap saves or dismisses once', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      openNew('buyers'); document.getElementById('f_name').value = 'Zulu Tap';
      await Promise.all([saveForm(), saveForm()]);
      const buyers = window.__writes.filter((w) => w.table === 'buyers' && w.op === 'insert').length;
      openNew('followups'); document.getElementById('f_action_text').value = 'Zulu task';
      await Promise.all([saveForm(), saveForm()]);
      openMemForm('buyers', 'b1'); document.getElementById('mem_content').value = 'made-up note';
      await Promise.all([saveMemory(), saveMemory()]);
      await Promise.all([sendDismiss('m1', 'dated'), sendDismiss('m1', 'dated')]);
      const n = (t) => window.__writes.filter((w) => w.table === t && w.op === 'insert').length;
      return { buyers, todos: n('followups'), memories: n('memories'), dismissals: window.__rpc.filter((c) => c.name === 'fn_dismiss_match').length };
    });
    assert.deepEqual(r, { buyers: 1, todos: 1, memories: 1, dismissals: 1 });
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
