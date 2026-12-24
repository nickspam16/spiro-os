// Headless phone test with made-up data: the saved-copy time uses the local date, not the UTC date
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('the saved-copy time uses the local date, not the UTC date', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const { line, want } = await page.evaluate(() => {
      const d = new Date(); d.setDate(d.getDate() - 2); d.setHours(20, 15, 0, 0);
      lastLoad = 0; bootedFromCache = true; bootCacheStamp = d.getTime();
      renderSyncAge();
      return { line: document.getElementById('sync-age').textContent, want: fmtDate(isoLocal(d)) };
    });
    assert.ok(line.includes(want + ', 8:15pm'), line + ' should carry ' + want);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
