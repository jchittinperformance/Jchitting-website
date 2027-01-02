import { planFor } from './weekplan.js';
// Fast coach input: tap-based session notes, plan templates, Test day and Grade the month
import { one, all, run, getSetting, setSetting } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, formatDate, formatHour, currentPeriod } from './schedule.js';
import { METRICS, AREAS, AREA_GROUPS, GRADE, EVALS, saveGrades as saveMonth, REPORT_CSS } from './coaching.js';
import { hasReport } from './addons.js';
import { alertParentOf } from './alerts.js';
import { gradeTaps, ideas, COMMENT_IDEAS, COACH_UI_CSS } from './coachui.js';

// Drill library from JC's Daily Plan app (stations → drills)
export const DEFAULT_DRILLS = {
  'Tee': ['Normal', 'Short Bat', 'One Hand', 'Top Hand Only', 'High Tee', 'Close Tee', 'Box', 'Inside / Back of the Plate', 'Two Tees', 'Tee Against Wall', 'No Legs', 'Knee Down / Just Hands', '123 Swing', 'Knob to Ball', 'Rotating Disc (back foot)'],
  'Short Tee': ['Bosu', 'Heavy Bat', 'Outside Pitch', 'Swing Knee Down', 'Legs Hold'],
  'Soft Toss': ['Wood', 'Knee Down', 'Step Back', 'Wall', 'Split Grip', 'Rapid Fire', 'Balance', 'Ball Drop', 'Ball Roll Back', 'One Hand', 'Back Leg Bosu', 'Knee Down Get Up', 'ABC Swing', '123 Route', 'Flip Middle of Body', 'Two Balls', 'Heavy Balls', 'Fungo', 'Box', 'Bounce'],
  'Front Toss': ['Normal', 'Balance', 'Step Back', 'Step Back Wide', 'Bosu / Swing Knee Down', 'Bosu Get Up', 'Yellow Sticks', 'Wall', 'Crossed (1B side)', 'Crossed (3B side)', 'Chair', 'Bounce', 'Rapid Fire', 'Rapid Fire Drop 5', 'Two Balls', 'Heavy Balls', 'Ball Roll', 'Walking Drill', 'Back Leg Lift', 'Ramp', 'Bosu + Med Ball', 'Free'],
  'Machine / Live': ['Normal', 'Free', 'Front', 'Back', 'Middle', 'Oppo', 'Middle Away', 'Ground Balls Oppo', 'Line Drives Oppo', 'No Legs', 'Wide / No Stride', '2-0 Count', 'Routine', 'Lay Off Bad Pitches', 'Soft Baseballs'],
  'Add-ons': ['Short Bat', 'Heavy Bat', 'Wood Bat', 'Camwood', 'Blue Ball', 'Heavy Balls', 'Band — Front Arm', 'Band — Elbows', 'Band — Neck', 'Band — Back Foot', 'Band — Out Front', 'Bosu', 'Small Bosu', 'Mat', 'Split Grip'],
};
export const DEFAULT_LISTS = {
  cues: ['Stop Out Front', 'Stop Hands Out Front', 'Load Early', 'Hands Load First', 'Only Hands', 'Keep Your Head Down', 'Eyes on Contact', 'Stay Back', 'Lean Back', 'Engage Back Leg', 'Exaggerate Load', 'Rhythm', 'Hold Extension', 'Let the Ball Travel', 'Swing Hard'],
  homework: ['Tee: One Hand', 'Tee: Normal', 'Tee: Knob to Ball', 'Dry swings 25', 'Band — Front Arm', 'Soft Toss: Step Back', 'Visualization 5 min'],
};

