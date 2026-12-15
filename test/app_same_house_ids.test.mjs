// Headless Playwright test: "same house" is decided from record ids (property_id), never from address text (row 109).
// Usage: PLAYWRIGHT_CHROMIUM_PATH=/path/to/chrome node --test test/app_same_house_ids.test.mjs
// The stub of window.supabase is installed FIRST (init script), per CLAUDE.md section 4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const APP = fileURLToPath(new URL('../index.html', import.meta.url));
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const STUB = `window.supabase = { createClient: function () {
  var chain; var q = function () { return chain; };
  chain = { select:q, insert:q, update:q, upsert:q, delete:q, eq:q, neq:q, in:q, is:q, gte:q, lte:q, gt:q, lt:q, or:q, not:q, order:q, limit:q, range:q, single:q, maybeSingle:q,
            then: function (r) { return Promise.resolve({ data: [], error: null }).then(r); } };
  var auth = { getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
               onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
               getUser: function () { return Promise.resolve({ data: { user: null }, error: null }); } };
  return { from: function () { return chain; }, rpc: function () { return Promise.resolve({ data: null, error: null }); }, auth: auth,
           channel: function () { var c = { on: function () { return c; }, subscribe: function () { return c; } }; return c; }, removeChannel: function () {} };
} };`;

async function withPage(fn) {
  const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
  try {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
    await page.addInitScript(STUB);
    await page.goto('file://' + APP);
    await page.waitForFunction(() => typeof captureMatchExisting === 'function' && typeof closedDealsToLog === 'function' && typeof findDuplicateGroups === 'function' && typeof DATA === 'object');
    await fn(page);
    assert.deepEqual(errs, [], 'page errors: ' + errs.join('; '));
  } finally { await browser.close(); }
}
const EMPTY = { offmarket: [], listings: [], prospects: [], transactions: [], esign_envelopes: [], market_solds: [] };
const load = (page, fx) => page.evaluate((fx) => { Object.keys(fx).forEach(k => { DATA[k] = fx[k]; }); }, { ...EMPTY, ...fx });

test('two units in one building (#17C vs #17D, different property ids) stay two', async () => {
  await withPage(async (page) => {
    await load(page, {
      prospects: [
        { id: 'p1', address: '1 W Century Dr #17C', property_id: 'ad27b7f4' },
        { id: 'p2', address: '1 W Century Dr #17D', property_id: '9693b173' }],
      esign_envelopes: [
        { id: 'e1', source: 'docusign', envelope_id: 'E1', doc_name: 'Fully Executed 1999 Century Park E', property_id: 'ad27b7f4', completed_at: '2026-01-02' },
        { id: 'e2', source: 'docusign', envelope_id: 'E2', doc_name: 'Fully Executed 1999 Century Park E', property_id: '9693b173', completed_at: '2026-01-03' }],
    });
    const r = await page.evaluate(() => ({
      dups: findDuplicateGroups().length, roles: findRoleGroups().length,
      // a captured note for #17D with its own property id must not land on #17C's record
      capByIdOther: captureMatchExisting({ table: 'prospects', payload: { address: '1 W Century Dr #17D', property_id: '9693b173' } }),
      // text only, a unit that matches neither record: not even a candidate (the building text alone matches both)
      capText: captureMatchExisting({ table: 'prospects', payload: { address: '1 W Century Dr #17B' } }),
      unitDiffers: addrTextCandidate('1 W Century Dr #17C', '1 W Century Dr #17D'),
    }));
    assert.equal(r.dups, 0); assert.equal(r.roles, 0);
    assert.equal(r.capByIdOther && r.capByIdOther.id, 'p2', 'matched by its own id (#17D), never #17C');
    assert.equal(r.capText, null, 'a stated different unit is not a candidate');
    assert.equal(r.unitDiffers, false);
    // two signed-doc closings with identical building text but different property ids: two deals to log, never one merged on text
    await load(page, { esign_envelopes: [
      { id: 'e1', source: 'docusign', envelope_id: 'E1', doc_name: 'Fully Executed 1999 Century Park E', property_id: 'ad27b7f4', completed_at: '2026-01-02' },
      { id: 'e2', source: 'docusign', envelope_id: 'E2', doc_name: 'Fully Executed 1999 Century Park E', property_id: '9693b173', completed_at: '2026-01-03' }] });
    const n = await page.evaluate(() => closedDealsToLog().length);
    assert.equal(n, 2, 'one deal per unit');
  });
});

