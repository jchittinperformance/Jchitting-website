// Swing videos uploaded straight from the iPad, stored in Cloudflare R2 (binding VIDEOS).
// Private: played only through the portal, after login, by that family or a coach.
import { one, all, run } from './db.js';
import { esc } from './html.js';
import { formatDate, nowLocal } from './schedule.js';
import { alertParentOf } from './alerts.js';

export const MAX_MB = 95; // Cloudflare accepts uploads up to 100 MB
const TYPES = /^video\/(mp4|quicktime|webm|x-m4v)$/;

export const videosOn = (env) => !!env.VIDEOS;

// Coach uploads: PUT /coach/athletes/:id/videos?title=…  (body = the video file)
export async function uploadVideo(env, db, request, athleteId, coach) {
  if (!env.VIDEOS) return json({ error: 'Video storage is not turned on yet.' }, 503);
  const a = await one(db, 'SELECT id FROM athletes WHERE id = ?', athleteId);
  if (!a) return json({ error: 'Athlete not found.' }, 404);
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const size = +request.headers.get('Content-Length') || 0;
  if (!TYPES.test(type)) return json({ error: 'That file is not a video.' }, 400);
  if (!size || size > MAX_MB * 1048576) return json({ error: `Videos must be under ${MAX_MB} MB. Trim it or record a shorter clip.` }, 400);
  const u = new URL(request.url);
  const title = String(u.searchParams.get('title') || '').trim().slice(0, 300); // the coach's video note
  const key = `athletes/${athleteId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${type.includes('quicktime') ? 'mov' : type.split('/')[1].replace('x-m4v', 'm4v')}`;
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: type } });
  const r = await run(db, 'INSERT INTO videos (athlete_id, r2_key, title, size, type, coach, date) VALUES (?, ?, ?, ?, ?, ?, ?)', athleteId, key, title, size, type, coach, nowLocal().date);
  await alertParentOf(db, athleteId, { kind: 'video', title: 'New video from your coach', body: title || 'Watch it in the portal.', label: 'Watch it', url: `/portal?a=${athleteId}#notes`, key: `vid-${r.meta?.last_row_id || Date.now()}` });
  if (u.searchParams.get('motm') === '1' && r.meta?.last_row_id) await setMotm(db, athleteId, nowLocal().date.slice(0, 7), r.meta.last_row_id);
  return json({ ok: true, id: r.meta?.last_row_id });
}

export async function deleteVideo(env, db, id) {
  const v = await one(db, 'SELECT * FROM videos WHERE id = ?', id);
  if (!v) return null;
  if (env.VIDEOS) await env.VIDEOS.delete(v.r2_key);
  await run(db, 'DELETE FROM report_videos WHERE video_id = ?', id);
  await run(db, 'DELETE FROM videos WHERE id = ?', id);
  return v;
}

