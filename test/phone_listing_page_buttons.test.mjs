// The listing page's buttons must answer on the page itself, however it was opened. They filled a hidden copy
// of the same boxes inside the listing's own list row whenever that list was behind the page. All data made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fixtures, openPhone, playwright, stageApp } from './_phone.mjs';

let browser, staged;
before(async () => { browser = await playwright.chromium.launch(); staged = stageApp(); });
after(async () => { await browser.close(); });

function fx() {
  const f = fixtures();
  const house = f.tables.listings[0].property_id;
  f.tables.property_photos = [{ id: 'ph1', property_id: house, path: 'x/1.jpg', sort_order: 1, archived: false }];
  f.tables.events.push({ ts: new Date().toISOString(), entity_type: 'listings', entity_id: 'l1', event_type: 'note.added', actor: 'owner', source: 'app', summary: 'Made-up event' });
  return f;
}
const ROUTES = {
  'the Listings tab': async (p) => { await p.evaluate("tabGo('listings')"); await p.locator('#browse .row[data-rid="l1"]').click(); },
  'the home page list': async (p) => { await p.locator('#browse .row[data-rid="l1"]').click(); },
  'a link from elsewhere, at start': async (p) => { await p.evaluate("jumpToRecord('listings', 'l1')"); },
  'a link from the Buyers tab': async (p) => { await p.evaluate("tabGo('buyers')"); await p.evaluate("jumpToRecord('listings', 'l1')"); },
};
const PAGE = '#listing-card ';
const tap = async (p, sel) => { await p.locator(PAGE + sel).first().click({ timeout: 3000 }); await p.waitForTimeout(120); };
const shown = (p, sel) => p.locator(PAGE + sel).first().isVisible();

for (const [route, go] of Object.entries(ROUTES)) {
  test('listing page opened from ' + route + ': every form appears on the page', async () => {
    const { page, ctx, log } = await openPhone(browser, staged, { fx: fx() });
    try {
      await go(page); await page.waitForTimeout(250);
      await tap(page, 'button:has-text("Schedule a showing")');
      assert.ok(await shown(page, 'input[id^="lsh-when-"]'), 'schedule a showing');
      await tap(page, 'button:has-text("Schedule an open house")');
      assert.ok(await shown(page, 'input[id^="oh-start-"]'), 'schedule an open house');
      await tap(page, '[onclick*="editListingShowingForm"]');
      assert.ok(await shown(page, 'input[id^="elsh-when-"]'), 'edit a showing');
      await tap(page, 'button:has-text("Show 1 photo")');
      assert.equal(await page.locator(PAGE + 'button:has-text("Show 1 photo")').count(), 0, 'show photos');
      await tap(page, '[onclick*="more-listings-l1"]');
      assert.ok(await shown(page, '#more-listings-l1'), 'More opens');
      await tap(page, 'a:has-text("Full history")');
      assert.ok(await shown(page, '#hist-listings-l1 > *'), 'full history');
      await tap(page, '.lptab:has-text("Property")');
      await tap(page, 'button:has-text("Estimate buildable")');
      assert.ok(await shown(page, 'input[id^="bld-lot-"]'), 'estimate buildable');
      await tap(page, 'button:has-text("Run CMA")');
      assert.ok(await shown(page, '#cma-l1 > *'), 'run CMA');
      assert.deepEqual(log.pageErrors, []);
    } finally { await ctx.close(); }
  });
}
