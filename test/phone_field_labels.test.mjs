// Headless phone test with made-up data: fields have a name, and none is small enough to make the phone zoom
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

test('form and search fields are labelled and at least 16px', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      const bad = [];
      const check = (where) => {
        for (const e of document.querySelectorAll('input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]), select, textarea')) {
          if (!e.getClientRects().length) continue;
          if (!e.getAttribute('aria-label') && !e.closest('label')) bad.push(where + ' unlabelled ' + (e.id || e.outerHTML.slice(0, 80)));
          if (parseFloat(getComputedStyle(e).fontSize) < 16) bad.push(where + ' small ' + (e.id || e.outerHTML.slice(0, 80)));
        }
      };
      for (const t of ['buyers', 'listings', 'offmarket', 'prospects', 'followups', 'agents']) { openNew(t); await new Promise((ok) => setTimeout(ok, 50)); check('new ' + t); }
      menuShowShareLinks(); await new Promise((ok) => setTimeout(ok, 100)); check('share links');
      return bad;
    });
    assert.deepEqual(r, []);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
