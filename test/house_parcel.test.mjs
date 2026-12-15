// Headless test: house page opens by house id and shows the Parcel section (packet house_parcel, HP-APP 1-9, v5.259.0).
// Usage: APP=/path/to/index.html node test/house_parcel.test.mjs   (PLAYWRIGHT_CHROMIUM_PATH optional)
// Every rpc answer is mocked from test/fixtures/house_parcel/*.json (shapes copied from the function output; owner names are "TEST OWNER").
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const fx = (n) => JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/house_parcel/' + n + '.json', import.meta.url)), 'utf8'));
const FX = { memory: fx('memory'), timeline: fx('timeline'), ok: fx('parcel_ok'), empty: fx('parcel_empty'), multi: fx('parcel_multi'), other: fx('parcel_other_house'), several: fx('candidates_several') };
const LIND = '64e91e25-e6d9-4c25-b421-9af18a5a81a6';

const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
// Stub FIRST: a chainable no-op client, with rpc() and from('events').insert() recording what the page sends.
await page.addInitScript((FX) => {
  const chain = new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : chain, apply: () => chain });
  window.__rpc = []; window.__events = []; window.__over = {};
  const answer = (name, args) => {
    const o = window.__over[name];
    if (o !== undefined) return typeof o === 'function' ? o(args) : o;
    switch (name) {
      case 'fn_house_memory': case 'fn_house_memory_id': return { data: FX.memory, error: null };
      case 'fn_house_timeline': case 'fn_house_timeline_id': return { data: FX.timeline, error: null };
      case 'fn_house_parcel': return { data: FX.ok, error: null };
      case 'fn_house_candidates': return { data: FX.several, error: null };
      default: return { data: null, error: null };
    }
  };
  const client = new Proxy(chain, { get: (t, k) => {
    if (k === 'rpc') return (name, args) => { window.__rpc.push({ name, args: args || {} }); return Promise.resolve(answer(name, args || {})); };
    if (k === 'from') return (tbl) => tbl === 'events' ? { insert: (row) => { window.__events.push(row); return Promise.resolve({ error: null }); } } : chain;
    return k === 'then' ? undefined : chain;
  } });
  window.supabase = { createClient: () => client }; window.__client = client;
}, FX);
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof openHousePage === 'function' && typeof DATA === 'object');
// the page's own supabase.js replaces window.supabase after our stub; swap the app's client for the recording one (same move as the other app_* tests)
await page.evaluate(() => { sb = window.__client; document.getElementById('screen-app').style.display = 'block'; /* signed-out boot hides the app screen; layout checks need it laid out */ });

const reset = () => page.evaluate(() => { window.__rpc = []; window.__events = []; window.__over = {}; window.__x = undefined; });
const calls = () => page.evaluate(() => window.__rpc.filter(c => c.name !== 'fn_app_switches').map(c => c.name));
const body = () => page.evaluate(() => document.getElementById('house-body').innerText);
const settle = () => page.waitForTimeout(150);
const labels = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map(e => e.textContent.trim()), sel);

// ---- HP-APP 1. Switch off: today's page, exactly two text rpcs, no Parcel ----
await reset();
await page.evaluate(() => { window.SWITCHES = {}; openHousePage('1605 Lindamere Pl'); });
await settle();
{
  const c = await page.evaluate(() => window.__rpc.filter(c => c.name !== 'fn_app_switches'));
  assert.deepEqual(c.map(x => x.name), ['fn_house_memory', 'fn_house_timeline'], '1: switch off calls only the two text functions');
  assert.ok(c.every(x => x.args.p_address === '1605 Lindamere Pl'), '1: both carry p_address');
  assert.deepEqual(await labels('#house-body .flabel'), ['Memory', 'Timeline'], '1: no Parcel label with the switch off');
  assert.equal(await page.evaluate(() => document.getElementById('hp-parcel')), null, '1: no parcel element');
  // the caller on the listing page passes the id, but with the switch off it must still use the text path
  await reset();
  await page.evaluate((id) => { openHouse(id, '1605 Lindamere Pl'); }, LIND); await settle();
  assert.deepEqual(await calls(), ['fn_house_memory', 'fn_house_timeline'], '1: openHouse with the switch off is the old page');
}

