/* Import MLS file (LOOP-48). Lazy-loaded by index.html when the mls_file_import switch is on.
   Parses MLS export CSVs in the browser and sends the rows to fn_mls_file_import under the
   signed-in owner session. No keys live here. Rules mirror the edge function it replaces
   as a door: header cells trimmed, MLS column = first of MLS / MLS # / MLS Number present,
   short rows and rows with no MLS number skipped, repeats merged (last wins). */
(function () {
  'use strict';
  var LIMITS = { files: 40, bytes: 10 * 1024 * 1024, listings: 5000, chunk: 250, maxJson: 1500000, retries: 2, backoffMs: [600, 1800] };
  var MLS_COLS = ['MLS', 'MLS #', 'MLS Number'];
  var TAG_RE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/;
  var MSG = {
    notCsv: "This isn't a CSV file.",
    tooBig: 'This file is too large (limit 10 MB).',
    noMls: "This doesn't look like an MLS export: there's no MLS number column.",
    empty: 'No listings in this file.',
    tooMany: 'Too many listings in one file (limit 5,000).',
    partway: 'Stopped partway. Try again: nothing will be duplicated.',
    badName: 'Use a name like 2026-12-12-import: the date, then lowercase letters, numbers and dashes.'
  };

  /* Line-for-line port of the edge parser. */
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var rows = [], row = [], field = '', inQ = false, i = 0, n = text.length;
    while (i < n) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r' || c === '\n') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        i++;
        row.push(field); field = '';
        rows.push(row); row = [];
        continue;
      }
      field += c; i++;
    }
    if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
    return rows;
  }

  function build(text) {
    var out = { rows: [], counts: { listings: 0, skippedShort: 0, skippedNoMls: 0, repeats: 0 }, error: null };
    var table = parseCsv(String(text == null ? '' : text));
    if (table.length < 1) { out.error = MSG.empty; return out; }
    var header = table[0].map(function (h) { return h.trim(); });
    var mlsCol = -1;
    for (var k = 0; k < MLS_COLS.length && mlsCol < 0; k++) mlsCol = header.indexOf(MLS_COLS[k]);
    if (mlsCol < 0) { out.error = MSG.noMls; return out; }
    var minFields = Math.ceil(header.length / 2);
    var byMls = new Map(), parsed = 0;
    for (var r = 1; r < table.length; r++) {
      var cells = table[r];
      if (cells.length === 1 && cells[0] === '') continue;
      if (cells.length < minFields) { out.counts.skippedShort++; continue; }
      var obj = {};
      for (var c = 0; c < header.length; c++) obj[header[c]] = cells[c] != null ? cells[c] : '';
      var mls = (cells[mlsCol] != null ? cells[mlsCol] : '').trim();
      if (!mls) { out.counts.skippedNoMls++; continue; }
      parsed++;
      byMls.set(mls, obj);
    }
    out.rows = Array.from(byMls.values());
    out.counts.listings = out.rows.length;
    out.counts.repeats = parsed - out.rows.length;
    if (out.rows.length === 0) out.error = MSG.empty;
    else if (out.rows.length > LIMITS.listings) out.error = MSG.tooMany;
    return out;
  }

  function stem(n) { return String(n).replace(/\.csv$/i, ''); }
  function nameOf(f) { return typeof f === 'string' ? f : f.name; }
  /* One file keeps the name; several get -01, -02 ... in natural filename order. */
  function tagsFor(name, files) {
    var list = Array.prototype.slice.call(files || []).map(nameOf);
    var sorted = list.slice().sort(function (a, b) { return stem(a).localeCompare(stem(b), 'en', { numeric: true, sensitivity: 'base' }); });
    if (sorted.length <= 1) return sorted.map(function (f) { return { file: f, tag: name }; });
    return sorted.map(function (f, i) { return { file: f, tag: name + '-' + (i < 9 ? '0' : '') + (i + 1) }; });
  }
  function tagOk(t) { return typeof t === 'string' && t.length <= 80 && TAG_RE.test(t) && !/(quarantine|selftest)/i.test(t); }
  function pacificToday() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }

  function chunksOf(rows) {
    var out = [], i = 0;
    while (i < rows.length) {
      var n = Math.min(LIMITS.chunk, rows.length - i), part = rows.slice(i, i + n);
      while (n > 1 && JSON.stringify(part).length > LIMITS.maxJson) { n = Math.ceil(n / 2); part = rows.slice(i, i + n); }
      out.push(part); i += n;
    }
    return out;
  }
  function isNetwork(err) { return !err || /failed to fetch|network|fetch|timeout|timed out|connection|load failed/i.test(String(err.message || err)); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* Sends one file's rows, strictly one call after another. Returns the per-file summary. */
  async function importFile(sb, file, tag, rows, onProgress) {
    var sum = { file: file, run_tag: tag, listings: rows.length, added: 0, changed: 0, unchanged: 0, run_total: 0, error: null };
    var chunks = chunksOf(rows), done = 0;
    for (var i = 0; i < chunks.length; i++) {
      var res = null, attempt = 0;
      for (;;) {
        var failure = null;
        try {
          var r = await sb.rpc('fn_mls_file_import', { p_run_tag: tag, p_rows: chunks[i] });
          if (r && r.error) failure = r.error; else res = r && r.data;
        } catch (e) { failure = e || new Error('network'); }
        if (!failure) break;
        if (isNetwork(failure) && attempt < LIMITS.retries) { await sleep(LIMITS.backoffMs[attempt] || 1000); attempt++; continue; }
        var network = isNetwork(failure);
        sum.error = network ? MSG.partway : String(failure.message || failure).replace(/^ERROR:\s*/, '');
        sum.serverMessage = !network; sum.raw = failure;
        return sum;
      }
      if (!res || res.ok !== true) { sum.error = MSG.partway; return sum; }
      sum.added += res.added | 0; sum.changed += res.changed | 0; sum.unchanged += res.unchanged | 0;
      sum.run_total = res.run_total | 0;
      done += chunks[i].length;
      if (onProgress) onProgress(done, rows.length);
    }
    if (sum.run_total < rows.length) sum.error = MSG.partway;
    return sum;
  }

  function resultText(s) {
    if (s.added === 0 && s.changed === 0) return 'Done: nothing new, all ' + s.listings + ' were already there';
    if (s.changed === 0) return 'Done: ' + s.added + ' added';
    if (s.added === 0) return 'Done: ' + s.changed + ' updated';
    return 'Done: ' + s.added + ' added, ' + s.changed + ' updated';
  }
  function previewText(c) {
    var t = c.listings + ' listings';
    if (c.skippedShort + c.skippedNoMls > 0) t += ' · ' + (c.skippedShort + c.skippedNoMls) + ' incomplete line' + (c.skippedShort + c.skippedNoMls === 1 ? '' : 's') + ' skipped';
    if (c.repeats > 0) t += ' · ' + c.repeats + ' repeat' + (c.repeats === 1 ? '' : 's') + ' merged';
    return t;
  }

  function mount(el, deps) {
    deps = deps || {};
    var esc = deps.esc || function (s) { return String(s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
    var lines = [];      /* {file, name, tag, built, error, state, text} */
    var running = false;
    var baseName = pacificToday() + '-import';
    api.last = [];

    el.innerHTML =
      '<h2 style="margin-top:0">Import MLS file</h2>' +
      '<div class="hint" style="margin:-6px 0 12px;">Choose the files you downloaded from the MLS.</div>' +
      '<input type="file" id="mls-import-files" accept=".csv,text/csv" multiple style="display:block;width:100%;margin:0 0 12px;">' +
      '<label class="hint" for="mls-import-name" style="display:block;margin:0 0 4px;">Name for this batch</label>' +
      '<input type="text" id="mls-import-name" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%;box-sizing:border-box;margin:0 0 6px;">' +
      '<div id="mls-import-nameerr" class="hint" style="color:#8a3b2e;min-height:0;margin:0 0 8px;"></div>' +
      '<div id="mls-import-lines"></div>' +
      '<button type="button" class="primary" id="mls-import-go" disabled style="width:100%;margin-top:12px;">Import</button>';
    var fileIn = el.querySelector('#mls-import-files');
    var nameIn = el.querySelector('#mls-import-name');
    var nameErr = el.querySelector('#mls-import-nameerr');
    var linesEl = el.querySelector('#mls-import-lines');
    var goBtn = el.querySelector('#mls-import-go');
    nameIn.value = baseName;

    function assignTags() {
      var picked = lines.filter(function (l) { return l.state === 'ready'; }).map(function (l) { return l.name; });
      var tags = tagsFor(nameIn.value.trim(), picked);
      tags.forEach(function (t) { lines.forEach(function (l) { if (l.name === t.file && !l.tagEdited) l.tag = t.tag; }); });
    }
    function lineBad(l) { return l.state === 'ready' && !tagOk(l.tag); }
    function refresh() {
      var readyN = lines.filter(function (l) { return l.state === 'ready'; }).length;
      var anyBad = lines.some(lineBad);
      nameErr.textContent = (readyN && anyBad) ? MSG.badName : '';
      goBtn.disabled = running || readyN === 0 || anyBad;
      linesEl.innerHTML = lines.map(function (l, i) {
        var body;
        if (l.state === 'error') body = '<div class="hint" style="color:#8a3b2e;">' + esc(l.text) + '</div>' + (l.retry ? '<button type="button" data-retry="' + i + '" style="margin-top:6px;">Try again</button>' : '');
        else if (l.state === 'done') body = '<div class="hint">' + esc(l.text) + '</div>';
        else if (l.state === 'importing') body = '<div class="hint">' + esc(l.text || 'Importing…') + '</div>';
        else body = '<div class="hint">' + esc(l.text) + '</div>' +
          (lines.length > 1 || l.tagEdited ? '<input type="text" data-tag="' + i + '" value="' + esc(l.tag) + '" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%;box-sizing:border-box;margin-top:4px;">' : '');
        return '<div data-file="' + esc(l.name) + '" data-state="' + l.state + '" style="border-top:1px solid var(--line);padding:10px 0;"><div style="font-weight:500;word-break:break-all;">' + esc(l.name) + '</div>' + body + '</div>';
      }).join('');
    }

    async function readFile(f) {
      var l = { file: f, name: f.name, tag: '', tagEdited: false, state: 'ready', text: '', built: null, retry: false };
      try {
        if (!/\.csv$/i.test(f.name)) { l.state = 'error'; l.text = MSG.notCsv; return l; }
        if (f.size > LIMITS.bytes) { l.state = 'error'; l.text = MSG.tooBig; return l; }
        var text = await f.text();
        if (/^(PK|%PDF)/.test(text) || text.slice(0, 8192).indexOf('\u0000') >= 0) { l.state = 'error'; l.text = MSG.notCsv; return l; }
        var b = build(text);
        if (b.error) { l.state = 'error'; l.text = b.error; return l; }
        l.built = b; l.text = previewText(b.counts);
      } catch (e) {
        if (deps.reportError) deps.reportError('mls-import', e, { toast: false });
        l.state = 'error'; l.text = "This file couldn't be read.";
      }
      return l;
    }

    async function onPick() {
      var picked = Array.prototype.slice.call(fileIn.files || []);
      lines = [];
      if (picked.length > LIMITS.files) {
        picked = picked.slice(0, LIMITS.files);
        if (deps.toast) deps.toast('Only the first ' + LIMITS.files + ' files were taken.');
      }
      var read = [];
      for (var i = 0; i < picked.length; i++) read.push(await readFile(picked[i]));
      var order = tagsFor(nameIn.value.trim(), read.filter(function (l) { return l.state === 'ready'; }).map(function (l) { return l.name; }));
      var rank = {}; order.forEach(function (t, i) { rank[t.file] = i; });
      read.sort(function (a, b) {
        var ra = a.name in rank ? rank[a.name] : 1e6, rb = b.name in rank ? rank[b.name] : 1e6;
        return ra - rb || stem(a.name).localeCompare(stem(b.name), 'en', { numeric: true });
      });
      lines = read;
      assignTags();
      refresh();
    }

    async function runLine(l) {
      l.state = 'importing'; l.text = 'Importing…'; l.retry = false; refresh();
      var s = await importFile(deps.sb, l.name, l.tag, l.built.rows, function (d, t) { l.text = 'Importing… ' + d + ' of ' + t; refresh(); });
      /* A resend after a partial failure: rows that landed on an earlier attempt come back as "already there".
         Report whole-file totals, not just the remainder. */
      var carry = l.carry || { added: 0, changed: 0 };
      s.unchanged = Math.max(0, s.unchanged - carry.added - carry.changed);
      s.added += carry.added; s.changed += carry.changed;
      l.carry = s.error ? { added: s.added, changed: s.changed } : null;
      api.last = (api.last || []).filter(function (x) { return x.file !== l.name; });
      api.last.push({ file: s.file, run_tag: s.run_tag, listings: s.listings, added: s.added, changed: s.changed, unchanged: s.unchanged, run_total: s.run_total, error: s.error });
      if (s.error) {
        l.state = 'error'; l.text = s.error; l.retry = true;
        if (deps.reportError && !s.serverMessage) deps.reportError('mls-import', s.raw || new Error(s.error), { toast: false });
      } else { l.state = 'done'; l.text = resultText(s); l.retry = false; }
      refresh();
    }
    async function runAll() {
      running = true; refresh();
      var todo = lines.filter(function (l) { return l.state === 'ready'; });
      for (var i = 0; i < todo.length; i++) await runLine(todo[i]);
      running = false; refresh();
    }

    fileIn.addEventListener('change', function () { onPick(); });
    nameIn.addEventListener('input', function () { lines.forEach(function (l) { l.tagEdited = false; }); assignTags(); refresh(); nameIn.focus(); });
    goBtn.addEventListener('click', function () { if (!goBtn.disabled) runAll(); });
    linesEl.addEventListener('input', function (e) {
      var i = e.target && e.target.getAttribute && e.target.getAttribute('data-tag');
      if (i == null) return;
      lines[+i].tag = e.target.value.trim(); lines[+i].tagEdited = true;
      var bad = lines.some(lineBad);
      nameErr.textContent = bad ? MSG.badName : '';
      goBtn.disabled = running || bad || !lines.some(function (l) { return l.state === 'ready'; });
    });
    linesEl.addEventListener('click', async function (e) {
      var i = e.target && e.target.getAttribute && e.target.getAttribute('data-retry');
      if (i == null || running) return;
      running = true; await runLine(lines[+i]); running = false; refresh();
    });
    refresh();
  }

  var api = { mount: mount, parseCsv: parseCsv, build: build, tagsFor: tagsFor, importFile: importFile, LIMITS: LIMITS, last: [] };
  window.MlsImport = api;
})();
