// Ranking: every indicator compared with the academy average, inside the player's age group.
// Company side: averages, above / below, Top 10 with names. Coaches see it too (no money here).
// Family side: only "you vs the average" (and the Top 10 line if JC allows it), never other kids' names.
// JC decides per player (or for everyone in Settings): Off · Average only · Average + Top 10 line.
import { all, one, run, getSetting, setSetting } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, currentPeriod } from './schedule.js';
import { GROUPS, groupFor } from './benchmarks.js';

export const INDICATORS = [
  { k: 'ev', label: 'Exit velo', unit: ' mph', dec: 1 },
  { k: 'bs', label: 'Bat speed', unit: ' mph', dec: 1 },
  { k: 'rc', label: 'Report card', unit: ' / 5', dec: 1 },
  { k: 'att', label: 'Attendance', unit: '%', dec: 0 },
  { k: 'rd', label: 'Drills done', unit: '', dec: 0, note: 'last 30 days' },
  { k: 'imp', label: 'Improvement', unit: ' mph', dec: 1, note: 'exit velo, first to last test in 6 months' },
  { k: 'score', label: 'Overall score', unit: '', dec: 0, note: '0–100 vs the group' },
];
const MIN_GROUP = 5; // fewer players than this: no comparison
const GRADE_KEYS = ['timing', 'hands', 'approach', 'confidence', 'rhythm', 'balance', 'lower', 'rotation', 'bat_path', 'contact', 'quality', 'adjust', 'coachable', 'focus'];
const fmt = (ind, v) => v == null ? '—' : (ind.dec ? (+v).toFixed(ind.dec) : String(Math.round(v))) + ind.unit;
const fmtD = (ind, v) => `${v >= 0 ? '+' : '−'}${ind.dec ? Math.abs(v).toFixed(ind.dec) : Math.round(Math.abs(v))}`;

// Every active player's numbers, computed in a handful of queries
export async function computeRanking(db) {
  const today = nowLocal().date, d90 = addDays(today, -90), d30 = addDays(today, -30), d180 = addDays(today, -180);
  const [ath, tests, grades, att, drills, cm] = await Promise.all([
    all(db, "SELECT id, name, age, dob, level, status FROM athletes WHERE status IN ('Active Member','Session by Session') AND parent_id <> 0"),
    all(db, 'SELECT athlete_id, date, exit_velo, bat_speed FROM rapsodo WHERE exit_velo IS NOT NULL OR bat_speed IS NOT NULL ORDER BY athlete_id, date'),
    all(db, `SELECT athlete_id, period, ${GRADE_KEYS.join(', ')} FROM grades ORDER BY athlete_id, period DESC`),
    all(db, "SELECT athlete_id, SUM(status = 'attended') AS a, SUM(status IN ('attended','no_show','late_cancel')) AS t FROM bookings WHERE date BETWEEN ? AND ? GROUP BY athlete_id", d90, today),
    all(db, 'SELECT athlete_id, COUNT(*) AS n FROM drill_checks WHERE date BETWEEN ? AND ? GROUP BY athlete_id', d30, today).catch(() => []),
    all(db, "SELECT athlete_id, coach, COUNT(*) AS n FROM bookings WHERE status = 'attended' AND coach IS NOT NULL AND date >= ? GROUP BY athlete_id, coach ORDER BY n DESC", d90).catch(() => []),
  ]);
  const T = {}; for (const t of tests) (T[t.athlete_id] ||= []).push(t);
  const G = {}; for (const g of grades) if (!G[g.athlete_id]) G[g.athlete_id] = g;
  const A = Object.fromEntries(att.map((x) => [x.athlete_id, x]));
  const D = Object.fromEntries(drills.map((x) => [x.athlete_id, x.n]));
  const C = {}; for (const x of cm) if (!C[x.athlete_id]) C[x.athlete_id] = x.coach;
  const players = ath.map((a) => {
    const ts = T[a.id] || [];
    const last = (k) => { for (let i = ts.length - 1; i >= 0; i--) if (ts[i][k] != null) return ts[i][k]; return null; };
    const recent = ts.filter((t) => t.date >= d180 && t.exit_velo != null);
    const g = G[a.id]; const gv = g ? GRADE_KEYS.map((k) => g[k]).filter((v) => v != null) : [];
    const at = A[a.id];
    return { id: a.id, name: a.name, age: a.age, coach: C[a.id] || '', g: groupFor(a), v: {
      ev: last('exit_velo'), bs: last('bat_speed'),
      rc: gv.length ? gv.reduce((s, x) => s + x, 0) / gv.length : null,
      att: at && at.t >= 3 ? Math.round(at.a / at.t * 100) : null,
      rd: D[a.id] || (a.status === 'Active Member' ? 0 : null),
      imp: recent.length >= 2 ? recent[recent.length - 1].exit_velo - recent[0].exit_velo : null,
    } };
  });
  // Overall score: each indicator as a 0–100 percentile inside the age group, averaged
  for (const gi of new Set(players.map((p) => p.g))) {
    const grp = players.filter((p) => p.g === gi);
    const pct = {};
    for (const ind of INDICATORS.filter((x) => x.k !== 'score')) {
      const vals = grp.filter((p) => p.v[ind.k] != null).map((p) => p.v[ind.k]).sort((x, y) => x - y);
      if (vals.length < MIN_GROUP || vals[0] === vals[vals.length - 1]) continue; // everyone equal: says nothing
      for (const p of grp) if (p.v[ind.k] != null) (pct[p.id] ||= []).push(vals.filter((x) => x < p.v[ind.k]).length / (vals.length - 1 || 1) * 100);
    }
    for (const p of grp) p.v.score = pct[p.id] && pct[p.id].length >= 2 ? pct[p.id].reduce((s, x) => s + x, 0) / pct[p.id].length : null;
  }
  return players;
}

