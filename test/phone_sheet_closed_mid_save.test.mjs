// Headless phone test, made-up data: closing a sheet (or opening another) while its save is out. The other sheet and its
// typing are left alone, and a save that did not go through is still said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('a save that answers after its sheet is gone does not close or write on the next one', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      window.__ms = 300;
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const box = () => document.getElementById('mem_content');
      const out = {};
      openMemForm('listings', 'l1'); box().value = 'first'; let p = saveMemory(); await wait(50);
      openMemForm('listings', 'l2'); box().value = 'half typed'; await p;
      out.memory = [!!memTarget, box().value];
      openMemForm('listings', 'l1'); box().value = 'gone'; p = saveMemory(); await wait(50); closeForm(); window.__toasts = []; await p;
      out.cancelled = window.__toasts.join('|');
      window.__mode = 'fail'; openMemForm('listings', 'l1'); box().value = 'never sent'; p = saveMemory(); await wait(50); closeForm(); window.__toasts = []; await p;
      out.failedSaid = /did not go through/.test(window.__toasts.join('|'));
      window.__mode = '';
      openLinkPicker('b1'); document.getElementById('link_pick').selectedIndex = 1; p = saveLink(); await wait(50);
      openLinkPicker('b3'); await p;
      out.link = !!linkTarget;
      return out;
    });
    assert.deepEqual(r, { memory: [true, 'half typed'], cancelled: 'Memory saved ✓', failedSaid: true, link: true });
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
