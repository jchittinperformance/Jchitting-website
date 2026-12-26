// Coach athlete page: summary first, tap-to-fill forms, everything in tabs
import { one, all } from './db.js';
import { esc } from './html.js';
import { AREAS, AREA_GROUPS, GRADE, LEARNS, FLAGS, METRICS, evalInputs, REPORT_CSS } from './coaching.js';
import { hasReport, hasPerf } from './addons.js';
import { nowLocal, currentPeriod, formatDate, formatHour } from './schedule.js';
import { track, spark } from './parentui.js';
import { groupFor, bmHtml } from './benchmarks.js';

const SHORT = ['', 'Work', 'Dev', 'Solid', 'Strong', 'Elite'];
const KEY = ['exit_velo', 'avg_ev', 'hard_hit', 'bat_speed', 'hand_speed', 'ttc'];
const prevPeriod = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const monthName = (p) => formatDate(p + '-01', { month: 'long' });
const para = (t) => esc(t).replace(/\n/g, '<br>');
const unit = (u) => (u === '°' || u === '%' ? u : ' ' + u);

export const GOAL_IDEAS_ES = ['Cargar a tiempo en cada swing', 'Pegarle a la pelota al frente', 'Manos por dentro de la pelota', 'Quedarse por el medio', 'Cabeza quieta', 'Competir cada pitcheo', 'Un plan en cada turno', 'Swing fuerte con control'];
export const GOAL_IDEAS = ['Load on time every swing', 'Hit the ball out front', 'Hands inside the ball', 'Stay through the middle', 'Keep the head still', 'Compete every pitch', 'Have a plan every at-bat', 'Swing hard with control'];
export const COMMENT_IDEAS = ['Great month.', 'Much more consistent.', 'Timing is getting better.', 'Hands are working better.', 'More confident in the box.', 'Needs more reps at home.', 'Keep doing the homework.', 'Ready for the next step.'];

export const COACH_UI_CSS = `<style>
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}.chip{position:relative}.chip input{position:absolute;opacity:0;width:1px;height:1px}.chip span{display:inline-block;padding:9px 13px;border:1px solid #2a323b;border-radius:999px;background:#07090b;font-size:14px;cursor:pointer;user-select:none}.chip input:checked+span{background:#60C9E7;color:#000;border-color:#60C9E7;font-weight:600}
.seg{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}.seg label{margin:0;position:relative}.seg input{position:absolute;opacity:0;width:1px;height:1px}
.seg span{display:block;text-align:center;padding:7px 0 6px;border:1px solid #2a323b;border-radius:9px;background:#07090b;cursor:pointer;line-height:1.1}.seg span b{display:block;font:700 18px Oswald,sans-serif}.seg span small{font-size:10px;color:#a8b3bd;font-weight:600}
.seg input:checked+span{background:#60C9E7;border-color:#60C9E7;color:#000}.seg input:checked+span small{color:#000}.seg input:focus-visible+span{outline:2px solid #fff}
.gr{margin:0 0 12px}.gr .t{display:flex;justify-content:space-between;font-weight:600;font-size:15px;margin-bottom:6px}.gr .t span{color:#a8b3bd;font-weight:500;font-size:13px}
.idea{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.idea button{background:#0b1820;border:1px dashed #235563;color:#c9e9f3;border-radius:999px;padding:7px 11px;font:500 13px Inter,sans-serif;cursor:pointer}
.qa{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:14px;position:relative}
.qa a,.qa button{display:flex;flex-direction:column;align-items:center;gap:4px;text-decoration:none;color:#fff;background:#07090b;border:1px solid #1e242b;border-radius:12px;padding:10px 4px;font:600 12px Inter,sans-serif;cursor:pointer}
.qa a.p{background:#60C9E7;border-color:#60C9E7;color:#000}.qa i{font-style:normal;font-size:20px;line-height:1}
.sumrow{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #1e242b}.sumrow:last-child{border-bottom:0}
.edit{margin-top:10px}.edit>summary{cursor:pointer;color:#60C9E7;font-weight:600;list-style:none}.edit>summary::-webkit-details-marker{display:none}
.kf{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;align-items:end}.kf label{margin:0 0 4px;font-size:13px}.kf input{padding:11px 12px}
</style>
<script>document.addEventListener('click',function(e){var b=e.target.closest('[data-fill]');if(!b)return;e.preventDefault();var t=document.getElementById(b.dataset.target);if(!t)return;var v=b.dataset.fill;
if(b.dataset.mode==='append'){t.value=(t.value.trim()?t.value.trim()+' ':'')+v}else{t.value=v}t.focus()});</script>`;

