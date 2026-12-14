// Speed meter: how long each page takes on the server and how much of that is the database.
// Owner sees the last page loads in Settings, so we can tell server time from network/phone time.
import { esc } from './html.js';

export function timedDB(db) {
  const stat = { n: 0, ms: 0 };
  const wrap = (st) => new Proxy(st, { get(t, k) {
    const v = t[k];
    if (k === 'bind') return (...a) => wrap(v.apply(t, a));
    if (['first', 'all', 'run', 'raw'].includes(k)) return async (...a) => { const s = Date.now(); try { return await v.apply(t, a); } finally { stat.n++; stat.ms += Date.now() - s; } };
    return typeof v === 'function' ? v.bind(t) : v;
  } });
  const proxy = new Proxy(db, { get(t, k) { const v = t[k]; if (k === 'prepare') return (sql) => wrap(v.call(t, sql)); return typeof v === 'function' ? v.bind(t) : v; } });
  return { db: proxy, stat };
}

export async function logPerf(db, row) {
  try {
    await db.prepare('INSERT INTO perf_log (path, ms, db_ms, queries, colo) VALUES (?, ?, ?, ?, ?)').bind(row.path, row.ms, row.db_ms, row.queries, row.colo).run();
    if (Math.random() < 0.05) await db.prepare('DELETE FROM perf_log WHERE id < (SELECT MAX(id) - 500 FROM perf_log)').run();
  } catch (e) { /* table not ready yet */ }
}

export async function speedCard(db) {
  let rows = [];
  try { rows = (await db.prepare('SELECT * FROM perf_log ORDER BY id DESC LIMIT 25').all()).results || []; } catch (e) {}
  if (!rows.length) return '';
  const avg = (k) => Math.round(rows.reduce((s, r) => s + r[k], 0) / rows.length);
  return `<div class="card"><h2>Speed check</h2><p class="muted" style="font-size:14px;margin-top:-4px">Last ${rows.length} pages: server ${avg('ms')} ms on average, database ${avg('db_ms')} ms (${avg('queries')} lookups). Anything above that is the phone's connection.</p>
<div style="max-height:260px;overflow:auto;font-size:13px">${rows.map((r) => `<div style="display:grid;grid-template-columns:1fr 70px 70px 40px;gap:6px;border-top:1px solid #1e242b;padding:5px 0"><span>${esc(r.path)}</span><b>${r.ms} ms</b><span class="muted">db ${r.db_ms}</span><span class="muted">${esc(r.colo || '')}</span></div>`).join('')}</div></div>`;
}
