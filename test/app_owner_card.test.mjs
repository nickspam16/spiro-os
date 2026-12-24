// Headless phone test with made-up data: the owner's details come from one record, with neutral wording when it is missing
import test from 'node:test';
import assert from 'node:assert/strict';
import { playwright, stageApp, openPhone, fixtures } from './_phone.mjs';

const card = {
  name: 'Sample Owner', brokerage: 'Sample & Co', licence: '00000000', phone: '310-555-0100', email: 'owner@example.com', first_name: 'Sam',
  intake_email: 'intake@example.com', signer_skip_email: ['@example.org'], signer_skip_name: ['sample owner'], forward_marks: ['courtesy sam'],
};

// Everything the app writes under the owner's name, as strings.
async function written(page) {
  return page.evaluate(async () => {
    await new Promise((ok) => setTimeout(ok, 100));
    const docs = [];
    const keep = URL.createObjectURL;
    URL.createObjectURL = (b) => { docs.push(b); return 'about:blank'; };
    window.open = () => ({});
    const p = DATA.prospects[0];
    p.extra = { triage: 'pursue', floor_plan: { rooms: [{ x: 1, y: 1, w: 100, h: 100, label: 'Room' }] } };
    printFloorPlan('prospects', 'pr1');
    exportPursuingLetters();
    const text = await Promise.all(docs.map((b) => b.text()));
    URL.createObjectURL = keep;
    const box = document.createElement('div'); box.id = 'tcremind-t1'; document.body.appendChild(box); draftTcReminder('t1', 'client');
    const reminder = box.querySelector('textarea').value; box.remove();
    const env = { recipients: { signers: [{ name: 'Sample Owner', email: 'x@example.org' }, { name: 'Client Sample', email: 'c@example.com' }] } };
    return { sheet: text[0], letters: text[1], plate: floorPlanPlateSvg(p), sig: ownerSig(), reminder, client: envClient(env), mine: isForwardedNotMine({ notes: 'courtesy Sam' }) };
  });
}

async function run(record) {
  const browser = await playwright.chromium.launch();
  try {
    const fx = fixtures();
    fx.tables.app_config = [{ id: 1, owner_card: record }];
    const { page, log } = await openPhone(browser, stageApp(), { fx });
    const out = await written(page);
    assert.deepEqual(log.pageErrors, []);
    return out;
  } finally {
    await browser.close();
  }
}

test('owner details are read from the record', async () => {
  const r = await run(card);
  assert.match(r.sheet, /Sample Owner · Sample &amp; Co · DRE# 00000000 · 310-555-0100 · owner@example\.com/);
  assert.match(r.sheet, /Spiro · Sample &amp; Co/);
  assert.match(r.letters, /I am Sample Owner, a real estate advisor with Sample &amp; Co\./);
  assert.match(r.plate, /SAMPLE OWNER<\/text>/);
  assert.match(r.plate, /SAMPLE &amp; CO  ·  DRE 00000000/);
  assert.equal(r.sig, 'Warmly,\n\nSample Owner\nSample & Co\nDRE# 00000000\n310-555-0100  ·  owner@example.com');
  assert.equal(r.client, 'Client Sample');
  assert.match(r.reminder, /\n\nBest,\nSam$/);
  assert.equal(r.mine, true);
});

test('with no record the wording is neutral and nothing is guessed', async () => {
  const r = await run(null);
  assert.match(r.sheet, /Your name · Your brokerage</);
  assert.match(r.letters, /I am Your name, a real estate advisor with Your brokerage\./);
  assert.equal(r.sig, 'Warmly,\n\nYour name\nYour brokerage');
  assert.match(r.reminder, /\n\nBest,$/);
  assert.equal(r.client, '', 'the owner cannot be told from the client, so no name is offered');
  assert.doesNotMatch(r.plate, /DRE/);
});

test('a badly filled record does not break documents or match every signer', async () => {
  const blanks = await run({ name: '', forward_marks: ['', ' '], signer_skip_email: [''], signer_skip_name: [null] });
  assert.equal(blanks.mine, false, 'a blank mark does not flag every listing');
  assert.match(blanks.sig, /Your name/);
  const odd = await run({ name: 12345, brokerage: { a: 1 }, forward_marks: 'courtesy sam', signer_skip_email: 'x@example.org', signer_skip_name: 5 });
  assert.match(odd.plate, /12345<\/text>/);
  assert.doesNotMatch(odd.sheet, /object Object/);
  assert.equal(odd.mine, true);
  assert.equal(odd.client, 'Client Sample');
});
