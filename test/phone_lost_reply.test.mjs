// Headless phone test with made-up data: the save reached the server but the reply was lost. Trying again does not add it twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('after a lost reply, the next try and the waiting-note send find what is already saved', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      window.__ms = 30;
      const n = (t, f) => (window.__FX.tables[t] || []).filter(f).length;
      const set = (id, v) => { document.getElementById(id).value = v; };
      const out = {};
      const twice = async (save) => { window.__mode = 'lost'; await save(); window.__mode = ''; window.__toasts = []; await save(); return window.__toasts.join(' | '); };

      out.showingSaid = await twice(() => { put('sh-prop-b1', '12 Made Up Way'); put('sh-when-b1', '2031-01-05T10:00'); put('sh-note-b1', ''); return saveShowing('b1'); });
      out.showing = n('showings', (x) => x.property_ref === '12 Made Up Way');
      await twice(() => { put('dl-addr-a1', '14 Made Up Way'); put('dl-price-a1', '2.5M'); put('dl-date-a1', ''); put('dl-side-a1', ''); put('dl-notes-a1', ''); return saveAgentDeal('a1'); });
      out.deal = n('agent_deals', (x) => x.address === '14 Made Up Way');
      /* a second, different showing after a lost reply is still added */
      window.__mode = 'lost'; put('sh-prop-b1', '16 Made Up Way'); await saveShowing('b1'); window.__mode = ''; put('sh-prop-b1', '18 Made Up Way'); await saveShowing('b1');
      out.other = [n('showings', (x) => x.property_ref === '16 Made Up Way'), n('showings', (x) => x.property_ref === '18 Made Up Way')];

      /* a new record typed into the form */
      showForm('buyers'); set('f_name', 'Foxtrot Sample'); window.__mode = 'lost'; submitForm(); await new Promise((ok) => setTimeout(ok, 500));
      window.__mode = ''; submitForm(); await new Promise((ok) => setTimeout(ok, 1200));
      out.buyer = [n('buyers', (x) => x.name === 'Foxtrot Sample'), document.getElementById('form-card').style.display];

      /* a quick note: lost reply, then the waiting-note send */
      window.__mode = 'lost'; set('omni-text', 'call back Friday'); await saveCapture(); window.__mode = ''; await flushOfflineCaptures();
      out.note = [n('capture_inbox', (x) => x.text === 'call back Friday'), offlineList().length];
      /* a note that never arrived is sent */
      window.__mode = 'fail'; set('omni-text', 'order photos'); await saveCapture(); window.__mode = ''; await flushOfflineCaptures();
      out.note2 = [n('capture_inbox', (x) => x.text === 'order photos'), offlineList().length];
      return out;
    });
    assert.equal(r.showing, 1);
    assert.match(r.showingSaid, /Showing/);
    assert.equal(r.deal, 1);
    assert.deepEqual(r.other, [1, 1]);
    assert.deepEqual(r.buyer, [1, 'none']);
    assert.deepEqual(r.note, [1, 0]);
    assert.deepEqual(r.note2, [1, 0]);
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});

test('two open tabs send a waiting note once', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const staged = stageApp();
    const { page, ctx } = await openPhone(browser, staged);
    const other = await ctx.newPage();
    await other.addInitScript((f) => { window.__FX = f; }, await page.evaluate(() => window.__FX));
    await other.goto('file://' + staged); await other.waitForTimeout(450);
    for (const p of [page, other]) await p.evaluate(SERVER);
    await page.evaluate(() => localStorage.setItem('spiro_offline_captures', JSON.stringify([{ text: 'one note', ts: 1 }])));
    const run = (p) => p.evaluate(async () => { await flushOfflineCaptures(); return window.__log.filter((w) => w.t === 'capture_inbox').length; });
    const [a, b] = await Promise.all([run(page), run(other)]);
    assert.equal(a + b, 1);
  } finally { await browser.close(); }
});
