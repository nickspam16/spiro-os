// Headless phone test with made-up data: a failed question shows the same plain reason as the other AI screens
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('a failed question shows the same plain reason as the other AI screens', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const said = await page.evaluate(async () => {
      sb.functions.invoke = async () => ({ data: { error: 'Your credit balance is too low' }, error: null });
      document.getElementById('omni-text').value = 'who is Alpha?'; await askAI();
      return document.getElementById('omni-answer').textContent;
    });
    assert.match(said, /out of credit or at its usage limit/);
    assert.doesNotMatch(said, /AI error/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});

test('a failed question with no reason shows no empty brackets', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const said = await page.evaluate(async () => {
      sb.functions.invoke = async () => ({ data: null, error: { message: 'TypeError: Load failed' } });
      document.getElementById('omni-text').value = 'who?'; await askAI();
      return document.getElementById('omni-answer').textContent;
    });
    assert.equal(said, 'Couldn’t get an answer — try again.');
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