// ---- HP-APP 2. Opens by id: three id functions, none carries an address, title is the record's ----
await reset();
await page.evaluate((id) => { window.SWITCHES = { house_parcel: true }; openHouse(id, 'ANY TEXT'); }, LIND);
await settle();
{
  const c = await page.evaluate(() => window.__rpc.filter(c => c.name !== 'fn_app_switches'));
  assert.deepEqual(c.map(x => x.name).sort(), ['fn_house_memory_id', 'fn_house_parcel', 'fn_house_timeline_id'], '2: the three id functions');
  assert.ok(c.every(x => x.args.p_property_id === LIND), '2: each with the house id');
  assert.ok(c.every(x => !('p_address' in x.args)), '2: no call carries p_address');
  assert.ok(!c.some(x => x.name === 'fn_house_candidates'), '2: candidates not asked when the id is known');
  const title = await page.evaluate(() => document.getElementById('house-title').textContent);
  assert.equal(title, '1605 Lindamere Pl', '2: title is the record address'); assert.ok(!/ANY TEXT/.test(title));
}

// ---- HP-APP 7 (id path). One house.opened row carrying the house ----
{
  const ev = await page.evaluate(() => window.__events.filter(e => e.event_type === 'house.opened'));
  assert.equal(ev.length, 1, '7: exactly one house.opened per open');
  assert.equal(ev[0].property_id, LIND, '7: property_id column is the house id');
  assert.equal(ev[0].entity_type, 'properties'); assert.equal(ev[0].entity_id, LIND);
  assert.equal(ev[0].meta.via, 'id'); assert.equal(ev[0].meta.parcel, 'ok');
  assert.ok(!('target_address' in ev[0].meta), '7: no address text handed to the events trigger');
}

// ---- HP-APP 3. Parcel renders between Memory and Timeline, values exact ----
{
  assert.deepEqual(await labels('#house-body .flabel'), ['Memory', 'Parcel', 'Timeline'], '3: section order');
  const l = await labels('#hp-parcel .hp-l');
  assert.deepEqual(l, ['Parcel number', 'Lot size', 'Year built', 'Use', 'Beds / baths', 'Home size', 'Assessed value', 'Last changed hands', 'Zoning', 'Owner of record', 'Owned for'], '3: eleven labels in order');
  const t = await body();
  for (const s of ['4370-010-020', '15,782 sq ft (0.36 acres)', '1965', 'Residential · Single', '5 bed / 5 bath', '4,502 sq ft', '$4,080,710 (2026 tax roll)',
    'Between Jul 2005 and Jun 2006', 'Not on file yet', 'TEST OWNER', 'About 21 years', 'County estimate from the tax roll. The county record carries no sale date or price.', 'County record · checked Sep 12, 2026'])
    assert.ok(t.includes(s), '3: shows "' + s + '"');
}

// ---- HP-APP 4. Empty state: never a blank ----
await reset();
await page.evaluate((e) => { window.__over.fn_house_parcel = { data: e, error: null }; window.SWITCHES = { house_parcel: true }; openHouse('395f4a3e-7f69-4410-b76f-2ff63087aa21', '2433 28th St #B'); }, FX.empty);
await settle();
{
  assert.deepEqual((await labels('#house-body .flabel')), ['Memory', 'Parcel', 'Timeline'], '4: Parcel label present');
  const sec = await page.evaluate(() => document.getElementById('hp-parcel').innerText);
  assert.ok((sec.match(/Not on county record/g) || []).length >= 8, '4: "Not on county record" at least 8 times');
  assert.ok((sec.match(/Not on file yet/g) || []).length >= 1, '4: "Not on file yet" at least once');
  const blanks = await page.evaluate(() => [...document.querySelectorAll('#hp-parcel .hp-v')].filter(e => e.textContent.trim().length === 0).length);
  assert.equal(blanks, 0, '4: no empty value node');
  assert.ok(!/undefined|null|NaN/.test(await body()), '4: no undefined/null/NaN on the page');
  assert.equal((await page.evaluate(() => window.__events.filter(e => e.event_type === 'house.opened')))[0].meta.parcel, 'no_parcel');
}

