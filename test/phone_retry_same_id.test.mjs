// Headless phone test, made-up data: a retry of a save carries the same id, so it cannot add a second copy whatever the
// server rewrites (a due date it fills in), however the clocks differ, and even while the first try is still out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('retrying a save never adds a second copy, and a later identical one is still added', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      window.__ms = 20;
      const rows = (t, f) => (window.__FX.tables[t] || []).filter(f);
      /* the live server fills a to-do's due date and a deal's property, and keys open houses by listing and start */
      const from = sb.from;
      sb.from = (t) => {
        const q = from(t), ins = q.insert;
        q.insert = (v) => {
          if (t === 'followups' && !v.due_date) v = Object.assign({}, v, { due_date: '2031-01-08' });
          if (t === 'open_houses' && rows(t, (x) => x.listing_key === v.listing_key && x.start_ts === v.start_ts).length) {
            const dup = { then: (a, b) => Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key' } }).then(a, b), select: () => dup };
            return dup;
          }
          return ins(v);
        };
        return q;
      };
      const todo = () => insertOnce('followups', { id: uid(), action_text: 'Call about keys', due_date: null }, 'id');
      window.__mode = 'lost'; await todo(); window.__mode = ''; const again = await todo();
      const out = { todo: rows('followups', (x) => x.action_text === 'Call about keys').length, ok: !again.error };
      const oh = () => insertOnce('open_houses', { listing_key: 'l1', start_ts: '2031-02-01T18:00:00.000Z' }, '*');
      window.__mode = 'lost'; await oh(); window.__mode = ''; const oh2 = await oh();
      out.open = [rows('open_houses', (x) => x.start_ts === '2031-02-01T18:00:00.000Z').length, !oh2.error];
      /* the first try is still out when he tries again */
      const show = () => insertOnce('showings', { property_ref: '40 Example Way', showing_ts: '2031-01-05T18:00:00.000Z' }, '*');
      window.__ms = 600; const slow = show(); window.__ms = 20; const quick = await show(); const first = await slow;
      out.both = [rows('showings', (x) => x.property_ref === '40 Example Way').length, !quick.error, !first.error];
      /* much later, the same words are a new record */
      const deal = () => insertOnce('agent_deals', { agent_id: 'a1', address: '42 Example Way' }, '*');
      window.__mode = 'lost'; await deal(); window.__mode = ''; const real = Date.now; Date.now = () => real() + 3600000; await deal(); Date.now = real;
      out.later = rows('agent_deals', (x) => x.address === '42 Example Way').length;
      return out;
    });
    assert.deepEqual(r, { todo: 1, ok: true, open: [1, true], both: [1, true, true], later: 2 });
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