const T = (focus, steps, fixing, goal) => `FOCUS: ${focus}\n${steps.map(([k, v]) => `${k}: ${v}`).join('\n')}\nWhat we're fixing: ${fixing}\nNext goal: ${goal}`;
export const DEFAULT_TEMPLATES = [
  ['Foundation (youth)', T('Stay Back', [['Tee', 'Normal / Knob to Ball'], ['Soft Toss', 'Balance'], ['Front Toss', 'Normal'], ['Machine / Live', 'Routine']], 'Basic foundation: stance, simple load, balance', 'Strong legs, on top of the ball and extending')],
  ['Load / timing', T('Load Early', [['Tee', '123 Swing'], ['Soft Toss', 'ABC Swing'], ['Front Toss', 'Step Back'], ['Machine / Live', 'Normal, load on time']], 'Late or rushed load', 'Get to the launch position on time, every pitch')],
  ['Hands / connection', T('Hands Load First', [['Tee', 'One Hand / Top Hand Only'], ['Soft Toss', 'Split Grip'], ['Front Toss', 'Yellow Sticks'], ['Machine / Live', 'Middle']], 'Hands getting away from the body, swing long and around', 'Hands tight to the back shoulder, short to the ball')],
  ['Shoulders / stay squared', T('Only Hands', [['Tee', 'Box'], ['Soft Toss', 'Step Back'], ['Front Toss', 'Crossed (1B side)'], ['Machine / Live', 'Oppo']], 'Shoulders turning or dipping, swing gets long', 'Shoulders squared, hands react first')],
  ['Back side / lower half', T('Engage Back Leg', [['Tee', 'Rotating Disc (back foot)'], ['Short Tee', 'Legs Hold'], ['Soft Toss', 'Back Leg Bosu'], ['Machine / Live', 'Wide / No Stride']], 'Shifting forward, back leg not working', 'Stay back, strong legs, drive through the ball')],
  ['Extension / through the ball', T('Hold Extension', [['Tee', 'Tee Against Wall'], ['Soft Toss', 'Ball Roll Back'], ['Front Toss', 'Walking Drill'], ['Machine / Live', 'Line Drives Oppo']], 'Not extending, finishing to the pocket', 'Stop out front and extend toward the pitcher')],
  ['Approach / game ready', T('Let the Ball Travel', [['Tee', 'Inside / Back of the Plate'], ['Front Toss', 'Rapid Fire'], ['Machine / Live', '2-0 Count / Lay Off Bad Pitches']], 'Chasing, not hunting a pitch', 'A plan for every at-bat, swing at strikes')],
];

export async function getLists(db) {
  let saved = {};
  try { saved = JSON.parse((await getSetting(db, 'quick_lists')) || '{}'); } catch { saved = {}; }
  const drills = saved.drills && typeof saved.drills === 'object' && Object.keys(saved.drills).length ? saved.drills : DEFAULT_DRILLS;
  return { cues: saved.cues?.length ? saved.cues : DEFAULT_LISTS.cues, homework: saved.homework?.length ? saved.homework : DEFAULT_LISTS.homework, drills };
}
export async function getTemplates(db) {
  try { const t = JSON.parse((await getSetting(db, 'plan_templates')) || 'null'); return Array.isArray(t) && t.length ? t : DEFAULT_TEMPLATES; } catch { return DEFAULT_TEMPLATES; }
}

const CHIP_CSS = `<style>.chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}.chip{position:relative}.chip input{position:absolute;opacity:0;width:1px;height:1px}.chip span{display:inline-block;padding:10px 14px;border:1px solid #2a323b;border-radius:999px;background:#07090b;font-size:15px;cursor:pointer;user-select:none}.chip input:checked+span{background:#60C9E7;color:#000;border-color:#60C9E7;font-weight:600}.chip input:focus-visible+span{outline:2px solid #fff}</style>`;
const chips = (name, items, type = 'checkbox') => `<div class="chips">${items.map((t) => `<label class="chip"><input type="${type}" name="${name}" value="${esc(t)}"><span>${esc(name === 'worked' ? t.replace(/^[^:]+:\s*/, '') : t)}</span></label>`).join('')}</div>`;

// ---------------- Quick session note

