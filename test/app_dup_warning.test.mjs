// Headless test: duplicate-address warning compares property_id, not text.
// Usage: APP=/path/to/index.html node app_dup_warning.test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const APP = process.env.APP || fileURLToPath(new URL('../index.html', import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
// Stub FIRST: chainable no-op supabase client.
await page.addInitScript(() => {
  const chain = new Proxy(function () {}, {
    get: (t, k) => k === 'then' ? undefined : chain,
    apply: () => chain,
  });
  window.supabase = { createClient: () => chain };
});
await page.goto(pathToFileURL(APP).href);
await page.waitForFunction(() => typeof findDuplicateGroups === 'function' && typeof DATA === 'object');

const run = (fx) => page.evaluate((fx) => {
  Object.keys(fx).forEach(k => { DATA[k] = fx[k]; });
  dupExpanded = true; rolesExpanded = true;
  return { dups: findDuplicateGroups().length, roles: findRoleGroups().length, html: duplicatesBannerHtml() };
}, fx);
const empty = { offmarket: [], listings: [], prospects: [], transactions: [] };

// 1. Tigertail: listing + prospect, same property_id, different roles -> grouped, no warning
let r = await run({ ...empty,
  listings: [{ id: 'b24e05e1', address: '940 N Tigertail Rd', property_id: 'a7fe6b11' }],
  prospects: [{ id: '30fb8fec', address: '940 N Tigertail Rd, Los Angeles, CA 90049', property_id: 'a7fe6b11' }] });
assert.equal(r.dups, 0, 'Tigertail must not be a duplicate');
assert.equal(r.roles, 1, 'Tigertail must be one grouped house');
assert.ok(!r.html.includes('⚠') && !r.html.includes('9888') && !r.html.includes('more than one record'), 'no warning');
assert.ok(r.html.includes('Listing') && r.html.includes('Prospect'), 'both roles shown');

// 2. 17C / 17D: different property_ids -> nothing
r = await run({ ...empty, prospects: [
  { id: 'p1', address: '1 W Century Dr #17C', property_id: 'ad27b7f4' },
  { id: 'p2', address: '1 W Century Dr #17D', property_id: '9693b173' }] });
assert.equal(r.dups, 0); assert.equal(r.roles, 0); assert.equal(r.html, '', 'nothing rendered');

// 3. True duplicate: same property_id, same role -> warning
r = await run({ ...empty, prospects: [
  { id: 'p1', address: '12 Oak Ln', property_id: 'zzz' },
  { id: 'p2', address: '12 Oak Lane', property_id: 'zzz' }] });
assert.equal(r.dups, 1); assert.ok(r.html.includes('appears on more than one record') || r.html.includes('appear on more than one record'));

// 4. No property_id: identical text, never flagged
r = await run({ ...empty, prospects: [
  { id: 'p1', address: '5 Elm St', property_id: null }, { id: 'p2', address: '5 Elm St' }],
  listings: [{ id: 'l1', address: '5 Elm St', property_id: null }] });
assert.equal(r.dups, 0); assert.equal(r.roles, 0); assert.equal(r.html, '');

// 5. Listing + its own escrow (source_listing_id) is one deal: no warning, no role group
r = await run({ ...empty, listings: [{ id: 'L', address: '9 Pine', property_id: 'q' }],
  transactions: [{ id: 'T', address: '9 Pine', property_id: 'q', source_listing_id: 'L' }] });
assert.equal(r.dups, 0); assert.equal(r.roles, 0);

assert.deepEqual(errs, [], 'page errors: ' + errs.join('; '));
await browser.close();
console.log('app_dup_warning: all 5 cases pass');