export function groupStats(players, k, g) {
  const list = players.filter((p) => (g === 'all' || p.g === g) && p.v[k] != null).sort((x, y) => y.v[k] - x.v[k]);
  if (!list.length) return { n: 0, list };
  const avg = list.reduce((s, p) => s + p.v[k], 0) / list.length;
  const top = list.slice(0, 10);
  return { n: list.length, list, avg, top, small: list.length < 20, topFrom: top[top.length - 1].v[k], above: list.filter((p) => p.v[k] >= avg).length, below: list.filter((p) => p.v[k] < avg).length };
}

const CSS = `<style>.rk-chips{display:flex;gap:6px;flex-wrap:wrap}.rk-chips a{font-size:13px;border:1px solid #2a3a44;border-radius:999px;padding:6px 12px;color:#a8b6bd;text-decoration:none}.rk-chips a.on{color:#fff;border-color:#60C9E7;background:#07232c}
.rk-k{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}@media(min-width:760px){.rk-k{grid-template-columns:repeat(4,minmax(0,1fr))}}.rk-k>div{border:1px solid #22313a;border-radius:14px;padding:12px 14px;background:#0d1417}
.rk-k .l{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#a8b6bd}.rk-k .v{font-family:Oswald,sans-serif;font-size:28px;margin-top:4px}.rk-k .s{font-size:13px;color:#a8b6bd}
.rk-two{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}@media(min-width:980px){.rk-two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.rk-t{width:100%;border-collapse:collapse;font-size:14px}.rk-t th{text-align:left;font-size:12px;color:#a8b6bd;text-transform:uppercase;letter-spacing:.04em;padding:8px 10px;border-bottom:1px solid #22313a}.rk-t td{padding:8px 10px;border-bottom:1px solid #1b262c}.rk-t tr:last-child td{border-bottom:0}
.rk-up{color:#4cd28a}.rk-dn{color:#ef7d7d}.rk-top{color:#60C9E7}</style>`;