export const gradeTaps = (name, v) => `<div class="seg" role="radiogroup">${[1, 2, 3, 4, 5].map((i) => `<label><input type="radio" name="${name}" value="${i}"${+v === i ? ' checked' : ''}><span><b>${i}</b><small>${SHORT[i]}</small></span></label>`).join('')}</div>`;
export const ideas = (list, target, mode = 'set') => `<div class="idea">${list.map((t) => `<button type="button" data-fill="${esc(t)}" data-target="${target}" data-mode="${mode}">+ ${esc(t)}</button>`).join('')}</div>`;

export async function coachSections(db, a, isOwner) {
  const period = currentPeriod(), today = nowLocal().date;
  const [bp, goals, grades, last, flags, rap] = await Promise.all([
    one(db, 'SELECT * FROM blueprints WHERE athlete_id = ? ORDER BY id DESC LIMIT 1', a.id),
    all(db, 'SELECT * FROM goals WHERE athlete_id = ? AND period = ? ORDER BY id', a.id, period),
    one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, period),
    one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, prevPeriod(period)),
    all(db, 'SELECT * FROM flags WHERE athlete_id = ? AND resolved_at IS NULL ORDER BY id DESC', a.id),
    all(db, 'SELECT * FROM rapsodo WHERE athlete_id = ? ORDER BY date, id', a.id),
  ]);
  const lastVal = (k) => { for (let i = rap.length - 1; i >= 0; i--) if (rap[i][k] != null) return rap[i][k]; return null; };
  const goalsDone = goals.filter((g) => g.done).length;

  // ---- Flags (shown on Overview)
  const flagsHtml = `<div class="card"${flags.length ? ' style="border-left:4px solid #e0a03a"' : ''}><h2>Flags</h2>
${flags.map((f) => `<div class="sumrow"><span><b>${esc(f.kind)}</b>${f.note ? ` · ${esc(f.note)}` : ''}<br><span class="muted" style="font-size:13px">${esc(f.coach || '')} · ${formatDate(String(f.created_at).slice(0, 10))}</span></span>${isOwner ? `<form class="inline" method="post" action="/coach/flags/${f.id}/resolve"><button class="btn small ghost">Resolve</button></form>` : ''}</div>`).join('') || '<p class="muted" style="margin:0">No open flags.</p>'}
<details class="edit"><summary>+ Flag this athlete for JC</summary><form method="post" action="/coach/athletes/${a.id}/flag"><div class="chips">${FLAGS.map((k, i) => `<label class="chip"><input type="radio" name="kind" value="${esc(k)}"${i === 0 ? ' checked' : ''}><span>${esc(k)}</span></label>`).join('')}</div>
<input name="note" maxlength="300" placeholder="What happened? (optional)" style="margin-top:6px"><div style="margin-top:10px"><button class="btn small">Send flag</button></div></form></details></div>`;

  // ---- Blueprint: summary first, edit when needed
  const bpForm = `<form method="post" action="/coach/athletes/${a.id}/blueprint">
<label>Strengths</label><textarea id="bp-s-${a.id}" name="strengths" required rows="3">${esc(bp?.strengths || '')}</textarea>${ideas(['Quick hands', 'Good balance', 'Strong lower half', 'Sees the ball well', 'Coachable', 'Competes'], `bp-s-${a.id}`, 'append')}
<label>What to improve</label><textarea id="bp-i-${a.id}" name="improve" required rows="3">${esc(bp?.improve || '')}</textarea>${ideas(['Load late', 'Hands drift back', 'Pulls off the ball', 'Head moves', 'Long swing', 'Hits out of the zone'], `bp-i-${a.id}`, 'append')}
<label>How they learn best</label><div class="chips">${LEARNS.map((l) => `<label class="chip"><input type="radio" name="learns" value="${esc(l)}"${bp?.learns === l ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
<label>First focus</label><input id="bp-f-${a.id}" name="focus" maxlength="300" value="${esc(bp?.focus || '')}">${ideas(GOAL_IDEAS.slice(0, 5), `bp-f-${a.id}`)}
<div style="margin-top:12px"><button class="btn small">${bp ? 'Update blueprint' : 'Save blueprint'}</button></div></form>`;
  const bpHtml = `<div class="card"><h2>Swing blueprint</h2>${bp ? `<div class="sumrow"><b>Strengths</b><span style="text-align:right">${para(bp.strengths)}</span></div><div class="sumrow"><b>Improve</b><span style="text-align:right">${para(bp.improve)}</span></div>${bp.learns ? `<div class="sumrow"><b>Learns by</b><span>${esc(bp.learns)}</span></div>` : ''}${bp.focus ? `<div class="sumrow"><b>Focus</b><span style="text-align:right">${esc(bp.focus)}</span></div>` : ''}
<p class="muted" style="font-size:13px;margin:8px 0 0">${esc(bp.coach || '')} · ${formatDate(bp.date)}</p><details class="edit"><summary>Edit blueprint</summary>${bpForm}</details>`
    : `<p class="muted" style="font-size:14px">Fill this out after the first session. Tap the suggestions to write it faster. The family sees it in their portal.</p>${bpForm}`}</div>`;

  // ---- Report: goals + tap grades (pre-filled from last month)
  const pre = grades || last;
  const fromLast = !grades && last;
  const reportHtml = `<div class="card"><h2>Goals · ${monthName(period)}</h2>${a.report_lang === 'es' ? ES_NOTE : ''}${hasReport(a) ? '' : '<p class="muted" style="font-size:14px">No report card add-on: the family doesn\'t see goals and grades.</p>'}
${goals.length ? `<div class="goalbar">${track(goalsDone / goals.length)}<b>${goalsDone}/${goals.length}</b></div>` : ''}
${goals.map((g) => `<div class="sumrow" style="align-items:center"><span>${g.done ? '✓ ' : ''}${esc(g.text)}</span><span class="row" style="gap:6px;flex-wrap:nowrap">${g.done ? '<span class="pill active">Done</span>' : `<form class="inline" method="post" action="/coach/goals/${g.id}/done"><button class="btn small">✓</button></form>`}<form class="inline" method="post" action="/coach/goals/${g.id}/delete"><button class="btn small ghost" aria-label="Remove goal">✕</button></form></span></div>`).join('') || '<p class="muted">Set 2–3 goals for this month. Tap one below.</p>'}
${goals.length < 5 ? `<form method="post" action="/coach/athletes/${a.id}/goal" style="margin-top:10px">${ideas((a.report_lang === 'es' ? GOAL_IDEAS_ES : GOAL_IDEAS).filter((t) => !goals.some((g) => g.text === t)).slice(0, 6), `goal-${a.id}`)}<div class="row"><input id="goal-${a.id}" name="text" maxlength="200" placeholder="Or type a goal" style="flex:1;min-width:180px" required><button class="btn small">Add goal</button></div></form>` : ''}</div>
<div class="card"><h2>Report card · ${monthName(period)}</h2>${fromLast ? `<p class="alert" style="margin:0 0 12px;font-size:14px">Pre-filled from ${monthName(prevPeriod(period))}. Change only what moved, then save.</p>` : ''}
<form class="rcf" method="post" action="/coach/athletes/${a.id}/grades"><p class="rlegend">1 Needs work · 2 Developing · 3 Solid · 4 Strong · 5 Elite</p>${AREA_GROUPS.map((grp) => `<div class="ggrp">${grp}</div>${AREAS.filter(([, , x]) => x === grp).map(([k, l]) => `<div class="gr"><div class="t">${l}${last && last[k] ? `<span>Last month: ${GRADE[last[k]]}</span>` : ''}</div>${gradeTaps(k, pre?.[k])}</div>`).join('')}`).join('')}
<div class="ggrp">Coach's evaluation</div>${evalInputs(grades, `ev-${a.id}`)}${ideas(COMMENT_IDEAS.slice(0, 5), `ev-${a.id}-strengths`, 'append')}
<div style="margin-top:10px"><button class="btn" style="width:100%">Save report card</button></div></form></div>${REPORT_CSS}<style>.card textarea[name=strengths],.card textarea[name=working_on],.card textarea[name=next_focus]{min-height:64px}</style>`;

  // ---- Data: 4 key numbers, the rest folded
  const field = ([k, l, u]) => { const lv = lastVal(k); return `<div><label>${l} <span class="muted" style="font-weight:400">(${u})</span></label><input name="${k}" inputmode="decimal" placeholder="${lv != null ? 'Last ' + lv : ''}"></div>`; };
    const history = rap.length ? `<div class="mt" style="margin-bottom:14px">${METRICS.filter((m) => lastVal(m[0]) != null).map((m) => `<div><div class="v">${(+lastVal(m[0])).toFixed(m[5])}<small>${esc(m[2])}</small></div><div class="l">${esc(m[1])}</div>${bmHtml(m, +lastVal(m[0]), groupFor(a))}${spark(rap.map((r) => r[m[0]]))}</div>`).join('')}</div>
<details class="edit" style="margin-bottom:12px"><summary>All tests (${rap.length})</summary><div class="scroll"><table><thead><tr><th>Date</th>${METRICS.map((m) => `<th style="white-space:nowrap">${m[1]}</th>`).join('')}</tr></thead><tbody>${[...rap].reverse().map((r) => `<tr><td style="white-space:nowrap">${formatDate(r.date)}</td>${METRICS.map((m) => `<td>${r[m[0]] == null ? '—' : (+r[m[0]]).toFixed(m[5])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '';
  const dataHtml = `<div class="card"><h2>Performance data</h2>${hasPerf(a) ? '' : '<p class="muted" style="font-size:14px">No performance data add-on: the family doesn\'t see these numbers.</p>'}${history}
<form method="post" action="/coach/athletes/${a.id}/rapsodo"><h3 style="margin:4px 0 8px">New test</h3>
<label>Date</label><input name="date" type="date" value="${today}" style="max-width:200px">
<h4 class="grp" style="margin-top:14px">Rapsodo · ball flight</h4><div class="kf">${METRICS.filter((m) => m[6] === 'Rapsodo').map(field).join('')}</div>
<label>Spray % (pull / middle / oppo)</label><div class="kf" style="grid-template-columns:repeat(3,1fr)"><input name="pull" inputmode="numeric" placeholder="Pull"><input name="middle" inputmode="numeric" placeholder="Middle"><input name="oppo" inputmode="numeric" placeholder="Oppo"></div>
<h4 class="grp">Blast Motion · swing</h4><div class="kf">${METRICS.filter((m) => m[6] === 'Blast').map(field).join('')}</div>
<p class="muted" style="font-size:13px">Session averages from each app. Leave blank what you didn't measure. Testing a whole group? Use <a href="/coach/tests">Test day</a>.</p>
<button class="btn small">Save test</button></form></div>`;

  // ---- Overview snapshot
  const metricsSnap = METRICS.filter((m) => KEY.includes(m[0]) && lastVal(m[0]) != null);
  const snapshot = `${goals.length || (grades && AREAS.some(([k]) => grades[k])) ? `<div class="card"><div class="hd"><h2>This month</h2><button class="btn small ghost" data-go="report">Edit</button></div>
${goals.length ? `<div class="goalbar">${track(goalsDone / goals.length)}<b style="white-space:nowrap">${goalsDone}/${goals.length} goals</b></div>` : ''}
${grades && AREAS.some(([k]) => grades[k]) ? `<div class="gb">${AREAS.filter(([k]) => grades[k]).map(([k, l]) => `<div><div class="t"><b>${l}</b><span>${GRADE[grades[k]]}</span></div>${track(grades[k] / 5)}</div>`).join('')}</div>` : `<p class="muted" style="margin:10px 0 0">Not graded yet. <a href="#" data-go="report">Grade now</a></p>`}</div>` : ''}
${metricsSnap.length ? `<div class="card"><div class="hd"><h2>Numbers</h2><button class="btn small ghost" data-go="data">Add test</button></div><div class="mt">${metricsSnap.map((m) => `<div><div class="v">${(+lastVal(m[0])).toFixed(m[5])}<small>${esc(m[2])}</small></div><div class="l">${esc(m[1])}</div>${bmHtml(m, +lastVal(m[0]), groupFor(a))}${spark(rap.map((r) => r[m[0]]))}</div>`).join('')}</div></div>` : ''}`;

  return { flagsHtml, bpHtml, reportHtml, dataHtml, snapshot, flagCount: flags.length, needsBlueprint: !bp, needsGrades: !grades && hasReport(a) };
}

// Families who chose Spanish reports: coaches write goals, comments and notes in Spanish
export const ES_NOTE = '<div class="alert" style="background:#2a1f0a;border:1px solid #6b4e12;color:#f2c14e;border-radius:10px;padding:10px 12px;margin:8px 0 12px;font-size:14px"><b>This family reads reports in Spanish.</b> Write goals, comments and notes in Spanish.</div>';