export async function quickNotePage(db, P, q) {
  const b = q.get('b') ? await one(db, 'SELECT b.*, a.name, a.level, a.status, a.online FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.id = ?', +q.get('b')) : null;
  const a = b ? { id: b.athlete_id, name: b.name, level: b.level, status: b.status, online: b.online } : (q.get('a') ? await one(db, 'SELECT * FROM athletes WHERE id = ?', +q.get('a')) : null);
  if (!a) return redirect('/coach');
  const L = await getLists(db);
  const full = await one(db, 'SELECT id, name, routine FROM athletes WHERE id = ?', a.id);
  const wp = full ? await planFor(db, full) : null;
  const routine = [full?.routine || '', ...(wp?.steps || []).map((x) => x.v)].join('\n');
  const bp = await one(db, 'SELECT focus FROM blueprints WHERE athlete_id = ? ORDER BY id DESC LIMIT 1', a.id);
  const goals = await all(db, 'SELECT text FROM goals WHERE athlete_id = ? AND period = ? AND done = 0 ORDER BY id', a.id, currentPeriod());
  const lastNote = await one(db, 'SELECT * FROM notes WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 1', a.id);
  const showsVideo = a.status === 'Active Member' || a.online;
  const low = routine.toLowerCase();
  // Drills from this athlete's plan go to the top
  const fromPlan = [];
  for (const [st, list] of Object.entries(L.drills)) for (const d of list) if (d.length > 3 && low.includes(d.toLowerCase())) fromPlan.push(`${st}: ${d}`);
  // What was checked last time, to repeat it in one tap
  const lastVals = [];
  if (lastNote) {
    for (const part of String(lastNote.worked_on || '').split(' · ')) { const i = part.indexOf(':'); if (i > 0) { const st = part.slice(0, i).trim(); for (const d of part.slice(i + 1).split(' / ')) lastVals.push(`${st}: ${d.trim().replace(/\.$/, '')}`); } }
    if (lastNote.cues) lastVals.push(lastNote.cues);
    for (const h of String(lastNote.homework || '').split(', ')) if (h) lastVals.push(h);
  }
  const focus = [bp?.focus, ...goals.map((g) => g.text)].filter(Boolean);
  return P({ title: 'Session note', active: '/coach', body: `${CHIP_CSS}<style>.st summary{display:flex;justify-content:space-between;cursor:pointer;font-weight:600;padding:8px 0;list-style:none}.st summary::-webkit-details-marker{display:none}.st summary i{font-style:normal;color:#60C9E7;font-size:13px}
.qbar{position:sticky;bottom:0;z-index:5;background:linear-gradient(transparent,#000 30%);padding:18px 0 calc(10px + env(safe-area-inset-bottom));margin-top:12px}.qbar .row{flex-wrap:nowrap}.qcount{font-size:13px;color:#a8b3bd;margin-bottom:6px}</style>
<p><a href="/coach">← Today</a> · <a href="/coach/athletes/${a.id}">${esc(a.name.split(' ')[0])}'s page</a></p>
<h1 style="margin-bottom:4px">${esc(a.name)}</h1>
<p class="muted" style="margin-top:0">${b ? `${formatDate(b.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}` : 'Session note'}${a.level ? ` · ${esc(a.level)}` : ''}</p>
${focus.length ? `<div class="card" style="padding:12px 16px;border-left:4px solid #60C9E7"><div class="muted" style="font-size:12px;text-transform:uppercase;letter-spacing:1px">Working on</div>${focus.map((t) => `<div>• ${esc(t)}</div>`).join('')}</div>` : ''}
<form method="post" action="/coach/quick" class="card" id="qn">
<input type="hidden" name="athlete_id" value="${a.id}">${b ? `<input type="hidden" name="booking_id" value="${b.id}">` : ''}
${lastVals.length ? `<button type="button" class="btn small ghost" id="repeat" data-vals="${esc(JSON.stringify(lastVals))}" style="width:100%;margin-bottom:12px">↻ Same as last session (${formatDate(lastNote.date, { month: 'short', day: 'numeric' })})</button>` : ''}
<h3 style="margin-top:0">Worked on</h3>
${fromPlan.length ? `<div class="muted" style="font-size:13px">From ${esc(a.name.split(' ')[0])}'s plan</div>${chips('worked', fromPlan)}` : ''}
${Object.entries(L.drills).map(([st, list]) => `<details class="st" style="border-bottom:1px solid #1e242b"><summary>${esc(st)}<i data-n></i></summary>${chips('worked', list.map((d) => `${st}: ${d}`).filter((v) => !fromPlan.includes(v)))}</details>`).join('')}
<h3>Cue</h3>${chips('cue', L.cues, 'radio')}<input name="cue_text" placeholder="Or type a cue" style="margin-top:6px">
<h3>Homework</h3>${chips('homework', L.homework)}
<details style="margin-top:14px"><summary style="cursor:pointer;color:#60C9E7;font-weight:600">+ Add a line or a video</summary>
<label>Extra note</label><input name="extra" maxlength="300" placeholder="Anything else (optional)">
<label>Video link${showsVideo ? '' : ' <span class="muted" style="font-weight:400">· pay-as-you-go families don\'t see videos</span>'}</label><input name="video_url" type="url" placeholder="https://"></details>
<div class="qbar"><div class="qcount" id="qc">Tap what you did. Nothing selected yet.</div><div class="row"><button class="btn" style="flex:1">Save${b ? ' · mark attended' : ''}</button>${b ? '<button class="btn ghost" name="skip" value="1">No note</button>' : ''}</div></div>
</form>
<script>(function(){var f=document.getElementById('qn');function upd(){var w=f.querySelectorAll('input[name=worked]:checked').length,c=f.querySelector('input[name=cue]:checked')||f.cue_text.value.trim(),h=f.querySelectorAll('input[name=homework]:checked').length;
document.getElementById('qc').textContent=(w||c||h)?w+' drill'+(w===1?'':'s')+' · '+(c?'1 cue':'no cue')+' · '+h+' homework':'Tap what you did. Nothing selected yet.';
f.querySelectorAll('details.st').forEach(function(d){var n=d.querySelectorAll('input:checked').length;d.querySelector('[data-n]').textContent=n?n+' ✓':''})}
f.addEventListener('change',upd);f.cue_text.addEventListener('input',upd);
var same={};f.querySelectorAll('input[name=worked]').forEach(function(i){(same[i.value]=same[i.value]||[]).push(i)});f.addEventListener('change',function(e){var i=e.target;if(i.name==='worked'&&same[i.value])same[i.value].forEach(function(x){x.checked=i.checked})});
var r=document.getElementById('repeat');if(r)r.onclick=function(){var v=JSON.parse(r.dataset.vals);f.querySelectorAll('input[name=worked],input[name=cue],input[name=homework]').forEach(function(i){if(v.indexOf(i.value)>=0){i.checked=true;var d=i.closest('details');if(d)d.open=true}});upd();r.textContent='✓ Loaded last session. Adjust and save.'};upd()})();</script>` });
}

export async function saveQuickNote(db, user, f) {
  const id = +f.get('athlete_id');
  const a = await one(db, 'SELECT id, name FROM athletes WHERE id = ?', id);
  if (!a) return redirect('/coach');
  const bk = f.get('booking_id') ? await one(db, 'SELECT * FROM bookings WHERE id = ? AND athlete_id = ?', +f.get('booking_id'), id) : null;
  if (bk && bk.status === 'booked') await run(db, "UPDATE bookings SET status = 'attended', coach = COALESCE(coach, ?) WHERE id = ?", user.name || null, bk.id);
  if (f.get('skip')) return redirect('/coach?msg=' + encodeURIComponent(`${a.name}: attended.`));
  const clip = (v, n = 300) => String(v || '').trim().slice(0, n);
  const worked = f.getAll('worked').map((x) => clip(x, 60)).filter(Boolean);
  const extra = clip(f.get('extra'));
  const cue = clip(f.get('cue_text'), 120) || clip(f.get('cue'), 120);
  const homework = f.getAll('homework').map((x) => clip(x, 60)).filter(Boolean).join(', ');
  const video = clip(f.get('video_url'), 500);
  if (video && !/^https:\/\/[^\s"<>]+$/i.test(video)) return redirect(`/coach/quick?${bk ? 'b=' + bk.id : 'a=' + id}&err=` + encodeURIComponent('Video link must start with https://'));
  if (!worked.length && !extra && !cue && !homework && !video) return redirect(`/coach/quick?${bk ? 'b=' + bk.id : 'a=' + id}&err=` + encodeURIComponent('Tap at least one button, or use "Attended, no note".'));
  const byStation = {};
  for (const w of worked) { const i = w.indexOf(':'); const st = i > 0 ? w.slice(0, i).trim() : ''; const d = i > 0 ? w.slice(i + 1).trim() : w; (byStation[st] ||= []).push(d); }
  const workedText = [Object.entries(byStation).map(([st, ds]) => (st ? `${st}: ${ds.join(' / ')}` : ds.join(', '))).join(' · '), extra].filter(Boolean).join('. ');
  await run(db, 'INSERT INTO notes (athlete_id, date, coach, worked_on, cues, homework, video_url) VALUES (?, ?, ?, ?, ?, ?, ?)', id, bk ? bk.date : nowLocal().date, user.name, workedText, cue, homework, video || null);
  { const txt = String(cue || workedText || '').trim(); await alertParentOf(db, id, { kind: 'notes', title: 'Coach notes', body: `${user.name ? 'Coach ' + user.name.split(' ')[0] + ': ' : ''}${txt ? '"' + txt.slice(0, 120) + '"' : 'New notes from today.'}`, label: 'See notes', url: `/portal?a=${id}#notes`, key: `note-${id}-${Date.now()}` }); }
  return redirect('/coach?msg=' + encodeURIComponent(`Note saved for ${a.name}.`));
}

// ---------------- Plan templates (used on the athlete page)

export async function templatePicker(db) {
  const T = await getTemplates(db);
  return `<label>Start from a template</label><select onchange="if(this.value!==''){var t=this.form.routine;if(!t.value.trim()||confirm('Replace the current plan with this template?'))t.value=JSON.parse(this.value);}this.selectedIndex=0"><option value="">Choose a template…</option>${T.map(([n, t]) => `<option value="${esc(JSON.stringify(t))}">${esc(n)}</option>`).join('')}</select>`;
}

// ---------------- Test day

export async function testDayPage(db, P, q) {
  let date = q.get('date') || nowLocal().date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = nowLocal().date;
  const extra = (q.get('add') || '').split(',').map(Number).filter(Boolean);
  const booked = await all(db, "SELECT DISTINCT a.id, a.name, a.perf_until FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended') ORDER BY a.name", date);
  const added = extra.length ? await all(db, `SELECT id, name, perf_until FROM athletes WHERE id IN (${extra.map(() => '?').join(',')})`, ...extra) : [];
  const list = [...booked, ...added.filter((x) => !booked.some((b) => b.id === x.id))];
  const everyone = await all(db, 'SELECT id, name FROM athletes ORDER BY name');
  const today = nowLocal().date;
  const cell = (aid, k) => `<td><input name="${k}_${aid}" inputmode="decimal" style="min-width:74px;padding:8px"></td>`;
  return P({ title: 'Test day', active: '/coach', body: `
<p><a href="/coach">← Today</a></p>
<h1>Test day</h1>
<p class="muted">Each athlete's Rapsodo and Blast numbers together. Leave blank anything you didn't measure, then save everything at once.</p>
<form method="get" class="row" style="margin-bottom:12px"><input type="date" name="date" value="${date}" onchange="this.form.submit()" style="max-width:200px"></form>
<form method="get" class="row" style="margin-bottom:16px"><input type="hidden" name="date" value="${date}"><input type="hidden" name="add" value="${extra.join(',')}"><select name="pick" style="flex:1;min-width:200px" onchange="this.form.add.value=(this.form.add.value?this.form.add.value+',':'')+this.value;this.form.submit()"><option value="">+ Add an athlete who isn't booked today</option>${everyone.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></form>
${list.length ? `<form method="post" action="/coach/tests"><input type="hidden" name="date" value="${date}"><input type="hidden" name="ids" value="${list.map((x) => x.id).join(',')}">
${COACH_UI_CSS}${list.map((x) => { const inp = (k, l, u) => `<div><label>${l}${u ? ` <span class="muted" style="font-weight:400">(${u})</span>` : ''}</label><input name="${k}_${x.id}" inputmode="decimal"></div>`; const KEYS = ['exit_velo', 'avg_ev', 'bat_speed', 'ttc'];
  return `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(x.name)}</h3>${x.perf_until && x.perf_until >= today ? '' : '<span class="pill inactive">no add-on</span>'}</div>
<h4 class="grp" style="margin-top:12px">Rapsodo</h4><div class="kf">${METRICS.filter((m) => m[6] === 'Rapsodo').map((m) => inp(m[0], m[1], m[2])).join('')}</div>
<div class="kf" style="grid-template-columns:repeat(3,1fr);margin-top:8px">${inp('pull', 'Pull %')}${inp('middle', 'Mid %')}${inp('oppo', 'Oppo %')}</div>
<h4 class="grp">Blast Motion</h4><div class="kf">${METRICS.filter((m) => m[6] === 'Blast').map((m) => inp(m[0], m[1], m[2])).join('')}</div></div>`; }).join('')}
<button class="btn" style="width:100%">Save all tests</button></form>` : '<p class="muted">No athletes booked on this day. Add one above.</p>'}` });
}

export async function saveTestDay(db, user, f) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get('date'))) ? String(f.get('date')) : nowLocal().date;
  const ids = String(f.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 80);
  let saved = 0;
  for (const id of ids) {
    if (!(await one(db, 'SELECT id FROM athletes WHERE id = ?', id))) continue;
    const vals = METRICS.map(([k, , , lo, hi, dec]) => { const s = String(f.get(`${k}_${id}`) || '').replace(',', '.').trim(); if (!s) return null; const n = parseFloat(s); return Number.isFinite(n) && n >= lo && n <= hi ? +n.toFixed(dec) : null; });
    const sp = ['pull', 'middle', 'oppo'].map((k) => { const n = parseInt(f.get(`${k}_${id}`), 10); return n >= 0 && n <= 100 ? n : null; });
    const spray = sp.some((x) => x != null) ? `${sp[0] ?? 0}% pull · ${sp[1] ?? 0}% middle · ${sp[2] ?? 0}% oppo` : null;
    if (vals.every((x) => x == null) && !spray) continue;
    await run(db, `INSERT INTO rapsodo (athlete_id, date, coach, spray, ${METRICS.map(([k]) => k).join(', ')}) VALUES (?, ?, ?, ?, ${METRICS.map(() => '?').join(', ')})`, id, date, user.name, spray, ...vals);
    saved++;
  }
  return redirect(`/coach/tests?date=${date}&msg=` + encodeURIComponent(`Saved tests for ${saved} athlete${saved === 1 ? '' : 's'}.`));
}

