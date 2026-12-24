// "Link a property" on the Buyers screen must show its picker. The picker lives on the home page, hidden while
// the Buyers screen is open, so the tap seemed to do nothing. All data made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPhone, playwright, stageApp } from './_phone.mjs';

let browser, staged;
before(async () => { browser = await playwright.chromium.launch(); staged = stageApp(); });
after(async () => { await browser.close(); });

test('Buyers screen: Link a property shows its picker and links that buyer', async () => {
  const { page, ctx, log } = await openPhone(browser, staged);
  try {
    await page.evaluate("tabGo('buyers')");
    await page.evaluate("document.querySelector('#browse .row[data-rid=\"b1\"] [onclick*=\"openLinkPicker\"]').click()");
    await page.waitForTimeout(200);
    assert.ok(await page.locator('#link_pick').isVisible(), 'picker visible');
    await page.selectOption('#link_pick', 'l3');
    await page.locator('#form-card button.primary').click();
    await page.waitForTimeout(400);
    const w = await page.evaluate(() => window.__writes.filter((x) => x.table !== 'events').map((x) => [x.table, [].concat(x.v)[0]]));
    assert.equal(w.length, 1);
    assert.deepEqual([w[0][1].buyer_id, w[0][1].target_type, w[0][1].target_id], ['b1', 'listings', 'l3']);
    assert.deepEqual(log.pageErrors, []);
  } finally { await ctx.close(); }
});
