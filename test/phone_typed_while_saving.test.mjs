// Headless phone test with made-up data: what is changed or typed while a save is still going is never thrown away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('a change made while a form or the capture box is saving stays, and reaches the server on the next tap', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const writes = (t) => window.__log.filter((w) => w.t === t).map((w) => w.k);
      const shown = () => document.getElementById('form-card').style.display !== 'none';
      const out = {};
      const set = (id, v) => { document.getElementById(id).value = v; };

      openEdit('buyers', 'b1'); set('f_notes', 'first words'); submitForm(); await later(100); set('f_notes', 'second words'); submitForm(); await later(1600);
      out.edit = [writes('buyers'), shown(), document.getElementById('f_notes').value];
      submitForm(); await later(1600);
      out.edit2 = [window.__log.filter((w) => w.t === 'buyers').pop().v.notes, shown()];

      window.__log = []; showForm('buyers'); set('f_name', 'Echo Sample'); submitForm(); await later(100); set('f_notes', 'typed while saving'); await later(2600);
      out.add = [writes('buyers').filter((k) => k === 'insert').length, shown()];
      window.__log = []; submitForm(); await later(2600);
      out.add2 = [writes('buyers'), shown()];

      window.__log = []; openMemForm('buyers', 'b1'); set('mem_content', 'likes A'); submitForm(); await later(100); set('mem_content', 'likes A and B'); submitForm(); await later(1600);
      out.mem = [writes('memories'), shown()];
      submitForm(); await later(1600);
      out.mem2 = [writes('memories'), shown()];

      set('omni-text', 'note one'); const c = saveCapture(); set('omni-text', 'note two half typed'); await c;
      out.box = document.getElementById('omni-text').value;
      set('omni-text', 'note three'); await saveCapture();
      out.boxSent = document.getElementById('omni-text').value;
      return out;
    });
    assert.deepEqual(r.edit, [['update'], true, 'second words']);
    assert.deepEqual(r.edit2, ['second words', false]);
    assert.deepEqual(r.add, [1, true]);
    assert.ok(r.add2[0].includes('update') && !r.add2[0].includes('insert') && r.add2[1] === false, JSON.stringify(r.add2));
    assert.deepEqual(r.mem, [['insert'], true]);
    assert.deepEqual(r.mem2, [['insert', 'update'], false]);
    assert.equal(r.box, 'note two half typed');
    assert.equal(r.boxSent, '');
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
