// Headless phone test with made-up data: after a failed change the screen shows what is really saved, and a retry works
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

test('a failed change is put back, and can be done again', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(FAKE, [['update showings', 'update transaction_deadlines', 'update esign_envelopes', 'update prospects', 'update contacts', 'update transactions', 'update property_photos', 'delete open_houses', 'update listings', 'update buyers'], 10]);
    const r = await page.evaluate(async () => {
      const out = {};
      const find = (list, id) => DATA[list].find((x) => x.id === id);
      const check = async (name, read, run) => { const before = JSON.stringify(read() ?? null); await run(); out[name] = [before, JSON.stringify(read() ?? null)]; };
      await check('showing', () => find('showings', 's2').status, () => setShowingStatus('s2', 'done'));
      await check('listing showing', () => find('showings', 's3').status, () => setListingShowingStatus('s3', 'cancelled'));
      await check('deadline', () => find('transaction_deadlines', 'd1').status, () => setDeadlineStatus('d1', 'done'));
      await check('envelope', () => find('esign_envelopes', 'es1').status, () => setEnvelopeStatus('es1', 'sent'));
      await check('triage', () => find('prospects', 'pr1').extra.triage, () => triageProspect('pr1', 'pass'));
      await check('engage', () => find('contacts', 'c4').extra.engage, () => contactSetEngage('c4', 'past'));
      await check('reengage', () => find('contacts', 'c4').extra.reengage.status, () => contactSetReengage('c4', 'dismissed'));
      find('contacts', 'c1').extra = { engage: { status: 'active' }, external_context: [{ id: 'k', text: 'kept' }] };
      await check('engage cleared', () => find('contacts', 'c1').extra.engage.status, () => contactClearEngage('c1'));
      window.prompt = () => 'a new note';
      await check('note added', () => find('contacts', 'c1').extra.external_context, () => addContactExternal('c1'));
      await check('note removed', () => find('contacts', 'c1').extra.external_context, () => removeContactExternal('c1', 'k'));
      await check('vendor added', () => (find('transactions', 't1').extra.vendors || []).length, () => addDealVendor('t1', 'c3'));
      window.__t = []; await addDealVendor('t1', 'c3'); out.retry = window.__t.join(' | ');
      find('transactions', 't1').extra.vendors = [{ contact_id: 'c3', role: '' }];
      await check('vendor removed', () => find('transactions', 't1').extra.vendors, () => removeDealVendor('t1', 'c3'));
      await check('open house', () => DATA.open_houses.length, () => deleteOpenHouse('l1', DATA.open_houses[0].start_ts));
      DATA.property_photos = [{ id: 'ph1', property_id: 'P', sort_order: 1 }, { id: 'ph2', property_id: 'P', sort_order: 2 }]; put('gal', null, 'div');
      await check('photo order', () => propertyPhotoRows('P').map((x) => x.id), () => movePropertyPhoto('ph1', 'P', 'gal', 1));
      return out;
    });
    const { retry, ...same } = r;
    for (const [name, [before, after]] of Object.entries(same)) assert.equal(after, before, name);
    assert.doesNotMatch(retry, /Already on this deal/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});

test('a failed switch or logged entry does not undo a newer one', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page } = await openPhone(browser, stageApp());
    await page.evaluate(FAKE, [[], 10]);
    const r = await page.evaluate(async () => {
      /* the first write is slow and fails, the second is quick and saves */
      const from = sb.from; let n = 0;
      sb.from = (t) => { const q = from(t); if (t === 'listings' || t === 'buyers') { const u = q.update; q.update = (v) => { const mine = ++n % 2; const p = u(v), then = p.then; p.then = (a, b) => new Promise((ok) => setTimeout(ok, mine ? 200 : 20)).then(() => mine ? { data: null, error: { message: 'Load failed' } } : new Promise((ok) => then.call(p, ok))).then(a, b); return p; }; } return q; };
      const out = {};
      let k = 0; window.prompt = () => ['First Outlet', '', 'Second Outlet', ''][k++];
      await Promise.all([logPressMention('listings', 'l1'), logPressMention('listings', 'l1')]);
      out.press = recOf('listings', 'l1').extra.press_mentions.map((m) => m.outlet);
      await Promise.all([toggleBrokerConfirmed('deposit', false), Promise.resolve()]);
      const b = recOf('buyers', 'b1'); b.extra.vip = false;
      const first = toggleVip('b1'); for (const key in SF_HELD) delete SF_HELD[key]; const second = toggleVip('b1'); await Promise.all([first, second]);
      out.vip = b.extra.vip;
      return out;
    });
    assert.deepEqual(r.press, ['Second Outlet']);
    assert.equal(r.vip, false);
  } finally {
    await browser.close();
  }
});

test('two changes to one deal or person, made while the first is still saving, are both kept', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page } = await openPhone(browser, stageApp());
    await page.evaluate(FAKE, [[], 100]);
    const r = await page.evaluate(async () => {
      const last = (w) => JSON.parse(JSON.stringify(window.__w.filter((x) => x.w === w).pop().v.extra));
      const t = DATA.transactions.find((x) => x.id === 't1'); t.extra = {};
      await Promise.all([addDealVendor('t1', 'c3'), addDealVendor('t1', 'c1')]);
      const added = last('update transactions').vendors.map((v) => v.contact_id);
      await Promise.all([removeDealVendor('t1', 'c3'), removeDealVendor('t1', 'c1')]);
      return { added, removed: last('update transactions').vendors };
    });
    assert.deepEqual(r, { added: ['c3', 'c1'], removed: [] });
  } finally {
    await browser.close();
  }
});
