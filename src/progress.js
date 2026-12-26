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

// show = { report, perf }: what this viewer may see (coaches see everything)
export async function progressTab(db, a, show) {
  const [tests, grades, months] = await Promise.all([
    show.perf ? all(db, 'SELECT * FROM rapsodo WHERE athlete_id = ? ORDER BY date, id', a.id) : [],
    show.report ? all(db, 'SELECT * FROM grades WHERE athlete_id = ? ORDER BY period', a.id) : [],
    all(db, "SELECT period, SUM(status = 'attended') AS n FROM bookings WHERE athlete_id = ? GROUP BY period ORDER BY period", a.id),
  ]);
  const gradeRows = grades.filter((g) => AREAS.some(([k]) => g[k]));
  const testByDay = new Map(tests.map((t) => [t.date, t])); // last test of the day wins
  const gradeByDay = new Map(gradeRows.map((g) => [reportDay(g), g]));

  // ---- Stats: [{ id, label, box (latest value), points: [{ d: date label, v, val (text), day }] }]
  const series = [];
  for (const m of METRICS) {
    const rows = [...testByDay.values()].filter((t) => t[m[0]] != null);
    if (rows.length) series.push({ id: m[0], label: m[1], m, points: rows.map((t) => ({ d: short(t.date), v: +t[m[0]], val: fmt(m, t[m[0]]), day: 't' + t.date })) });
  }
  if (gradeRows.length) {
    const avg = (g) => { const v = AREAS.map(([k]) => g[k]).filter(Boolean); return v.reduce((x, y) => x + y, 0) / v.length; };
    series.push({ id: 'g_avg', label: 'Report card average', scale: [1, 5], points: gradeRows.map((g) => ({ d: monthShort(g.period), v: avg(g), val: avg(g).toFixed(1), day: 'g' + reportDay(g) })) });
    for (const [k, l] of AREAS) {
      const pts = gradeRows.filter((g) => g[k]).map((g) => ({ d: monthShort(g.period), v: g[k], val: GRADE[g[k]], day: 'g' + reportDay(g) }));
      if (pts.length) series.push({ id: 'g_' + k, label: l, scale: [1, 5], points: pts });
    }
  }
  const cur = currentPeriod(), pastMonths = months.filter((r) => r.period <= cur); // bookings next month don't count yet
  if (pastMonths.length) {
    const pts = [], byP = Object.fromEntries(pastMonths.map((r) => [r.period, r.n || 0]));
    let p = pastMonths[0].period;
    for (let i = 0; p <= cur && i < 60; i++) {
      pts.push({ d: monthShort(p), v: byP[p] || 0, val: String(byP[p] || 0) });
      const [y, mo] = p.split('-').map(Number);
      p = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
    }
    series.push({ id: 'sessions', label: 'Sessions per month', points: pts.slice(-24) });
  }
  for (let i = series.length - 1; i >= 0; i--) if (!series[i].points.length) series.splice(i, 1); // never draw an empty line
  if (!series.length) return `<div class="card"><h2>Progress</h2><p class="muted" style="margin:0">After the first test or report card, the numbers show up here by date.</p></div>`;

  const def = series.find((x) => x.id === 'exit_velo') || series.find((x) => x.points.length > 1) || series[0];
  const boxes = series.map((x) => `<button type="button" class="pg-stat${x === def ? ' on' : ''}" data-stat="${x.id}"><span>${esc(x.label)}</span><b>${esc(x.points[x.points.length - 1].val)}</b></button>`).join('');
  const charts = series.map((x) => chart(x, x === def)).join('');
  const days = new Set(series.flatMap((x) => x.points.map((p) => p.day)).filter(Boolean));
  const panels = [...days].map((k) => `<div class="pg-panel" data-panel-day="${k}" hidden>${k[0] === 't' ? testPanel(k.slice(1), testByDay.get(k.slice(1))) : gradePanel(gradeByDay.get(k.slice(1)))}</div>`).join('');

  return `<div class="card pg">${PG_CSS}<h2>Progress</h2>
<div class="pg-stats">${boxes}</div>
${charts}
<p class="pg-hint">Tap a dot or a date to see that day.</p>${panels}</div>${PG_JS}`;
}