// ---------------- Grade the month

async function carryGoals(db, athleteId, period) {
  if (await one(db, 'SELECT id FROM goals WHERE athlete_id = ? AND period = ?', athleteId, period)) return;
  const last = await one(db, 'SELECT MAX(period) AS p FROM goals WHERE athlete_id = ? AND period < ?', athleteId, period);
  if (!last?.p) return;
  for (const g of await all(db, 'SELECT * FROM goals WHERE athlete_id = ? AND period = ? AND done = 0', athleteId, last.p)) {
    await run(db, 'INSERT INTO goals (athlete_id, period, text, coach) VALUES (?, ?, ?, ?)', athleteId, period, g.text, g.coach);
  }
}

export async function gradesPage(db, P) {
  const period = currentPeriod();
  const athletes = (await all(db, 'SELECT * FROM athletes ORDER BY name')).filter(hasReport);
  const rows = [];
  for (const a of athletes) {
    await carryGoals(db, a.id, period);
    const goals = await all(db, 'SELECT * FROM goals WHERE athlete_id = ? AND period = ? ORDER BY id', a.id, period);
    const g = await one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, period);
    const [py, pm] = period.split('-').map(Number);
    const last = await one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, pm === 1 ? `${py - 1}-12` : `${py}-${String(pm - 1).padStart(2, '0')}`);
    const pre = g || last;
    rows.push(`<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0"><a href="/coach/athletes/${a.id}">${esc(a.name)}</a></h3>${g ? '<span class="pill active">Graded</span>' : '<span class="pill single">To grade</span>'}</div>
${goals.length ? `<div style="margin:10px 0">${goals.map((x) => `<label style="display:flex;gap:10px;align-items:center;font-weight:400;margin:6px 0"><input type="checkbox" name="done_${x.id}" value="1" ${x.done ? 'checked' : ''} style="width:22px;height:22px">${esc(x.text)}</label>`).join('')}</div>` : '<p class="muted" style="margin:8px 0">No goals yet.</p>'}
<input name="newgoal_${a.id}" placeholder="+ New goal (optional)" maxlength="200">
${!g && last ? '<p class="muted" style="font-size:13px;margin:10px 0 0">Pre-filled from last month. Change only what moved.</p>' : ''}
<div class="rcf" style="margin-top:8px"><p class="rlegend">1 Needs work · 2 Developing · 3 Solid · 4 Strong · 5 Elite</p>${AREA_GROUPS.map((grp) => `<div class="ggrp">${grp}</div>${AREAS.filter(([, , x]) => x === grp).map(([k, l]) => `<div class="gr"><div class="t">${l}${last && last[k] ? `<span>Last: ${GRADE[last[k]]}</span>` : ''}</div>${gradeTaps(`${k}_${a.id}`, pre?.[k])}</div>`).join('')}`).join('')}</div>
<div class="ggrp">Coach's evaluation</div>${EVALS.map(([k, l]) => `<label for="${k}-${a.id}">${l}</label><textarea id="${k}-${a.id}" name="${k}_${a.id}" rows="2" maxlength="1000">${esc(g?.[k] || '')}</textarea>`).join('')}${ideas(COMMENT_IDEAS.slice(0, 5), `strengths-${a.id}`, 'append')}</div>`);
  }
  return P({ title: 'Grade the month', active: '/coach', body: `${COACH_UI_CSS}${REPORT_CSS}
<p><a href="/coach">← Today</a></p>
<h1>Grade the month</h1>
<p class="muted">${formatDate(period + '-01', { month: 'long', year: 'numeric' })} · athletes with the report card. Check off achieved goals, tap the 12 grades (pre-filled from last month), write the evaluation, then save everything at once. Unfinished goals carry over from last month.</p>
${rows.length ? `<form method="post" action="/coach/grades"><input type="hidden" name="ids" value="${athletes.map((a) => a.id).join(',')}">${rows.join('')}<button class="btn" style="width:100%">Save all report cards</button></form>` : '<p class="muted">No athletes with the report card yet.</p>'}` });
}

