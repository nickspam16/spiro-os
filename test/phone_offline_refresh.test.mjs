// Headless phone test with made-up data: a refresh with no connection never claims to be fresh
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a refresh with no connection never claims to be fresh', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(() => {
      const down = () => { const q = new Proxy(function () {}, { get: (t, k) => k === 'then' ? (ok, no) => Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' } }).then(ok, no) : q, apply: () => q }); return q; };
      sb.from = down; sb.rpc = down;
    });
    const r = await page.evaluate(async () => {
      const before = lastLoad; await new Promise((ok) => setTimeout(ok, 20));
      await loadAll(true);
      const a = { same: lastLoad === before, toast: document.getElementById('toast').textContent };
      lastLoad = 0; bootedFromCache = true; await loadAll(false);
      const b = { lastLoad, queue: document.getElementById('queue').innerText };
      bootedFromCache = false; await loadAll(false);
      return { a, b, c: document.getElementById('queue').innerText };
    });
    assert.ok(r.a.same, 'the last-updated time did not move');
    assert.match(r.a.toast, /reach the server/);
    assert.equal(r.b.lastLoad, 0, 'a saved copy stays marked as saved');
    assert.doesNotMatch(r.b.queue, /locked/i);
    assert.match(r.c, /reach the server/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});

test('a server error on first load never says the data is locked', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const said = await page.evaluate(async () => {
      const down = (message) => () => { const q = new Proxy(function () {}, { get: (t, k) => k === 'then' ? (ok, no) => Promise.resolve({ data: null, error: { message } }).then(ok, no) : q, apply: () => q }); return q; };
      const out = [];
      for (const m of ['Internal Server Error', 'permission denied for table buyers']) {
        sb.from = down(m); sb.rpc = down(m); lastLoad = 0; bootedFromCache = false; await loadAll(false);
        out.push(document.getElementById('queue').innerText);
      }
      return out;
    });
    assert.doesNotMatch(said[0], /locked/i);
    assert.match(said[1], /locked/i);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