function chart(s, on) {
  const pts = s.points, n = pts.length, STEP = 64, L = 34, R = 34, T = 22, B = 30, H = 170;
  const W = Math.max(320, L + R + (n - 1) * STEP);
  const vs = pts.map((p) => p.v);
  let lo = s.scale ? s.scale[0] : Math.min(...vs), hi = s.scale ? s.scale[1] : Math.max(...vs);
  if (s.id === 'sessions') lo = 0;
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = s.scale || s.id === 'sessions' ? 0 : (hi - lo) * 0.2;
  lo -= pad; hi += pad;
  const X = (i) => (n === 1 ? W / 2 : L + (i * (W - L - R)) / (n - 1));
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const xy = pts.map((p, i) => [X(i), Y(p.v)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const base = H - B;
  const first = pts[0], last = pts[n - 1], diff = last.v - first.v;
  const better = s.m ? s.m[7] : s.id === 'sessions' ? null : 'up';
  const good = better == null || Math.abs(diff) < 1e-9 ? null : (better === 'up') === diff > 0;
  const dtxt = s.m ? (diff > 0 ? '+' : diff < 0 ? '−' : '') + fmt(s.m, Math.abs(diff)).trim() : s.scale ? (diff > 0 ? '+' : diff < 0 ? '−' : '') + Math.abs(diff).toFixed(1) : '';
  const head = `<div class="pg-now"><b>${esc(last.val)}</b><span>${esc(s.label)} · ${esc(last.d)}${n > 1 && dtxt ? ` · <em class="${good == null ? '' : good ? 'up' : 'down'}">${dtxt}</em> since ${esc(first.d)}` : ''}</span></div>`;
  const marks = pts.map((p, i) => {
    const [x, y] = xy[i], tap = !!p.day;
    return `<g class="pt${tap ? ' tap' : ''}"${tap ? ` data-day="${p.day}" role="button" tabindex="0" aria-label="${esc(p.d)}: ${esc(p.val)}"` : ''}>
<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${(y + 6).toFixed(1)}" y2="${base}" stroke="#1e242b" stroke-dasharray="2 3"/>
<rect x="${(x - STEP / 2).toFixed(1)}" y="0" width="${STEP}" height="${H}" fill="transparent"/>
<text x="${x.toFixed(1)}" y="${(y - 10).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${esc(p.val.replace(/ (mph|ft|g|sec)$/, ''))}</text>
<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#000" stroke="#60C9E7" stroke-width="2.5"/>
<text class="dl" x="${x.toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="11" fill="#a8b3bd">${esc(p.d)}</text></g>`;
  }).join('');
  return `<div class="pg-chart" data-series="${s.id}"${on ? '' : ' hidden'}>${head}<div class="pg-scroll"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(s.label)}" style="min-width:${W > 320 ? W + 'px' : '100%'}">
<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#2a323b"/>${n > 1 ? `<polyline points="${line}" fill="none" stroke="#60C9E7" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''}${marks}</svg></div></div>`;
}

function testPanel(d, t) {
  const got = METRICS.filter((m) => t[m[0]] != null);
  return `<div class="pg-date">${formatDate(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>
<div class="pg-nums">${got.map((m) => `<div><span>${esc(m[1])}</span><b>${fmt(m, t[m[0]])}</b></div>`).join('')}</div>${t.spray ? `<p style="margin:8px 0 0"><b>Spray:</b> ${esc(t.spray)}</p>` : ''}`;
}
function gradePanel(g) {
  return `<div class="pg-date">Report card · ${formatDate(g.period + '-01', { month: 'long', year: 'numeric' })}</div>
<div class="pg-nums">${AREAS.filter(([k]) => g[k]).map(([k, l]) => `<div><span>${esc(l)}</span><b>${esc(GRADE[g[k]])}</b></div>`).join('')}</div>`;
}

const PG_CSS = `<style>
.pg-stats{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 10px;margin:4px 0 6px;-webkit-overflow-scrolling:touch}
.pg-stat{flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:104px;padding:9px 12px;border-radius:12px;border:1px solid #2a323b;background:#0d1116;color:#fff;font:inherit;text-align:left;cursor:pointer}
.pg-stat span{font-size:12px;color:#a8b3bd;white-space:nowrap}.pg-stat b{font-size:17px;white-space:nowrap}
.pg-stat.on{border-color:#60C9E7;background:#0f2530}
.pg-now{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:4px 0 0}.pg-now b{font-size:26px}.pg-now span{color:#a8b3bd;font-size:13px}
.pg-now em{font-style:normal;font-weight:700}.pg-now em.up{color:#4cd28a}.pg-now em.down{color:#ef7d7d}
.pg-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 -4px}.pg-scroll svg{display:block;height:auto;max-width:none}
.pg .pt.tap{cursor:pointer;outline:none}.pg .pt:focus-visible circle{stroke:#fff}.pg .pt.sel circle{fill:#60C9E7;r:7}.pg .pt.sel .dl{fill:#60C9E7;font-weight:700}
.pg-hint{font-size:13px;color:#7d8894;margin:6px 0 0}
.pg-panel{border-top:1px solid #1e242b;padding-top:12px;margin-top:10px}.pg-date{font-weight:700;margin-bottom:8px}
.pg-nums{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
.pg-nums div{background:#0b0f13;border:1px solid #1e242b;border-radius:12px;padding:9px 12px}.pg-nums span{display:block;font-size:12px;color:#a8b3bd}.pg-nums b{font-size:18px}
</style>`;

const PG_JS = `<script>(()=>{const root=document.currentScript.previousElementSibling;if(!root||root.dataset.pg)return;root.dataset.pg=1;
const hint=root.querySelector('.pg-hint');
const day=(d)=>{root.querySelectorAll('.pg-panel').forEach(p=>p.hidden=p.dataset.panelDay!==d);root.querySelectorAll('.pt').forEach(p=>p.classList.toggle('sel',!!d&&p.dataset.day===d));if(hint)hint.hidden=!!d;};
const end=(c)=>{const sc=c&&c.querySelector('.pg-scroll');if(sc)sc.scrollLeft=sc.scrollWidth;};
const stat=(id)=>{root.querySelectorAll('.pg-stat').forEach(b=>b.classList.toggle('on',b.dataset.stat===id));let cur;root.querySelectorAll('.pg-chart').forEach(c=>{c.hidden=c.dataset.series!==id;if(!c.hidden)cur=c});day(null);requestAnimationFrame(()=>end(cur));};
root.addEventListener('click',e=>{const s=e.target.closest('.pg-stat');if(s){stat(s.dataset.stat);return}const t=e.target.closest('.pt[data-day]');if(t)day(t.dataset.day)});
root.addEventListener('keydown',e=>{const t=e.target.closest('.pt[data-day]');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();day(t.dataset.day)}});
const c=[...root.querySelectorAll('.pg-chart')].find(x=>!x.hidden);requestAnimationFrame(()=>end(c));})()</script>`;