export async function saveGrades(db, user, f) {
  const period = currentPeriod(), today = nowLocal().date;
  const ids = String(f.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 300);
  let saved = 0;
  for (const id of ids) {
    if (!(await one(db, 'SELECT id FROM athletes WHERE id = ?', id))) continue;
    for (const g of await all(db, 'SELECT id, done FROM goals WHERE athlete_id = ? AND period = ?', id, period)) {
      const done = f.get(`done_${g.id}`) ? 1 : 0;
      if (done !== g.done) await run(db, 'UPDATE goals SET done = ? WHERE id = ?', done, g.id);
    }
    const ng = String(f.get(`newgoal_${id}`) || '').trim().slice(0, 200);
    if (ng) await run(db, 'INSERT INTO goals (athlete_id, period, text, coach) VALUES (?, ?, ?, ?)', id, period, ng, user.name);
    const vals = Object.fromEntries(AREAS.map(([k]) => { const n = parseInt(f.get(`${k}_${id}`), 10); return [k, n >= 1 && n <= 5 ? n : null]; }));
    const ev = { ...Object.fromEntries(EVALS.map(([k]) => [k, String(f.get(`${k}_${id}`) || '')])), comment: String(f.get(`comment_${id}`) || '') };
    if (Object.values(vals).every((v) => v == null) && !Object.values(ev).some((v) => v.trim())) continue;
    await saveMonth(db, id, period, vals, ev, user.name, today);
    saved++;
  }
  return redirect('/coach/grades?msg=' + encodeURIComponent(`Saved grades for ${saved} athlete${saved === 1 ? '' : 's'}.`));
}

