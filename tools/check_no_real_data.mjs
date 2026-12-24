// Run before EVERY push:
//   node tools/check_no_real_data.mjs /tmp/names.txt [--range origin/main..HEAD]
// names.txt: one name (or phrase) per line, made from the database just before the push and deleted after.
// It must never be stored in this repo. Output is file:line and counts only, never the name.
// tools/real_data_allow.txt: a generic word per line that is also a name, or
// "line <path> <hash>" for one exact line the app needs (the hash is printed with --hashes).
// Exit 0 clean, 1 hits, 2 could not check (treat as a failed check).
import { readFileSync, realpathSync } from 'node:fs';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { trackedFiles, scanFiles } from './real_data_rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const fail = (msg) => { console.error('check_no_real_data: ' + msg); process.exit(2); };
const showHashes = args.includes('--hashes');
const at = args.indexOf('--range');
const range = at === -1 ? null : args[at + 1];
const namesPath = args.find((a, i) => !a.startsWith('--') && (at === -1 || i !== at + 1));
if (!namesPath) fail('give the path of the names file');

const list = (p) => readFileSync(p, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
let names, allow;
try {
  if ((realpathSync(namesPath) + sep).startsWith(realpathSync(ROOT) + sep)) fail('the names file is inside the repo; move it to /tmp');
  names = list(namesPath);
  allow = list(join(ROOT, 'tools', 'real_data_allow.txt'));
} catch (e) { fail('cannot read a list (' + e.code + ')'); }

const words = new Set(allow.filter((a) => !a.startsWith('line ')).map((a) => a.toLowerCase()));
const okLines = new Set(allow.filter((a) => a.startsWith('line ')));
const tokens = [...new Set(names.map((s) => s.toLowerCase()))].filter((s) => s.length > 1 && !words.has(s));
if (!tokens.length) fail('the names file has no usable names');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
const rx = new RegExp('(?<![\\p{L}\\p{N}])(?:' + tokens.map(esc).join('|') + ')(?![\\p{L}\\p{N}])', 'giu');
const key = (path, line) => `line ${path} ${createHash('sha256').update(line.trim()).digest('hex').slice(0, 16)}`;

const found = new Map();   // "where" -> number of matches
function look(where, path, line) {
  const n = (line.match(rx) || []).length;
  if (n && !okLines.has(key(path, line))) found.set(where, { n: (found.get(where)?.n || 0) + n, key: key(path, line) });
}

const files = trackedFiles(ROOT).filter((p) => p !== 'tools/real_data_allow.txt');
for (const p of files) {
  look(`${p} (file name)`, p, p);
  let text;
  try { text = readFileSync(join(ROOT, p), 'utf8'); } catch { continue; }
  if (text.includes('\0')) continue;
  text.split('\n').forEach((line, i) => look(`${p}:${i + 1}`, p, line));
}

// What a push would send besides the final files: commit messages and every added line on the way.
if (range) {
  let log;
  try { log = execFileSync('git', ['log', '-p', '--no-color', '--format=%x01%h%n%B%x02', range, '--'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }); }
  catch { fail('cannot read the commit range'); }
  for (const block of log.split('\x01').slice(1)) {
    const [head, patch = ''] = block.split('\x02');
    const id = head.split('\n')[0];
    head.split('\n').slice(1).forEach((l) => look(`commit ${id} message`, 'commit', l));
    let path = '';
    for (const l of patch.split('\n')) {
      if (l.startsWith('+++ ')) path = l.slice(6);
      else if (l.startsWith('+') && path !== 'tools/real_data_allow.txt') look(`commit ${id} adds to ${path}`, path, l.slice(1));
    }
  }
}

const shape = scanFiles(ROOT, files);
let total = 0;
for (const [where, v] of found) { total += v.n; console.log(`${where}: ${v.n}` + (showHashes ? `  [${v.key}]` : '')); }
for (const h of shape) console.log(`${h.path}:${h.line}: ${h.rule}`);
console.log(`name matches: ${total} in ${found.size} places; shape findings: ${shape.length}`);
process.exit(total || shape.length ? 1 : 0);
