// Fast coach input: tap-based session notes, plan templates, Test day and Grade the month
import { one, all, run, getSetting, setSetting } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, formatDate, formatHour, currentPeriod } from './schedule.js';
import { METRICS, AREAS, GRADE } from './coaching.js';
import { hasReport } from './addons.js';

export const DEFAULT_LISTS = {
  worked: ['Tee work', 'Front toss', 'Machine', 'Live BP', 'Load & timing', 'Get ready on time', 'Hands to the ball', 'Hit it out front', 'Stay through the ball', 'Pitch recognition', 'Approach / game plan', 'Two-strike approach', 'Opposite field', 'Mental game'],
  cues: ['On time to attack', 'Hands to the ball', 'Hit it out front', 'Stay through it', 'See it early', 'Stay balanced', 'Short to it', 'Trust it'],
  homework: ['Tee 3×10', 'Dry swings 25', 'One-hand drills 2×10', 'Rhythm / load drill 3×10', 'Front toss 4×8', 'Visualization 5 min', 'Walk-through drill 2×10'],
};

export const DEFAULT_TEMPLATES = [
  ['Youth foundation', 'Focus: balance, a simple load and having fun.\nDrills:\n- Tee 3×10, hold the finish\n- Dry swings with a pause at the load 2×10\n- Front toss 3×8\nGoal: on time and balanced every swing.'],
  ['On time (timing)', 'Focus: get ready early and load on time.\nDrills:\n- Rhythm / load drill 3×10\n- Front toss with an early load 4×8\n- Machine at mixed speeds 3×10\nCue: On time to attack.'],
  ['Hands / bat path', 'Focus: react with the hands and hit the ball out front.\nDrills:\n- One-hand drills 2×10 each hand\n- High tee 3×10\n- Inside / outside tee 3×10\nCue: Hands to the ball.'],
  ['Approach & game plan', 'Focus: recognize the pitch and have a plan every at-bat.\nDrills:\n- Machine with zone calls 3×10\n- Two-strike rounds 2×8\n- Visualization 5 min before games\nCue: See it early.'],
  ['Power / rotation', 'Focus: use the ground and the body to build bat speed.\nDrills:\n- Med ball rotational throws 3×6\n- Heavy / light bat 3×8\n- Tee for distance 3×8\nCue: Stay through it.'],
  ['Contact / two strikes', 'Focus: shorter swing, put the ball in play.\nDrills:\n- Two-strike front toss 3×8\n- Opposite-field tee 3×10\n- Machine, fastball / offspeed mix 3×10\nCue: Short to it.'],
  ['In-season maintenance', 'Focus: keep the feel and stay confident.\nDrills:\n- Tee 2×10\n- Front toss 3×8\n- Weekly game-plan review\nCue: Trust it.'],
];

export async function getLists(db) {
  try { return { ...DEFAULT_LISTS, ...JSON.parse((await getSetting(db, 'quick_lists')) || '{}') }; } catch { return DEFAULT_LISTS; }
}
export async function getTemplates(db) {
  try { const t = JSON.parse((await getSetting(db, 'plan_templates')) || 'null'); return Array.isArray(t) && t.length ? t : DEFAULT_TEMPLATES; } catch { return DEFAULT_TEMPLATES; }
}

const CHIP_CSS = `<style>.chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}.chip{position:relative}.chip input{position:absolute;opacity:0;width:1px;height:1px}.chip span{display:inline-block;padding:10px 14px;border:1px solid #2a323b;border-radius:999px;background:#07090b;font-size:15px;cursor:pointer;user-select:none}.chip input:checked+span{background:#60C9E7;color:#000;border-color:#60C9E7;font-weight:600}.chip input:focus-visible+span{outline:2px solid #fff}</style>`;
const chips = (name, items, type = 'checkbox') => `<div class="chips">${items.map((t) => `<label class="chip"><input type="${type}" name="${name}" value="${esc(t)}"><span>${esc(t)}</span></label>`).join('')}</div>`;

// ---------------- Quick session note

