// "+ Memory" must put its form where the owner is looking. The form lives on the home page, which is hidden
// while a listing page or the Buyers screen is open, so the tap seemed to do nothing. All data made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPhone, playwright, stageApp } from './_phone.mjs';

let browser, staged;
before(async () => { browser = await playwright.chromium.launch(); staged = stageApp(); });
after(async () => { await browser.close(); });

test('listing page: + Memory shows its form on the page and saves to that listing', async () => {
  const { page, ctx, log } = await openPhone(browser, staged);
  try {
    await page.evaluate("tabGo('buyers'); jumpToRecord('listings', 'l1')");
    await page.locator('#listing-card .lptab:has-text("Marketing")').click();   // where More lands for this record
    await page.locator('#listing-card [onclick*="more-listings-l1"]').click();
    await page.locator('#listing-card button[onclick*="openMemForm"]').click({ timeout: 3000 });
    assert.ok(await page.locator('#listing-card #mem_content').isVisible(), 'form on the listing page');
    await page.fill('#mem_content', 'Made-up memory');
    await page.locator('#listing-card #form-card button.primary').click();
    await page.waitForTimeout(400);
    const w = await page.evaluate(() => window.__writes.filter((x) => x.table === 'memories'));
    assert.equal(w.length, 1);
    const row = [].concat(w[0].v)[0];
    assert.equal(row.entity_type, 'listings'); assert.equal(row.entity_id, 'l1');
    assert.ok(await page.locator('#listing-card').isVisible(), 'still on the listing page');
    assert.deepEqual(log.pageErrors, []);
  } finally { await ctx.close(); }
});

test('Buyers screen: Add memory shows its form', async () => {
  const { page, ctx } = await openPhone(browser, staged);
  try {
    await page.evaluate("tabGo('buyers')");
    await page.locator('#browse .row[data-rid="b1"] .r1').click();
    await page.evaluate("document.querySelector('#browse .row[data-rid=\"b1\"] [onclick*=\"openMemForm\"]').click()");
    await page.waitForTimeout(200);
    assert.ok(await page.locator('#mem_content').isVisible(), 'form visible');
  } finally { await ctx.close(); }
});
