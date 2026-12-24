// Headless phone test with made-up data: sign-in problems are explained in plain words
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

test('sign-in problems are explained in plain words', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    const r = await page.evaluate(async () => {
      const said = [];
      for (const m of ['Signups not allowed for otp', 'Unable to validate email address: invalid format', 'Failed to fetch']) {
        sb.auth.signInWithOtp = async () => ({ error: { message: m } });
        document.getElementById('email').value = 'owner@example.com'; await sendCode();
        said.push(document.getElementById('email-err').textContent);
      }
      sb.auth.verifyOtp = async () => ({ error: { message: 'Token has expired or is invalid' } });
      document.getElementById('code').value = '000000'; await verifyCode();
      said.push(document.getElementById('code-err').textContent);
      sb.auth.signInWithOtp = async () => ({ error: { message: 'Email address "a@b" is invalid' } });
      show('screen-email'); await sendCode();
      const badAddress = document.getElementById('email-err').textContent;
      return { said, badAddress, btn: document.getElementById('send-btn').textContent, hint: document.getElementById('screen-code').textContent };
    });
    assert.doesNotMatch(r.said.join(' '), /otp|fetch|Token|validate/);
    assert.match(r.said[0], /can’t sign in/);
    assert.match(r.said[1], /email address/);
    assert.match(r.said[2], /connect/);
    assert.match(r.said[3], /expired/);
    assert.match(r.badAddress, /email address/);
    assert.equal(r.btn, 'Send sign-in email');
    assert.doesNotMatch(r.hint, /Supabase/);
    assert.deepEqual(log.pageErrors, []);
  } finally {
    await browser.close();
  }
});