function dotChart(st, ind) {
  if (st.n < 2) return '<p class="muted" style="margin:0">Not enough players with this number yet.</p>';
  const vals = st.list.map((p) => p.v[ind.k]);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const W = 640, H = 200, x = (v) => 30 + (v - lo) / (hi - lo) * (W - 60);
  let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const dots = st.list.map((p, i) => { const top = i < 10 && !st.small, c = top ? '#60C9E7' : p.v[ind.k] >= st.avg ? '#4cd28a' : '#ef7d7d'; return `<a href="/coach/athletes/${p.id}"><circle cx="${x(p.v[ind.k]).toFixed(1)}" cy="${(40 + rnd() * 120).toFixed(1)}" r="5" fill="${c}" opacity=".9"><title>${esc(p.name)}: ${fmt(ind, p.v[ind.k])}</title></circle></a>`; }).join('');
  const ax = x(st.avg), tx = x(st.topFrom);
  return `<svg viewBox="0 0 ${W} ${H + 20}" role="img" aria-label="${st.n} players by ${esc(ind.label)}; average ${fmt(ind, st.avg)}" style="width:100%;height:auto">
<line x1="${ax}" y1="22" x2="${ax}" y2="${H}" stroke="#fff" stroke-dasharray="4 4"/><text x="${ax}" y="16" fill="#fff" font-size="12" text-anchor="middle" font-family="Inter,sans-serif">Average ${fmt(ind, st.avg)}</text>
${st.small ? '' : `<line x1="${tx}" y1="30" x2="${tx}" y2="${H}" stroke="#60C9E7" stroke-dasharray="2 4"/><text x="${Math.min(tx + 4, W - 40)}" y="${H + 14}" fill="#60C9E7" font-size="12" font-family="Inter,sans-serif">Top 10</text>`}${dots}</svg>
<div style="display:flex;gap:14px;font-size:12px;color:#a8b6bd;flex-wrap:wrap"><span><b class="rk-up">●</b> above average</span><span><b class="rk-dn">●</b> below</span>${st.small ? '' : '<span><b class="rk-top">●</b> top 10</span>'}<span>Tap a dot to open the player</span></div>`;
}

export async function rankingPage(db, q) {
  const players = await computeRanking(db);
  const ind = INDICATORS.find((x) => x.k === q.get('i')) || INDICATORS[0];
  const counts = GROUPS.map((_, gi) => players.filter((p) => p.g === gi).length);
  let g = q.get('g') === 'all' ? 'all' : q.get('g') != null && q.get('g') !== '' ? +q.get('g') : counts.indexOf(Math.max(...counts));
  if (g !== 'all' && !(g >= 0 && g < GROUPS.length)) g = 'all';
  const st = groupStats(players, ind.k, g);
  const gname = g === 'all' ? 'All ages' : GROUPS[g] + (g < 5 ? ' years' : '');
  const link = (i, gg) => `/coach/ranking?i=${i}&g=${gg}`;
  const chips = `<div class="rk-chips">${INDICATORS.map((x) => `<a href="${link(x.k, g)}" class="${x.k === ind.k ? 'on' : ''}">${x.label}</a>`).join('')}</div>`;
  const groups = `<div class="rk-chips" style="margin-top:10px">${GROUPS.map((n, gi) => counts[gi] ? `<a href="${link(ind.k, gi)}" class="${gi === g ? 'on' : ''}">${n}${gi < 5 ? ' yrs' : ''} · ${counts[gi]}</a>` : '').join('')}<a href="${link(ind.k, 'all')}" class="${g === 'all' ? 'on' : ''}">All ages</a></div>`;
  const kpi = st.n ? `<div class="rk-k"><div><div class="l">Average · ${esc(gname)}</div><div class="v">${fmt(ind, st.avg)}</div><div class="s">${st.n} player${st.n === 1 ? '' : 's'} with this number</div></div><div><div class="l">Above average</div><div class="v rk-up">${st.above}</div><div class="s">${Math.round(st.above / st.n * 100)}%</div></div><div><div class="l">Below average</div><div class="v rk-dn">${st.below}</div><div class="s">${Math.round(st.below / st.n * 100)}%</div></div><div><div class="l">${st.small ? 'Best' : 'Top 10 starts at'}</div><div class="v rk-top">${fmt(ind, st.small ? st.top[0].v[ind.k] : st.topFrom)}</div><div class="s">${st.small ? `${esc(st.top[0].name)} · Top 10 line shows from 20 players` : `#1 ${esc(st.top[0].name)}`}</div></div></div>` : '';
  const top = st.n ? `<div class="card"><h2 style="margin-top:0">Top 10 · ${esc(ind.label)} · ${esc(gname)}</h2><div class="scroll"><table class="rk-t"><thead><tr><th>#</th><th>Player</th><th>Age</th><th>${esc(ind.label)}</th><th>vs average</th><th>Coach</th></tr></thead><tbody>${st.top.map((p, i) => `<tr><td style="font-weight:700${i < 3 ? ';color:#f2c14e' : ''}">${i + 1}</td><td><a href="/coach/athletes/${p.id}">${esc(p.name)}</a></td><td>${p.age ?? ''}</td><td><b>${fmt(ind, p.v[ind.k])}</b></td><td class="${p.v[ind.k] >= st.avg ? 'rk-up' : 'rk-dn'}">${fmtD(ind, p.v[ind.k] - st.avg)}</td><td class="muted">${esc(p.coach || '—')}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const glance = `<div class="card"><h2 style="margin-top:0">All indicators · ${esc(gname)}</h2><div class="scroll"><table class="rk-t"><thead><tr><th>Indicator</th><th>Average</th><th>Top 10 from</th><th>#1</th><th>Players</th></tr></thead><tbody>${INDICATORS.map((x) => { const s = groupStats(players, x.k, g); return `<tr><td><a href="${link(x.k, g)}">${x.label}</a></td><td>${s.n ? fmt(x, s.avg) : '—'}</td><td class="rk-top">${s.n ? fmt(x, s.topFrom) : '—'}</td><td>${s.n ? esc(s.top[0].name) : '—'}</td><td class="muted">${s.n}</td></tr>`; }).join('')}</tbody></table></div><p class="muted" style="font-size:13px;margin:10px 0 0">Players are compared inside their age group. Overall score turns each number into 0–100 against the group, then averages them. ${ind.note ? `${esc(ind.label)}: ${esc(ind.note)}.` : ''}</p></div>`;
  return `${CSS}<div class="card"><h2 style="margin:0">Ranking</h2><p class="muted" style="margin:4px 0 12px">Every number has an academy average. See who is above, who is below, and the Top 10.</p>${chips}${groups}</div>
${st.n ? `${kpi}<div class="rk-two"><div style="display:flex;flex-direction:column;gap:16px"><div class="card"><h2 style="margin-top:0">Every player vs the average</h2>${dotChart(st, ind)}</div>${glance}</div>${top}</div>` : `<div class="card"><p style="margin:0">No players with ${esc(ind.label.toLowerCase())} in this group yet.</p></div>${glance}`}`;
}

