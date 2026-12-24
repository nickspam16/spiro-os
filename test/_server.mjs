// A fake server that can be slow, refuse, or save and lose the reply. Runs inside the page: page.evaluate(SERVER).
// window.__mode: '' works, 'fail' nothing is saved, 'lost' it is saved but the reply never comes back. window.__ms: delay.
export const SERVER = () => {
  window.confirm = () => true; window.__log = []; window.__mode = ''; window.__ms = 800; window.__toasts = [];
  const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0(m); };
  const from = sb.from;
  sb.from = (t) => { const q = from(t), then = q.then; let op = null;
    const quiet = t === 'events' || t === 'client_errors';
    for (const k of ['insert', 'update', 'upsert', 'delete']) { const f = q[k]; q[k] = (v, o) => { op = k; if (!quiet) window.__log.push({ t, k, v: JSON.parse(JSON.stringify(v || null)) }); return f(v, o); }; }
    q.then = (a, b) => {
      if (!op || quiet) return then.call(q, a, b);
      const mode = window.__mode;
      return new Promise((ok) => setTimeout(ok, window.__ms)).then(() => {
        const lost = { data: null, error: { message: 'TypeError: Load failed', code: '' } };
        if (mode === 'fail') return lost;
        return then.call(q, (r) => {
          const all = (window.__FX.tables[t] = window.__FX.tables[t] || []);
          if (op === 'insert' && r.data) {
            const rows = [].concat(r.data);
            /* the live table's own unique key: one open house per listing and start time */
            if (t === 'open_houses' && rows.some((row) => all.some((x) => x.listing_key === row.listing_key && x.start_ts === row.start_ts))) return { data: null, error: { code: '23505', message: 'duplicate key value' } };
            if (rows.some((row) => all.some((x) => x.id === row.id))) return { data: null, error: { code: '23505', message: 'duplicate key value' } };
            rows.forEach((row) => all.push(Object.assign({ created_at: new Date().toISOString() }, row)));
          }
          return mode === 'lost' ? lost : r;
        });
      }).then(a, b); };
    return q; };
  window.put = (id, v) => { let e = document.getElementById(id); if (!e) { e = document.createElement('input'); e.id = id; document.body.appendChild(e); } e.value = v; };
};
