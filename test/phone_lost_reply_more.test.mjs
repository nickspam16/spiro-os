// Headless phone test with made-up data: the other "add something" actions after a lost reply, and undo actions that do not save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone } from './_phone.mjs';
import { SERVER } from './_server.mjs';

test('trying again after a lost reply adds one record; an undo that does not save is put back', async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { page, log } = await openPhone(browser, stageApp());
    await page.evaluate(SERVER);
    const r = await page.evaluate(async () => {
      window.__ms = 20; window.confirm = () => true; window.prompt = () => 'made-up words';
      const rows = (t, f) => (window.__FX.tables[t] || []).filter(f).length;
      const twice = async (save) => { window.__mode = 'lost'; await save(); window.__mode = ''; await save(); };
      const out = {};
      await twice(() => { put('oh-start-l1', '2031-02-01T13:00'); put('oh-end-l1', ''); put('oh-type-l1', 'Public'); put('oh-rem-l1', 'made-up'); return saveOpenHouse('l1'); });
      out.openHouse = rows('open_houses', (x) => x.remarks === 'made-up');
      await twice(() => { put('lsh-who-l1', 'Agent Sample'); put('lsh-when-l1', '2031-02-02T10:00'); put('lsh-note-l1', ''); return saveListingShowing('l1'); });
      out.listingShowing = rows('showings', (x) => x.notes === 'Agent Sample');
      await twice(() => { put('roster-role-t1', 'other'); put('roster-q-t1', 'Hotel Sample'); return addTransactionParty('t1', ''); });
      out.party = rows('transaction_parties', (x) => x.label === 'Hotel Sample');
      await twice(() => resolveOrCreateVendor('India Sample'));
      await twice(() => resolveOrCreateClient('Juliet Sample'));
      out.people = [rows('contacts', (x) => x.display_name === 'India Sample'), rows('contacts', (x) => x.display_name === 'Juliet Sample')];
      await twice(() => { put('ta-note', 'made-up note'); return saveTcTemplateNote('deposit', 'ta-note'); });
      out.note = rows('tc_template_feedback', (x) => x.note === 'made-up note');
      await twice(() => { DATA.calendar_suggestions[0] = Object.assign(DATA.calendar_suggestions[0] || { id: 'cs1' }, { status: 'pending', event_type: 'open_house', matched_listing_id: 'l1', start_ts: '2031-03-01T18:00:00+00:00', title: 'Made-up open house' }); return confirmCalendarSuggestion('cs1'); });
      out.calendar = rows('open_houses', (x) => x.remarks === 'Made-up open house');
      window.closedDealsToLog = () => [{ address: '24 Example Way', client: null, last: '2031-01-01', envelope_id: 'E9' }];
      await twice(() => logClosedDeal(0));
      out.deal = rows('transactions', (x) => x.envelope_id === 'E9');

      put('ci-t1', ''); await twice(() => { put('ci-label-t1', 'Kilo Sample'); put('ci-amount-t1', '100'); put('ci-pct-t1', ''); put('ci-notes-t1', ''); return saveCommissionItem('t1'); });
      out.commission = rows('transaction_commission_items', (x) => x.payee_label === 'Kilo Sample');
      await twice(() => dsApprove('es2', '', '26 Example Way'));
      out.envelope = rows('transactions', (x) => x.address === '26 example way' || x.address === '26 Example Way');

      const p = DATA.prospects.find((x) => x.id === 'pr1');
      const stays = async (run) => { const was = JSON.stringify(p.extra); window.__mode = 'fail'; await run(); window.__mode = ''; return JSON.stringify(p.extra) === was; };
      p.extra = { outreach: { mailed_at: '2031-01-01T00:00:00Z', responded_at: '2031-01-02T00:00:00Z', outcome: 'appointment' } };
      out.undo = [await stays(() => unmarkOutcome('pr1')), await stays(() => unmarkResponded('pr1')), await stays(() => unmarkMailed('pr1'))];
      const a = DATA.agents[0], before = JSON.stringify((a.extra || {}).ig_features || []);
      window.__mode = 'fail'; await logIgFeature(a.id); window.__mode = '';
      out.feature = JSON.stringify(a.extra.ig_features) === before;
      return out;
    });
    assert.deepEqual(r, { openHouse: 1, listingShowing: 1, party: 1, people: [1, 1], note: 1, calendar: 1, deal: 1, commission: 1, envelope: 1, undo: [true, true, true], feature: true });
    assert.deepEqual(log.pageErrors, []);
  } finally { await browser.close(); }
});