// ---------------- What the family sees

export const COMPARE = { off: 'Off', avg: 'Average only', top: 'Average + Top 10 line' };
export async function compareMode(db, a) { return a.compare_view && COMPARE[a.compare_view] ? a.compare_view : ((await getSetting(db, 'compare_default')) || 'off'); }

export async function parentCompare(db, a) { return (await parentCompareFull(db, a)).html; }
// html: the You vs the academy card; line: one sentence for the Training tab
export async function parentCompareFull(db, a) {
  const mode = await compareMode(db, a);
  if (mode === 'off') return { html: '', line: '' };
  const players = await computeRanking(db);
  const me = players.find((p) => p.id === a.id);
  if (!me || me.g == null) return { html: '', line: '' };
  const rows = [];
  for (const ind of INDICATORS) {
    const v = me.v[ind.k]; if (v == null) continue;
    const st = groupStats(players, ind.k, me.g); if (st.n < MIN_GROUP || st.list[0].v[ind.k] === st.list[st.n - 1].v[ind.k]) continue;
    rows.push({ ind, v, st });
  }
  if (!rows.length) return { html: '', line: '' };
  const above = rows.filter((r) => r.v >= r.st.avg).length;
  const bar = ({ ind, v, st }) => {
    const vals = st.list.map((p) => p.v[ind.k]); let lo = Math.min(...vals, v), hi = Math.max(...vals, v); if (hi - lo < 1) hi = lo + 1;
    const pct = (x) => Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100));
    const up = v >= st.avg;
    return `<div class="cp-r"><div class="cp-h"><b>${ind.label}</b><span class="${up ? 'rk-up' : 'rk-dn'}">${fmt(ind, v)} · ${fmtD(ind, v - st.avg)} vs average</span></div>
<div class="cp-b" role="img" aria-label="${ind.label}: ${fmt(ind, v)}, average ${fmt(ind, st.avg)}"><i style="width:${pct(v).toFixed(0)}%;background:${up ? '#4cd28a' : '#ef7d7d'}"></i><s style="left:${pct(st.avg).toFixed(0)}%"></s>${mode === 'top' && !st.small ? `<s class="t" style="left:${pct(st.topFrom).toFixed(0)}%"></s>` : ''}</div>
<div class="cp-f"><span>Average ${fmt(ind, st.avg)}</span>${mode === 'top' && !st.small ? `<span class="rk-top">Top 10 ${fmt(ind, st.topFrom)}</span>` : ''}</div></div>`;
  };
  const g = GROUPS[me.g] + (me.g < 5 ? ' years' : '');
  const lr = rows.find((r) => r.ind.k === 'ev') || rows[0];
  const line = `${lr.v >= lr.st.avg ? 'Above' : 'Below'} the academy average for ${GROUPS[me.g]} in ${lr.ind.label.toLowerCase()}.`;
  const html = `${CSS}<style>.cp-r{padding:10px 0;border-top:1px solid #1b262c}.cp-r:first-of-type{border-top:0}.cp-h{display:flex;justify-content:space-between;gap:10px;font-size:14px;flex-wrap:wrap}.cp-b{position:relative;height:10px;border-radius:5px;background:#22313a;margin:8px 0 4px}.cp-b i{position:absolute;left:0;top:0;bottom:0;border-radius:5px}.cp-b s{position:absolute;top:-4px;bottom:-4px;width:2px;background:#fff;text-decoration:none}.cp-b s.t{background:#60C9E7}.cp-f{display:flex;justify-content:space-between;font-size:12px;color:#a8b6bd}</style>
<div class="card" id="compare"><h2 style="margin-top:0">You vs the academy</h2><p class="muted" style="margin:0 0 10px;font-size:14px">Players ${esc(g)} · white line = academy average${mode === 'top' ? ', blue line = where the Top 10 starts' : ''}.</p>
<div style="font:700 30px Oswald,sans-serif" class="${above * 2 >= rows.length ? 'rk-up' : 'rk-dn'}">${above * 2 >= rows.length ? 'ABOVE' : 'BELOW'} <span style="font:500 15px Inter,sans-serif;color:#dfe8eb">average in ${above} of ${rows.length}</span></div>
${rows.map(bar).join('')}<p class="muted" style="font-size:12px;margin:10px 0 0">Only the average${mode === 'top' ? ' and the Top 10 line are' : ' is'} shown. You never see other players' names.</p></div>`;
  return { html, line };
}

