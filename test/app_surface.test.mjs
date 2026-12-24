// The nightly check only covers what is in its list. This fails when index.html uses a table, column list,
// function or argument that the committed list lacks: regenerate the list and the SQL (see README.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { derive, listOf, toSql } from '../tools/app_surface.mjs';
import { app } from './_lib.mjs';

const list = JSON.parse(readFileSync(new URL('./app_surface.json', import.meta.url), 'utf8'));
const missing = (src) => {
  const have = new Set(list.map((r) => JSON.stringify(r)));
  return listOf(derive(src)).filter((r) => !have.has(JSON.stringify(r))).map((r) => r.kind + ' ' + r.object);
};

test('every object index.html uses is in the app_surface list', () => {
  assert.deepEqual(missing(app), [], 'run: node tools/app_surface.mjs --list, then --sql, and apply at deploy');
});

test('a new read or function call is caught', () => {
  assert.deepEqual(missing(app + "\n<script>sb.from('sample_table').select('id'); sb.rpc('fn_sample', { p_a: 1 });</script>"), ['table_read sample_table', 'rpc fn_sample']);
});

test('calls written inside comments are ignored', () => {
  assert.deepEqual(derive("/* see sb.rpc('fn_old') */\n  // sb.from('old_table').select('id')\n"), []);
});

test('the SQL replaces the table in one transaction and keeps skip marks', () => {
  const sql = toSql(derive(app), 'v0.0.0');
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /delete from public\.app_surface;/);
  assert.match(sql, /where skip_run/);
  assert.match(sql, /^commit;$/m);
});
