// Headless phone test, made-up data: done then cancel, and the server happens to apply them the other way round. The
// screen ends up showing what the server holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

test('after two changes to one showing, the screen shows what the server kept', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const from = sb.from; let n = 0;
      sb.from = (t) => {
        const q = from(t), up = q.update, then = q.then; let v = null;
        q.update = (x) => { v = x; return up(x); };
        q.then = (a, b) => {
          if (!v || t !== 'showings') return then.call(q, a, b);
          const ms = ++n === 1 ? 400 : 50;   /* the first one lands last */
          return wait(ms).then(() => { window.__FX.tables.showings.find((x) => x.id === 's2').status = v.status; return then.call(q, a, b); });
        };
        return q;
      };
      const a = setShowingStatus('s2', 'done'), b = setShowingStatus('s2', 'cancelled');
      await Promise.all([a, b]); await wait(800);
      return [DATA.showings.find((x) => x.id === 's2').status, window.__FX.tables.showings.find((x) => x.id === 's2').status];
    });
    assert.deepEqual(r, ['done', 'done']);
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