// Owner controls: default for everyone (Settings) and per player (Account tab)
export async function compareSettingsCard(db) {
  const cur = (await getSetting(db, 'compare_default')) || 'off';
  return `<div class="card" id="compare"><h2>Ranking for families</h2><p class="muted" style="font-size:14px;margin-top:0">What families see in Progress: their child's numbers against the academy average. Never other kids' names. You can change it for one player in his Account tab.</p>
<form method="post" action="/coach/settings/compare" class="row" style="gap:8px;align-items:center"><select name="v" style="flex:1;margin:0">${Object.entries(COMPARE).map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn small">Save</button></form></div>`;
}
export async function saveCompareDefault(db, f) {
  const v = String(f.get('v') || 'off'); await setSetting(db, 'compare_default', COMPARE[v] ? v : 'off');
  return redirect('/coach/settings?msg=' + encodeURIComponent(`Families now see: ${COMPARE[v] || 'Off'}.`) + '#compare');
}
export function comparePlayerCard(a) {
  return `<div class="card"><h2>Ranking for this family</h2><form method="post" action="/coach/athletes/${a.id}/compare" class="row" style="gap:8px;align-items:center"><select name="v" style="flex:1;margin:0"><option value="" ${!a.compare_view ? 'selected' : ''}>Same as Settings</option>${Object.entries(COMPARE).map(([k, l]) => `<option value="${k}" ${k === a.compare_view ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn small">Save</button></form></div>`;
}
export async function savePlayerCompare(db, a, f) {
  const v = String(f.get('v') || ''); await run(db, 'UPDATE athletes SET compare_view = ? WHERE id = ?', COMPARE[v] ? v : null, a.id);
  return redirect(`/coach/athletes/${a.id}?msg=` + encodeURIComponent('Saved.') + '#account');
}
