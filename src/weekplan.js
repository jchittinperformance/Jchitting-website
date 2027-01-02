import { sessionRoutine, routineSteps } from './routines.js';
import { avatar } from './photos.js';
// Weekly plan for every athlete (moved in from the JC Daily Plan app).
// One plan per athlete per month (stored as that month's 1st day in the week column). If a month has no plan yet, the last one carries forward.
// Plans are keyed by the athlete's name too, so plans imported from the Daily Plan attach when that kid signs up.
import { one, all, run, getSetting, setSetting } from './db.js';
import { esc } from './html.js';
import { nowLocal, mondayOf, addDays, formatDate, formatHour, hoursFor, CAPACITY } from './schedule.js';
import { getLists } from './quick.js';

export const STATIONS = ['Tee', 'Short Tee', 'Soft Toss', 'Front Toss', 'Machine / FB', 'Machine / CB', 'Machine / Live', 'Add-ons'];
export const keyOf = (name) => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const thisWeek = () => mondayOf(nowLocal().date);
export const thisMonth = () => nowLocal().date.slice(0, 7) + '-01';
const weekLabel = (w) => formatDate(String(w).slice(0, 7) + '-01', { month: 'long' });
const fixStation = (k) => { const t = String(k || '').trim().toLowerCase(); return STATIONS.find((s) => s.toLowerCase() === t) || (t === 'machine' ? 'Machine / FB' : t === 'live' ? 'Machine / Live' : String(k || '').trim()); };

// The plan in effect for a week: that week's, or the latest one before it
export async function planFor(db, a, date = nowLocal().date) {
  const row = await one(db, "SELECT * FROM week_plans WHERE (athlete_id = ? OR athlete_key = ?) AND week <= ? ORDER BY substr(week, 1, 7) DESC, COALESCE(updated_at, '') DESC, id DESC LIMIT 1", a.id, keyOf(a.name), date);
  if (!row) return null;
  let steps = [];
  try { steps = JSON.parse(row.steps || '[]'); } catch { steps = []; }
  return { ...row, steps, current: String(row.week).slice(0, 7) === date.slice(0, 7), label: weekLabel(row.week) };
}
export const planHistory = (db, a) => all(db, 'SELECT week, goal, cue, updated_by FROM week_plans WHERE athlete_id = ? OR athlete_key = ? ORDER BY week DESC LIMIT 20', a.id, keyOf(a.name));

