// Progress tab: a small line chart (pick a stat) and a row of date buttons.
// Tap a date (or a point on the chart) and that day's info shows right below: session, coach note, test numbers, report card.
// Everything is drawn on the server so the Spanish version translates it; the script only shows and hides.
import { all } from './db.js';
import { esc } from './html.js';
import { formatDate, currentPeriod } from './schedule.js';
import { METRICS, AREAS, GRADE } from './coaching.js';

const unitText = (u) => (u === '°' || u === '%' ? u : ' ' + u);
const fmt = (m, v) => (+v).toFixed(m[5]) + unitText(m[2]);
const short = (d) => formatDate(d, { month: 'short', day: 'numeric' });
const monthShort = (p) => formatDate(p + '-01', { month: 'short' });
const reportDay = (g) => (g.updated && g.updated.slice(0, 7) === g.period ? g.updated.slice(0, 10) : g.period + '-28');
const MAX_DAYS = 60;

// show = { report, perf, videos }: what this viewer may see (coaches see everything)
export async function progressTab(db, a, show) {
  const [notes, tests, grades, sessions, months] = await Promise.all([
    all(db, 'SELECT * FROM notes WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 120', a.id),
    show.perf ? all(db, 'SELECT * FROM rapsodo WHERE athlete_id = ? ORDER BY date, id', a.id) : [],
    show.report ? all(db, 'SELECT * FROM grades WHERE athlete_id = ? ORDER BY period', a.id) : [],
    all(db, "SELECT date, hour FROM bookings WHERE athlete_id = ? AND status = 'attended' ORDER BY date DESC LIMIT 120", a.id),
    all(db, "SELECT period, SUM(status = 'attended') AS n FROM bookings WHERE athlete_id = ? GROUP BY period ORDER BY period", a.id),
  ]);
  const gradeRows = grades.filter((g) => AREAS.some(([k]) => g[k]));

  // ---- Days with something recorded
  const days = new Map();
  const day = (d) => { if (!days.has(d)) days.set(d, { session: null, notes: [], test: null, report: null }); return days.get(d); };
  for (const s of sessions) day(s.date).session = s;
  for (const n of notes) day(n.date).notes.push(n);
  for (const t of tests) day(t.date).test = t; // last test of the day wins
  for (const g of gradeRows) day(reportDay(g)).report = g;
  const list = [...days.keys()].sort().reverse().slice(0, MAX_DAYS);
  const keep = new Set(list);

  // ---- Chart series: [{ id, label, group, points: [{x: 'YYYY-MM-DD', v, label, day}], m? }]
  const series = [];
  if (months.length) {
    const cur = currentPeriod(), pts = [];
    let p = months[0].period;
    const byP = Object.fromEntries(months.map((r) => [r.period, r.n || 0]));
    for (let i = 0; p <= cur && i < 60; i++) {
      pts.push({ x: p + '-15', v: byP[p] || 0, label: `${monthShort(p)}: ${byP[p] || 0}` });
      const [y, mo] = p.split('-').map(Number);
      p = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
    }
    series.push({ id: 'sessions', label: 'Sessions per month', group: 'Training', points: pts.slice(-24) });
  }
  if (gradeRows.length) {
    const avg = (g) => { const v = AREAS.map(([k]) => g[k]).filter(Boolean); return v.reduce((x, y) => x + y, 0) / v.length; };
    series.push({ id: 'g_avg', label: 'Report card average', group: 'Report card', scale: [1, 5], points: gradeRows.map((g) => ({ x: reportDay(g), v: avg(g), label: `${monthShort(g.period)}: ${avg(g).toFixed(1)}`, day: reportDay(g) })) });
    for (const [k, l] of AREAS) {
      const pts = gradeRows.filter((g) => g[k]).map((g) => ({ x: reportDay(g), v: g[k], label: `${monthShort(g.period)}: ${GRADE[g[k]]}`, day: reportDay(g) }));
      if (pts.length) series.push({ id: 'g_' + k, label: l, group: 'Report card', scale: [1, 5], points: pts });
    }
  }
  for (const m of METRICS) {
    const pts = tests.filter((t) => t[m[0]] != null).map((t) => ({ x: t.date, v: +t[m[0]], label: `${short(t.date)}: ${fmt(m, t[m[0]])}`, day: t.date }));
    if (pts.length) series.push({ id: m[0], label: m[1], group: m[6] === 'Rapsodo' ? 'Performance · Rapsodo' : 'Performance · Blast', points: pts, m });
  }

  if (!list.length && !series.length) return `<div class="card"><h2>Progress</h2><p class="muted" style="margin:0">After the first session, every note, test and report card shows up here by date.</p></div>`;

  // Default chart: exit velo, else report average, else sessions
  const def = series.find((s) => s.id === 'exit_velo' && s.points.length > 1) || series.find((s) => s.id === 'g_avg' && s.points.length > 1) || series.find((s) => s.points.length > 1) || series[0];
  const groups = [...new Set(series.map((s) => s.group))];
  const picker = series.length > 1 ? `<select class="pg-pick" aria-label="Choose a stat">${groups.map((g) => `<optgroup label="${esc(g)}">${series.filter((s) => s.group === g).map((s) => `<option value="${s.id}"${s === def ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</optgroup>`).join('')}</select>` : '';
  const charts = series.map((s) => chart(s, s === def, keep)).join('');

  const dayBtns = list.map((d, i) => {
    const x = days.get(d);
    const dots = [x.session || x.notes.length ? '<i class="d1"></i>' : '', x.test ? '<i class="d2"></i>' : '', x.report ? '<i class="d3"></i>' : ''].join('');
    return `<button type="button" class="pg-day${i === 0 ? ' on' : ''}" data-day="${d}"><b>${formatDate(d, { month: 'short', day: 'numeric' })}</b><span>${formatDate(d, { year: 'numeric' })}</span><em>${dots}</em></button>`;
  }).join('');
  const panels = list.map((d, i) => `<div class="pg-panel" data-panel-day="${d}"${i === 0 ? '' : ' hidden'}>${dayPanel(d, days.get(d), show)}</div>`).join('');

  return `<div class="card pg">${PG_CSS}<div class="hd"><h2>Progress</h2>${picker}</div>
${charts}
${list.length ? `<h3 style="margin:16px 0 6px">Tap a date</h3><p class="pg-key"><span><i class="d1"></i>Session / note</span>${show.perf ? '<span><i class="d2"></i>Test</span>' : ''}${show.report ? '<span><i class="d3"></i>Report card</span>' : ''}</p>
<div class="pg-days" role="list">${dayBtns}</div>${panels}` : ''}</div>${PG_JS}`;
}

function chart(s, on, keep) {
  const W = 320, H = 130, L = 6, R = 6, T = 14, B = 22;
  const pts = s.points;
  const t = (x) => Date.parse(x + 'T12:00:00Z');
  const t0 = t(pts[0].x), t1 = t(pts[pts.length - 1].x);
  const vs = pts.map((p) => p.v);
  let lo = s.scale ? s.scale[0] : Math.min(...vs), hi = s.scale ? s.scale[1] : Math.max(...vs);
  if (s.id === 'sessions') lo = 0;
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = s.scale || s.id === 'sessions' ? 0 : (hi - lo) * 0.15;
  lo -= pad; hi += pad;
  const X = (p, i) => (pts.length === 1 ? W / 2 : L + ((t1 === t0 ? i / (pts.length - 1) : (t(p.x) - t0) / (t1 - t0)) * (W - L - R)));
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const xy = pts.map((p, i) => [X(p, i), Y(p.v)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = pts.length > 1 ? `<polygon points="${xy[0][0].toFixed(1)},${H - B} ${line} ${xy[xy.length - 1][0].toFixed(1)},${H - B}" fill="url(#pgf)" opacity=".35"/>` : '';
  // change since first point
  const first = pts[0], last = pts[pts.length - 1];
  const diff = last.v - first.v, better = s.m ? s.m[7] : s.id === 'sessions' ? null : 'up';
  const good = better == null || Math.abs(diff) < 1e-9 ? null : (better === 'up') === diff > 0;
  const dtxt = s.m ? (diff > 0 ? '+' : diff < 0 ? '−' : '') + fmt(s.m, Math.abs(diff)).trim() : s.scale ? (diff > 0 ? '+' : diff < 0 ? '−' : '') + Math.abs(diff).toFixed(1) : '';
  const head = `<div class="pg-now"><b>${esc(last.label.split(': ').slice(1).join(': '))}</b><span>${esc(last.label.split(': ')[0])}${pts.length > 1 && dtxt ? ` · <em class="${good == null ? '' : good ? 'up' : 'down'}">${dtxt}</em> since ${esc(first.label.split(': ')[0])}` : ''}</span></div>`;
  const dots = pts.map((p, i) => {
    const [x, y] = xy[i], tap = p.day && keep.has(p.day);
    return `<g class="pt${tap ? ' tap' : ''}"${tap ? ` data-day="${p.day}" role="button" tabindex="0"` : ''}><title>${esc(p.label)}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="transparent"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pts.length > 30 ? 2.5 : 4}" fill="#000" stroke="#60C9E7" stroke-width="2"/></g>`;
  }).join('');
  const lab = (p, i, anchor) => `<text x="${xy[i][0].toFixed(1)}" y="${H - 6}" text-anchor="${anchor}" font-size="10" fill="#7d8894">${esc(p.label.split(': ')[0])}</text>`;
  return `<div class="pg-chart" data-series="${s.id}"${on ? '' : ' hidden'}>${head}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(s.label)}"><defs><linearGradient id="pgf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#60C9E7"/><stop offset="1" stop-color="#60C9E7" stop-opacity="0"/></linearGradient></defs>
<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="#1e242b"/>${area}${pts.length > 1 ? `<polyline points="${line}" fill="none" stroke="#60C9E7" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''}${dots}
${lab(first, 0, pts.length > 1 ? 'start' : 'middle')}${pts.length > 1 ? lab(last, pts.length - 1, 'end') : ''}</svg>${pts.length === 1 ? '<p class="muted" style="font-size:13px;margin:0">One result so far. The line starts with the next one.</p>' : ''}</div>`;
}

function dayPanel(d, x, show) {
  const rows = [];
  rows.push(`<div class="pg-date">${formatDate(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>`);
  if (x.session) rows.push(`<p class="pg-line">✓ Session attended</p>`);
  for (const n of x.notes) {
    rows.push(`<div class="pg-box"><div class="pg-t">Coach note${n.coach ? ` · ${esc(n.coach)}` : ''}</div>${n.worked_on ? `<p><b>Worked on:</b> ${esc(n.worked_on)}</p>` : ''}${n.cues ? `<p><b>Cues:</b> ${esc(n.cues)}</p>` : ''}${n.homework ? `<p><b>Homework:</b> ${esc(n.homework)}</p>` : ''}${show.videos && n.video_url ? `<p><a href="${esc(n.video_url)}" target="_blank" rel="noopener">Watch video</a></p>` : ''}</div>`);
  }
  if (x.test) {
    const got = METRICS.filter((m) => x.test[m[0]] != null);
    if (got.length || x.test.spray) rows.push(`<div class="pg-box"><div class="pg-t">Test results${x.test.coach ? ` · ${esc(x.test.coach)}` : ''}</div><div class="pg-nums">${got.map((m) => `<div><b>${fmt(m, x.test[m[0]])}</b><span>${esc(m[1])}</span></div>`).join('')}</div>${x.test.spray ? `<p style="margin-top:8px"><b>Spray:</b> ${esc(x.test.spray)}</p>` : ''}</div>`);
  }
  if (x.report) {
    const g = x.report;
    rows.push(`<div class="pg-box"><div class="pg-t">Report card · ${formatDate(g.period + '-01', { month: 'long', year: 'numeric' })}</div><div class="pg-nums">${AREAS.filter(([k]) => g[k]).map(([k, l]) => `<div><b>${esc(GRADE[g[k]])}</b><span>${esc(l)}</span></div>`).join('')}</div>${g.comment ? `<p style="margin-top:8px">“${esc(g.comment)}”${g.coach ? ` <span class="muted">— ${esc(g.coach)}</span>` : ''}</p>` : ''}</div>`);
  }
  if (rows.length === 1) rows.push('<p class="muted" style="margin:0">Nothing recorded this day.</p>');
  return rows.join('');
}

const PG_CSS = `<style>
.pg .hd{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.pg-pick{width:auto;max-width:60%;padding:8px 10px;font-size:14px;border-radius:10px}
.pg-now{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:6px 0 2px}.pg-now b{font-size:26px}.pg-now span{color:#a8b3bd;font-size:13px}
.pg-now em{font-style:normal;font-weight:700}.pg-now em.up{color:#4cd28a}.pg-now em.down{color:#ef7d7d}
.pg-chart svg{width:100%;height:auto;display:block;overflow:visible}.pg .pt.tap{cursor:pointer}.pg .pt.sel circle+circle{fill:#60C9E7;r:6}
.pg-key{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#a8b3bd;margin:0 0 8px}.pg-key span{display:flex;align-items:center;gap:5px}
.pg i{display:inline-block;width:7px;height:7px;border-radius:50%}.pg i.d1{background:#60C9E7}.pg i.d2{background:#f2c14e}.pg i.d3{background:#4cd28a}
.pg-days{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 10px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
.pg-day{flex:0 0 auto;scroll-snap-align:start;display:flex;flex-direction:column;align-items:center;gap:1px;min-width:64px;padding:8px 8px 6px;border-radius:12px;border:1px solid #2a323b;background:#0d1116;color:#fff;font:inherit;cursor:pointer}
.pg-day b{font-size:15px}.pg-day span{font-size:11px;color:#7d8894}.pg-day em{display:flex;gap:3px;height:9px;margin-top:3px}
.pg-day.on{border-color:#60C9E7;background:#0f2530}
.pg-panel{border-top:1px solid #1e242b;padding-top:12px;margin-top:2px}.pg-date{font-weight:700;margin-bottom:8px}
.pg-line{margin:0 0 8px;color:#4cd28a;font-weight:600}
.pg-box{background:#0b0f13;border:1px solid #1e242b;border-radius:12px;padding:10px 12px;margin-bottom:8px}.pg-box p{margin:4px 0 0;font-size:15px}
.pg-t{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#a8b3bd;font-weight:700}
.pg-nums{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:6px}.pg-nums b{display:block;font-size:17px}.pg-nums span{font-size:12px;color:#a8b3bd}
</style>`;

const PG_JS = `<script>(()=>{const root=document.currentScript.previousElementSibling;if(!root||root.dataset.pg)return;root.dataset.pg=1;
const pick=root.querySelector('.pg-pick');
const show=(d,scroll)=>{root.querySelectorAll('.pg-panel').forEach(p=>p.hidden=p.dataset.panelDay!==d);
root.querySelectorAll('.pg-day').forEach(b=>{const on=b.dataset.day===d;b.classList.toggle('on',on);if(on&&scroll)b.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'})});
root.querySelectorAll('.pt').forEach(p=>p.classList.toggle('sel',p.dataset.day===d));};
if(pick)pick.addEventListener('change',()=>root.querySelectorAll('.pg-chart').forEach(c=>c.hidden=c.dataset.series!==pick.value));
root.addEventListener('click',e=>{const t=e.target.closest('[data-day]');if(t&&root.contains(t))show(t.dataset.day,t.classList.contains('pt'))});
root.addEventListener('keydown',e=>{const t=e.target.closest('.pt[data-day]');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();show(t.dataset.day,true)}});
const f=root.querySelector('.pg-day');if(f)show(f.dataset.day,false);})()</script>`;