// ---- HP-APP 5. Twins: a pick list, never a merge ----
await reset();
await page.evaluate(() => { window.SWITCHES = { house_parcel: true }; openHouse(null, '1501 Beverly Dr'); });
await settle();
{
  assert.ok((await body()).includes('3 houses match this address'), '5: says 3 houses match');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.hp-pick').length), 3, '5: three pick rows');
  assert.deepEqual(await calls(), ['fn_house_candidates'], '5: only the candidates call so far');
  assert.equal((await page.evaluate(() => window.__events)).length, 0, '5: no event for a pick list');
  await page.evaluate(() => document.querySelectorAll('.hp-pick')[1].click());
  await settle();
  const c = await page.evaluate(() => window.__rpc.filter(c => c.name.startsWith('fn_house_') && c.name !== 'fn_house_candidates'));
  assert.deepEqual(c.map(x => x.name).sort(), ['fn_house_memory_id', 'fn_house_parcel', 'fn_house_timeline_id'], '5: row tap opens by id');
  assert.ok(c.every(x => x.args.p_property_id === 'c1000000-0000-0000-0000-000000000002' && !('p_address' in x.args)), '5: that candidate id only');
  // ---- HP-APP 7 (address path) ----
  const ev = await page.evaluate(() => window.__events.filter(e => e.event_type === 'house.opened'));
  assert.equal(ev.length, 1, '7: one event after the pick'); assert.equal(ev[0].property_id, 'c1000000-0000-0000-0000-000000000002');
  assert.equal(ev[0].entity_id, ev[0].property_id); assert.equal(ev[0].entity_type, 'properties');
  assert.equal(ev[0].meta.via, 'id', '7: the pick row opens by id');
}
// one address that resolves to a single house: via = address
await reset();
await page.evaluate((id) => { window.__over.fn_house_candidates = { data: { state: 'one', property_id: id, candidates: [{ property_id: id }] }, error: null }; window.SWITCHES = { house_parcel: true }; openHouse(null, '1605 Lindamere Pl'); }, LIND);
await settle();
{
  const ev = await page.evaluate(() => window.__events.filter(e => e.event_type === 'house.opened'));
  assert.equal(ev.length, 1); assert.equal(ev[0].meta.via, 'address', '7: via address when only text was known'); assert.equal(ev[0].property_id, LIND);
  assert.ok(!('target_address' in ev[0].meta));
}

// ---- HP-APP 6. No match ----
await reset();
await page.evaluate(() => { window.__over.fn_house_candidates = { data: { state: 'none', candidates: [] }, error: null }; window.SWITCHES = { house_parcel: true }; openHouse(null, '99999 Nowhere St'); });
await settle();
{
  assert.ok((await body()).includes('No house record for this address yet.'), '6: message');
  assert.deepEqual(await calls(), ['fn_house_candidates'], '6: no id calls');
  assert.equal((await page.evaluate(() => window.__events)).length, 0, '6: no event');
}

