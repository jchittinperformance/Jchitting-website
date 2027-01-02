// Coach tools: swing blueprint, monthly goals and grades, flags, game log replies, Rapsodo numbers
import { one, all, run } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, formatDate, currentPeriod } from './schedule.js';
import { hasReport, hasPerf } from './addons.js';
import { alertParentOf } from './alerts.js';

// Monthly report card: 12 areas a coach can see in the cage, in 3 groups. timing/hands keep their old columns so history carries over.
export const AREAS = [
  ['rhythm', 'Rhythm', 'Movement'], ['timing', 'Loading on time', 'Movement'], ['balance', 'Balance', 'Movement'], ['lower', 'Lower half', 'Movement'], ['rotation', 'Rotation', 'Movement'],
  ['hands', 'Reacting with the hands', 'Swing'], ['bat_path', 'Bat path', 'Swing'], ['contact', 'Contact point', 'Swing'], ['quality', 'Quality of contact', 'Swing'],
  ['adjust', 'Making adjustments', 'Hitter'], ['coachable', 'Coachability', 'Hitter'], ['focus', 'Focus & work ethic', 'Hitter'],
];
export const AREA_GROUPS = ['Movement', 'Swing', 'Hitter'];
// The coach's written evaluation (replaces the single comment; old comments still show)
export const EVALS = [['strengths', 'Strengths this month'], ['working_on', "What we're working on"], ['next_focus', 'Focus for next month']];
export const hasEval = (g) => !!g && (EVALS.some(([k]) => g[k]) || !!g.comment);

// Shared pieces of the report card
const nl = (t) => esc(t).replace(/\n/g, '<br>');
export function evalInputs(g, idPrefix = 'ev') {
  const ph = { strengths: 'What he did well this month', working_on: 'What we are working on in the cage', next_focus: 'The main focus for next month' };
  return EVALS.map(([k, l]) => `<label for="${idPrefix}-${k}">${l}</label><textarea id="${idPrefix}-${k}" name="${k}" rows="2" maxlength="1000" placeholder="${ph[k]}">${esc(g?.[k] || '')}</textarea>`).join('');
}
export function evalHtml(g) {
  if (!g) return '';
  const parts = EVALS.filter(([k]) => g[k]).map(([k, l]) => `<div class="ev"><div class="evt">${l}</div><p>${nl(g[k])}</p></div>`);
  if (!parts.length && g.comment) parts.push(`<div class="ev"><div class="evt">Coach's comment</div><p>${nl(g.comment)}</p></div>`);
  return parts.length ? `<div class="evs">${parts.join('')}<div class="muted" style="font-size:13px">${esc(g.coach || 'Coach')}</div></div>` : '';
}
// Grades by group: row(key, label, value) draws one area
export const gradeGroups = (g, row) => AREA_GROUPS.map((grp) => { const list = AREAS.filter(([k, , x]) => x === grp && g[k]); return list.length ? `<div class="ggrp">${grp}</div><div class="gb">${list.map(([k, l]) => row(k, l, g[k])).join('')}</div>` : ''; }).join('');
export function gradeCompact(g) {
  const groups = AREA_GROUPS.map((grp) => [grp, AREAS.filter(([k, , x]) => x === grp && g[k])]).filter(([, l]) => l.length);
  const avg = (l) => l.reduce((t, [k]) => t + g[k], 0) / l.length;
  const dots = (v) => `<i class="dt">${[1, 2, 3, 4, 5].map((i) => `<em class="${i <= v ? 'on' : ''}"></em>`).join('')}</i>`;
  return `<div class="gsum">${groups.map(([grp, l]) => { const v = avg(l); return `<div><span>${grp}</span><b>${v.toFixed(1)}</b><small>${GRADE[Math.round(v)]}</small></div>`; }).join('')}</div>
${groups.map(([grp, l]) => `<div class="ggrp">${grp}</div><div class="grows">${l.map(([k, lab]) => `<div class="grw"><span>${lab}</span>${dots(g[k])}<small>${GRADE[g[k]]}</small></div>`).join('')}</div>`).join('')}`;
}
export const REPORT_CSS = `<style>.ggrp{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#60C9E7;font-weight:700;margin:16px 0 6px}.gsum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 4px}.gsum div{background:#0f2530;border:1px solid #1f4a5c;border-radius:12px;padding:10px;text-align:center}.gsum span{display:block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#60C9E7;font-weight:700}.gsum b{display:block;font:700 26px Oswald,sans-serif;line-height:1.2}.gsum small{font-size:12px;color:#a8b3bd}
.grows{display:grid;grid-template-columns:1fr;gap:0 18px}@media(min-width:560px){.grows{grid-template-columns:1fr 1fr}}.grw{display:grid;grid-template-columns:1fr auto 78px;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #1e242b;font-size:14px}.grw small{color:#a8b3bd;text-align:right;font-size:12px}.dt{display:inline-flex;gap:3px}.dt em{width:9px;height:9px;border-radius:50%;background:#1e242b}.dt em.on{background:#60C9E7}
.rcf .gr{display:grid;grid-template-columns:minmax(150px,1fr) 1.6fr;align-items:center;gap:10px;margin:0 0 6px}.rcf .gr .t{margin:0;flex-direction:column;align-items:flex-start;gap:0;font-size:14px}.rcf .gr .t span{font-size:11px}.rcf .seg span{padding:7px 0}.rcf .seg span small{display:none}.rcf .seg span b{font-size:16px}@media(max-width:520px){.rcf .gr{grid-template-columns:1fr;gap:4px;margin-bottom:10px}}.rcf .ggrp{margin:12px 0 6px}.rlegend{font-size:12px;color:#a8b3bd;margin:0 0 4px}
.evs{margin-top:8px;background:#0b0f13;border:1px solid #1e242b;border-radius:12px;padding:4px 14px}.ev{padding:8px 0;border-bottom:1px solid #1e242b}.ev:last-of-type{border-bottom:0}.evt{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#60C9E7;font-weight:700}.ev p{margin:2px 0 0;font-size:15px}.evs>.muted{padding:0 0 8px}
.att{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:6px}.att div{background:#0b0f13;border:1px solid #1e242b;border-radius:12px;padding:8px;text-align:center}.att b{display:block;font-size:20px}.att span{font-size:12px;color:#a8b3bd}</style>`;

