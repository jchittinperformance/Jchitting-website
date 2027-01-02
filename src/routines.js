// Drill library, routines (ready-made workouts) and assigning them by player, session and coach.
// - A drill is saved once, with its how-to video, steps, cue, common mistake and default reps.
// - A routine is an ordered list of drills in blocks (warm-up, tee, front toss, machine, live).
// - A player gets a main routine for the month (week_plans.routine_id); any single session can use another one
//   (bookings.routine_id). The family sees it as "Today's workout"; the cage TV and the Day list show it too.
import { one, all, run, many } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, formatDate, formatHour, currentPeriod } from './schedule.js';

export const STATIONS = ['Tee', 'Short Tee', 'Soft Toss', 'Front Toss', 'Machine', 'Live', 'Dry swings', 'Other'];
export const BLOCKS = ['Warm-up', 'Tee work', 'Front toss', 'Machine', 'Live', 'Homework'];
const MAX_MB = 95;
const TYPES = /^video\/(mp4|quicktime|webm|x-m4v)$/;
const clip = (v, n = 300) => String(v || '').replace(/\r/g, '').trim().slice(0, n);
const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// ---------------- Data

export const listDrills = (db, withArchived = false) => all(db, `SELECT d.*, (SELECT COUNT(DISTINCT routine_id) FROM routine_items i JOIN routines r ON r.id = i.routine_id AND r.archived = 0 WHERE i.drill_id = d.id) AS used FROM drills d ${withArchived ? '' : 'WHERE d.archived = 0'} ORDER BY d.station, d.name`);
export const listRoutines = (db) => all(db, `SELECT r.*, (SELECT COUNT(*) FROM routine_items i WHERE i.routine_id = r.id) AS n,
  (SELECT COUNT(DISTINCT w.athlete_id) FROM week_plans w WHERE w.routine_id = r.id AND substr(w.week,1,7) = ?) AS players
  FROM routines r WHERE r.archived = 0 ORDER BY r.name`, currentPeriod());
export async function routineItems(db, id) {
  if (!id) return [];
  return all(db, 'SELECT i.id AS item_id, i.pos, i.block, i.reps AS item_reps, d.* FROM routine_items i JOIN drills d ON d.id = i.drill_id WHERE i.routine_id = ? ORDER BY i.pos', id);
}
export const coachNames = async (db) => (await all(db, 'SELECT name FROM users WHERE is_coach = 1 ORDER BY name')).map((r) => r.name);
export const getRoutine = (db, id) => (id ? one(db, 'SELECT * FROM routines WHERE id = ?', id) : null);

// The month's main routine for a player (from his plan of the month, or the latest one before it)
export async function monthRoutineId(db, athleteId, date = nowLocal().date) {
  const r = await one(db, 'SELECT routine_id FROM week_plans WHERE athlete_id = ? AND week <= ? AND routine_id IS NOT NULL ORDER BY substr(week,1,7) DESC, updated_at DESC LIMIT 1', athleteId, date);
  return r ? r.routine_id : null;
}
// Same, for many players in one query (Day list, Assign): { athleteId: routineId }
export async function monthRoutineIds(db, ids, date = nowLocal().date) {
  const u = [...new Set(ids.filter(Boolean))];
  if (!u.length) return {};
  const rows = await all(db, `SELECT athlete_id, routine_id FROM week_plans WHERE athlete_id IN (${u.map(() => '?').join(',')}) AND week <= ? AND routine_id IS NOT NULL ORDER BY substr(week,1,7) DESC, updated_at DESC`, ...u, date);
  const out = {}; for (const r of rows) if (!(r.athlete_id in out)) out[r.athlete_id] = r.routine_id;
  return out;
}
// The routine for one session: the session's own, else the month's
export async function sessionRoutine(db, athleteId, date, booking = null) {
  const id = (booking && booking.routine_id) || await monthRoutineId(db, athleteId, date);
  if (!id) return null;
  const [[r], items] = await many(db, [['SELECT * FROM routines WHERE id = ?', id], ['SELECT i.id AS item_id, i.pos, i.block, i.reps AS item_reps, d.* FROM routine_items i JOIN drills d ON d.id = i.drill_id WHERE i.routine_id = ? ORDER BY i.pos', id]]);
  if (!r || r.archived) return null;
  return { ...r, items, fromSession: !!(booking && booking.routine_id) };
}
// Steps in the old plan format ({ k: station, v: text }) so the TV and Plans page can show a routine
export const routineSteps = (items) => items.filter((d) => d.block !== 'Homework').map((d) => ({ k: d.station, v: `${d.name}${d.item_reps || d.reps ? ` · ${d.item_reps || d.reps}` : ''}` }));

// ---------------- Shared look