export async function savePlan(db, a, f, by) {
  const clip = (v, n = 400) => String(v || '').replace(/\r/g, '').trim().slice(0, n);
  const st = f.getAll('st'), dr = f.getAll('dr');
  const steps = st.map((k, i) => ({ k: clip(k, 40), v: clip(dr[i], 160) })).filter((s) => s.v);
  const fw = String(f.get('week') || '');
  const week = /^\d{4}-\d{2}-\d{2}$/.test(fw) && fw.slice(0, 7) >= thisMonth().slice(0, 7) ? fw.slice(0, 7) + '-01' : thisMonth(); // a day next month plans next month
  await run(db, `INSERT INTO week_plans (athlete_id, athlete_key, week, goal, problem, execution, cue, steps, win, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(athlete_key, week) DO UPDATE SET athlete_id = excluded.athlete_id, goal = excluded.goal, problem = excluded.problem, execution = excluded.execution, cue = excluded.cue, steps = excluded.steps, win = excluded.win, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    a.id, keyOf(a.name), week, clip(f.get('goal')), clip(f.get('problem')), clip(f.get('execution')), clip(f.get('cue'), 200), JSON.stringify(steps), clip(f.get('win')), by);
  return week;
}

// ---------- Coach: edit this month's plan

export async function planEditor(db, a) {
  const p = await planFor(db, a);
  const L = await getLists(db);
  const hist = await planHistory(db, a);
  const steps = p?.steps?.length ? p.steps : [{ k: 'Tee', v: '' }, { k: 'Soft Toss', v: '' }, { k: 'Front Toss', v: '' }, { k: 'Machine / FB', v: '' }];
  const stationOpts = (sel) => [...new Set([...STATIONS, sel].filter(Boolean))].map((s) => `<option ${s === sel ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const lists = Object.fromEntries(Object.entries(L.drills).map(([k, v]) => [k, v]));
  const row = (s) => `<div class="wp-step"><select name="st">${stationOpts(fixStation(s.k))}</select><input name="dr" value="${esc(s.v)}" placeholder="Drill" list="wpd-${esc(keyOf(fixStation(s.k)))}"><span class="wp-ctl"><button type="button" data-up>↑</button><button type="button" data-del>✕</button></span></div>`;
  const status = !p ? '<span class="pill" style="border-color:#e0a03a;color:#e0a03a">No plan yet</span>' : p.current ? '<span class="pill active">This month</span>' : `<span class="pill" style="border-color:#e0a03a;color:#e0a03a">From ${esc(p.label)}: save to keep it for this week</span>`;
  return `<style>.wp-step{display:grid;grid-template-columns:140px 1fr auto;gap:6px;margin:6px 0}.wp-step select,.wp-step input{margin:0}.wp-ctl{display:flex;gap:4px}.wp-ctl button{width:38px;height:42px;border-radius:8px;border:1px solid #2a323b;background:#0b0e12;color:#8a96a1}
.wp-cue{font:700 20px Oswald,sans-serif}.wp-g{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}@media(max-width:640px){.wp-g{grid-template-columns:1fr}.wp-step{grid-template-columns:1fr auto}.wp-step select{grid-column:1/3}}</style>
<div class="card" id="weekplan"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">This month's plan</h2>${status}</div>
<p class="muted" style="font-size:14px">${formatDate(thisMonth(), { month: 'long', year: 'numeric' })}. The family sees it in their Training tab, and it shows on the screen when ${esc(a.name.split(' ')[0])} is booked.</p>
<form method="post" action="/coach/athletes/${a.id}/weekplan">
<div class="wp-g"><div><label>Goal</label><input name="goal" value="${esc(p?.goal || '')}" placeholder="Consistent bat path on top of the ball"></div>
<div><label>Problem</label><input name="problem" value="${esc(p?.problem || '')}" placeholder="What we're fixing"></div></div>
<label>How we fix it</label><textarea name="execution" rows="2" placeholder="Execution">${esc(p?.execution || '')}</textarea>
<label>Cue (big on the screen)</label><input class="wp-cue" name="cue" value="${esc(p?.cue || '')}" placeholder="TOP HAND LEADS / TURN" list="wpcues">
<label style="margin-top:12px">Steps</label><div id="wpsteps">${steps.map(row).join('')}</div>
<button type="button" class="btn small ghost" id="wpadd" style="margin-top:4px">+ Add step</button>
<label style="margin-top:12px">Win from last month (optional)</label><input name="win" value="${esc(p?.win || '')}">
<div style="margin-top:14px"><button class="btn">Save plan for this month</button></div></form>
${Object.entries(lists).map(([k, v]) => `<datalist id="wpd-${esc(keyOf(k))}">${v.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>`).join('')}<datalist id="wpcues">${L.cues.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
<template id="wprow">${row({ k: 'Front Toss', v: '' })}</template>
${hist.length ? `<details style="margin-top:14px"><summary class="muted" style="cursor:pointer">Plan history (${hist.length})</summary>${hist.map((h) => `<div style="border-top:1px solid #1e242b;padding:8px 0"><b>${esc(weekLabel(h.week))}</b>${h.updated_by ? ` <span class="muted" style="font-size:13px">· ${esc(h.updated_by)}</span>` : ''}<div class="muted" style="font-size:14px">${esc(h.goal || '')}${h.cue ? ` · <i>${esc(h.cue)}</i>` : ''}</div></div>`).join('')}</details>` : ''}
<script>(function(){var box=document.getElementById('wpsteps');document.getElementById('wpadd').onclick=function(){box.insertAdjacentHTML('beforeend',document.getElementById('wprow').innerHTML)};
box.addEventListener('click',function(e){var r=e.target.closest('.wp-step');if(!r)return;if(e.target.hasAttribute('data-del'))r.remove();if(e.target.hasAttribute('data-up')&&r.previousElementSibling)box.insertBefore(r,r.previousElementSibling)});
box.addEventListener('change',function(e){if(e.target.name==='st'){var i=e.target.parentNode.querySelector('input');i.setAttribute('list','wpd-'+e.target.value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))}})})();</script></div>`;
}

// ---------- Coach: Plans for the day (works like the Daily Plan's Organize screen)
// Everyone booked that day, by hour. Tap a kid: the plan opens filled with last month's, change what moved, save, next kid.
export async function plansPage(db, date) {
  const week = date;
  const rows = await all(db, "SELECT b.hour, a.* FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended') ORDER BY b.hour, a.name", date);
  const plans = await Promise.all(rows.map((a) => planFor(db, a, date)));
  const L = await getLists(db);
  const stationOpts = (sel) => [...new Set([...STATIONS, sel].filter(Boolean))].map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const step = (x) => `<div class="wp-step"><select name="st">${stationOpts(fixStation(x.k))}</select><input name="dr" value="${esc(x.v)}" placeholder="Drill" list="wpd-${esc(keyOf(fixStation(x.k)))}"><span class="wp-ctl"><button type="button" data-del aria-label="Remove">✕</button></span></div>`;
  const ids = rows.map((a) => a.id);
  const done = plans.filter((p) => p && p.current).length;
  const kid = (a, p, i) => {
    const cur = p && p.current;
    const tag = cur ? '<span class="pl-tag ok">Done ✓</span>' : p ? '<span class="pl-tag warn">Last month\'s</span>' : '<span class="pl-tag bad">No plan</span>';
    const steps = p?.steps?.length ? p.steps : [{ k: 'Tee', v: '' }];
    return `<details class="pl-kid" id="p${a.id}"><summary>${avatar(a, 44)}<span class="pl-nm"><b>${esc(a.name)}</b><span>${esc(p?.cue || p?.problem || 'Tap to write the plan')}</span></span>${tag}</summary>
<form method="post" action="/coach/athletes/${a.id}/weekplan"><input type="hidden" name="back" value="plans"><input type="hidden" name="d" value="${date}"><input type="hidden" name="week" value="${week}"><input type="hidden" name="next" value="${ids[i + 1] || ''}">
<label>Focus (big on the screen)</label><input class="wp-cue" name="cue" value="${esc(p?.cue || '')}" placeholder="KNOB TO THE BALL" list="wpcues">
<div class="wp-g"><div><label>What we're fixing</label><input name="problem" value="${esc(p?.problem || '')}"></div><div><label>Goal</label><input name="goal" value="${esc(p?.goal || '')}"></div></div>
<label>Drills</label><div class="wp-steps">${steps.map(step).join('')}</div><button type="button" class="btn small ghost" data-add>+ Drill</button>
<input type="hidden" name="execution" value="${esc(p?.execution || '')}"><input type="hidden" name="win" value="${esc(p?.win || '')}">
<div class="row" style="margin-top:12px;gap:8px"><button class="btn">${cur ? 'Save' : p ? 'Save for this month' : 'Save plan'}</button>${p && !cur ? '<span class="muted" style="font-size:13px;align-self:center">No changes? Just tap save: it keeps last month\'s plan.</span>' : ''}</div></form></details>`;
  };
  let body = '', h = null;
  rows.forEach((a, i) => { if (a.hour !== h) { h = a.hour; body += `<h3 class="pl-h">${formatHour(h)} <span>${rows.filter((r) => r.hour === h).length} hitters</span></h3>`; } body += kid(a, plans[i], i); });
  const today = nowLocal().date, prev = addDays(date, -1), next = addDays(date, 1);
  return `<style>.pl-h{font:700 22px Oswald,sans-serif;color:#60C9E7;margin:18px 0 8px;border-bottom:1px solid #22313a;padding-bottom:4px}.pl-h span{font:600 14px Inter,sans-serif;color:#8a96a1}
.pl-kid{background:#0d1417;border:1px solid #22313a;border-radius:12px;margin:8px 0}.pl-kid[open]{border-color:#60C9E7}.pl-kid summary{display:flex;align-items:center;gap:12px;padding:10px 12px;cursor:pointer;list-style:none}.pl-kid summary::-webkit-details-marker{display:none}
.pl-nm{flex:1;min-width:0}.pl-nm b{display:block;font:700 19px Oswald,sans-serif}.pl-nm span{display:block;color:#8a96a1;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-tag{font-size:12px;font-weight:700;border:1px solid;border-radius:999px;padding:3px 9px;white-space:nowrap}.pl-tag.ok{color:#4cd28a;border-color:#3fb27f}.pl-tag.warn{color:#f2c14e;border-color:#8a6a1c}.pl-tag.bad{color:#ef7d7d;border-color:#7a2e2e}
.pl-kid form{padding:0 14px 14px}.wp-step{display:grid;grid-template-columns:140px 1fr auto;gap:6px;margin:6px 0}.wp-step select,.wp-step input{margin:0}.wp-ctl button{width:42px;height:42px;border-radius:8px;border:1px solid #2a323b;background:#0b0e12;color:#8a96a1}
.wp-cue{font:700 20px Oswald,sans-serif!important}.wp-g{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}@media(max-width:640px){.wp-g{grid-template-columns:1fr}.wp-step{grid-template-columns:1fr auto}.wp-step select{grid-column:1/3}}</style>
<div class="card"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><div><h2 style="margin:0">Plans · ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}</h2><p class="muted" style="margin:4px 0 0">${rows.length ? `${done} of ${rows.length} ready for this month` : 'Nobody booked this day.'}</p></div>
<form class="row" method="get" action="/coach/plans" style="gap:6px"><a class="btn small ghost" href="/coach/plans?d=${prev}">‹</a>${date !== today ? '<a class="btn small ghost" href="/coach/plans">Today</a>' : ''}<a class="btn small ghost" href="/coach/plans?d=${next}">›</a><input type="date" name="d" value="${date}" onchange="this.form.submit()" style="width:auto;margin:0"><a class="btn small" href="/coach/screen?date=${date}">Screen</a></form></div>
<p class="muted" style="font-size:14px;margin:10px 0 0">Tap a hitter. His plan opens with last month's already filled in. Change what moved and save: the next hitter opens.</p></div>
${body}
${Object.entries(L.drills).map(([k, v]) => `<datalist id="wpd-${esc(keyOf(k))}">${v.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>`).join('')}<datalist id="wpcues">${L.cues.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
<template id="plrow">${step({ k: 'Front Toss', v: '' })}</template>
<script>(function(){document.addEventListener('click',function(e){var t=e.target;if(t.hasAttribute('data-add')){t.previousElementSibling.insertAdjacentHTML('beforeend',document.getElementById('plrow').innerHTML)}if(t.hasAttribute('data-del')){t.closest('.wp-step').remove()}});
document.addEventListener('change',function(e){if(e.target.name==='st'){var i=e.target.parentNode.querySelector('input');i.setAttribute('list','wpd-'+e.target.value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))}});
var h=location.hash&&document.querySelector(location.hash);if(h&&h.tagName==='DETAILS'){h.open=true;setTimeout(function(){h.scrollIntoView({block:'start'})},50)}})();</script>`;
}

// ---------- Parent: read-only plan card

export async function parentPlanCard(db, a) {
  const p = await planFor(db, a);
  if (!p) return '';
  return `<div class="card" style="border-top:4px solid #60C9E7"><div class="muted" style="font-size:13px;text-transform:uppercase;letter-spacing:1px">${esc(p.current ? 'This month' : p.label)}</div>
${p.cue ? `<div style="font:700 26px/1.15 Oswald,sans-serif;color:#60C9E7;margin:6px 0 10px">${esc(p.cue)}</div>` : ''}
${p.goal ? `<p style="margin:0 0 6px"><b>Goal:</b> ${esc(p.goal)}</p>` : ''}${p.execution ? `<p style="margin:0 0 10px" class="muted">${esc(p.execution)}</p>` : ''}
${p.steps.length && !p.routine_id ? `<ol style="margin:6px 0 0;padding-left:22px">${p.steps.map((s) => `<li style="margin:4px 0"><b>${esc(fixStation(s.k))}</b> · ${esc(s.v)}</li>`).join('')}</ol>` : ''}</div>`;
}

// ---------- Screen: everyone booked this hour, with their plan (for the facility TV / iPad)

export async function screenPage(db, date, hour, tv = '') { // tv: the private TV link's path (no login, no photos, no exit)
  const base = tv || '/coach/screen';
  const H = hoursFor(date);
  if (!H.includes(hour)) hour = H.find((h) => h >= nowLocal().hour) ?? H[0];
  const rows = hour == null ? [] : await all(db, "SELECT a.*, b.routine_id AS b_routine FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.hour = ? AND b.status IN ('booked','attended') ORDER BY a.name", date, hour);
  const plans = await Promise.all(rows.map(async (a) => {
    const p = await planFor(db, a, date);
    const r = await sessionRoutine(db, a.id, date, { routine_id: a.b_routine });
    if (!r || !r.items.length) return p;
    return { ...(p || {}), steps: routineSteps(r.items), goal: (p && p.goal) || r.fixes || '', cue: (p && p.cue) || r.name };
  }));
  const i = H.indexOf(hour), prev = H[i - 1], next = H[i + 1];
  const card = (a, p) => `<div class="sc-card"><div class="sc-name" style="display:flex;align-items:center;gap:14px">${avatar(tv ? { ...a, photo_key: null, photo_at: null } : a, 72)}<span>${esc(a.name)}</span></div>${p ? `${p.cue ? `<div class="sc-cue">${esc(p.cue)}</div>` : ''}${p.goal ? `<div class="sc-goal">${esc(p.goal)}</div>` : ''}<ol class="sc-steps">${p.steps.map((s) => `<li><b>${esc(fixStation(s.k))}</b><span>${esc(s.v)}</span></li>`).join('')}</ol>` : '<div class="sc-none">Needs plan</div>'}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Screen · ${hour == null ? 'Closed' : formatHour(hour)}</title><meta http-equiv="refresh" content="60">
<link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;700&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>body{margin:0;background:#000;color:#fff;font-family:Inter,sans-serif;padding:18px 22px}.sc-top{display:flex;align-items:center;gap:14px;margin-bottom:16px}.sc-top img{height:56px}.sc-top h1{font:700 40px Oswald,sans-serif;margin:0;flex:1}.sc-top a{color:#60C9E7;font:700 22px Oswald,sans-serif;text-decoration:none;border:1px solid #22313a;border-radius:10px;padding:8px 16px}
.sc-grid{display:grid;grid-template-columns:repeat(${Math.min(Math.max(rows.length, 1), CAPACITY)},1fr);gap:14px}.sc-card{background:#0d1417;border:1px solid #22313a;border-top:6px solid #60C9E7;border-radius:16px;padding:16px}.sc-name{font:700 30px Oswald,sans-serif;text-transform:uppercase}
.sc-cue{font:700 clamp(22px,2.6vw,38px)/1.1 Oswald,sans-serif;color:#60C9E7;border:2px solid #60C9E7;border-radius:10px;padding:10px 12px;margin:10px 0}.sc-goal{color:#a8b3bd;font-size:18px;margin-bottom:8px}.sc-steps{margin:0;padding-left:28px;font-size:clamp(16px,1.6vw,22px)}.sc-steps li{margin:6px 0}.sc-steps b{color:#60C9E7;margin-right:6px}.sc-none{color:#e0a03a;font:700 24px Oswald,sans-serif;margin-top:12px}.sc-empty{color:#8a96a1;font-size:24px}
@media(max-width:800px){.sc-grid{grid-template-columns:1fr}}</style></head><body>
<div class="sc-top"><img src="/logo.png" alt="JC Hitting Performance"><h1>${hour == null ? 'Closed today' : `${formatHour(hour)} · ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}`}</h1>${prev != null ? `<a href="${base}?date=${date}&h=${prev}">‹ ${formatHour(prev)}</a>` : ''}${next != null ? `<a href="${base}?date=${date}&h=${next}">${formatHour(next)} ›</a>` : ''}${tv ? '' : '<a href="/coach">✕</a>'}</div>
${rows.length ? `<div class="sc-grid">${rows.map((a, k) => card(a, plans[k])).join('')}</div>` : '<p class="sc-empty">Nobody booked this hour.</p>'}</body></html>`;
}

// ---------- Import from the JC Daily Plan backup (database.json or the backup .zip)

async function unzipEntry(buf, wanted) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let i = 0;
  while (i + 30 < u8.length && dv.getUint32(i, true) === 0x04034b50) {
    const method = dv.getUint16(i + 8, true), csize = dv.getUint32(i + 18, true), nlen = dv.getUint16(i + 26, true), xlen = dv.getUint16(i + 28, true);
    const name = new TextDecoder().decode(u8.subarray(i + 30, i + 30 + nlen));
    const start = i + 30 + nlen + xlen, data = u8.subarray(start, start + csize);
    if (name.endsWith(wanted)) {
      if (method === 0) return new TextDecoder().decode(data);
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(ds).text();
    }
    i = start + csize;
  }
  throw new Error('database.json was not found in that zip.');
}

export async function importDailyPlan(db, file) {
  const buf = await file.arrayBuffer();
  const text = new Uint8Array(buf)[0] === 0x50 ? await unzipEntry(buf, 'database.json') : new TextDecoder().decode(buf);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That file is not a Daily Plan backup.'); }
  const C = data.collections || {};
  if (!C.plans) throw new Error('That file is not a Daily Plan backup.');
  const athletes = await all(db, 'SELECT id, name FROM athletes');
  const byKey = Object.fromEntries(athletes.map((a) => [keyOf(a.name), a.id]));
  let plans = 0, kids = 0;
  for (const [key, rec] of Object.entries(C.plans)) {
    const d = rec.data || {}, months = d.months || {}, k = keyOf(d.n || key);
    if (!Object.keys(months).length) continue;
    kids++;
    for (const [week, p] of Object.entries(months)) {
      const steps = (p.steps || []).filter((s) => s && s.v).map((s) => ({ k: fixStation(s.k), v: String(s.v).trim() }));
      await run(db, `INSERT INTO week_plans (athlete_id, athlete_key, week, goal, problem, execution, cue, steps, win, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Daily Plan', datetime('now'))
        ON CONFLICT(athlete_key, week) DO NOTHING`, byKey[k] || null, k, week, p.goal || '', p.prob || '', p.exec || '', p.cue || '', JSON.stringify(steps), p.win || '');
      plans++;
    }
  }
  // Drill library → the quick-tap drill lists coaches already use (merged, nothing removed)
  let drills = 0;
  const items = C.drills?.library?.data?.items || [];
  if (items.length) {
    let saved = {};
    try { saved = JSON.parse((await getSetting(db, 'quick_lists')) || '{}'); } catch { saved = {}; }
    const L = await getLists(db);
    const D = { ...L.drills }, cues = [...L.cues];
    for (const it of items) {
      if (it.s === 'Cues') { if (!cues.includes(it.n)) cues.push(it.n); continue; }
      const st = fixStation(it.s);
      D[st] = D[st] || [];
      if (!D[st].includes(it.n)) { D[st].push(it.n); drills++; }
    }
    await setSetting(db, 'quick_lists', JSON.stringify({ ...saved, drills: D, cues }));
  }
  return { plans, kids, drills, matched: Object.keys(C.plans).filter((k) => byKey[keyOf(C.plans[k].data?.n || k)]).length };
}

// Imported plans for kids who signed up later: attach them by name
export async function linkPlans(db) {
  const keys = await all(db, 'SELECT DISTINCT athlete_key FROM week_plans WHERE athlete_id IS NULL');
  if (!keys.length) return;
  const want = new Set(keys.map((k) => k.athlete_key));
  for (const a of await all(db, 'SELECT id, name FROM athletes')) if (want.has(keyOf(a.name))) await run(db, 'UPDATE week_plans SET athlete_id = ? WHERE athlete_id IS NULL AND athlete_key = ?', a.id, keyOf(a.name));
}

// ---------- To do: everything that needs a coach's attention, in one list

export const TODO_RULES = { planStaleWeeks: 3, goalsByDay: 7, gradesFromDay: 20, perfDays: 30, noteDays: 14 };
const isRC = "(a.online IN ('pro','track') OR a.rc_sub_id IS NOT NULL OR a.rc_until >= date('now'))";

export async function todoSections(db, isOwner) {
  const R = TODO_RULES, t = nowLocal(), wk = thisWeek(), period = t.date.slice(0, 7);
  const staleWeek = addDays(wk, -7 * (R.planStaleWeeks - 1));
  await linkPlans(db);
  const [booked, noNote, noGoals, noGrades, perf, noBp, flags] = await Promise.all([
    // Booked in the next 7 days, but no plan, or the plan is 3+ weeks old
    all(db, `SELECT a.id, a.name, MIN(b.date) AS next, (SELECT MAX(w.week) FROM week_plans w WHERE w.athlete_id = a.id) AS last
      FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.status = 'booked' AND b.date BETWEEN ? AND ? AND a.online IS NULL GROUP BY a.id ORDER BY next, a.name`, t.date, addDays(t.date, 7)),
    // Sessions done in the last 14 days without a note that day
    all(db, `SELECT b.id AS bid, a.id, a.name, b.date, b.hour FROM bookings b JOIN athletes a ON a.id = b.athlete_id
      WHERE b.date BETWEEN ? AND ? AND (b.status = 'attended' OR (b.status = 'booked' AND (b.date < ? OR (b.date = ? AND b.hour < ?))))
      AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.athlete_id = b.athlete_id AND n.date = b.date) ORDER BY b.date DESC, b.hour LIMIT 60`, addDays(t.date, -R.noteDays), t.date, t.date, t.date, t.hour),
    t.day >= R.goalsByDay ? all(db, `SELECT a.id, a.name FROM athletes a WHERE ${isRC} AND NOT EXISTS (SELECT 1 FROM goals g WHERE g.athlete_id = a.id AND g.period = ?) ORDER BY a.name LIMIT 60`, period) : [],
    t.day >= R.gradesFromDay ? all(db, `SELECT a.id, a.name FROM athletes a WHERE ${isRC} AND NOT EXISTS (SELECT 1 FROM grades g WHERE g.athlete_id = a.id AND g.period = ?) ORDER BY a.name LIMIT 60`, period) : [],
    all(db, `SELECT a.id, a.name, (SELECT MAX(date) FROM rapsodo r WHERE r.athlete_id = a.id) AS last FROM athletes a WHERE a.perf_until >= date('now') ORDER BY a.name`),
    all(db, "SELECT a.id, a.name FROM athletes a WHERE (a.status = 'Active Member' OR a.online IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM blueprints b WHERE b.athlete_id = a.id) ORDER BY a.name LIMIT 60"),
    isOwner ? all(db, 'SELECT f.id, f.kind, a.id AS aid, a.name FROM flags f JOIN athletes a ON a.id = f.athlete_id WHERE f.resolved_at IS NULL ORDER BY f.id DESC') : [],
  ]);
  const needPlan = booked.filter((x) => !x.last || String(x.last).slice(0, 7) < period); // no plan for this month yet
  const perfDue = perf.filter((x) => !x.last || x.last < addDays(t.date, -R.perfDays));
  const link = (id, name, tab = '') => `<a href="/coach/athletes/${id}${tab ? '#' + tab : ''}">${esc(name)}</a>`;
  const S = [
    { key: 'plan', title: 'Plan this month', hint: 'Booked in the next 7 days with no plan for this month yet.', items: needPlan.map((x) => [link(x.id, x.name, 'plan'), `${!x.last ? 'No plan' : 'Last plan: ' + weekLabel(x.last)} · next ${formatDate(x.next)}`]) },
    { key: 'note', title: 'Session note missing', hint: `Sessions in the last ${R.noteDays} days with no note.`, items: noNote.map((x) => [link(x.id, x.name), `${formatDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' })} ${formatHour(x.hour)} · <a href="/coach/quick?b=${x.bid}">Add note</a>`]) },
    { key: 'goals', title: 'Monthly goals missing', hint: `Report-card athletes need goals by the ${R.goalsByDay}th.`, items: noGoals.map((x) => [link(x.id, x.name, 'report'), '']) },
    { key: 'grades', title: 'Grades due', hint: 'Grade them before the report card goes out.', items: noGrades.map((x) => [link(x.id, x.name, 'report'), '<a href="/coach/grades">Grade</a>']) },
    { key: 'perf', title: 'Performance test due', hint: `Performance-data athletes not tested in ${R.perfDays} days.`, items: perfDue.map((x) => [link(x.id, x.name, 'data'), x.last ? 'Last ' + formatDate(x.last, { month: 'short', day: 'numeric' }) : 'Never tested']) },
    { key: 'bp', title: 'Swing blueprint missing', hint: 'Members and online athletes.', items: noBp.map((x) => [link(x.id, x.name, 'plan'), '']) },
    { key: 'flags', title: 'Open flags', hint: '', items: flags.map((f) => [link(f.aid, f.name), esc(f.kind)]) },
  ].filter((s) => s.items.length);
  return { sections: S, count: S.reduce((n, s) => n + s.items.length, 0), needPlanIds: new Set(needPlan.map((x) => x.id)) };
}

export async function todoPage(db, P, isOwner) {
  const { sections, count } = await todoSections(db, isOwner);
  const row = 'display:flex;justify-content:space-between;gap:10px;border-top:1px solid #1e242b;padding:10px 0';
  return P({ title: 'To do', active: '/coach', body: `<p><a href="/coach">← Today</a></p><h1>To do${count ? ` · ${count}` : ''}</h1>
${sections.length ? sections.map((s) => `<details class="card" open><summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;list-style:none"><h2 style="margin:0">${s.title}</h2><span class="pill" style="border-color:#e0a03a;color:#e0a03a">${s.items.length}</span></summary>${s.hint ? `<p class="muted" style="font-size:14px">${s.hint}</p>` : ''}${s.items.map(([a, b]) => `<div style="${row}"><span>${a}</span><span class="muted" style="text-align:right">${b}</span></div>`).join('')}</details>`).join('') : '<div class="card"><p style="margin:0">All caught up ✓</p></div>'}` });
}