// Attendance for a month, worked out from bookings
export async function attendance(db, a, period) {
  const rows = await all(db, "SELECT status, COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? GROUP BY status", a.id, period);
  const c = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  const weeks = await all(db, "SELECT DISTINCT strftime('%Y-%W', date) AS w FROM bookings WHERE athlete_id = ? AND status = 'attended' ORDER BY w DESC LIMIT 60", a.id);
  let streak = 0;
  if (weeks.length) {
    const wk = (d) => { const x = new Date(d + 'T12:00:00Z'); const y = x.getUTCFullYear(); const j = new Date(Date.UTC(y, 0, 1)); const day = Math.floor((x - j) / 864e5); const w = Math.floor((day + ((j.getUTCDay() + 6) % 7)) / 7); return `${y}-${String(w).padStart(2, '0')}`; };
    const set = new Set(weeks.map((r) => r.w));
    let d = new Date(nowLocal().date + 'T12:00:00Z');
    if (!set.has(wk(d.toISOString().slice(0, 10)))) d = new Date(d - 7 * 864e5); // this week may not be done yet
    while (set.has(wk(d.toISOString().slice(0, 10))) && streak < 60) { streak++; d = new Date(d - 7 * 864e5); }
  }
  return { attended: c.attended || 0, planned: a.plan || 0, missed: (c.no_show || 0) + (c.late_cancel || 0), streak };
}
export function attendanceHtml(t) {
  return `<div class="att"><div><b>${t.attended}${t.planned ? `<small style="font-size:14px;color:#a8b3bd"> / ${t.planned}</small>` : ''}</b><span>Sessions attended</span></div><div><b>${t.missed}</b><span>Missed</span></div><div><b>${t.streak}</b><span>Weeks in a row</span></div></div>`;
}

