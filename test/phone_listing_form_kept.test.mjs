// A showing half typed on the listing page must still be there after the owner leaves the app and comes back.
// Coming back reloads the data and redraws the page, which threw the typing away. All data made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPhone, playwright, stageApp } from './_phone.mjs';

let browser, staged;
before(async () => { browser = await playwright.chromium.launch(); staged = stageApp(); });
after(async () => { await browser.close(); });

const comeBack = async (page, how) => {
  await page.evaluate((h) => { document.activeElement.blur(); window.lastLoad = Date.now() - 61000; (h === 'focus' ? window : document).dispatchEvent(new Event(h)); }, how);
  await page.waitForTimeout(700);
};
const WHO = '#listing-card input[id^="lsh-who-"]';
const open = async (page) => {
  await page.evaluate("tabGo('listings'); jumpToRecord('listings', 'l1')");
  await page.waitForTimeout(250);
  await page.locator('#listing-card button:has-text("Schedule a showing")').click({ timeout: 3000 });
};

for (const how of ['focus', 'visibilitychange']) {
  test('coming back (' + how + ') keeps what is typed in a listing page form', async () => {
    const { page, ctx, log } = await openPhone(browser, staged);
    try {
      await open(page);
      await page.fill(WHO, 'Made-up visitor');
      await comeBack(page, how);
      assert.equal(await page.locator(WHO).count(), 1, 'form still there');
      assert.equal(await page.inputValue(WHO), 'Made-up visitor');
      assert.deepEqual(log.pageErrors, []);
    } finally { await ctx.close(); }
  });
}

test('coming back still refreshes a listing page with nothing typed', async () => {
  const { page, ctx } = await openPhone(browser, staged);
  try {
    await open(page);
    await comeBack(page, 'focus');
    assert.equal(await page.locator(WHO).count(), 0, 'redrawn');
  } finally { await ctx.close(); }
});