// Play: GET /portal/videos/:id (parents of that athlete, or coaches). Supports Range so it plays on iPhone/iPad.
export async function streamVideo(env, db, request, id, user, isCoach) {
  const v = await one(db, 'SELECT v.*, a.parent_id FROM videos v JOIN athletes a ON a.id = v.athlete_id WHERE v.id = ?', id);
  if (!v || !env.VIDEOS || (!isCoach && v.parent_id !== user.id)) return new Response('Not found', { status: 404 });
  const range = request.headers.get('Range');
  const obj = await env.VIDEOS.get(v.r2_key, range ? { range: request.headers } : {});
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers({ 'Content-Type': v.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  if (range && obj.range) {
    const start = obj.range.offset ?? 0, len = obj.range.length ?? (obj.size - start);
    h.set('Content-Range', `bytes ${start}-${start + len - 1}/${obj.size}`);
    h.set('Content-Length', String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

export const videosFor = (db, athleteId, limit = 30) => all(db, 'SELECT * FROM videos WHERE athlete_id = ? ORDER BY id DESC LIMIT ?', athleteId, limit);

const CSS = `<style>.vv{margin-top:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}.vv figure{margin:0;background:#0b0e12;border:1px solid #1e242b;border-radius:12px;overflow:hidden}
.vv video{width:100%;aspect-ratio:9/16;max-height:420px;background:#000;display:block;object-fit:contain}.vv figcaption{padding:10px 12px;font-size:14px}.vv figcaption b{display:block;font-size:15px}.vv figcaption span{color:#8a96a1;display:block;margin-top:2px}</style>`;

export function videoGrid(list, coach = false) {
  if (!list.length) return '';
  return `${CSS}<div class="vv">${list.map((v) => `<figure><video controls playsinline preload="metadata" src="/portal/videos/${v.id}#t=0.1"></video><figcaption><b>${esc(formatDate(v.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</b>${v.title ? `<span style="color:#dfe8eb">${esc(v.title)}</span>` : ''}${coach ? `<span>${esc(v.coach || '')} · ${(v.size / 1048576).toFixed(0)} MB</span>` : ''}${coach ? `<form method="post" action="/coach/videos/${v.id}/delete" onsubmit="return confirm('Delete this video? The family won\u2019t see it anymore.')" style="margin-top:8px"><button class="btn small ghost">Delete</button></form>` : ''}</figcaption></figure>`).join('')}</div>`;
}

// The "Add video" uploader. uid keeps two on one page apart; back = the tab to land on; motm = also make it this month's report video
function uploader(a, uid, back, motm) {
  const id = (x) => `${x}${uid}`;
  return `<form id="${id('vup')}" data-athlete="${a.id}"><label class="btn" style="display:block;text-align:center;cursor:pointer">Add video<input type="file" name="file" accept="video/*" style="display:none"></label>
<div id="${id('vpick')}" style="display:none;margin-top:10px"><div id="${id('vname')}" class="muted" style="font-size:14px"></div><p class="muted" style="font-size:13px;margin:6px 0 0">Date: today, added automatically</p><label>Video note (optional)</label><textarea name="title" rows="2" placeholder="Front toss: hands inside the ball" maxlength="300"></textarea>
<div id="${id('vbar')}" style="display:none;height:10px;background:#1e242b;border-radius:6px;overflow:hidden;margin:10px 0"><i style="display:block;height:100%;width:0;background:#60C9E7"></i></div><p id="${id('vmsg')}" class="muted" style="font-size:14px;margin:6px 0"></p>
<button class="btn" type="submit">Upload</button></div></form>
<script>(function(){var f=document.getElementById('${id('vup')}'),inp=f.querySelector('input[type=file]'),pick=document.getElementById('${id('vpick')}'),msg=document.getElementById('${id('vmsg')}'),bar=document.getElementById('${id('vbar')}');
inp.onchange=function(){var x=inp.files[0];if(!x)return;pick.style.display='block';document.getElementById('${id('vname')}').textContent=x.name+' · '+(x.size/1048576).toFixed(0)+' MB';msg.textContent=x.size>${MAX_MB}*1048576?'Too big: trim it in Photos first (under ${MAX_MB} MB).':''};
f.onsubmit=function(e){e.preventDefault();var x=inp.files[0];if(!x||x.size>${MAX_MB}*1048576)return;var b=f.querySelector('button');b.disabled=true;bar.style.display='block';msg.textContent='Uploading…';
var r=new XMLHttpRequest();r.open('PUT','/coach/athletes/'+f.dataset.athlete+'/videos?${motm ? 'motm=1&' : ''}title='+encodeURIComponent(f.querySelector('[name=title]').value));r.setRequestHeader('Content-Type',x.type||'video/quicktime');
r.upload.onprogress=function(ev){if(ev.lengthComputable)bar.firstChild.style.width=(ev.loaded/ev.total*100)+'%'};
r.onload=function(){var j={};try{j=JSON.parse(r.responseText)}catch(e){}if(r.status==200&&j.ok){location.href=location.pathname+'?msg='+encodeURIComponent('${motm ? 'Video uploaded and added to the report.' : 'Video uploaded.'}')+'${back}'}else{b.disabled=false;msg.textContent=j.error||'Upload failed. Try again.'}};
r.onerror=function(){b.disabled=false;msg.textContent='Upload failed. Check the internet and try again.'};r.send(x)}})();</script>`;
}

// Coach card on the athlete page (Notes tab): pick or record a clip, add a note, upload with a progress bar
export async function coachVideosCard(env, db, a) {
  const list = await videosFor(db, a.id);
  const off = !videosOn(env);
  const seen = a.status === 'Active Member' || a.online;
  return `<div class="card" id="videos"><h2>Videos</h2>
${off ? '<p class="muted">Video storage is not turned on yet.</p>' : `<p class="muted" style="font-size:14px">Record or pick a clip (under ${MAX_MB} MB, about 1 minute). ${seen ? 'The family sees it in their Videos tab.' : 'Pay-as-you-go families don’t see videos.'}</p>
${uploader(a, '', '#notes', false)}`}
${videoGrid(list, true)}</div>`;
}

// ---- Video of the month: one clip on the monthly report
export const motmFor = (db, athleteId, period) => one(db, 'SELECT v.* FROM report_videos r JOIN videos v ON v.id = r.video_id WHERE r.athlete_id = ? AND r.period = ?', athleteId, period);
export async function setMotm(db, athleteId, period, videoId) {
  if (!videoId) return run(db, 'DELETE FROM report_videos WHERE athlete_id = ? AND period = ?', athleteId, period);
  const v = await one(db, 'SELECT id FROM videos WHERE id = ? AND athlete_id = ?', videoId, athleteId);
  if (v) await run(db, 'INSERT INTO report_videos (athlete_id, period, video_id) VALUES (?, ?, ?) ON CONFLICT(athlete_id, period) DO UPDATE SET video_id = excluded.video_id', athleteId, period, v.id);
}
// Coach card in Goals & grades
export async function reportVideoCard(env, db, a, period, monthLabel) {
  if (!videosOn(env)) return '';
  const [pick, month] = await Promise.all([motmFor(db, a.id, period), all(db, 'SELECT * FROM videos WHERE athlete_id = ? AND substr(date, 1, 7) = ? ORDER BY id DESC LIMIT 12', a.id, period)]);
  const others = month.filter((v) => !pick || v.id !== pick.id);
  const label = (v) => esc(formatDate(v.date, { month: 'short', day: 'numeric' })) + (v.title ? ' · ' + esc(v.title.slice(0, 60)) : '');
  const btn = (v, t) => `<form class="inline" method="post" action="/coach/athletes/${a.id}/motm"><input type="hidden" name="video_id" value="${v ? v.id : 0}"><button class="btn small${v ? '' : ' ghost'}">${t}</button></form>`;
  return `<div class="card" id="motm"><h2>Video of the month · ${esc(monthLabel)}</h2><p class="muted" style="font-size:14px">One clip that shows the month's work. It shows on the family's report, under the coach's evaluation.</p>
${pick ? `${videoGrid([pick])}<div style="margin-top:8px">${btn(null, 'Remove from report')}</div>` : ''}
${others.length ? `<h3 style="margin:14px 0 6px;font-size:15px">${pick ? 'Or pick another' : 'Pick one of this month\'s videos'}</h3>${others.map((v) => `<div class="sumrow" style="align-items:center"><span>${label(v)}</span>${btn(v, 'Use this')}</div>`).join('')}` : ''}
<div style="margin-top:12px">${uploader(a, 'r', '#report', true)}</div></div>`;
}

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