// Save one month of grades. vals: {key: 1-5|null}, ev: {strengths, working_on, next_focus}
export async function saveGrades(db, athleteId, period, vals, ev, coach, today) {
  const keys = [...AREAS.map(([k]) => k), ...EVALS.map(([k]) => k)];
  if (ev.comment && !ev.strengths) ev = { ...ev, strengths: ev.comment }; // an older form's single comment
  const data = [...AREAS.map(([k]) => vals[k] ?? null), ...EVALS.map(([k]) => (ev[k] || '').trim().slice(0, 1000) || null)];
  const ex = await one(db, 'SELECT id FROM grades WHERE athlete_id = ? AND period = ?', athleteId, period);
  if (ex) await run(db, `UPDATE grades SET ${keys.map((k) => `${k} = ?`).join(', ')}, coach = ?, updated = ? WHERE id = ?`, ...data, coach, today, ex.id);
  else {
    await run(db, `INSERT INTO grades (athlete_id, period, ${keys.join(', ')}, coach, updated) VALUES (?, ?, ${keys.map(() => '?').join(', ')}, ?, ?)`, athleteId, period, ...data, coach, today);
    const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', athleteId);
    if (a && hasReport(a)) await alertParentOf(db, athleteId, { kind: 'report', title: 'New report ready', body: `${formatDate(period + '-01', { month: 'long' })} report card`, label: 'See report', url: `/portal?a=${athleteId}#report`, key: `rep-${athleteId}-${period}` });
  }
}
export const GRADE = ['', 'Needs work', 'Developing', 'Solid', 'Strong', 'Elite'];
export const LEARNS = ['Seeing it (show me)', 'Hearing it (explain it)', 'Feeling it (hands-on)'];
// [key, label, unit, min, max, decimals, group, better: 'up' | 'down' | null]
export const METRICS = [
  ['exit_velo', 'Max exit velo', 'mph', 0, 130, 1, 'Rapsodo', 'up'],
  ['avg_ev', 'Avg exit velo', 'mph', 0, 130, 1, 'Rapsodo', 'up'],
  ['launch_angle', 'Avg launch angle', '°', -40, 70, 0, 'Rapsodo', null],
  ['distance', 'Max distance', 'ft', 0, 500, 0, 'Rapsodo', 'up'],
  ['hard_hit', 'Hard-hit rate', '%', 0, 100, 0, 'Rapsodo', 'up'],
  ['bat_speed', 'Bat speed', 'mph', 0, 110, 1, 'Blast', 'up'],
  ['hand_speed', 'Peak hand speed', 'mph', 0, 50, 1, 'Blast', 'up'],
  ['rot_acc', 'Rotational acceleration', 'g', 0, 50, 1, 'Blast', 'up'],
  ['attack_angle', 'Attack angle', '°', -40, 50, 0, 'Blast', null],
  ['ope', 'On-plane efficiency', '%', 0, 100, 0, 'Blast', 'up'],
  ['ttc', 'Time to contact', 'sec', 0.05, 0.6, 3, 'Blast', 'down'],
  ['early_conn', 'Early connection', '°', 0, 180, 0, 'Blast', null],
  ['conn_impact', 'Connection at impact', '°', 0, 180, 0, 'Blast', null],
];
const unitText = (u) => (u === '°' || u === '%' ? u : ' ' + u);
const fmtVal = (m, v) => (v == null ? '—' : (+v).toFixed(m[5]) + unitText(m[2]));
export const FLAGS = ['Injured', 'Struggling / frustrated', 'Missing sessions', 'Ready for the next level', 'Other'];

const clip = (v, n = 2000) => String(v || '').trim().slice(0, n);
const para = (t) => esc(t).replace(/\n/g, '<br>');
const monthName = (p) => formatDate(p + '-01', { month: 'long', year: 'numeric' });
const row = 'display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #1e242b;padding:10px 0';
const mph = (v) => (v == null ? '—' : `${(+v).toFixed(1)} mph`);
const gradeSelect = (name, v) => `<select name="${name}"><option value="">—</option>${GRADE.slice(1).map((g, i) => `<option value="${i + 1}" ${+v === i + 1 ? 'selected' : ''}>${i + 1} · ${g}</option>`).join('')}</select>`;
const bar = (v) => `<div style="display:flex;gap:4px">${[1, 2, 3, 4, 5].map((i) => `<span style="flex:1;height:8px;border-radius:4px;background:${i <= v ? '#60C9E7' : '#1e242b'}"></span>`).join('')}</div>`;

