// Headless phone test with made-up data: a long unbroken word never pushes row buttons off the screen
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a long unbroken word never pushes row buttons off the screen', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const bad = await page.evaluate(async () => {
      const long = 'Q'.repeat(300);
      DATA.buyers[0].name = long; DATA.followups[0].action_text = long; DATA.prospects[0].address = long;
      render(); toggleFocus();
      const out = [];
      const look = (where) => document.querySelectorAll('.row .r1 .nm, .row .r1 .rside, .qi button').forEach((e) => { if (e.offsetParent && e.getBoundingClientRect().right > 392) out.push(where + ' ' + e.className); });
      look('today');
      jumpToRecord('buyers', 'b1'); await new Promise((ok) => setTimeout(ok, 300)); look('buyers');
      jumpToRecord('prospects', 'pr1'); await new Promise((ok) => setTimeout(ok, 300)); look('prospects');
      return out.slice(0, 5);
    });
    assert.deepEqual(bad, []);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});

test('ordinary names are not squeezed by the buttons beside them', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const narrow = await page.evaluate(async () => {
      const out = [];
      for (const [t, id] of [['prospects', 'pr1'], ['buyers', 'b1']]) {
        jumpToRecord(t, id); await new Promise((ok) => setTimeout(ok, 300));
        document.querySelectorAll('.row .r1 .nm').forEach((e) => { if (e.offsetParent && e.getBoundingClientRect().width < 80) out.push(t + ' ' + e.textContent.slice(0, 20)); });
      }
      return out.slice(0, 5);
    });
    assert.deepEqual(narrow, []);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
