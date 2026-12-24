// Headless phone test with made-up data: a failed bulk, import or two-step save keeps what was picked and says so
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

/* In-page: writes to the named "op table" pairs fail as a dead connection does, after `ms`. */
const FAKE = ([bad, ms]) => {
  window.confirm = () => true;
  window.__w = []; window.__bad = bad; window.__t = [];
  const rt = toast; toast = (m) => { window.__t.push(String(m)); return rt(m); };
  const from = sb.from;
  sb.from = (t) => { const q = from(t), then = q.then; let w = null;
    for (const op of ['insert', 'update', 'upsert', 'delete']) { const f = q[op]; q[op] = (v, o) => { w = op + ' ' + t; if (t !== 'events') window.__w.push({ w, v: JSON.parse(JSON.stringify(v || null)) }); return f(v, o); }; }
    q.then = (a, b) => (w && t !== 'events') ? new Promise((ok) => setTimeout(ok, ms)).then(() => window.__bad.includes(w) ? { data: null, error: { message: 'TypeError: Load failed' } } : new Promise((ok) => then.call(q, ok))).then(a, b) : then.call(q, a, b);
    return q; };
  window.put = (id, v, tag) => { let e = document.getElementById(id); if (!e) { e = document.createElement(tag || 'input'); e.id = id; document.body.appendChild(e); } if (v !== null) e.value = v; return e; };
};

test('a failed bulk or two-step save says so and keeps what was picked', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(FAKE, [['insert offmarket', 'update matches', 'upsert listing_preview_agents', 'update transactions', 'update transaction_tasks'], 10]);
    const r = await page.evaluate(async () => {
      const out = {};
      const said = () => window.__t.splice(0).join(' | ');
      put('mls-box', null, 'div'); MLS_PROPS = [{ address: '1 Made Up Way' }]; MLS_SEL = [true];
      await mlsSaveKept(); out.import = { said: said(), kept: MLS_PROPS.length, ticked: MLS_SEL.filter(Boolean).length };
      MT_SEL = { m1: true }; await mtBulkApply('confirm'); out.bulk = { said: said(), kept: Object.keys(MT_SEL) };
      PREVIEW_SEL.l1 = { a1: true }; await previewMarkInvited('l1'); out.invite = said();
      put('uc-acc-t1', '2031-01-05'); DATA.transactions.find((t) => t.id === 't1').status = 'Pending';
      await generateDeadlines('t1'); out.deadlines = { said: said(), status: DATA.transactions.find((t) => t.id === 't1').status };
      DATA.transaction_tasks = [{ id: 'tk1', transaction_id: 't1', status: 'open', label: 'x' }]; DATA.esign_envelopes.push({ id: 'es9', status: 'completed' });
      window.__bad = []; const from = sb.from; let n = 0;
      sb.from = (t) => { const q = from(t); if (t === 'transaction_tasks') { const u = q.update; q.update = (v) => { if (++n === 2) window.__bad = ['update transaction_tasks']; return u(v); }; } return q; };
      put('tcle-tk1', 'es9'); await tcLinkEnvelopeSubmit('tk1'); out.link = { said: said(), status: DATA.transaction_tasks[0].status };
      return out;
    });
    assert.match(r.import.said, /Could not save/); assert.doesNotMatch(r.import.said, /Saved 0/);
    assert.deepEqual([r.import.kept, r.import.ticked], [1, 1]);
    assert.match(r.bulk.said, /1 failed/); assert.deepEqual(r.bulk.kept, ['m1']);
    assert.match(r.invite, /Could not mark/);
    assert.match(r.deadlines.said, /did not move/); assert.equal(r.deadlines.status, 'Pending');
    assert.doesNotMatch(r.link.said, /Linked/); assert.equal(r.link.status, 'open');
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