// Who gets the full system (blueprint, goals, grades, data): members and online athletes
export const isFullAthlete = (a) => a.status === 'Active Member' || !!a.online;

// ---------------- Coach side

export async function coachTools(db, a, isOwner) {
  const period = currentPeriod();
  const bp = await one(db, 'SELECT * FROM blueprints WHERE athlete_id = ? ORDER BY id DESC LIMIT 1', a.id);
  const goals = await all(db, 'SELECT * FROM goals WHERE athlete_id = ? AND period = ? ORDER BY id', a.id, period);
  const grades = await one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, period);
  const flags = await all(db, 'SELECT * FROM flags WHERE athlete_id = ? AND resolved_at IS NULL ORDER BY id DESC', a.id);
  const rap = await all(db, 'SELECT * FROM rapsodo WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 12', a.id);
  const today = nowLocal().date;

  const flagCard = `<div class="card"${flags.length ? ' style="border-left:4px solid #e0a03a"' : ''}><h2>Flags</h2>
${flags.map((f) => `<div style="${row}"><span><b>${esc(f.kind)}</b>${f.note ? ` · ${esc(f.note)}` : ''}<br><span class="muted" style="font-size:13px">${esc(f.coach || '')} · ${formatDate(String(f.created_at).slice(0, 10))}</span></span>${isOwner ? `<form class="inline" method="post" action="/coach/flags/${f.id}/resolve"><button class="btn small ghost">Resolve</button></form>` : ''}</div>`).join('')}
<details><summary style="cursor:pointer;color:#60C9E7;font-weight:600">+ Flag this athlete for JC</summary>
<form method="post" action="/coach/athletes/${a.id}/flag"><label>Reason</label><select name="kind">${FLAGS.map((k) => `<option>${k}</option>`).join('')}</select>
<label>Note</label><input name="note" maxlength="300" placeholder="What happened?"><div style="margin-top:10px"><button class="btn small">Send flag</button></div></form></details></div>`;

  const bpCard = `<div class="card"><h2>Swing blueprint</h2>
${bp ? `<p class="muted" style="font-size:14px">By ${esc(bp.coach || '')} · ${formatDate(bp.date)}. Edit it any time; the family sees the latest version.</p>` : '<p class="muted" style="font-size:14px">Fill this out after the first session. The family sees it in their portal.</p>'}
<form method="post" action="/coach/athletes/${a.id}/blueprint">
<label>Strengths</label><textarea name="strengths" required>${esc(bp?.strengths || '')}</textarea>
<label>What to improve</label><textarea name="improve" required>${esc(bp?.improve || '')}</textarea>
<label>How they learn best</label><select name="learns"><option value="">Choose</option>${LEARNS.map((l) => `<option ${bp?.learns === l ? 'selected' : ''}>${l}</option>`).join('')}</select>
<label>First focus</label><input name="focus" maxlength="300" value="${esc(bp?.focus || '')}">
<div style="margin-top:12px"><button class="btn small">${bp ? 'Update blueprint' : 'Save blueprint'}</button></div></form></div>`;

  const goalsCard = `<div class="card"><h2>Goals &amp; grades · ${monthName(period)}</h2>${hasReport(a) ? '' : '<p class="muted" style="font-size:14px">No report card: the family doesn\'t see goals and grades. You can still use them for your own tracking.</p>'}
<h3 style="margin-top:4px">Goals</h3>
${goals.map((g) => `<div style="${row}"><span>${g.done ? '✓ ' : ''}${esc(g.text)}</span><span class="row" style="gap:6px">${g.done ? '<span class="pill active">Achieved</span>' : `<form class="inline" method="post" action="/coach/goals/${g.id}/done"><button class="btn small">Achieved</button></form>`}<form class="inline" method="post" action="/coach/goals/${g.id}/delete"><button class="btn small ghost">Remove</button></form></span></div>`).join('') || '<p class="muted">Set 2–3 goals for this month.</p>'}
${goals.length < 5 ? `<form method="post" action="/coach/athletes/${a.id}/goal" class="row" style="margin-top:10px"><input name="text" maxlength="200" placeholder="e.g. Get the foot down on time" style="flex:1;min-width:200px" required><button class="btn small">Add goal</button></form>` : ''}
<h3 style="margin-top:20px">Grades</h3>
<form method="post" action="/coach/athletes/${a.id}/grades"><div class="row">${AREAS.map(([k, l]) => `<div style="flex:1;min-width:150px"><label>${l}</label>${gradeSelect(k, grades?.[k])}</div>`).join('')}</div>
${evalInputs(grades, `evo-${a.id}`)}
<div style="margin-top:12px"><button class="btn small">Save report card</button></div></form>
<p class="muted" style="font-size:13px">1 Needs work · 2 Developing · 3 Solid · 4 Strong · 5 Elite. These go on the monthly report.</p></div>`;

  const groupInputs = (g) => METRICS.filter((m) => m[6] === g).map(([k, l, u]) => `<div style="flex:1;min-width:130px"><label>${l} (${u})</label><input name="${k}" inputmode="decimal"></div>`).join('');
  const rapCard = `<div class="card"><h2>Performance data</h2>${hasPerf(a) ? '' : '<p class="muted" style="font-size:14px">No performance data add-on: the family doesn\'t see these numbers.</p>'}
${rap.length ? `<div class="scroll"><table><thead><tr><th>Date</th>${METRICS.map((m) => `<th style="white-space:nowrap">${m[1]}</th>`).join('')}<th>Spray</th></tr></thead><tbody>${rap.map((r) => `<tr><td style="white-space:nowrap">${formatDate(r.date)}</td>${METRICS.map((m) => `<td style="white-space:nowrap">${fmtVal(m, r[m[0]])}</td>`).join('')}<td style="white-space:nowrap">${esc(r.spray || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No tests yet. Test once a month.</p>'}
<form method="post" action="/coach/athletes/${a.id}/rapsodo">
<label>Test date</label><input name="date" type="date" value="${today}" style="max-width:220px">
<h3 style="margin-top:18px">Rapsodo · ball flight</h3><div class="row">${groupInputs('Rapsodo')}</div>
<label>Spray (pull / middle / oppo %)</label><div class="row" style="max-width:420px"><input name="pull" inputmode="numeric" placeholder="Pull %" style="flex:1"><input name="middle" inputmode="numeric" placeholder="Middle %" style="flex:1"><input name="oppo" inputmode="numeric" placeholder="Oppo %" style="flex:1"></div>
<h3 style="margin-top:18px">Blast Motion · swing</h3><div class="row">${groupInputs('Blast')}</div>
<p class="muted" style="font-size:13px">Use the session averages from each app. Leave blank anything you didn't measure.</p>
<div style="margin-top:8px"><button class="btn small">Save test</button></div></form></div>`;

  return bpCard + goalsCard + rapCard + flagCard;
}

export function logCommentForm(l) {
  return `<form method="post" action="/coach/logs/${l.id}/comment" style="margin-top:8px"><textarea name="comment" rows="2" placeholder="Reply to this ${l.kind === 'game' ? 'game' : 'session'}…">${esc(l.coach_comment || '')}</textarea><div style="margin-top:6px"><button class="btn small">${l.coach_comment ? 'Update reply' : 'Reply'}</button></div></form>`;
}

export async function coachToolsAction(db, user, path, f, isOwner) {
  const back = (id, msg = 'Saved') => redirect(`/coach/athletes/${id}?msg=` + encodeURIComponent(msg));
  let m = path.match(/^\/coach\/athletes\/(\d+)\/(blueprint|goal|grades|flag|rapsodo)$/);
  if (m) {
    const id = +m[1];
    if (!(await one(db, 'SELECT id FROM athletes WHERE id = ?', id))) return redirect('/coach/athletes');
    const today = nowLocal().date, period = currentPeriod();
    if (m[2] === 'blueprint') {
      const learns = LEARNS.includes(f.get('learns')) ? f.get('learns') : null;
      await run(db, 'INSERT INTO blueprints (athlete_id, strengths, improve, learns, focus, coach, date) VALUES (?, ?, ?, ?, ?, ?, ?)', id, clip(f.get('strengths')), clip(f.get('improve')), learns, clip(f.get('focus'), 300), user.name, today);
      return back(id, 'Swing blueprint saved. The family can see it now.');
    }
    if (m[2] === 'goal') {
      const text = clip(f.get('text'), 200);
      if (text) await run(db, 'INSERT INTO goals (athlete_id, period, text, coach) VALUES (?, ?, ?, ?)', id, period, text, user.name);
      return back(id, 'Goal added.');
    }
    if (m[2] === 'grades') {
      const g = (k) => { const n = parseInt(f.get(k), 10); return n >= 1 && n <= 5 ? n : null; };
      await saveGrades(db, id, period, Object.fromEntries(AREAS.map(([k]) => [k, g(k)])), { ...Object.fromEntries(EVALS.map(([k]) => [k, String(f.get(k) || '')])), comment: String(f.get('comment') || '') }, user.name, today);
      return back(id, 'Report card saved.');
    }
    if (m[2] === 'flag') {
      const kind = FLAGS.includes(f.get('kind')) ? f.get('kind') : 'Other';
      await run(db, 'INSERT INTO flags (athlete_id, kind, note, coach) VALUES (?, ?, ?, ?)', id, kind, clip(f.get('note'), 300), user.name);
      return back(id, 'Flag sent to JC.');
    }
    if (m[2] === 'rapsodo') {
      const vals = METRICS.map(([k, , , lo, hi, dec]) => { const s = String(f.get(k) || '').replace(',', '.').trim(); if (!s) return null; const n = parseFloat(s); return Number.isFinite(n) && n >= lo && n <= hi ? +n.toFixed(dec) : null; });
      const pct = (k) => { const n = parseInt(f.get(k), 10); return n >= 0 && n <= 100 ? n : null; };
      const sp = ['pull', 'middle', 'oppo'].map(pct);
      const spray = sp.some((x) => x != null) ? `${sp[0] ?? 0}% pull · ${sp[1] ?? 0}% middle · ${sp[2] ?? 0}% oppo` : null;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get('date'))) ? String(f.get('date')) : today;
      if (vals.every((x) => x == null) && !spray) return redirect(`/coach/athletes/${id}?err=` + encodeURIComponent('Enter at least one number, like max exit velo.'));
      await run(db, `INSERT INTO rapsodo (athlete_id, date, coach, spray, ${METRICS.map(([k]) => k).join(', ')}) VALUES (?, ?, ?, ?, ${METRICS.map(() => '?').join(', ')})`, id, date, user.name, spray, ...vals);
      return back(id, 'Numbers saved.');
    }
  }
  if ((m = path.match(/^\/coach\/goals\/(\d+)\/(done|delete)$/))) {
    const g = await one(db, 'SELECT * FROM goals WHERE id = ?', +m[1]);
    if (!g) return redirect('/coach/athletes');
    if (m[2] === 'done') await run(db, 'UPDATE goals SET done = 1 WHERE id = ?', g.id);
    else await run(db, 'DELETE FROM goals WHERE id = ?', g.id);
    return back(g.athlete_id);
  }
  if ((m = path.match(/^\/coach\/flags\/(\d+)\/resolve$/))) {
    if (!isOwner) return redirect('/coach?err=' + encodeURIComponent('Only JC can resolve flags.'));
    const fl = await one(db, 'SELECT * FROM flags WHERE id = ?', +m[1]);
    if (fl) await run(db, "UPDATE flags SET resolved_at = datetime('now') WHERE id = ?", fl.id);
    return redirect(f.get('back') === 'today' ? '/coach?msg=Resolved' : `/coach/athletes/${fl ? fl.athlete_id : ''}?msg=Resolved`);
  }
  if ((m = path.match(/^\/coach\/logs\/(\d+)\/comment$/))) {
    const l = await one(db, 'SELECT * FROM logs WHERE id = ?', +m[1]);
    if (!l) return redirect('/coach/athletes');
    const c = clip(f.get('comment'));
    await run(db, "UPDATE logs SET coach_comment = ?, comment_by = ?, comment_at = datetime('now') WHERE id = ?", c || null, c ? user.name : null, l.id);
    return redirect(f.get('back') === 'online' ? '/coach/online?msg=Reply+saved' : `/coach/athletes/${l.athlete_id}?msg=Reply+saved#online`);
  }
  return null;
}