// ---- HP-APP 8. Phone width ----
await page.setViewportSize({ width: 390, height: 844 });
for (const [name, data] of [['ok', FX.ok], ['multi', FX.multi]]) {
  await reset();
  await page.evaluate(([d, id]) => { window.__over.fn_house_parcel = { data: d, error: null }; window.SWITCHES = { house_parcel: true }; openHouse(id, 'x'); }, [data, LIND]);
  await settle();
  const r = await page.evaluate(() => {
    const out = { sw: document.documentElement.scrollWidth, overflow: 0, stacked: 0, rows: 0, unlaid: 0 };
    document.querySelectorAll('#hp-parcel .hp-row').forEach(row => {
      if (row.offsetParent === null) return; /* rows behind "Show N more" are not on screen yet */
      out.rows++; if (!(row.getBoundingClientRect().width > 100)) out.unlaid++;
      const l = row.querySelector('.hp-l'), v = row.querySelector('.hp-v');
      [row, l, v].forEach(el => { if (el.scrollWidth > el.clientWidth + 1) out.overflow++; });
      if (l.getBoundingClientRect().bottom <= v.getBoundingClientRect().top + 0.5) out.stacked++;
    });
    return out;
  });
  assert.equal(r.unlaid, 0, '8 ' + name + ': the rows are really laid out (not hidden)'); assert.ok(r.rows >= 11, '8 ' + name + ': rows found');
  assert.ok(r.sw <= 390, '8 ' + name + ': no sideways scroll (scrollWidth ' + r.sw + ')');
  assert.equal(r.overflow, 0, '8 ' + name + ': every row fits'); assert.equal(r.stacked, r.rows, '8 ' + name + ': labels sit above values');
  if (name === 'multi') {
    const vis = () => page.evaluate(() => [...document.querySelectorAll('#hp-parcel .hp-ph')].filter(e => e.offsetParent !== null).length);
    assert.equal(await vis(), 3, '8: 3 of 5 parcels visible');
    const btn = await page.evaluate(() => { const b = [...document.querySelectorAll('#hp-parcel button')].find(b => /Show 2 more/.test(b.textContent)); return b ? b.getBoundingClientRect().height : 0; });
    assert.ok(btn >= 44, '8: "Show 2 more" is there and at least 44px tall');
    await page.evaluate(() => [...document.querySelectorAll('#hp-parcel button')].find(b => /Show 2 more/.test(b.textContent)).click());
    assert.equal(await vis(), 5, '8: tap shows all 5');
    assert.equal((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, true);
  }
}
await reset();
await page.evaluate(() => { window.SWITCHES = { house_parcel: true }; openHouse(null, '1501 Beverly Dr'); });
await settle();
{
  const hs = await page.evaluate(() => [...document.querySelectorAll('.hp-pick')].map(e => e.getBoundingClientRect().height));
  assert.equal(hs.length, 3); assert.ok(hs.every(h => h >= 44), '8: pick rows at least 44px tall (' + hs.join(',') + ')');
}
await page.setViewportSize({ width: 1000, height: 900 });

// ---- HP-APP 9a. Hostile text is shown literally ----
await reset();
await page.evaluate(([ok, id]) => {
  const j = JSON.parse(JSON.stringify(ok)); j.house_facts[0].value = '<img src=x onerror=window.__x=1>'; j.parcels[0].facts[0].value = '"><script>window.__x=2</script>';
  window.__over.fn_house_parcel = { data: j, error: null }; window.SWITCHES = { house_parcel: true }; openHouse(id, 'x');
}, [FX.ok, LIND]);
await settle();
{
  assert.equal(await page.evaluate(() => window.__x), undefined, '9a: nothing ran');
  const t = await body(); assert.ok(t.includes('<img src=x onerror=window.__x=1>') && t.includes('"><script>window.__x=2</script>'), '9a: shown literally');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#hp-parcel img, #hp-parcel script').length), 0);
}
// ---- HP-APP 9b. Parcel fails: the rest still shows, Retry works ----
await reset();
await page.evaluate((id) => { window.__over.fn_house_parcel = { data: null, error: { message: 'boom' } }; window.SWITCHES = { house_parcel: true }; openHouse(id, 'x'); }, LIND);
await settle();
{
  const t = await body();
  assert.ok(t.includes('Couldn\'t load the parcel record.'), '9b: message');
  assert.ok(t.includes('You sold this') && t.includes('Listing · Active'), '9b: Memory and Timeline still render');
  assert.ok(!t.includes('boom'), '9b: no raw error text');
  const n0 = await page.evaluate(() => window.__rpc.filter(c => c.name === 'fn_house_parcel').length);
  await page.evaluate((ok) => { window.__over.fn_house_parcel = { data: ok, error: null }; [...document.querySelectorAll('#hp-parcel button')].find(b => /Retry/.test(b.textContent)).click(); }, FX.ok);
  await settle();
  assert.equal(await page.evaluate(() => window.__rpc.filter(c => c.name === 'fn_house_parcel').length), n0 + 1, '9b: Retry calls fn_house_parcel again');
  assert.ok((await body()).includes('15,782 sq ft (0.36 acres)'), '9b: parcel shows after Retry');
}
// ---- HP-APP 9c. Parcel number of another house: a note and a link by id ----
await reset();
await page.evaluate(([o, id]) => { window.__over.fn_house_parcel = { data: o, error: null }; window.SWITCHES = { house_parcel: true }; openHouse(id, 'x'); }, [FX.other, '11111111-1111-1111-1111-111111111111']);
await settle();
{
  assert.ok((await body()).includes('belongs to a different house'), '9c: note shown');
  await reset();
  await page.evaluate(() => { [...document.querySelectorAll('#hp-parcel .hp-warn a')].find(a => /Open that house/.test(a.textContent)).click(); });
  await settle();
  const c = await page.evaluate(() => window.__rpc.filter(c => c.name !== 'fn_app_switches'));
  assert.ok(c.length >= 3 && c.every(x => x.args.p_property_id === FX.other.apn_note.property_id && !('p_address' in x.args)), '9c: the link opens the other house by id, never by address');
}

assert.deepEqual(errs, [], 'page errors: ' + errs.join('; '));
await browser.close();
console.log('house_parcel: HP-APP 1-9 pass');
