// Headless phone test, made-up data: the edges of "the same id on retry". The fake server answers as the live one does:
// one row per id, one contact per name, refusals carry a code, a lost reply carries none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

// window.__mode: '' | 'lost' | 'fail' as in _server.mjs. window.__refuse: a code the next write answers with.
const LIVE = () => {
  window.__refuse = '';
  const from = sb.from;
  sb.from = (t) => {
    const q = from(t), eqs = [], then = q.then; let patch = null, ins = null;
    const eq = q.eq, up = q.update, insert = q.insert;
    q.eq = (c, v) => { eqs.push([c, v]); return eq(c, v); };
    q.update = (v) => { patch = v; return up(v); };
    q.insert = (v) => { ins = v; return insert(v); };
    const inner = q.then;
    q.then = (a, b) => {
      if (t === 'events' || t === 'client_errors' || !(patch || ins)) return inner.call(q, a, b);
      if (window.__refuse) { const code = window.__refuse; window.__refuse = ''; return Promise.resolve({ data: null, error: { code, message: 'refused ' + code } }).then(a, b); }
      const all = (window.__FX.tables[t] = window.__FX.tables[t] || []);
      if (ins && t === 'contacts' && all.some((x) => x.name_key === ins.name_key && x.id !== ins.id)) return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "contacts_name_key_key"' } }).then(a, b);
      const mode = window.__mode;
      if (patch && mode !== 'fail') all.filter((x) => eqs.every(([c, v]) => String(x[c]) === String(v))).forEach((x) => Object.assign(x, patch));
      return inner.call(q, a, b);
    };
    return q;
  };
  window.wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  window.rows = (t, f) => (window.__FX.tables[t] || []).filter(f);
};

async function phone(run) {
  const browser = await playwright.chromium.launch();
  try {
    const { page, ctx, log } = await openPhone(browser, stageApp());
    const arm = async () => { await page.evaluate(SERVER); await page.evaluate(LIVE); await page.evaluate(() => { window.__ms = 15; }); };
    await arm();
    await run({ page, ctx, arm });
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
}

test('a refused save is never reported as saved, and neither is another record holding the same name', () => phone(async ({ page }) => {
  const r = await page.evaluate(async () => {
    const out = [];
    for (const code of ['23514', '42501', '23503', '23505']) {
      const add = () => insertOnce('showings', { property_ref: 'Refused ' + code, showing_ts: '2031-01-05T18:00:00.000Z' }, '*');
      window.__refuse = code; const a = await add(); window.__refuse = code; const b = await add();
      out.push([!!a.error, !!b.error, rows('showings', (x) => x.property_ref === 'Refused ' + code).length]);
    }
    /* lost reply that never arrived, then somebody else holds the name */
    const c = () => insertOnce('contacts', { display_name: 'Echo Sample', name_key: 'echo sample', kind: 'client' }, 'id,name_key');
    window.__mode = 'fail'; await c(); window.__mode = '';
    window.__FX.tables.contacts.push({ id: '11111111-1111-4111-8111-111111111111', name_key: 'echo sample' });
    const again = await c();
    out.push([!!again.error, rows('contacts', (x) => x.name_key === 'echo sample').length]);
    return out;
  });
  assert.deepEqual(r, [[true, true, 0], [true, true, 0], [true, true, 0], [true, true, 0], [true, 1]]);
}));

test('an error answered to the second try does not make the third try add a second copy', () => phone(async ({ page }) => {
  const r = await page.evaluate(async () => {
    const add = () => insertOnce('showings', { property_ref: '22 Example Way', showing_ts: '2031-01-05T18:00:00.000Z' }, '*');
    window.__mode = 'lost'; await add(); window.__mode = ''; window.__refuse = 'PGRST301'; const b = await add(); const c = await add();
    return [!!b.error, !c.error, rows('showings', (x) => x.property_ref === '22 Example Way').length];
  });
  assert.deepEqual(r, [true, true, 1]);
}));

test('the app restarting between the lost reply and the next try still adds one', () => phone(async ({ page, arm }) => {
  const add = () => insertOnce('showings', { property_ref: '24 Example Way', showing_ts: '2031-01-05T18:00:00.000Z' }, '*');
  await page.evaluate(async (src) => { window.__mode = 'lost'; await (0, eval)('(' + src + ')')(); }, add.toString());
  const saved = await page.evaluate(() => rows('showings', (x) => x.property_ref === '24 Example Way'));
  await page.reload(); await page.waitForTimeout(450); await arm();
  const r = await page.evaluate(async ([src, had]) => {
    window.__FX.tables.showings.push(...had);
    const again = await (0, eval)('(' + src + ')')();
    return [!again.error, rows('showings', (x) => x.property_ref === '24 Example Way').length];
  }, [add.toString(), saved]);
  assert.deepEqual(r, [true, 1]);
}));

test('a row found again is listed once', () => phone(async ({ page }) => {
  const r = await page.evaluate(async () => {
    const show = (where) => { put('sh-prop-b1', where); put('sh-when-b1', '2031-01-05T10:00'); put('sh-note-b1', ''); return saveShowing('b1'); };
    const listed = (where) => DATA.showings.filter((x) => x.property_ref === where).length;
    window.__mode = 'lost'; await show('26 Example Way'); window.__mode = '';
    await loadAll(false); await show('26 Example Way');
    const out = [listed('26 Example Way')];
    /* a double tap */
    await Promise.all([show('28 Example Way'), show('28 Example Way')]);
    out.push(listed('28 Example Way'));
    return out;
  });
  assert.deepEqual(r, [1, 1]);
}));

test('200 different records get 200 ids, and the same words after a good save get a new one', () => phone(async ({ page }) => {
  const r = await page.evaluate(async () => {
    window.__ms = 0;
    const ids = new Set();
    for (let i = 0; i < 200; i++) ids.add((await insertOnce('showings', { property_ref: 'Row ' + (i % 100), showing_ts: '2031-01-05T18:00:00.000Z' }, '*')).data[0].id);
    return ids.size;
  });
  assert.equal(r, 200);
}));
