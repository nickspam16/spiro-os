// Headless phone test with made-up data: a write that fails never says it was saved
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('failed one-tap edits say so, and toggles go back', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const fx = fixtures();
    fx.writeError = 'TypeError: Load failed';
    const { page, log } = await openPhone(browser, stageApp(), { fx });
    const r = await page.evaluate(async () => {
      const said = [];
      const real = toast; toast = (m) => { said.push(m); return real(m); };
      window.prompt = () => 'Sample entry';
      const o = DATA.offmarket[0], p = DATA.prospects[0];
      await toggleShareHideAddress('o1');
      const hidden = !!o.extra.share_hide_address;
      for (const run of [() => editShareBlurb('o1'), () => editMarketingUrl('o1'), () => setBuyerAnchor('b1'), () => setRecordStyle('prospects', 'pr1'), () => logPressMention('prospects', 'pr1')]) await run();
      const mentions = (p.extra.press_mentions || []).length;
      p.extra.outreach = { mailed_at: '2026-12-01' };
      const followups = DATA.followups.length;
      await unmarkMailed('pr1');
      return { said, hidden, mentions, stillMailed: !!p.extra.outreach, kept: DATA.followups.length === followups };
    });
    assert.equal(r.said.length, 7);
    r.said.forEach((m) => assert.match(m, /Could not save/));
    assert.equal(r.hidden, false);
    assert.equal(r.mentions, 0);
    assert.equal(r.stillMailed, true);
    assert.equal(r.kept, true);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
