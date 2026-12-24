// Headless phone test with made-up data: a first load that reaches nothing says so where it can be seen
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

test('the first-load failure message is on screen, not behind the collapsed card', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      lastLoad = 0; bootedFromCache = false;
      const real = sb.from;
      sb.from = (t) => { const q = real(t); q.then = (a, b) => Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(a, b); return q; };
      const q = document.getElementById('queue');
      q.style.display = 'none';
      await loadAll(false);
      return { visible: q.getClientRects().length > 0, text: q.textContent, summary: document.getElementById('focus-summary').textContent };
    });
    assert.equal(r.visible, true);
    assert.match(r.text, /Couldn’t reach the server/);
    assert.equal(r.summary, 'Not loaded');
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
