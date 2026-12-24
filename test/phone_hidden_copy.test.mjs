// A screen left behind stays in the page, hidden, with the same boxes as the screen in front. Buttons that look
// a box up by name must take the one being shown. All data made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fixtures, openPhone, playwright, stageApp } from './_phone.mjs';

let browser, staged;
before(async () => { browser = await playwright.chromium.launch(); staged = stageApp(); });
after(async () => { await browser.close(); });

const ORDER = {
  'Buyers tab, then match review': async (p) => { await p.evaluate("tabGo('buyers')"); await p.waitForTimeout(150); await p.evaluate("menuShowMatchTriage('list')"); return '#match-triage-card'; },
  'match review, then Buyers tab': async (p) => { await p.evaluate("menuShowMatchTriage('list')"); await p.waitForTimeout(250); await p.evaluate("tabGo('buyers')"); await p.waitForTimeout(150); await p.locator('#browse .row[data-rid="b1"] .r1').click(); await p.evaluate("document.querySelectorAll('#browse .row[data-rid=\"b1\"] [id^=\"sugg-\"]').forEach(function (e) { e.style.display = 'block'; })"); return '#browse .row[data-rid="b1"]'; },
};
for (const [name, go] of Object.entries(ORDER)) {
  test(name + ': the pass button asks why, on the screen in front', async () => {
    const { page, ctx, log } = await openPhone(browser, staged);
    try {
      const at = await go(page); await page.waitForTimeout(300);
      await page.locator(at + ' button[onclick*="dismissMatch(\'m1\')"]').first().click({ timeout: 3000 });
      await page.waitForTimeout(150);
      assert.ok(await page.locator(at + ' button:has-text("Just dismiss")').first().isVisible(), 'reasons shown');
      assert.deepEqual(log.pageErrors, []);
    } finally { await ctx.close(); }
  });
}

test('match review: move-to-another-buyer opens on the screen in front', async () => {
  const { page, ctx } = await openPhone(browser, staged);
  try {
    const at = await ORDER['Buyers tab, then match review'](page); await page.waitForTimeout(300);
    await page.locator(at + ' button[onclick*="mtMove(\'m1\')"]').click({ timeout: 3000 });
    await page.waitForTimeout(150);
    assert.ok(await page.locator(at + ' input[id="mtmv-q-m1"]').isVisible(), 'move box shown');
  } finally { await ctx.close(); }
});
