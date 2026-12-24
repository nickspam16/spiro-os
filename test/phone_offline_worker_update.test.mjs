// Headless phone test with made-up data: opening with no signal, the worker's update check is refused. That is not an error.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

test('a refused worker update at start raises no error', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const offline = { newContext: async (o) => {
      const ctx = await browser.newContext(o);
      await ctx.addInitScript(() => {
        const reg = { addEventListener() {}, update: () => Promise.reject(new TypeError('Failed to update a ServiceWorker')) };
        Object.defineProperty(Navigator.prototype, 'serviceWorker', { configurable: true, get: () => ({ register: () => Promise.resolve(reg), addEventListener() {}, ready: new Promise(() => {}), controller: null }) });
      });
      return ctx;
    } };
    const { log } = await openPhone(offline, stageApp());
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