export const R_CSS = `<style>
.rt-sub{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}.rt-sub a{border:1px solid #2a3a44;border-radius:999px;padding:6px 14px;color:#a8b6bd;text-decoration:none;font-weight:600;font-size:14px}.rt-sub a.on{color:#fff;border-color:#60C9E7;background:#07232c}
.rt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}
.rt-card{background:#0d1417;border:1px solid #22313a;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;text-decoration:none;color:#fff}.rt-card:hover{border-color:#60C9E7}
.rt-card .b{padding:10px 12px;display:flex;flex-direction:column;gap:3px}.rt-card .k{font-size:11px;color:#a8b6bd;font-weight:700;letter-spacing:.05em;text-transform:uppercase}.rt-card .n{font-size:15px;font-weight:700}.rt-card .f{font-size:13px;color:#60C9E7}.rt-card .u{font-size:12px;color:#a8b6bd}
.rt-thumb{width:100%;aspect-ratio:16/10;background:linear-gradient(135deg,#1b2a33,#10202a);display:flex;align-items:center;justify-content:center;color:#a8b6bd;font-size:13px;object-fit:cover}
.rt-play{width:40px;height:40px;border-radius:50%;background:rgba(96,201,231,.9);display:flex;align-items:center;justify-content:center}.rt-play:after{content:'';border-left:13px solid #000;border-top:8px solid transparent;border-bottom:8px solid transparent;margin-left:4px}
.rt-chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 14px}.rt-chips a{font-size:13px;border:1px solid #2a3a44;border-radius:999px;padding:5px 12px;color:#a8b6bd;text-decoration:none}.rt-chips a.on{color:#fff;border-color:#60C9E7}
.rt-two{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}@media(min-width:900px){.rt-two{grid-template-columns:minmax(220px,1fr) minmax(0,2.2fr)}}
.rt-list a{display:block;padding:9px 12px;border:1px solid transparent;border-radius:10px;color:#fff;text-decoration:none}.rt-list a.on{background:#07232c;border-color:#2b5666}.rt-list small{display:block;color:#a8b6bd;font-size:12px}
.rt-row{display:grid;grid-template-columns:130px minmax(0,1fr) 110px auto;gap:6px;align-items:center;margin:6px 0}.rt-row select,.rt-row input{margin:0}.rt-row .ctl{display:flex;gap:4px}.rt-row .ctl button{width:40px;height:42px;border-radius:8px;border:1px solid #2a323b;background:#0b0e12;color:#a8b6bd}
@media(max-width:640px){.rt-row{grid-template-columns:1fr 1fr}.rt-row .dr{grid-column:1/3}}
.rt-t{width:100%;border-collapse:collapse;font-size:14px}.rt-t th{text-align:left;font-size:12px;color:#a8b6bd;text-transform:uppercase;letter-spacing:.04em;padding:8px 10px;border-bottom:1px solid #22313a}.rt-t td{padding:8px 10px;border-bottom:1px solid #1b262c;vertical-align:middle}.rt-t select{margin:0;min-width:180px}
.rt-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}.rt-strip div{font-size:13px}.rt-strip b{display:block;margin-top:4px}.rt-strip span{color:#60C9E7;font-size:12px}
</style>`;
const sub = (on) => `<nav class="rt-sub" aria-label="Routines">${[['/coach/drills', 'Drills'], ['/coach/routines', 'Routines'], ['/coach/assign', 'Assign']].map(([h, l]) => `<a href="${h}" class="${l === on ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
export const thumb = (d, cls = 'rt-thumb') => d.video_key ? `<video class="${cls}" preload="metadata" muted playsinline src="/portal/drills/${d.id}/video#t=0.5"></video>` : `<div class="${cls}" role="img" aria-label="No video yet">${d.video_url ? '<span class="rt-play"></span>' : 'No video yet'}</div>`;

// ---------------- Drill library

export async function drillsPage(db, q) {
  const all_ = await listDrills(db);
  const st = q.get('st') || '';
  const list = st ? all_.filter((d) => d.station === st) : all_;
  const stations = [...new Set(all_.map((d) => d.station))];
  const cards = list.map((d) => `<a class="rt-card" href="/coach/drills/${d.id}">${thumb(d)}<div class="b"><span class="k">${esc(d.station)}${d.ages ? ` · ${esc(d.ages)}` : ''}</span><span class="n">${esc(d.name)}</span>${d.fixes ? `<span class="f">${esc(d.fixes)}</span>` : ''}<span class="u">${d.used ? `In ${d.used} routine${d.used === 1 ? '' : 's'}` : 'Not in a routine yet'}${d.video_key || d.video_url ? ' · video (online players)' : ''}</span></div></a>`).join('');
  return `${R_CSS}<div class="card"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px"><div><h2 style="margin:0">Drill library</h2><p class="muted" style="margin:4px 0 0">Every drill once. Routines are built from these. Videos are optional and only online players see them.</p></div><a class="btn" href="/coach/drills/new">+ New drill</a></div></div>
${sub('Drills')}
${all_.length ? `<div class="rt-chips"><a href="/coach/drills" class="${st ? '' : 'on'}">All ${all_.length}</a>${stations.map((s) => `<a href="/coach/drills?st=${encodeURIComponent(s)}" class="${s === st ? 'on' : ''}">${esc(s)}</a>`).join('')}</div><div class="rt-grid">${cards}</div>`
    : `<div class="card"><p style="margin:0 0 12px">No drills yet. Add your first one, or start from the drill names you already use in plans.</p><form method="post" action="/coach/drills/import"><button class="btn ghost">Add my drill names (no videos yet)</button></form></div>`}`;
}

