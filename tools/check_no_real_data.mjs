// Run before EVERY push:
//   node tools/check_no_real_data.mjs /tmp/names.txt [--range origin/main..HEAD]
// names.txt: one name (or phrase) per line, made from the database just before the push and deleted after.
// It must never be stored in this repo. Output is file:line and counts only, never the name.
// Not covered: binary files (images, PDFs), branch and tag names, a single name split in two, nicknames.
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
if (at !== -1 && (!range || range.startsWith('--'))) fail('--range needs a value such as origin/main..HEAD');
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
// Accents, curly apostrophes and escapes written into source must not hide a name.
const fold = (s) => s.replace(/%2C/gi, ',').replace(/\\(?:[ntr]|u[0-9a-fA-F]{4})|%20|&nbsp;/g, ' ').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u2018\u2019\u02bc]/g, "'");
const tokens = [...new Set(names.map((s) => fold(s).toLowerCase()))].filter((s) => s.length > 1 && !words.has(s));
if (!tokens.length) fail('the names file has no usable names');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A phrase matches however its words are joined (space, _, -, .); a name of 4+ letters also matches its plural.
const one = (t) => t.split(/[\s._-]+/).filter(Boolean).map((w) => esc(w).replace(/'/g, "'?")).join('[\\s._+-]*') + (/\p{L}{4}$/u.test(t) ? '(?:s)?' : '');
// A full name is also looked for as "Last, First".
const lastFirst = (t) => { const w = t.split(/[\s._-]+/).filter(Boolean); return w.length > 1 && !t.includes(',') ? [one(w[w.length - 1]) + '\\s*,\\s*' + one(w.slice(0, -1).join(' '))] : []; };
const rx = new RegExp('(?<!\\p{L})(?:' + tokens.flatMap((t) => [one(t), ...lastFirst(t)]).join('|') + ')(?!\\p{L})', 'giu');
// Matches in one line: as written, without apostrophes, and with camelCase split.
const count = (line) => {
  const f = fold(line);
  return Math.max(...[f, f.replace(/'/g, ''), f.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')].map((v) => (v.match(rx) || []).length));
};
const key = (path, line) => `line ${path} ${createHash('sha256').update(line.trim()).digest('hex').slice(0, 16)}`;

const found = new Map();   // "where" -> number of matches
// Comment marks at the joint are dropped, so a name continued onto the next comment line is still one name.
const opening = /^\s*(?:(?:\/\/+|\/\*+|\*+\/?|#+|--+|<!--|>+)\s*)*/;
const closing = /\s*(?:\*\/|-->)?\s*$/;
const crosses = (a, b) => {
  const head = fold(a.replace(closing, ''));
  return [...(head + ' ' + fold(b.replace(opening, ''))).matchAll(rx)].filter((m) => m.index < head.length && m.index + m[0].length > head.length + 1).length;
};
function add(where, path, line, n) {
  if (n > 0 && !okLines.has(key(path, line))) found.set(where, { n: (found.get(where)?.n || 0) + n, key: key(path, line) });
}
const look = (where, path, line) => add(where, path, line, count(line));

const files = trackedFiles(ROOT).filter((p) => p !== 'tools/real_data_allow.txt');
// A path that itself holds a name is never printed.
const label = (p) => (count(p) ? `[tracked file ${trackedFiles(ROOT).indexOf(p) + 1} of git ls-files, path hidden]` : p);
let binary = 0;
for (const p of files) {
  look(`${label(p)} (file name)`, p, p);
  let text;
  try { text = readFileSync(join(ROOT, p), 'utf8'); } catch { continue; }
  if (text.includes('\0')) { binary++; continue; }
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    look(`${label(p)}:${i + 1}`, p, line);
    const next = lines[i + 1];   // a full name broken over two lines
    if (next !== undefined) add(`${label(p)}:${i + 1}-${i + 2}`, p, line, crosses(line, next));
  });
}

// What a push would send besides the final files: commit messages and every added line on the way.
if (range) {
  let log;
  try { log = execFileSync('git', ['log', '-p', '--no-color', '--diff-merges=first-parent', '--format=%x01%h%n%an <%ae>%n%cn <%ce>%n%B%x02', range, '--'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }); }
  catch { fail('cannot read the commit range'); }
  for (const block of log.split('\x01').slice(1)) {
    const [head, patch = ''] = block.split('\x02');
    const id = head.split('\n')[0];
    head.split('\n').slice(1).forEach((l, i, all) => {
      look(`commit ${id} message`, 'commit', l);
      if (all[i + 1] !== undefined) add(`commit ${id} message`, 'commit', l, crosses(l, all[i + 1]));
    });
    let path = '', inHunk = false, before = null;
    for (const l of patch.split('\n')) {
      if (l.startsWith('diff --')) inHunk = false;
      else if (l.startsWith('@@')) inHunk = true;
      else if (!inHunk && l.startsWith('+++ ')) { path = l.slice(6); look(`commit ${id} adds a file name`, path, path); }
      else if (inHunk && l.startsWith('+') && path !== 'tools/real_data_allow.txt') {
        look(`commit ${id} adds to ${label(path)}`, path, l.slice(1));
        if (before !== null) add(`commit ${id} adds to ${label(path)}`, path, before, crosses(before, l.slice(1)));
      }
      before = inHunk && l.startsWith('+') && path !== 'tools/real_data_allow.txt' ? l.slice(1) : null;
    }
  }
}

const shape = scanFiles(ROOT, files);
let total = 0;
for (const [where, v] of found) { total += v.n; console.log(`${where}: ${v.n}` + (showHashes ? `  [${v.key}]` : '')); }
for (const h of shape) console.log(`${label(h.path)}:${h.line}: ${h.rule}`);
if (binary) console.log(`not read for names (binary files): ${binary}`);
console.log(`name matches: ${total} in ${found.size} places; shape findings: ${shape.length}`);
process.exit(total || shape.length ? 1 : 0);