// Lists for the Today page
export async function todayLists(db, isOwner) {
  const needBp = await all(db, "SELECT a.id, a.name, a.level FROM athletes a WHERE (a.status = 'Active Member' OR a.online IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM blueprints b WHERE b.athlete_id = a.id) ORDER BY a.name LIMIT 30");
  const flags = isOwner ? await all(db, 'SELECT f.*, a.name FROM flags f JOIN athletes a ON a.id = f.athlete_id WHERE f.resolved_at IS NULL ORDER BY f.id DESC') : [];
  const period = currentPeriod();
  const noGrades = nowLocal().day >= 20 ? await all(db, "SELECT a.id, a.name FROM athletes a WHERE (a.online IN ('pro','track') OR a.rc_sub_id IS NOT NULL OR a.rc_until >= date('now')) AND NOT EXISTS (SELECT 1 FROM grades g WHERE g.athlete_id = a.id AND g.period = ?) ORDER BY a.name LIMIT 40", period) : [];
  const link = (x) => `<a href="/coach/athletes/${x.id}">${esc(x.name)}</a>`;
  return `${flags.length ? `<div class="card" style="border-left:4px solid #e0a03a"><h2>Flags</h2>${flags.map((f) => `<div style="${row}"><span>${link({ id: f.athlete_id, name: f.name })} · <b>${esc(f.kind)}</b>${f.note ? ` · ${esc(f.note)}` : ''}<br><span class="muted" style="font-size:13px">${esc(f.coach || '')} · ${formatDate(String(f.created_at).slice(0, 10))}</span></span><form class="inline" method="post" action="/coach/flags/${f.id}/resolve"><input type="hidden" name="back" value="today"><button class="btn small ghost">Resolve</button></form></div>`).join('')}</div>` : ''}
${needBp.length ? `<div class="card"><h2>Needs a swing blueprint</h2><p class="muted" style="font-size:14px">Members and online athletes without a blueprint yet.</p>${needBp.map((x) => `<div style="${row}">${link(x)}<span class="muted">${esc(x.level || '')}</span></div>`).join('')}</div>` : ''}
${noGrades.length ? `<div class="card"><h2>Grades due this month</h2><p class="muted" style="font-size:14px">Athletes with the report card. Grade them before the report goes out.</p>${noGrades.map((x) => `<div style="${row}">${link(x)}</div>`).join('')}</div>` : ''}`;
}