test('a listing and a prospect with the same property id are one house, however the address is written', async () => {
  await withPage(async (page) => {
    await load(page, {
      listings: [{ id: 'b24e05e1', address: '940 N Tigertail Rd', property_id: 'a7fe6b11' }],
      prospects: [{ id: '30fb8fec', address: '940 North Tigertail Road, Los Angeles, CA 90049', property_id: 'a7fe6b11' }],
    });
    const r = await page.evaluate(() => ({
      roles: findRoleGroups().length, dups: findDuplicateGroups().length,
      sameIds: sameHouseIds(DATA.listings[0], DATA.prospects[0]),
      cap: captureMatchExisting({ table: 'prospects', payload: { address: 'Tigertail (typed differently)', property_id: 'a7fe6b11' } }),
    }));
    assert.equal(r.roles, 1); assert.equal(r.dups, 0);
    assert.equal(r.sameIds, true);
    assert.equal(r.cap && r.cap.id, '30fb8fec', 'matched by property id although the text shares nothing');
    // a signed closing doc already anchored to that property is not a new "closed deal to log"
    await load(page, {
      transactions: [{ id: 't1', address: '940 N Tigertail Rd', property_id: 'a7fe6b11' }],
      esign_envelopes: [{ id: 'e1', source: 'docusign', envelope_id: 'E1', doc_name: 'Fully Executed 100 Different Words Ln', property_id: 'a7fe6b11', completed_at: '2026-01-02' }] });
    assert.equal(await page.evaluate(() => closedDealsToLog().length), 0);
  });
});

test('same address text but different property ids stay two; no id = unknown, never merged on text', async () => {
  await withPage(async (page) => {
    await load(page, { prospects: [
      { id: 'p1', address: '12 Oak Ln', property_id: 'AAA' },
      { id: 'p2', address: '12 Oak Ln', property_id: 'BBB' }] });
    const r = await page.evaluate(() => ({
      sameIds: sameHouseIds(DATA.prospects[0], DATA.prospects[1]),
      dups: findDuplicateGroups().length,
      cap: captureMatchExisting({ table: 'prospects', payload: { address: '12 Oak Ln', property_id: 'CCC' } }),
      unknown: sameHouseIds({ property_id: null }, { property_id: 'AAA' }),
    }));
    assert.equal(r.sameIds, false); assert.equal(r.dups, 0);
    assert.equal(r.cap, null, 'payload id differs from both, so text cannot match');
    assert.equal(r.unknown, null);
    // an envelope with a different property id and the same text as a closed deal is still listed, tagged only as a possible match
    await load(page, {
      transactions: [{ id: 't1', address: '12 Oak Ln', property_id: 'AAA' }],
      esign_envelopes: [{ id: 'e1', source: 'docusign', envelope_id: 'E1', doc_name: 'Fully Executed 12 Oak Ln', property_id: 'BBB', completed_at: '2026-01-02' }] });
    assert.equal(await page.evaluate(() => closedDealsToLog().length), 1, 'different property id is a different deal');
    // no id on the envelope: text only proposes a possible match, still listed
    await load(page, {
      transactions: [{ id: 't1', address: '12 Oak Ln', property_id: 'AAA' }],
      esign_envelopes: [{ id: 'e1', source: 'docusign', envelope_id: 'E1', doc_name: 'Fully Executed 12 Oak Ln', completed_at: '2026-01-02' }] });
    const d = await page.evaluate(() => closedDealsToLog());
    assert.equal(d.length, 1); assert.ok(d[0].possible.includes('12 Oak Ln'), 'tagged as possible match');
    // passed-on exclusion follows property_id, not text
    const props = await page.evaluate(() => {
      DATA.buyers = [{ id: 'b1', name: 'B', areas: 'Brentwood' }];
      DATA.listings = [{ id: 'l1', address: '12 Oak Ln', property_id: 'AAA', price_num: 1000000 }, { id: 'l2', address: '12 Oak Ln', property_id: 'BBB', price_num: 1000000 }];
      DATA.offmarket = [];
      try { return buildProposals('buyers', 'b1', {}, { AAA: 1 }).map(x => x.target_id); } catch (e) { return 'ERR ' + e.message; }
    });
    assert.ok(Array.isArray(props), String(props));
    assert.ok(!props.includes('l1'), 'house AAA was passed on');
  });
});
