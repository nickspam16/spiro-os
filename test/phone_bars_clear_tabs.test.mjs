// Headless phone test with made-up data: the update bar and messages do not cover the bottom tab bar
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';

test('the update bar and the toast sit above the tab bar', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      updShowBar('v9.9.9'); toast('Sample message');
      await new Promise((ok) => setTimeout(ok, 400));
      const top = (id) => document.getElementById(id).getBoundingClientRect();
      return { tabs: top('tabbar').top, tabsHeight: top('tabbar').height, bar: top('upd-bar').bottom, toast: top('toast').bottom };
    });
    assert.ok(r.tabsHeight > 40, 'the tab bar is showing');
    assert.ok(r.bar <= r.tabs, 'update bar ' + r.bar + ' over tabs at ' + r.tabs);
    assert.ok(r.toast <= r.tabs, 'toast ' + r.toast + ' over tabs at ' + r.tabs);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
