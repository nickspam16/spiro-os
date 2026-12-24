import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT } from './_lib.mjs';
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