// ---------------- Settings: edit buttons and templates (owner)

export async function quickSettingsCard(db) {
  const L = await getLists(db), T = await getTemplates(db);
  return `<div class="card"><h2>Quick buttons &amp; plan templates</h2><p class="muted" style="font-size:14px">The buttons coaches tap after each session. Same drill library as your Daily Plan app. One item per line.</p>
<form method="post" action="/coach/settings/quick">
<label>Drills by station <span class="muted" style="font-weight:400">· start each station with ## and its name</span></label><textarea name="drills" rows="14">${esc(Object.entries(L.drills).map(([st, ds]) => `## ${st}\n${ds.join('\n')}`).join('\n\n'))}</textarea>
<label>Cues</label><textarea name="cues" rows="5">${esc(L.cues.join('\n'))}</textarea>
<label>Homework</label><textarea name="homework" rows="5">${esc(L.homework.join('\n'))}</textarea>
<label>Plan templates <span class="muted" style="font-weight:400">· start each one with ## and its name</span></label><textarea name="templates" rows="14">${esc(T.map(([n, t]) => `## ${n}\n${t}`).join('\n\n'))}</textarea>
<div style="margin-top:12px"><button class="btn small">Save buttons &amp; templates</button></div></form></div>`;
}

export async function saveQuickSettings(db, f) {
  const lines = (k, max) => String(f.get(k) || '').split('\n').map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, max);
  const lists = { cues: lines('cues', 30), homework: lines('homework', 30) };
  for (const k of Object.keys(lists)) if (!lists[k].length) lists[k] = DEFAULT_LISTS[k];
  const drills = {};
  for (const blk of String(f.get('drills') || '').split(/^##\s*/m).map((x) => x.trim()).filter(Boolean)) {
    const [first, ...rest] = blk.split('\n');
    const items = rest.map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 60);
    if (first.trim() && items.length) drills[first.trim().slice(0, 40)] = items;
  }
  lists.drills = Object.keys(drills).length ? drills : DEFAULT_DRILLS;
  const T = String(f.get('templates') || '').split(/^##\s*/m).map((blk) => blk.trim()).filter(Boolean).map((blk) => { const [first, ...rest] = blk.split('\n'); return [first.trim().slice(0, 60), rest.join('\n').trim().slice(0, 3000)]; }).filter(([n, t]) => n && t).slice(0, 20);
  await setSetting(db, 'quick_lists', JSON.stringify(lists));
  await setSetting(db, 'plan_templates', JSON.stringify(T.length ? T : DEFAULT_TEMPLATES));
  return redirect('/coach/settings?msg=' + encodeURIComponent('Buttons and templates saved.'));
}