// ---------------- Parent side

export async function parentBlueprint(db, a) {
  if (!isFullAthlete(a)) return '';
  const bp = await one(db, 'SELECT * FROM blueprints WHERE athlete_id = ? ORDER BY id DESC LIMIT 1', a.id);
  if (!bp) return `<div class="card"><h2>Swing blueprint</h2><p class="muted" style="margin:0">After the first session, your coach writes ${esc(a.name.split(' ')[0])}'s swing blueprint here: strengths, what to improve and how they learn best.</p></div>`;
  return `<div class="card"><h2>Swing blueprint</h2>
<div class="grid"><div><h3 style="margin-top:0">Strengths</h3><p>${para(bp.strengths)}</p></div><div><h3 style="margin-top:0">What to improve</h3><p>${para(bp.improve)}</p></div></div>
${bp.learns ? `<p><b>Learns best by:</b> ${esc(bp.learns)}</p>` : ''}${bp.focus ? `<p><b>First focus:</b> ${esc(bp.focus)}</p>` : ''}
<p class="muted" style="font-size:14px;margin-bottom:0">${esc(bp.coach || '')} · ${formatDate(bp.date, { month: 'long', day: 'numeric', year: 'numeric' })}</p></div>`;
}

export async function parentReportExtras(db, a, show = { report: true, perf: true }) {
  const period = currentPeriod();
  const goals = await all(db, 'SELECT * FROM goals WHERE athlete_id = ? AND period = ? ORDER BY id', a.id, period);
  const grades = await one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, period);
  const rap = await all(db, 'SELECT * FROM rapsodo WHERE athlete_id = ? ORDER BY date, id', a.id);
  let html = '';
  if (show.report && goals.length) html += `<h3 style="margin-top:20px">Goals this month</h3>${goals.map((g) => `<div style="${row}"><span>${esc(g.text)}</span>${g.done ? '<span class="pill active">Achieved ✓</span>' : '<span class="pill">Working on it</span>'}</div>`).join('')}`;
  if (show.report && grades && (AREAS.some(([k]) => grades[k]) || hasEval(grades))) {
    html += `${REPORT_CSS}<h3 style="margin-top:20px">Grades</h3>${gradeGroups(grades, (k, l, v) => `<div><div class="row" style="justify-content:space-between"><b>${l}</b><span class="muted">${GRADE[v]}</span></div>${bar(v)}</div>`)}${evalHtml(grades)}`;
  }
  if (show.report) {
    const past = await all(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period < ? ORDER BY period DESC LIMIT 6', a.id, period);
    const rows = [grades, ...past].filter((g) => g && AREAS.some(([k]) => g[k]));
    if (rows.length > 1) html += `<h3 style="margin-top:20px">Progress month by month</h3><div class="scroll"><table><thead><tr><th>Month</th>${AREAS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows.map((g) => `<tr><td style="white-space:nowrap">${formatDate(g.period + '-01', { month: 'short', year: 'numeric' })}</td>${AREAS.map(([k]) => `<td>${g[k] ? `${g[k]} · ${GRADE[g[k]]}` : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  if (show.perf && rap.length) {
    const latest = rap[rap.length - 1];
    const lastWith = (k) => [...rap].reverse().find((r) => r[k] != null);
    const firstWith = (k) => rap.find((r) => r[k] != null);
    const card = (m) => {
      const [k, label, , , , dec, , better] = m;
      const l = lastWith(k);
      if (!l) return '';
      const f0 = firstWith(k);
      const diff = f0 && f0 !== l ? l[k] - f0[k] : null;
      const good = better == null || diff === 0 ? null : better === 'up' ? diff > 0 : diff < 0;
      return `<div style="background:#07090b;border:1px solid #1e242b;border-radius:10px;padding:14px"><div class="stat" style="margin:0">${(+l[k]).toFixed(dec)}<span class="muted" style="font-size:15px">${unitText(m[2])}</span></div><div class="muted" style="font-size:14px">${label}</div>${diff == null || Math.abs(diff) < 1e-9 ? '' : `<div style="font-size:13px;color:${good === false ? '#e07a7a' : good ? '#60C9E7' : '#a8b3bd'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(dec)} since ${formatDate(f0.date, { month: 'short', year: 'numeric' })}</div>`}</div>`;
    };
    const group = (g, title) => { const cards = METRICS.filter((m) => m[6] === g).map(card).join(''); return cards ? `<h4 style="margin:14px 0 8px;color:#60C9E7;text-transform:uppercase;letter-spacing:1px;font-size:13px">${title}</h4><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">${cards}</div>` : ''; };
    const sprayRow = lastWith('spray');
    html += `<h3 style="margin-top:20px">Performance data</h3>${group('Rapsodo', 'Ball flight · Rapsodo')}${sprayRow ? `<p style="margin:10px 0 0"><b>Spray:</b> ${esc(sprayRow.spray)}</p>` : ''}${group('Blast', 'Swing · Blast Motion')}
<p class="muted" style="font-size:13px">Last test ${formatDate(latest.date, { month: 'long', day: 'numeric' })}${rap.length > 1 ? ` · ${rap.length} tests so far` : ''}</p>`;
  }
  return html;
}

export function logReply(l) {
  return l.coach_comment ? `<div style="margin-top:8px;background:#0f2a33;border:1px solid #235563;border-radius:10px;padding:10px 12px"><div class="muted" style="font-size:12px">${esc(l.comment_by || 'Coach')} replied</div>${para(l.coach_comment)}</div>` : '';
}
