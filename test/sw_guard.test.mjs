// sw.js: keeps only direct responses, and a notification tap stays inside the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { sw } from './_lib.mjs';
const SCOPE = 'https://app.test/spiro-os/';
function load() {
  const on = {}, puts = [], opened = [];
  let answer;
  const cache = { match: async () => undefined, put: (r) => puts.push(r.url), addAll: async () => {} };
  const self = { registration: { scope: SCOPE }, addEventListener: (k, f) => { on[k] = f; }, clients: { matchAll: async () => [], openWindow: async (u) => opened.push(u) } };
  vm.runInNewContext(sw, { self, URL, caches: { open: async () => cache }, fetch: async () => answer, location: { origin: 'https://app.test' }, Request: class {} });
  return { on, puts, opened, answer: (a) => { answer = a; } };
}
async function get(w, res) {
  w.answer(Object.assign({ ok: true, clone() { return this; } }, res));
  let p; w.on.fetch({ request: { url: SCOPE + 'index.html', method: 'GET' }, respondWith: (x) => { p = x; } });
  await p;
}
test('a redirected response is not kept', async () => {
  const w = load();
  await get(w, { redirected: false }); assert.equal(w.puts.length, 1);
  await get(w, { redirected: true }); assert.equal(w.puts.length, 1);
});
test('a notification tap opens only the app', async () => {
  const w = load();
  const tap = async (url) => { let p; w.on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (x) => { p = x; } }); await p; };
  await tap('./#alert=listings:abc'); await tap('https://elsewhere.test/x');
  assert.deepEqual(w.opened, [SCOPE + '#alert=listings:abc', SCOPE]);
});
