// Headless phone test with made-up data: two changes to one thing that both fail leave the screen as the server has it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('after two changes that do not save, the screen goes back to what was saved', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      window.__ms = 300;
      const show = () => DATA.showings.find((x) => x.id === 's2').status;
      const dead = () => DATA.transaction_deadlines.find((x) => x.id === 'd1').status;
      const env = () => DATA.esign_envelopes.find((x) => x.id === 'es1').status;
      const lead = () => DATA.prospects.find((x) => x.id === 'pr1').extra.triage || 'new';
      const two = async (a, b, read) => { window.__mode = 'fail'; await Promise.all([a(), b()]); window.__mode = ''; return read(); };
      const out = {};
      out.showing = await two(() => setShowingStatus('s2', 'done'), () => setShowingStatus('s2', 'cancelled'), show);
      out.listing = await two(() => setListingShowingStatus('s2', 'done'), () => setListingShowingStatus('s2', 'cancelled'), show);
      out.deadline = await two(() => setDeadlineStatus('d1', 'done'), () => setDeadlineStatus('d1', 'open'), dead);
      out.envelope = await two(() => setEnvelopeStatus('es1', 'sent'), () => setEnvelopeStatus('es1', 'staged'), env);
      out.lead = await two(() => triageProspect('pr1', 'pursue'), () => triageProspect('pr1', 'pass'), lead);
      /* the first saves and the second does not: the first stays */
      window.__mode = ''; const a = setShowingStatus('s2', 'done'); await new Promise((ok) => setTimeout(ok, 350 - 300)); const realMs = window.__ms;
      window.__ms = 600; window.__mode = 'fail'; const b = setShowingStatus('s2', 'cancelled'); await b; await a; window.__ms = realMs; window.__mode = '';
      out.half = show();
      return out;
    });
    assert.deepEqual(r, { showing: 'scheduled', listing: 'scheduled', deadline: 'open', envelope: 'completed', lead: 'new', half: 'done' });
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
