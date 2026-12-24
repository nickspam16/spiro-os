// Headless phone test with made-up data: waiting notes are sent once, and one saved while they go is not lost
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

test('the reconnect and the refresh together send each waiting note once', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      const sent = [];
      const from = sb.from;
      sb.from = (t) => { const q = from(t); if (t === 'capture_inbox') { const i = q.insert; q.insert = (v) => { sent.push(v.text); const p = i(v), then = p.then; p.then = (a, b) => new Promise((ok) => setTimeout(ok, 200)).then(() => new Promise((ok) => then.call(p, ok))).then(a, b); return p; }; } return q; };
      localStorage.setItem(OFFLINE_KEY, JSON.stringify([{ text: 'first made-up note' }]));
      const a = flushOfflineCaptures(), b = flushOfflineCaptures();
      await new Promise((ok) => setTimeout(ok, 50));   /* the first one is on its way */
      const q = offlineList(); q.push({ text: 'queued meanwhile' }); localStorage.setItem(OFFLINE_KEY, JSON.stringify(q));
      await Promise.all([a, b]);
      const left = offlineList().map((x) => x.text);
      await flushOfflineCaptures();
      return { sent, left, after: offlineList().length };
    });
    assert.deepEqual(r.sent, ['first made-up note', 'queued meanwhile']);
    assert.deepEqual(r.left, ['queued meanwhile']);
    assert.equal(r.after, 0);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