export async function quickNotePage(db, P, q) {
  const b = q.get('b') ? await one(db, 'SELECT b.*, a.name, a.level, a.status, a.online FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.id = ?', +q.get('b')) : null;
  const a = b ? { id: b.athlete_id, name: b.name, level: b.level, status: b.status, online: b.online } : (q.get('a') ? await one(db, 'SELECT * FROM athletes WHERE id = ?', +q.get('a')) : null);
  if (!a) return redirect('/coach');
  const L = await getLists(db);
  const routine = await one(db, 'SELECT routine FROM athletes WHERE id = ?', a.id);
  const showsVideo = a.status === 'Active Member' || a.online;
  return P({ title: 'Session note', active: '/coach', body: `${CHIP_CSS}
<p><a href="/coach">← Today</a></p>
<h1 style="margin-bottom:4px">${esc(a.name)}</h1>
<p class="muted">${b ? `${formatDate(b.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}` : 'Session note'}${a.level ? ` · ${esc(a.level)}` : ''}</p>
${routine?.routine ? `<details class="card" style="padding:14px 18px"><summary style="cursor:pointer;font-weight:600">Training plan</summary><p style="margin-bottom:0">${esc(routine.routine).replace(/\n/g, '<br>')}</p></details>` : ''}
<form method="post" action="/coach/quick" class="card">
<input type="hidden" name="athlete_id" value="${a.id}">${b ? `<input type="hidden" name="booking_id" value="${b.id}">` : ''}
<h3 style="margin-top:0">Worked on</h3>${chips('worked', L.worked)}
<h3>Cue</h3>${chips('cue', L.cues, 'radio')}<input name="cue_text" placeholder="Or type a cue" style="margin-top:6px">
<h3>Homework</h3>${chips('homework', L.homework)}
<details style="margin-top:14px"><summary style="cursor:pointer;color:#60C9E7;font-weight:600">+ Add a line or a video</summary>
<label>Extra note</label><input name="extra" maxlength="300" placeholder="Anything else (optional)">
<label>Video link${showsVideo ? '' : ' <span class="muted" style="font-weight:400">· pay-as-you-go families don\'t see videos</span>'}</label><input name="video_url" type="url" placeholder="https://"></details>
<div class="row" style="margin-top:18px"><button class="btn" style="flex:1">Save${b ? ' · mark attended' : ''}</button>${b ? '<button class="btn ghost" name="skip" value="1">Attended, no note</button>' : ''}</div>
</form>` });
}

export async function saveQuickNote(db, user, f) {
  const id = +f.get('athlete_id');
  const a = await one(db, 'SELECT id, name FROM athletes WHERE id = ?', id);
  if (!a) return redirect('/coach');
  const bk = f.get('booking_id') ? await one(db, 'SELECT * FROM bookings WHERE id = ? AND athlete_id = ?', +f.get('booking_id'), id) : null;
  if (bk && bk.status === 'booked') await run(db, "UPDATE bookings SET status = 'attended' WHERE id = ?", bk.id);
  if (f.get('skip')) return redirect('/coach?msg=' + encodeURIComponent(`${a.name}: attended.`));
  const clip = (v, n = 300) => String(v || '').trim().slice(0, n);
  const worked = f.getAll('worked').map((x) => clip(x, 60)).filter(Boolean);
  const extra = clip(f.get('extra'));
  const cue = clip(f.get('cue_text'), 120) || clip(f.get('cue'), 120);
  const homework = f.getAll('homework').map((x) => clip(x, 60)).filter(Boolean).join(', ');
  const video = clip(f.get('video_url'), 500);
  if (video && !/^https:\/\/[^\s"<>]+$/i.test(video)) return redirect(`/coach/quick?${bk ? 'b=' + bk.id : 'a=' + id}&err=` + encodeURIComponent('Video link must start with https://'));
  if (!worked.length && !extra && !cue && !homework && !video) return redirect(`/coach/quick?${bk ? 'b=' + bk.id : 'a=' + id}&err=` + encodeURIComponent('Tap at least one button, or use "Attended, no note".'));
  const workedText = [worked.join(', '), extra].filter(Boolean).join('. ');
  await run(db, 'INSERT INTO notes (athlete_id, date, coach, worked_on, cues, homework, video_url) VALUES (?, ?, ?, ?, ?, ?, ?)', id, bk ? bk.date : nowLocal().date, user.name, workedText, cue, homework, video || null);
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
<p class="muted">Enter each athlete's numbers from the Rapsodo and Blast apps, then save everything at once. Leave blank anything you didn't measure.</p>
<form method="get" class="row" style="margin-bottom:12px"><input type="date" name="date" value="${date}" onchange="this.form.submit()" style="max-width:200px"></form>
<form method="get" class="row" style="margin-bottom:16px"><input type="hidden" name="date" value="${date}"><input type="hidden" name="add" value="${extra.join(',')}"><select name="pick" style="flex:1;min-width:200px" onchange="this.form.add.value=(this.form.add.value?this.form.add.value+',':'')+this.value;this.form.submit()"><option value="">+ Add an athlete who isn't booked today</option>${everyone.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></form>
${list.length ? `<form method="post" action="/coach/tests"><input type="hidden" name="date" value="${date}"><input type="hidden" name="ids" value="${list.map((x) => x.id).join(',')}">
<div class="card scroll" style="padding:10px"><table><thead><tr><th style="position:sticky;left:0;background:#0d1014">Athlete</th>${METRICS.map((m) => `<th style="white-space:nowrap">${m[1]}<br><span class="muted" style="font-weight:400">${m[2]} · ${m[6]}</span></th>`).join('')}<th>Pull %</th><th>Mid %</th><th>Oppo %</th></tr></thead><tbody>
${list.map((x) => `<tr><td style="position:sticky;left:0;background:#0d1014;white-space:nowrap"><b>${esc(x.name)}</b>${x.perf_until && x.perf_until >= today ? '' : '<br><span class="muted" style="font-size:12px">no add-on</span>'}</td>${METRICS.map((m) => cell(x.id, m[0])).join('')}${['pull', 'middle', 'oppo'].map((k) => cell(x.id, k)).join('')}</tr>`).join('')}
</tbody></table></div>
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
    rows.push(`<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0"><a href="/coach/athletes/${a.id}">${esc(a.name)}</a></h3>${g ? '<span class="pill active">Graded</span>' : '<span class="pill single">To grade</span>'}</div>
${goals.length ? `<div style="margin:10px 0">${goals.map((x) => `<label style="display:flex;gap:10px;align-items:center;font-weight:400;margin:6px 0"><input type="checkbox" name="done_${x.id}" value="1" ${x.done ? 'checked' : ''} style="width:22px;height:22px">${esc(x.text)}</label>`).join('')}</div>` : '<p class="muted" style="margin:8px 0">No goals yet.</p>'}
<input name="newgoal_${a.id}" placeholder="+ New goal (optional)" maxlength="200">
<div class="row" style="margin-top:8px">${AREAS.map(([k, l]) => `<div style="flex:1;min-width:130px"><label>${l}</label><select name="${k}_${a.id}"><option value="">—</option>${GRADE.slice(1).map((t, i) => `<option value="${i + 1}" ${g?.[k] === i + 1 ? 'selected' : ''}>${i + 1} · ${t}</option>`).join('')}</select></div>`).join('')}</div>
<input name="comment_${a.id}" placeholder="One-line comment for the family" value="${esc(g?.comment || '')}" maxlength="400" style="margin-top:8px"></div>`);
  }
  return P({ title: 'Grade the month', active: '/coach', body: `
<p><a href="/coach">← Today</a></p>
<h1>Grade the month</h1>
<p class="muted">${formatDate(period + '-01', { month: 'long', year: 'numeric' })} · athletes with the report card. Check off achieved goals, pick the 4 grades, add one line, then save everything at once. Unfinished goals carry over from last month.</p>
${rows.length ? `<form method="post" action="/coach/grades"><input type="hidden" name="ids" value="${athletes.map((a) => a.id).join(',')}">${rows.join('')}<button class="btn" style="width:100%">Save all grades</button></form>` : '<p class="muted">No athletes with the report card yet.</p>'}` });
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
    const vals = AREAS.map(([k]) => { const n = parseInt(f.get(`${k}_${id}`), 10); return n >= 1 && n <= 5 ? n : null; });
    const comment = String(f.get(`comment_${id}`) || '').trim().slice(0, 400);
    if (vals.every((v) => v == null) && !comment) continue;
    const ex = await one(db, 'SELECT id FROM grades WHERE athlete_id = ? AND period = ?', id, period);
    if (ex) await run(db, 'UPDATE grades SET timing = ?, hands = ?, approach = ?, confidence = ?, comment = ?, coach = ?, updated = ? WHERE id = ?', ...vals, comment, user.name, today, ex.id);
    else await run(db, 'INSERT INTO grades (athlete_id, period, timing, hands, approach, confidence, comment, coach, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, period, ...vals, comment, user.name, today);
    saved++;
  }
  return redirect('/coach/grades?msg=' + encodeURIComponent(`Saved grades for ${saved} athlete${saved === 1 ? '' : 's'}.`));
}

// ---------------- Settings: edit buttons and templates (owner)

export async function quickSettingsCard(db) {
  const L = await getLists(db), T = await getTemplates(db);
  return `<div class="card"><h2>Quick buttons &amp; plan templates</h2><p class="muted" style="font-size:14px">One item per line. These are the buttons coaches tap after each session.</p>
<form method="post" action="/coach/settings/quick">
<label>Worked on</label><textarea name="worked" rows="6">${esc(L.worked.join('\n'))}</textarea>
<label>Cues</label><textarea name="cues" rows="5">${esc(L.cues.join('\n'))}</textarea>
<label>Homework</label><textarea name="homework" rows="5">${esc(L.homework.join('\n'))}</textarea>
<label>Plan templates <span class="muted" style="font-weight:400">· start each one with ## and its name</span></label><textarea name="templates" rows="14">${esc(T.map(([n, t]) => `## ${n}\n${t}`).join('\n\n'))}</textarea>
<div style="margin-top:12px"><button class="btn small">Save buttons &amp; templates</button></div></form></div>`;
}

export async function saveQuickSettings(db, f) {
  const lines = (k, max) => String(f.get(k) || '').split('\n').map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, max);
  const lists = { worked: lines('worked', 30), cues: lines('cues', 20), homework: lines('homework', 20) };
  for (const k of Object.keys(lists)) if (!lists[k].length) lists[k] = DEFAULT_LISTS[k];
  const T = String(f.get('templates') || '').split(/^##\s*/m).map((blk) => blk.trim()).filter(Boolean).map((blk) => { const [first, ...rest] = blk.split('\n'); return [first.trim().slice(0, 60), rest.join('\n').trim().slice(0, 3000)]; }).filter(([n, t]) => n && t).slice(0, 20);
  await setSetting(db, 'quick_lists', JSON.stringify(lists));
  await setSetting(db, 'plan_templates', JSON.stringify(T.length ? T : DEFAULT_TEMPLATES));
  return redirect('/coach/settings?msg=' + encodeURIComponent('Buttons and templates saved.'));
}