export async function drillForm(db, id, env) {
  const d = id ? await one(db, 'SELECT * FROM drills WHERE id = ?', id) : {};
  if (id && !d) return null;
  const used = id ? await all(db, 'SELECT DISTINCT r.id, r.name FROM routine_items i JOIN routines r ON r.id = i.routine_id WHERE i.drill_id = ? AND r.archived = 0', id) : [];
  const f = (name, label, val, ph = '', big = false) => `<label for="d_${name}">${label}</label>${big ? `<textarea id="d_${name}" name="${name}" rows="4" placeholder="${esc(ph)}">${esc(val || '')}</textarea>` : `<input id="d_${name}" name="${name}" value="${esc(val || '')}" placeholder="${esc(ph)}">`}`;
  const video = !id ? '<p class="muted" style="margin:0">Save the drill first, then add its video.</p>'
    : !env.VIDEOS ? '<p class="muted" style="margin:0">Video storage is not turned on yet. You can paste a link instead.</p>'
      : `${d.video_key ? `<video controls playsinline preload="metadata" src="/portal/drills/${d.id}/video#t=0.1" style="width:100%;max-height:420px;background:#000;border-radius:12px"></video>` : ''}
<form id="dvup"><label class="btn ${d.video_key ? 'ghost' : ''}" style="display:block;text-align:center;cursor:pointer;margin-top:10px">${d.video_key ? 'Replace video' : 'Add how-to video'}<input type="file" accept="video/*" style="display:none"></label>
<div id="dvbar" style="display:none;height:10px;background:#1e242b;border-radius:6px;overflow:hidden;margin:10px 0"><i style="display:block;height:100%;width:0;background:#60C9E7"></i></div><p id="dvmsg" class="muted" style="font-size:14px;margin:6px 0 0">30 to 60 seconds, under ${MAX_MB} MB. Record it on the phone.</p></form>
<script>(function(){var f=document.getElementById('dvup'),inp=f.querySelector('input'),bar=document.getElementById('dvbar'),msg=document.getElementById('dvmsg');
inp.onchange=function(){var x=inp.files[0];if(!x)return;if(x.size>${MAX_MB}*1048576){msg.textContent='Too big: trim it first (under ${MAX_MB} MB).';return}bar.style.display='block';msg.textContent='Uploading…';
var r=new XMLHttpRequest();r.open('PUT','/coach/drills/${d.id}/video');r.setRequestHeader('Content-Type',x.type||'video/quicktime');r.upload.onprogress=function(e){if(e.lengthComputable)bar.firstChild.style.width=(e.loaded/e.total*100)+'%'};
r.onload=function(){var j={};try{j=JSON.parse(r.responseText)}catch(e){}if(r.status==200&&j.ok)location.href='/coach/drills/${d.id}?msg='+encodeURIComponent('Video saved.');else msg.textContent=j.error||'Upload failed. Try again.'};r.onerror=function(){msg.textContent='Upload failed. Check the internet.'};r.send(x)}})();</script>`;
  return `${R_CSS}${sub('Drills')}<div class="rt-two"><div class="card"><h2 style="margin-top:0">Video</h2>${video}</div>
<div class="card"><h2 style="margin-top:0">${id ? esc(d.name) : 'New drill'}</h2><form method="post" action="/coach/drills/save"><input type="hidden" name="id" value="${id || ''}">
${f('name', 'Name', d.name, 'Front toss oppo')}
<label for="d_station">Station</label><select id="d_station" name="station">${[...new Set([...STATIONS, d.station].filter(Boolean))].map((s) => `<option ${s === (d.station || 'Tee') ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
${f('fixes', 'What it fixes', d.fixes, 'Oppo · On time')}
${f('steps', 'How to do it (one step per line)', d.steps, 'Set up a little closer\nLoad early\nLet the ball travel\nHold the finish', true)}
${f('cue', 'Key cue', d.cue, 'Knob to the ball')}${f('mistake', 'Common mistake', d.mistake, 'Hands drop as the ball comes')}
<div class="row" style="gap:12px"><div style="flex:1;min-width:140px">${f('reps', 'Default reps', d.reps, '3 × 10 · rest 30 s')}</div><div style="flex:1;min-width:140px">${f('ages', 'Ages', d.ages, 'All · 12+')}</div></div>
${f('video_url', 'Video link instead of upload (optional)', d.video_url, 'https://')}
<div style="margin-top:14px" class="row"><button class="btn">Save drill</button><a class="btn ghost" href="/coach/drills">Back</a></div></form>
${used.length ? `<p class="muted" style="font-size:14px;margin:14px 0 0">In routines: ${used.map((r) => `<a href="/coach/routines?id=${r.id}">${esc(r.name)}</a>`).join(', ')}</p>` : ''}
${id ? `<form method="post" action="/coach/drills/${id}/archive" style="margin-top:14px" onsubmit="return confirm('Remove this drill from the library? Routines that use it will drop it.')"><button class="btn small ghost">Remove drill</button></form>` : ''}</div></div>`;
}

export async function saveDrill(db, f, by) {
  const id = +f.get('id') || 0;
  const v = { name: clip(f.get('name'), 80), station: clip(f.get('station'), 40) || 'Tee', fixes: clip(f.get('fixes'), 120), steps: clip(f.get('steps'), 1200), cue: clip(f.get('cue'), 120), mistake: clip(f.get('mistake'), 300), reps: clip(f.get('reps'), 60), ages: clip(f.get('ages'), 40), video_url: /^https:\/\//.test(clip(f.get('video_url'))) ? clip(f.get('video_url'), 400) : '' };
  if (!v.name) return redirect('/coach/drills/' + (id || 'new') + '?err=' + encodeURIComponent('Give the drill a name.'));
  if (id) { await run(db, "UPDATE drills SET name=?, station=?, fixes=?, steps=?, cue=?, mistake=?, reps=?, ages=?, video_url=?, updated_at=datetime('now') WHERE id=?", v.name, v.station, v.fixes, v.steps, v.cue, v.mistake, v.reps, v.ages, v.video_url, id); return redirect(`/coach/drills/${id}?msg=` + encodeURIComponent('Drill saved.')); }
  const r = await run(db, 'INSERT INTO drills (name, station, fixes, steps, cue, mistake, reps, ages, video_url, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)', v.name, v.station, v.fixes, v.steps, v.cue, v.mistake, v.reps, v.ages, v.video_url, by);
  return redirect(`/coach/drills/${r.meta.last_row_id}?msg=` + encodeURIComponent('Drill saved. Now add its video.'));
}

// One-time start: the drill names JC already uses in plans (Daily Plan lists), without videos
export async function importDrillNames(db, lists) {
  const have = new Set((await all(db, 'SELECT lower(name) n FROM drills')).map((r) => r.n));
  const map = { 'Short Tee': 'Short Tee', 'Soft Toss': 'Soft Toss', 'Front Toss': 'Front Toss', Tee: 'Tee' };
  let n = 0;
  for (const [st, names] of Object.entries(lists || {})) for (const name of names || []) {
    const nm = clip(name, 80); if (!nm || have.has(nm.toLowerCase())) continue;
    have.add(nm.toLowerCase());
    await run(db, 'INSERT INTO drills (name, station, created_by) VALUES (?, ?, ?)', nm, map[st] || (/machine/i.test(st) ? 'Machine' : /live/i.test(st) ? 'Live' : 'Other'), 'import'); n++;
  }
  return redirect('/coach/drills?msg=' + encodeURIComponent(`${n} drill${n === 1 ? '' : 's'} added. Open each one to add its video and steps.`));
}

export async function uploadDrillVideo(env, db, request, id) {
  if (!env.VIDEOS) return json({ error: 'Video storage is not turned on yet.' }, 503);
  const d = await one(db, 'SELECT id, video_key FROM drills WHERE id = ?', id);
  if (!d) return json({ error: 'Drill not found.' }, 404);
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const size = +request.headers.get('Content-Length') || 0;
  if (!TYPES.test(type)) return json({ error: 'That file is not a video.' }, 400);
  if (!size || size > MAX_MB * 1048576) return json({ error: `Videos must be under ${MAX_MB} MB.` }, 400);
  const key = `drills/${id}/${Date.now()}.${type.includes('quicktime') ? 'mov' : type.split('/')[1].replace('x-m4v', 'm4v')}`;
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: type } });
  if (d.video_key) await env.VIDEOS.delete(d.video_key);
  await run(db, "UPDATE drills SET video_key = ?, video_type = ?, updated_at = datetime('now') WHERE id = ?", key, type, id);
  return json({ ok: true });
}
// Drill videos are teaching clips (no kids' personal data): any logged-in family or coach can watch
export async function streamDrillVideo(env, db, request, id) {
  const d = await one(db, 'SELECT video_key, video_type FROM drills WHERE id = ?', id);
  if (!d || !d.video_key || !env.VIDEOS) return new Response('Not found', { status: 404 });
  const range = request.headers.get('Range');
  const obj = await env.VIDEOS.get(d.video_key, range ? { range: request.headers } : {});
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers({ 'Content-Type': d.video_type || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  if (range && obj.range) { const s = obj.range.offset ?? 0, len = obj.range.length ?? (obj.size - s); h.set('Content-Range', `bytes ${s}-${s + len - 1}/${obj.size}`); h.set('Content-Length', String(len)); return new Response(obj.body, { status: 206, headers: h }); }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

// ---------------- Routines

export async function routinesPage(db, q) {
  const [routines, drills] = await Promise.all([listRoutines(db), listDrills(db)]);
  const id = q.get('id') === 'new' ? 0 : +q.get('id') || (routines[0] ? routines[0].id : 0);
  const r = id ? routines.find((x) => x.id === id) || await getRoutine(db, id) : null;
  const items = r ? await routineItems(db, r.id) : [];
  const dopts = (sel) => `<option value="">Pick a drill</option>${drills.map((d) => `<option value="${d.id}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)} · ${esc(d.station)}</option>`).join('')}`;
  const bopts = (sel) => BLOCKS.map((b) => `<option ${b === sel ? 'selected' : ''}>${b}</option>`).join('');
  const row = (it = {}) => `<div class="rt-row"><select name="block" aria-label="Block">${bopts(it.block || 'Tee work')}</select><select name="drill" class="dr" aria-label="Drill">${dopts(it.id)}</select><input name="reps" value="${esc(it.item_reps || '')}" placeholder="${esc(it.reps || 'Reps')}" aria-label="Reps"><span class="ctl"><button type="button" data-up aria-label="Move up">↑</button><button type="button" data-del aria-label="Remove">✕</button></span></div>`;
  const list = `<div class="card rt-list"><h2 style="margin-top:0">Routines</h2>${routines.map((x) => `<a href="/coach/routines?id=${x.id}" class="${r && x.id === r.id ? 'on' : ''}"><b>${esc(x.name)}</b><small>${esc(x.fixes || '')}${x.fixes ? ' · ' : ''}${x.n} drill${x.n === 1 ? '' : 's'} · ${x.players} player${x.players === 1 ? '' : 's'} this month</small></a>`).join('') || '<p class="muted">No routines yet.</p>'}<a class="btn" href="/coach/routines?id=new" style="margin-top:10px;text-align:center">+ New routine</a></div>`;
  const editor = !drills.length ? `<div class="card"><p style="margin:0">Add drills to the <a href="/coach/drills">library</a> first. Routines are built from them.</p></div>` : `<div class="card"><h2 style="margin-top:0">${r ? esc(r.name) : 'New routine'}</h2>
<form method="post" action="/coach/routines/save" id="rtf"><input type="hidden" name="id" value="${r ? r.id : ''}">
<label for="r_name">Name</label><input id="r_name" name="name" value="${esc(r?.name || '')}" placeholder="Attack oppo aggressive · A" required>
<div class="row" style="gap:12px"><div style="flex:2;min-width:180px"><label for="r_fixes">What it fixes</label><input id="r_fixes" name="fixes" value="${esc(r?.fixes || '')}" placeholder="Hands dropping, pulling off"></div><div style="flex:1;min-width:100px"><label for="r_ages">Ages</label><input id="r_ages" name="ages" value="${esc(r?.ages || '')}" placeholder="12+"></div><div style="flex:1;min-width:100px"><label for="r_min">Minutes</label><input id="r_min" name="minutes" inputmode="numeric" value="${r?.minutes || ''}" placeholder="50"></div></div>
<label style="margin-top:12px">Drills, in order</label><div id="rtrows">${(items.length ? items : [{}, {}, {}]).map(row).join('')}</div>
<button type="button" class="btn small ghost" id="rtadd" style="margin-top:4px">+ Drill</button>
<label for="r_notes" style="margin-top:12px">Notes for coaches (optional)</label><textarea id="r_notes" name="notes" rows="2">${esc(r?.notes || '')}</textarea>
<div class="row" style="margin-top:14px;gap:8px"><button class="btn">Save routine</button>${r ? `<button class="btn ghost" formaction="/coach/routines/${r.id}/duplicate">Duplicate</button>` : ''}</div></form>
${r ? `<p class="muted" style="font-size:14px;margin:12px 0 0">${r.players || 0} player${r.players === 1 ? '' : 's'} on it this month · <a href="/coach/assign">Assign it</a></p><form method="post" action="/coach/routines/${r.id}/archive" style="margin-top:10px" onsubmit="return confirm('Remove this routine? Players on it go back to no routine.')"><button class="btn small ghost">Remove routine</button></form>` : ''}
<template id="rtrow">${row({})}</template>
<script>(function(){var box=document.getElementById('rtrows');document.getElementById('rtadd').onclick=function(){box.insertAdjacentHTML('beforeend',document.getElementById('rtrow').innerHTML)};
box.addEventListener('click',function(e){var r=e.target.closest('.rt-row');if(!r)return;if(e.target.hasAttribute('data-del'))r.remove();if(e.target.hasAttribute('data-up')&&r.previousElementSibling)box.insertBefore(r,r.previousElementSibling)})})();</script></div>`;
  return `${R_CSS}<div class="card"><h2 style="margin:0">Routines</h2><p class="muted" style="margin:4px 0 0">Ready-made workouts. Build once, give to any player, any session.</p></div>${sub('Routines')}<div class="rt-two">${list}${editor}</div>`;
}

export async function saveRoutine(db, f, by, duplicate = 0) {
  const id = duplicate ? 0 : +f.get('id') || 0;
  let name = clip(f.get('name'), 80);
  if (!name) return redirect('/coach/routines?id=' + (id || 'new') + '&err=' + encodeURIComponent('Give the routine a name.'));
  if (duplicate) name = `${name} (copy)`;
  const blocks = f.getAll('block'), drills = f.getAll('drill'), reps = f.getAll('reps');
  const items = drills.map((d, i) => ({ d: +d, b: clip(blocks[i], 30), r: clip(reps[i], 60) })).filter((x) => x.d);
  const vals = [clip(f.get('fixes'), 120), clip(f.get('ages'), 40), Math.min(240, +f.get('minutes') || 0) || null, clip(f.get('notes'), 600)];
  let rid = id;
  if (id) await run(db, "UPDATE routines SET name=?, fixes=?, ages=?, minutes=?, notes=?, updated_at=datetime('now') WHERE id=?", name, ...vals, id);
  else rid = (await run(db, "INSERT INTO routines (name, fixes, ages, minutes, notes, created_by, updated_at) VALUES (?,?,?,?,?,?,datetime('now'))", name, ...vals, by)).meta.last_row_id;
  const stmts = [db.prepare('DELETE FROM routine_items WHERE routine_id = ?').bind(rid), ...items.map((x, i) => db.prepare('INSERT INTO routine_items (routine_id, pos, block, drill_id, reps) VALUES (?,?,?,?,?)').bind(rid, i + 1, x.b, x.d, x.r))];
  await db.batch(stmts);
  return redirect(`/coach/routines?id=${rid}&msg=` + encodeURIComponent(duplicate ? 'Copy made. Rename it and change what you need.' : 'Routine saved.'));
}

// ---------------- Assign: every session of a day, with its routine

export async function assignPage(db, q) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') || '') ? q.get('d') : nowLocal().date;
  const [rows, routines] = await Promise.all([
    all(db, "SELECT b.id, b.hour, b.routine_id, b.coach, a.id AS aid, a.name, a.age FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended') ORDER BY b.hour, a.name", date),
    listRoutines(db),
  ]);
  const coaches = await coachNames(db);
  const copts = (sel) => `<option value="">To be set</option>${[...new Set([...coaches, sel].filter(Boolean))].map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('')}`;
  const mm = await monthRoutineIds(db, rows.map((r) => r.aid), date);
  const month = rows.map((r) => mm[r.aid] || null);
  const rname = (id) => (routines.find((x) => x.id === id) || {}).name;
  const opts = (sel, m) => `<option value="">${m ? `Month routine · ${esc(rname(m) || '?')}` : 'No routine'}</option>${routines.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  const empty = rows.filter((r, i) => !r.routine_id && !month[i]).length;
  const prev = addDays(date, -1), next = addDays(date, 1);
  const tr = rows.map((r, i) => `<tr><td>${formatHour(r.hour)}</td><td><a href="/coach/athletes/${r.aid}#plan">${esc(r.name)}</a>${r.age ? ` <span class="muted">(${r.age})</span>` : ''}</td><td><select name="c_${r.id}" aria-label="Coach for ${esc(r.name)}" style="min-width:120px">${copts(r.coach)}</select></td><td><select name="r_${r.id}" aria-label="Routine for ${esc(r.name)}">${opts(r.routine_id, month[i])}</select></td><td>${!r.routine_id && !month[i] ? '<span style="color:#f2c14e;font-size:13px">Needs a routine</span>' : r.routine_id ? '<span class="muted" style="font-size:13px">This session only</span>' : '<span class="muted" style="font-size:13px">From the month</span>'}</td></tr>`).join('');
  return `${R_CSS}<div class="card"><h2 style="margin:0">Assign routines</h2><p class="muted" style="margin:4px 0 0">By player, by session and by coach. Leave "Month routine" to use the player's main routine.</p></div>${sub('Assign')}
<div class="card"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}</h2><span class="row" style="gap:6px"><a class="btn small ghost" href="/coach/assign?d=${prev}">‹</a>${date !== nowLocal().date ? '<a class="btn small ghost" href="/coach/assign">Today</a>' : ''}<a class="btn small ghost" href="/coach/assign?d=${next}">›</a></span></div>
${rows.length ? `<p class="muted" style="font-size:14px">${rows.length} session${rows.length === 1 ? '' : 's'}${empty ? ` · <span style="color:#f2c14e">${empty} without a routine</span>` : ' · all have a routine'}</p>
<form method="post" action="/coach/assign/save"><input type="hidden" name="d" value="${date}"><div class="scroll"><table class="rt-t"><thead><tr><th>Hour</th><th>Player</th><th>Coach</th><th>Routine</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>
<div style="margin-top:14px"><button class="btn">Save</button></div></form>` : '<p class="muted" style="margin:12px 0 0">No sessions this day.</p>'}
<p class="muted" style="font-size:13px;margin:12px 0 0">The coach sees it on the Day list and the cage TV. The family sees it in their Plan tab as today's workout.</p></div>`;
}

export async function saveAssign(db, f) {
  const d = String(f.get('d') || '');
  const stmts = [];
  for (const [k, v] of f.entries()) { const m = k.match(/^r_(\d+)$/), c = k.match(/^c_(\d+)$/); if (m) stmts.push(db.prepare('UPDATE bookings SET routine_id = ? WHERE id = ?').bind(+v || null, +m[1])); if (c) stmts.push(db.prepare('UPDATE bookings SET coach = ? WHERE id = ?').bind(String(v).slice(0, 60) || null, +c[1])); }
  if (stmts.length) await db.batch(stmts);
  return redirect(`/coach/assign?d=${encodeURIComponent(d)}&msg=` + encodeURIComponent('Routines saved.'));
}

// ---------------- Player profile (company side): routine of the month + routine per session

export async function playerRoutineCard(db, a) {
  const today = nowLocal().date, per = currentPeriod();
  const [routines, monthId, sessions] = await Promise.all([
    listRoutines(db), monthRoutineId(db, a.id, today),
    all(db, "SELECT id, date, hour, status, routine_id FROM bookings WHERE athlete_id = ? AND period = ? AND status IN ('booked','attended','no_show') ORDER BY date, hour", a.id, per),
  ]);
  const name = (id) => (routines.find((x) => x.id === id) || {}).name || '';
  const next = sessions.find((s) => s.date >= today && s.status === 'booked');
  const nr = next ? await sessionRoutine(db, a.id, next.date, next) : monthId ? await sessionRoutine(db, a.id, today) : null;
  const opts = (sel, placeholder) => `<option value="">${placeholder}</option>${routines.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  if (!routines.length) return `${R_CSS}<div class="card" id="routine"><h2 style="margin-top:0">Routine</h2><p class="muted" style="margin:0">No routines yet. <a href="/coach/routines?id=new">Build the first one</a> from the drill library.</p></div>`;
  return `${R_CSS}<div class="card" id="routine"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Routine · ${formatDate(per + '-01', { month: 'long' })}</h2><span class="pill">Shared</span></div>
<form method="post" action="/coach/athletes/${a.id}/month-routine" style="display:flex;gap:8px;margin:12px 0 0;align-items:stretch"><select name="routine_id" style="flex:1;min-width:0;margin:0" aria-label="Main routine this month">${opts(monthId, 'No main routine')}</select><button class="btn" style="margin:0">Save</button></form>
<p class="muted" style="font-size:13px;margin:6px 0 0">Every session this month gets it, unless you change that session below.</p>
${sessions.length ? `<form method="post" action="/coach/athletes/${a.id}/session-routines" style="margin-top:14px"><div class="scroll"><table class="rt-t"><thead><tr><th>Session</th><th>Routine</th></tr></thead><tbody>${sessions.map((s, i) => `<tr><td>S${i + 1} · ${formatDate(s.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(s.hour)}${s.status !== 'booked' ? ` <span class="muted">(${s.status === 'attended' ? 'done' : 'no-show'})</span>` : ''}</td><td><select name="r_${s.id}" aria-label="Routine for session ${i + 1}">${opts(s.routine_id, monthId ? `Month · ${esc(name(monthId))}` : 'No routine')}</select></td></tr>`).join('')}</tbody></table></div><div style="margin-top:10px"><button class="btn small ghost">Save sessions</button></div></form>` : ''}
${nr && nr.items.length ? `<h3 style="margin:16px 0 8px">${next ? `Next session · ${formatDate(next.date, { weekday: 'short', month: 'short', day: 'numeric' })}` : 'The routine'} · ${esc(nr.name)}</h3><div class="rt-strip">${nr.items.map((d, i) => `<div>${thumb(d)}<b>${i + 1}. ${esc(d.name)}</b><span>${esc(d.item_reps || d.reps || '')}</span></div>`).join('')}</div>` : ''}</div>`;
}

export async function saveMonthRoutine(db, a, f, by) {
  const rid = +f.get('routine_id') || null;
  const week = currentPeriod() + '-01';
  const key = String(a.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const cur = await one(db, 'SELECT id FROM week_plans WHERE athlete_id = ? AND week = ?', a.id, week);
  if (cur) await run(db, "UPDATE week_plans SET routine_id = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?", rid, by, cur.id);
  else {
    const last = await one(db, 'SELECT goal, problem, execution, cue, steps, win FROM week_plans WHERE athlete_id = ? ORDER BY week DESC LIMIT 1', a.id) || {};
    await run(db, "INSERT INTO week_plans (athlete_id, athlete_key, week, goal, problem, execution, cue, steps, win, updated_by, updated_at, routine_id) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'),?) ON CONFLICT(athlete_key, week) DO UPDATE SET routine_id = excluded.routine_id, athlete_id = excluded.athlete_id",
      a.id, key, week, last.goal || null, last.problem || null, last.execution || null, last.cue || null, last.steps || '[]', last.win || null, by, rid);
  }
  return redirect(`/coach/athletes/${a.id}?msg=` + encodeURIComponent(rid ? 'Routine set for this month.' : 'Main routine removed.') + '#plan');
}
export async function saveSessionRoutines(db, a, f) {
  const stmts = [];
  for (const [k, v] of f.entries()) { const m = k.match(/^r_(\d+)$/); if (m) stmts.push(db.prepare('UPDATE bookings SET routine_id = ? WHERE id = ? AND athlete_id = ?').bind(+v || null, +m[1], a.id)); }
  if (stmts.length) await db.batch(stmts);
  return redirect(`/coach/athletes/${a.id}?msg=` + encodeURIComponent('Session routines saved.') + '#plan');
}

// ---------------- Family: today's workout (the Plan tab)

export async function parentWorkout(db, a) {
  const today = nowLocal().date;
  const b = await one(db, "SELECT id, date, hour, routine_id FROM bookings WHERE athlete_id = ? AND date >= ? AND status IN ('booked','attended') ORDER BY date, hour LIMIT 1", a.id, today);
  const r = await sessionRoutine(db, a.id, b ? b.date : today, b);
  if (!r || !r.items.length) return '';
  const day = b ? b.date : today;
  const n = b ? (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND status IN ('booked','attended','no_show','late_cancel') AND (date < ? OR (date = ? AND hour <= ?))", a.id, day.slice(0, 7), day, day, b.hour)).n : 0;
  const checked = new Set((await all(db, 'SELECT drill_id FROM drill_checks WHERE athlete_id = ? AND date = ?', a.id, day)).map((x) => x.drill_id));
  const work = r.items.filter((d) => d.block !== 'Homework'), hw = r.items.filter((d) => d.block === 'Homework');
  const done = work.filter((d) => checked.has(d.id)).length;
  const when = b ? (b.date === today ? `Today · ${formatHour(b.hour)}` : `${formatDate(b.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}`) : 'This month';
  // In-person players have a coach in the cage: no videos. Online players train alone, so they see the how-to video.
  const vid = !!a.online;
  const card = (d, i) => {
    const ok = checked.has(d.id);
    const steps = lines(d.steps);
    const th = vid ? thumb(d, 'wk-img') : `<div class="wk-img wk-num">${i + 1}</div>`;
    return `<details class="wk-d${ok ? ' ok' : ''}"><summary><div class="wk-th">${th}</div><div class="wk-tx"><span class="k">${i + 1} · ${esc(d.station)}</span><b>${esc(d.name)}</b><span class="r">${esc(d.item_reps || d.reps || '')}</span>${d.cue ? `<span class="c">${esc(d.cue)}</span>` : ''}</div><span class="wk-ck" aria-label="${ok ? 'Done' : 'Not done'}">${ok ? '✓' : ''}</span></summary>
<div class="wk-body">${!vid ? '' : d.video_key ? `<video controls playsinline preload="none" src="/portal/drills/${d.id}/video#t=0.1"></video>` : d.video_url ? `<a class="btn ghost" href="${esc(d.video_url)}" target="_blank" rel="noopener" style="display:block;text-align:center">Watch the video</a>` : ''}
${steps.length ? `<div class="wk-h">How to do it</div><ol>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}${d.cue ? `<div class="wk-h">Key cue</div><div class="wk-cue">"${esc(d.cue)}"</div>` : ''}${d.mistake ? `<div class="wk-h">Common mistake</div><p>${esc(d.mistake)}</p>` : ''}
<form method="post" action="/portal/athletes/${a.id}/drill"><input type="hidden" name="drill_id" value="${d.id}"><input type="hidden" name="date" value="${day}"><input type="hidden" name="done" value="${ok ? '0' : '1'}"><button class="btn ${ok ? 'ghost' : ''}" style="width:100%;margin:0${ok ? '' : ';background:#4cd28a;border-color:#4cd28a;color:#000'}">${ok ? 'Mark not done' : 'Mark done ✓'}</button></form></div></details>`;
  };
  return `<style>.wk-top{background:#60C9E7;color:#000;border-radius:14px;padding:14px 16px;margin:0 0 12px}.wk-top .k{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}.wk-top .n{font:700 24px/1.15 Oswald,sans-serif;margin:4px 0}.wk-top .s{font-size:14px;font-weight:600}
.wk-bar{display:flex;align-items:center;gap:10px;margin:0 0 12px}.wk-bar div{flex:1;height:8px;border-radius:4px;background:#22313a;overflow:hidden}.wk-bar i{display:block;height:100%;background:#4cd28a}.wk-bar span{font-size:13px;color:#a8b6bd;white-space:nowrap}
.wk-d{background:#0d1417;border:1px solid #22313a;border-radius:14px;margin:0 0 10px}.wk-d.ok{border-color:#1f5a3c}.wk-d summary{display:flex;align-items:center;gap:12px;padding:10px;cursor:pointer;list-style:none}.wk-d summary::-webkit-details-marker{display:none}
.wk-th{width:92px;flex-shrink:0}.wk-num{font:700 30px Oswald,sans-serif;color:#60C9E7}.wk-img{width:100%;aspect-ratio:4/3;border-radius:10px;background:linear-gradient(135deg,#1b2a33,#10202a);display:flex;align-items:center;justify-content:center;color:#a8b6bd;font-size:11px;object-fit:cover;text-align:center}
.wk-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.wk-tx .k{font-size:11px;color:#a8b6bd;font-weight:700;letter-spacing:.05em;text-transform:uppercase}.wk-tx b{font-size:16px}.wk-tx .r{font-size:13px;color:#60C9E7;font-weight:600}.wk-tx .c{font-size:12px;color:#a8b6bd}
.wk-ck{width:28px;height:28px;border-radius:50%;border:2px solid #2a3a44;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:15px}.wk-d.ok .wk-ck{background:#4cd28a;border-color:#4cd28a;color:#000}
.wk-body{padding:0 14px 14px}.wk-body video{width:100%;max-height:480px;background:#000;border-radius:12px;display:block;margin-bottom:10px}.wk-h{font-size:12px;color:#a8b6bd;font-weight:700;letter-spacing:.05em;text-transform:uppercase;margin:12px 0 4px}.wk-body ol{margin:0;padding-left:20px;line-height:1.55}.wk-body p{margin:0}.wk-cue{font:700 22px Oswald,sans-serif;color:#60C9E7}.wk-body form{margin-top:14px}</style>
<div class="card" id="workout"><h2 style="margin-top:0">${b && b.date === today ? 'Today\'s workout' : 'Next workout'}</h2>
<div class="wk-top"><div class="k">${esc(when)}${n ? ` · session ${n} of ${a.sessions_allowed || a.plan || n}` : ''}</div><div class="n">${esc(r.name)}</div><div class="s">${work.length} drill${work.length === 1 ? '' : 's'}${r.minutes ? ` · about ${r.minutes} min` : ''}${r.fixes ? ` · ${esc(r.fixes)}` : ''}</div></div>
<div class="wk-bar"><div><i style="width:${work.length ? Math.round(done / work.length * 100) : 0}%"></i></div><span>${done} of ${work.length} done</span></div>
${work.map(card).join('')}${hw.length ? `<div class="wk-h" style="margin:14px 0 8px">Homework</div>${hw.map((d, i) => card(d, work.length + i)).join('')}` : ''}</div>`;
}

export async function saveDrillCheck(db, a, f) {
  const id = +f.get('drill_id'), date = String(f.get('date') || '');
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return redirect(`/portal/athletes/${a.id}#train`);
  if (f.get('done') === '1') await run(db, 'INSERT OR IGNORE INTO drill_checks (athlete_id, date, drill_id) VALUES (?, ?, ?)', a.id, date, id);
  else await run(db, 'DELETE FROM drill_checks WHERE athlete_id = ? AND date = ? AND drill_id = ?', a.id, date, id);
  return redirect(`/portal/athletes/${a.id}#workout`);
}

// How much of their routines a player finishes (for the company Plan tab and, later, the ranking)
export async function routineDone(db, athleteId, period = currentPeriod()) {
  const r = await one(db, "SELECT COUNT(DISTINCT date || '|' || drill_id) AS n FROM drill_checks WHERE athlete_id = ? AND substr(date,1,7) = ?", athleteId, period);
  return r ? r.n : 0;
}

// Routine names for a list of bookings (Day list)
export async function routineNames(db, rows) {
  const out = {};
  const routines = await all(db, 'SELECT id, name FROM routines WHERE archived = 0');
  const byId = Object.fromEntries(routines.map((r) => [r.id, r.name]));
  const months = await monthRoutineIds(db, rows.filter((b) => !b.routine_id).map((b) => b.athlete_id), (rows[0] && rows[0].date) || nowLocal().date);
  for (const b of rows) { const id = b.routine_id || months[b.athlete_id]; if (id && byId[id]) out[b.id] = byId[id]; }
  return out;
}
