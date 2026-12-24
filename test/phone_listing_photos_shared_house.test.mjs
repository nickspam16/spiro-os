// "Show photos" on a listing page must fill the page, not a hidden row for the same house (escrow, lead). All data made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fixtures, openPhone, playwright, stageApp } from './_phone.mjs';

let browser, staged;
before(async () => { browser = await playwright.chromium.launch(); staged = stageApp(); });
after(async () => { await browser.close(); });

test('listing page over a list that has the same house: Show photos fills the page', async () => {
  const f = fixtures();
  const house = f.tables.listings[1].property_id;   // l2 is also in escrow as t1
  f.tables.property_photos = [{ id: 'ph1', property_id: house, path: 'x/1.jpg', sort_order: 1, archived: false }];
  const { page, ctx, log } = await openPhone(browser, staged, { fx: f });
  try {
    await page.evaluate("tabGo('listings'); setPropSeg('escrow'); jumpToRecord('listings', 'l2')");
    await page.waitForTimeout(300);
    assert.ok(await page.locator('#browse .row[data-rid="t1"]').count(), 'the escrow list is behind the page');
    await page.locator('#listing-card button:has-text("Show 1 photo")').click({ timeout: 3000 });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#listing-card button:has-text("Show 1 photo")').count(), 0, 'gallery replaced the button on the page');
    assert.deepEqual(log.pageErrors, []);
  } finally { await ctx.close(); }
});
