// Shape rules that keep real client data out of this public repo. No names file needed, so CI can run them.
// They see shapes (addresses, emails, phones, parcel numbers, "copied from records" notes). They cannot
// see a bare name: that is tools/check_no_real_data.mjs, run before every push.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const SKIP = /(^|\/)(supabase\.js|package-lock\.json)$|^assets\/|\.(png|jpe?g|gif|webp|ico|pdf|woff2?)$/i;
const sha = (s) => createHash('sha256').update(s.toLowerCase()).digest('hex').slice(0, 16);

// Addresses the app itself needs. Stored hashed so this file adds no new plain copy of them.
const APP_EMAILS = new Set([
  '37cdb161c260d5c4',
  'eb224cae85a31f81',
]);
const APP_PHONES = new Set([
  '602176b96dab6990',
]);
// Made-up values the tests already use. Add a line only for a value you invented.
const MADE_UP_STREETS = new Set([
  "1 A St",
  "1 Held Way",
  "1 Live Rd",
  "1 Live St",
  "1 TEST ST",
  "1 W Sample Dr",
  "100 Different Words Ln",
  "100 N Sample Rd",
  "100 North Sample Road",
  "100 SAMPLE PL",
  "100 Sample Pl",
  "1000 Pocket Pl",
  "1100 Pocket Pl",
  "12 Main St",
  "12 Oak Lane",
  "12 Oak Ln",
  "12 Test St",
  "1200 Pocket Pl",
  "1300 Market Rd",
  "1400 Market Rd",
  "1500 Market Rd",
  "1501 N Sample Dr",
  "1501 S Sample Dr",
  "1501 Sample Dr",
  "1600 Unfiled St",
  "1700 Design Way",
  "2 Live St",
  "2 Soon St",
  "2 TEST ST",
  "3 Lost Ln",
  "3 Passed Ave",
  "3 TEST ST",
  "300 A Very Long Sample Street",
  "3030 Test Rd",
  "4 Lost Ln",
  "4 Recent Pl",
  "5 Elm St",
  "5 Mls Ln",
  "5 Sold Ct",
  "50 MULTI CT",
  "50 Multi Ct",
  "500 Example Ct",
  "600 Sample Dr",
  "7 Lost Ln",
  "7 Other Ln",
  "700 Old Paper Rd",
  "800 Sample Ln",
  "900 Sample Ln",
  "950 Sample Ln",
  "99999 Nowhere St",
]);
const MADE_UP_PARCELS = new Set(['0000-000-000', '7000-000-001', '7000-000-002', '7000-000-003', '7000-000-004', '7000-000-005', '2222222222', '3333333333']);
// Form hints that show the shape of an address, not a real one.
const PLACEHOLDER_DOMAINS = /@(example\.(com|invalid|org)|email\.com)$/i;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE = /(?<![\w.#$-])(?:\+?1[ .-]?)?(?:\([2-9]\d{2}\)[ .-]?|[2-9]\d{2}[ .-]?)[2-9]\d{2}[ .-]?\d{4}(?![\w-]|\.\d)/g;
const PARCEL = /(?<![\w.-])(?:\d{4}-\d{3}-\d{3}|[245]\d{9})(?![\w-]|\.\d)/g;
const STREET = /(?<![\w.$-])\d{1,5} (?:[NSEW]\.? )?(?:(?:[A-Z][A-Za-z']*|\d{1,3}(?:st|nd|rd|th)) ){1,4}(?:St|Street|Ave|Avenue|Dr|Drive|Rd|Road|Way|Pl|Place|Blvd|Ln|Lane|Ct|Court|Cir|Circle|Ter|Terrace|ST|AVE|DR|RD|WAY|PL|BLVD|LN|CT)\b/g;
const PROVENANCE = /\b(?:from|off) (?:the )?(?:real |live )?records (?:of|for) |\b(?:built|taken|copied|pulled|figures) from (?:a |the )?(?:real|live) (?:lot|client|buyer|seller|owner|record|listing|database)/i;

export function scanText(path, text) {
  const hits = [];
  const inTest = path.startsWith('test/');
  text.split('\n').forEach((line, i) => {
    const add = (rule) => hits.push({ path, line: i + 1, rule });
    for (const [m] of line.matchAll(EMAIL)) {
      if (PLACEHOLDER_DOMAINS.test(m) || /\.(png|jpe?g|svg|webp)$/i.test(m) || APP_EMAILS.has(sha(m))) continue;
      add('email');
    }
    for (const [m] of line.matchAll(PHONE)) {
      const d = m.replace(/\D/g, '').slice(-10);
      if (/^\d{3}55501\d\d$/.test(d) || APP_PHONES.has(sha(d)) || MADE_UP_PARCELS.has(m)) continue;
      add('phone');
    }
    if (!inTest) return;
    for (const [m] of line.matchAll(PARCEL)) if (!MADE_UP_PARCELS.has(m)) add('parcel number');
    for (const [m] of line.matchAll(STREET)) {
      if (/ Example (St|Ave|Dr|Rd|Way|Pl)$/i.test(m) || MADE_UP_STREETS.has(m)) continue;
      add('street address');
    }
    if (PROVENANCE.test(line)) add('note says the data is from live records');
  });
  return hits;
}

export function trackedFiles(root) {
  return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
}

export function scanFiles(root, paths) {
  return paths.filter((p) => !SKIP.test(p)).flatMap((p) => {
    let text;
    try { text = readFileSync(join(root, p), 'utf8'); } catch { return []; }   // deleted but not yet committed
    return text.includes('\0') ? [] : scanText(p, text);
  });
}
