import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT } from './_lib.mjs';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { scanFiles, scanText, trackedFiles } from '../tools/real_data_rules.mjs';

test('no tracked file holds a real-looking email, phone, parcel number, street address or copied record', () => {
  const hits = scanFiles(ROOT, trackedFiles(ROOT));
  assert.deepEqual(hits.map((h) => `${h.path}:${h.line} ${h.rule}`), []);
});

// Values are assembled from pieces so this file does not trip its own rules.
test('the rules catch each shape', () => {
  const j = (...p) => p.join('');
  const bad = {
    email: j('someone', '@', 'mailhost.net'),
    phone: j('(310) ', '867-', '4321'),
    'parcel number': j('4411-', '022-', '013'),
    'street address': j('1234 Quillfeather ', 'Ave'),
    'note says the data is from live records': j('built from rec', 'ords of two buyers'),
  };
  for (const [rule, value] of Object.entries(bad)) {
    assert.ok(scanText('test/x.mjs', 'const v = "' + value + '";').some((h) => h.rule === rule), rule);
  }
  const fine = 'a@example.com 310-555-0100 100 Example St 0000-000-000';
  assert.deepEqual(scanText('test/x.mjs', fine), []);
});

// The names check, run on a throwaway repo with invented names.
test('the names check is not fooled by joins, accents or line breaks, and never prints the name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'names-'));
  const repo = join(dir, 'repo');
  mkdirSync(join(repo, 'tools'), { recursive: true });
  for (const f of ['check_no_real_data.mjs', 'real_data_rules.mjs', 'real_data_allow.txt']) copyFileSync(join(ROOT, 'tools', f), join(repo, 'tools', f));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: repo });
  writeFileSync(join(dir, 'names.txt'), 'Zorvan Quillby\nQuillby\nRen\u00e9e\nO\u0027Brennox\n');
  const lines = ['Zorvan_Quillby', 'zorvanQuillby', 'Zorvan', 'Quillby', 'the Quillbys', 'Renee', 'O\u2019Brennox', 'Dear\\nQuillby'];
  writeFileSync(join(repo, 'a.txt'), lines.join('\n') + '\n');
  writeFileSync(join(repo, 'quillby notes.txt'), 'nothing\n');
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'made-up');
  const run = (...a) => spawnSync(process.execPath, [join(repo, 'tools', 'check_no_real_data.mjs'), join(dir, 'names.txt'), ...a], { encoding: 'utf8' });
  const r = run();
  assert.equal(r.status, 1);
  for (const n of [1, 2, 4, 5, 6, 7, 8]) assert.match(r.stdout, new RegExp('a\\.txt:' + n + ':'), 'line ' + n);
  assert.match(r.stdout, /a\.txt:3-4:/);
  assert.doesNotMatch(r.stdout + r.stderr, /quillby|brennox|zorvan|ren.e/i);
  assert.equal(run('--range').status, 2);
});
