// Swing videos sent from the phone (no links), JC's video replies, and the free swing check on the website.
// Videos are kept private in R2 (binding VIDEOS), same bucket as coach videos and photos.
import { one, all, run } from './db.js';
import { esc, page, redirect } from './html.js';
import { formatDate, nowLocal } from './schedule.js';
import { emailOwner, who, parentAlert } from './mail.js';
import { alertParentOf, coachChangeToday, coachAlert } from './alerts.js';

import { trapFields, looksLikeSpam, phoneOk } from './antispam.js';
import { phoneDigits, phoneShow } from './crm.js';

export const MAX_MB = 95; // Cloudflare accepts uploads up to 100 MB
const TYPES = /^video\/(mp4|quicktime|webm|x-m4v)$/;
const ext = (type) => (type.includes('quicktime') ? 'mov' : type.split('/')[1].replace('x-m4v', 'm4v'));
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const clip = (v, n = 1000) => String(v || '').trim().slice(0, n);
const when = (ts) => formatDate(String(ts).slice(0, 10), { month: 'short', day: 'numeric' });
const para = (t) => esc(t).replace(/\n/g, '<br>');
const token = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Check the upload headers. Returns { type, size } or an error Response.
function checkVideo(env, request) {
  if (!env.VIDEOS) return json({ error: 'Video storage is not turned on yet.' }, 503);
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const size = +request.headers.get('Content-Length') || 0;
  if (!TYPES.test(type)) return json({ error: 'That file is not a video.' }, 400);
  if (!size || size > MAX_MB * 1048576) return json({ error: `Videos must be under ${MAX_MB} MB. Trim it or record a shorter clip (about 1 minute).` }, 400);
  return { type, size };
}

// Play an R2 object, with Range support so it plays on iPhone/iPad
async function stream(env, request, key, type) {
  if (!key || !env.VIDEOS) return new Response('Not found', { status: 404 });
  const range = request.headers.get('Range');
  const obj = await env.VIDEOS.get(key, range ? { range: request.headers } : {});
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers({ 'Content-Type': type || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  if (range && obj.range) {
    const start = obj.range.offset ?? 0, len = obj.range.length ?? (obj.size - start);
    h.set('Content-Range', `bytes ${start}-${start + len - 1}/${obj.size}`);
    h.set('Content-Length', String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

// ---------------- Upload box (used by parents, coaches and the free swing check)
// <form class="vupl" data-url="…" data-done="…">; the note goes in ?note=
export function uploader({ url, done, button = 'Send video', note = '', label = '📹 Record or pick a video', noteLabel = 'Anything we should know? (optional)' }) {
  return `<form class="vupl" data-url="${esc(url)}" data-done="${esc(done)}"><label class="btn ghost vpickbtn">${label}<input type="file" accept="video/*" hidden></label>
<div class="vpicked" hidden><div class="vname muted"></div>${noteLabel ? `<label>${noteLabel}</label><textarea name="note" maxlength="1000" placeholder="${esc(note)}"></textarea>` : ''}
<div class="vbar" hidden><i></i></div><p class="vmsg muted"></p><button class="btn" type="submit">${button}</button></div></form>`;
}
export const UPLOAD_CSS = `<style>.vpickbtn{display:block;text-align:center;cursor:pointer}.vname{font-size:14px;margin:10px 0 0}.vbar{height:10px;background:#1e242b;border-radius:6px;overflow:hidden;margin:12px 0 4px}.vbar i{display:block;height:100%;width:0;background:#60C9E7;transition:width .2s}.vmsg{font-size:14px;margin:6px 0 10px}
.vv2 video{width:100%;max-height:440px;background:#000;border-radius:10px;display:block}.rev{background:#0f2530;border:1px solid #1f4a5c;border-radius:12px;padding:12px;margin-top:10px}.rev .t{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#60C9E7;font-weight:700;margin-bottom:8px}</style>`;
export const UPLOAD_JS = `<script>(function(){if(window.__vupl)return;window.__vupl=1;var MAX=${MAX_MB}*1048576;
function bind(f){if(f.dataset.b)return;f.dataset.b=1;var inp=f.querySelector('input[type=file]'),box=f.querySelector('.vpicked'),msg=f.querySelector('.vmsg'),bar=f.querySelector('.vbar'),btn=f.querySelector('button[type=submit]');
inp.onchange=function(){var x=inp.files[0];if(!x)return;box.hidden=false;f.querySelector('.vname').textContent=x.name+' · '+Math.max(1,Math.round(x.size/1048576))+' MB';msg.textContent=x.size>MAX?'This video is too big. Trim it or record a shorter clip (about 1 minute).':'';btn.disabled=x.size>MAX};
f.onsubmit=function(e){e.preventDefault();var x=inp.files[0];if(!x||x.size>MAX)return;if(f.dataset.before&&window[f.dataset.before]&&!window[f.dataset.before](f))return;
var go=function(url){btn.disabled=true;bar.hidden=false;msg.textContent='Uploading… keep this page open.';var n=f.querySelector('textarea[name=note]');
var r=new XMLHttpRequest();r.open('PUT',url+(url.indexOf('?')<0?'?':'&')+'note='+encodeURIComponent(n?n.value:''));r.setRequestHeader('Content-Type',x.type||'video/quicktime');
r.upload.onprogress=function(ev){if(ev.lengthComputable)bar.firstChild.style.width=(ev.loaded/ev.total*100)+'%'};
r.onload=function(){var j={};try{j=JSON.parse(r.responseText)}catch(e){}if(r.status==200&&j.ok){if(j.html){var t=(f.dataset.replace&&document.getElementById(f.dataset.replace))||f;t.outerHTML=j.html;return}location.href=j.go||f.dataset.done}else{btn.disabled=false;bar.hidden=true;msg.textContent=j.error||'Upload failed. Try again.'}};
r.onerror=function(){btn.disabled=false;bar.hidden=true;msg.textContent='Upload failed. Check the internet and try again.'};r.send(x)};
if(f.dataset.start){window[f.dataset.start](f,go,msg,btn)}else go(f.dataset.url)}}
function all(){document.querySelectorAll('form.vupl').forEach(bind)}all();document.addEventListener('DOMContentLoaded',all)})();</script>`;

// ---------------- Parents: send a swing from the phone

// PUT /portal/athletes/:id/swing?note=   (body = the video)
export async function parentSwingUpload(env, db, request, athleteId, user) {
  const a = await one(db, 'SELECT * FROM athletes WHERE id = ? AND parent_id = ?', athleteId, user.id);
  if (!a) return json({ error: 'Athlete not found.' }, 404);
  if (!a.online) return json({ error: 'Join online training first.' }, 400);
  const monthly = a.online === 'pro' || a.online === 'track';
  const sent = (await one(db, 'SELECT COUNT(*) AS n FROM submissions WHERE athlete_id = ?', a.id)).n;
  if (!monthly && sent >= 2) return json({ error: 'Your Swing Assessment includes 2 videos. Upgrade to Online Pro to keep sending videos.' }, 400);
  const v = checkVideo(env, request);
  if (v instanceof Response) return v;
  const key = `athletes/${a.id}/swings/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext(v.type)}`;
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: v.type } });
  const note = clip(new URL(request.url).searchParams.get('note'));
  await run(db, "INSERT INTO submissions (athlete_id, video_url, note, r2_key, type, size) VALUES (?, '', ?, ?, ?, ?)", a.id, note, key, v.type, v.size);
  await coachAlert(db, null, { kind: 'review', title: 'Swing video to review', body: `${a.online === 'pro' ? 'Online Pro' : a.online === 'track' ? 'College Tracker' : 'Online'} · ${a.name} sent a video.`, label: 'Review', url: `/coach/athletes/${a.id}#online`, key: `sub-${a.id}-${Date.now()}` });
  emailOwner(`New swing video: ${a.name}`, 'New swing video to review', [['Note', note || '—'], ...(await who(db, a.id))], `/coach/athletes/${a.id}#online`, 'Open athlete');
  return json({ ok: true, go: `/portal?a=${a.id}&msg=` + encodeURIComponent('Video sent! Your coach will review it and reply here.') });
}

// GET /portal/swings/:id  (that family or a coach)
export async function streamSwing(env, db, request, id, user) {
  const s = await one(db, 'SELECT s.*, a.parent_id FROM submissions s JOIN athletes a ON a.id = s.athlete_id WHERE s.id = ?', id);
  if (!s || !user || (!user.is_coach && s.parent_id !== user.id)) return new Response('Not found', { status: 404 });
  return stream(env, request, s.r2_key, s.type);
}

// The "Send a swing video" card in the parent's Online tab
export function parentSendCard(a, subs, canSend) {
  const list = subs.map((s) => `<div class="sw" style="border-bottom:1px solid #1e242b;padding:12px 0">
<div class="row" style="justify-content:space-between;gap:10px"><span><b>${when(s.created_at)}</b> <span class="muted">${esc(s.note || '')}</span></span>${s.reply_id || s.reply_note ? '<span class="pill active">Reviewed ✓</span>' : s.reviewed_at ? '<span class="pill active">Reviewed ✓</span>' : '<span class="pill">Waiting for review</span>'}</div>
${s.r2_key ? `<details style="margin-top:8px"><summary class="muted" style="cursor:pointer;font-size:14px">Your swing</summary><div class="vv2" style="margin-top:8px"><video controls playsinline preload="metadata" src="/portal/swings/${s.id}#t=0.1"></video></div></details>` : s.video_url ? `<p style="margin:6px 0 0"><a href="${esc(s.video_url)}" target="_blank" rel="noopener">Your video link</a></p>` : ''}
${s.reply_id || s.reply_note ? `<div class="rev"><div class="t">${esc(s.reply_by || 'Coach')}'s review</div>${s.reply_id ? `<div class="vv2"><video controls playsinline preload="metadata" src="/portal/videos/${s.reply_id}#t=0.1"></video></div>` : ''}${s.reply_note ? `<p style="margin:${s.reply_id ? 10 : 0}px 0 0">${para(s.reply_note)}</p>` : ''}</div>` : ''}</div>`).join('');
  return `<div class="card">${UPLOAD_CSS}<h2>Send a swing video</h2>
${canSend ? `<details${subs.length ? '' : ' open'}><summary style="font-weight:600;cursor:pointer">How to film</summary><ul class="muted" style="padding-left:18px">
<li>Film from the side (open side) and from behind or in front.</li><li>Phone horizontal, whole body in the frame, good light.</li>
<li>3–5 swings per video at game speed, about 1 minute.</li></ul></details>
${uploader({ url: `/portal/athletes/${a.id}/swing`, done: `/portal?a=${a.id}`, note: 'Tee work, front toss, live pitching, a game at-bat…' })}
<details style="margin-top:12px"><summary class="muted" style="cursor:pointer;font-size:14px">Or paste a link (YouTube, Google Drive, iCloud)</summary>
<form method="post" action="/portal/athletes/${a.id}/video" style="margin-top:8px"><input name="video_url" type="url" placeholder="https://" required aria-label="Video link"><input type="hidden" name="note" value=""><div style="margin-top:10px"><button class="btn small ghost">Send link</button></div></form></details>`
    : '<p class="muted">Your Swing Assessment includes 2 videos. Upgrade to Online Pro to send a new video every week.</p>'}
${subs.length ? `<h3 style="margin-top:20px">Your videos</h3>${list}` : ''}</div>${UPLOAD_JS}`;
}

// ---------------- Coaches: reply with a video

// PUT /coach/submissions/:id/reply?note=   (body = the video). Note only: POST with "note".
export async function coachReplyUpload(env, db, request, id, user) {
  const s = await one(db, 'SELECT s.*, a.parent_id, a.name FROM submissions s JOIN athletes a ON a.id = s.athlete_id WHERE s.id = ?', id);
  if (!s) return json({ error: 'Video not found.' }, 404);
  const v = checkVideo(env, request);
  if (v instanceof Response) return v;
  const key = `athletes/${s.athlete_id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext(v.type)}`;
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: v.type } });
  const r = await run(db, 'INSERT INTO videos (athlete_id, r2_key, title, size, type, coach, date) VALUES (?, ?, ?, ?, ?, ?, ?)', s.athlete_id, key, 'Swing review', v.size, v.type, user.name || 'Coach', nowLocal().date);
  const note = clip(new URL(request.url).searchParams.get('note'), 2000);
  await run(db, "UPDATE submissions SET reply_id = ?, reply_note = ?, reply_by = ?, reviewed_at = COALESCE(reviewed_at, datetime('now')) WHERE id = ?", r.meta?.last_row_id, note || null, user.name || 'Coach', s.id);
  await alertParentOf(db, s.athlete_id, { kind: 'video', title: 'Swing review ready', body: `Your coach reviewed ${s.name.split(' ')[0]}'s swing.`, label: 'Watch it', url: `/portal?a=${s.athlete_id}`, key: `rev-${s.id}` });
  if (s.parent_id) await parentAlert(db, s.parent_id, `${s.name.split(' ')[0]}'s swing review is ready`, `Your coach reviewed ${s.name.split(' ')[0]}'s swing. Watch it in the portal: jchitting.com/portal`);
  return json({ ok: true, go: `/coach/athletes/${s.athlete_id}?msg=` + encodeURIComponent('Review sent.') + '#online' });
}

// Rows for "Videos sent" on the coach's athlete page
export function coachSubsHtml(subs) {
  return `${UPLOAD_CSS}${subs.map((s) => `<div style="border-bottom:1px solid #1e242b;padding:12px 0">
<div class="row" style="justify-content:space-between;gap:10px"><span><b>${when(s.created_at)}</b> <span class="muted">${esc(s.note || '')}</span></span>${s.reviewed_at ? '<span class="pill active">Reviewed ✓</span>' : `<form class="inline" method="post" action="/coach/submissions/${s.id}/reviewed"><button class="btn small ghost">Mark reviewed</button></form>`}</div>
${s.r2_key ? `<div class="vv2" style="margin-top:8px"><video controls playsinline preload="metadata" src="/portal/swings/${s.id}#t=0.1"></video></div>` : s.video_url ? `<p style="margin:6px 0 0"><a class="btn small ghost" href="${esc(s.video_url)}" target="_blank" rel="noopener">Watch</a></p>` : ''}
${s.reply_id || s.reply_note ? `<div class="rev"><div class="t">Your review${s.reply_by ? ` · ${esc(s.reply_by)}` : ''}</div>${s.reply_id ? `<div class="vv2"><video controls playsinline preload="metadata" src="/portal/videos/${s.reply_id}#t=0.1"></video></div>` : ''}${s.reply_note ? `<p style="margin:8px 0 0">${para(s.reply_note)}</p>` : ''}</div>`
    : `<details style="margin-top:8px"${s.reviewed_at ? '' : ' open'}><summary style="cursor:pointer;font-weight:600;color:#60C9E7">Reply with a video</summary><p class="muted" style="font-size:14px">Record your breakdown (screen-record CoachNow or V1 while you draw and talk, or just film yourself), then pick it here.</p>
${uploader({ url: `/coach/submissions/${s.id}/reply`, done: '', button: 'Send review', label: '📹 Pick your review video', noteLabel: 'Note for the family (optional)', note: 'Key fix, drill, reps…' })}</details>`}</div>`).join('')}${UPLOAD_JS}`;
}

// ---------------- Free swing check (public)

const LIMIT_PER_HOUR = 3;
// Close enough to train in person (Miami-Dade and Broward). Anything else is the online route.
const LOCAL = /\b(miami|hialeah|doral|kendall|medley|sweetwater|opa[- ]?locka|westchester|coral gables|homestead|florida city|cutler bay|palmetto bay|pinecrest|south miami|key biscayne|aventura|sunny isles|north bay village|bal harbour|surfside|el portal|biscayne park|virginia gardens|fontainebleau|tamiami|westwood lakes|olympia heights|richmond heights|fort lauderdale|ft\.? lauderdale|pembroke pines|miramar|hollywood|hallandale|davie|weston|plantation|sunrise|cooper city|southwest ranches|dania|lauderhill|tamarac|coral springs|margate|coconut creek|parkland|pompano|deerfield|broward|dade)\b/i;
const areaOf = (city) => (LOCAL.test(city) ? 'miami' : 'outside');
const where = (c) => `${c.city || 'Not given'}${c.area === 'miami' ? ' (in person)' : c.area === 'outside' ? ' (online)' : ''}`;
const okName = (s) => s && !looksLikeSpam(s);

export async function handleSwingCheck(request, env, url, user) {
  const db = env.DB, path = url.pathname.replace(/\/+$/, ''), method = request.method;
  if (path === '/portal/swing-check' && method === 'GET') return checkPage(url.searchParams.get('err'));
  if (path === '/portal/swing-check' && method === 'POST') return startCheck(db, request);
  let m = path.match(/^\/portal\/swing-check\/(\d+)\/video$/);
  if (m && method === 'PUT') return checkVideoUpload(env, db, request, +m[1], url.searchParams.get('t'));
  m = path.match(/^\/portal\/swing-check\/r\/([a-f0-9]{36})(\/video)?$/);
  if (m) {
    const c = await one(db, 'SELECT * FROM swing_checks WHERE reply_token = ? AND reply_key IS NOT NULL', m[1]);
    if (!c) return page({ title: 'Swing check', body: '<div class="card"><h2>Link not found</h2><p class="muted">This link is not valid anymore. Text us at <a href="sms:+17865808385">(786) 580-8385</a>.</p></div>' });
    if (m[2]) return stream(env, request, c.reply_key, c.reply_type);
    return replyPage(c, user);
  }
  return redirect('/portal/swing-check');
}

function checkPage(err) {
  return page({ title: 'Free swing check', error: err, body: `${UPLOAD_CSS}<h1>Free swing check</h1>
<p class="muted">Send one swing. JC watches it and sends you back a short video with the first thing he'd fix, free. One per athlete.</p>
<div class="card" id="sccard"><form id="scf" style="position:relative">${trapFields()}
<label for="sc_athlete">Athlete's full name</label><input id="sc_athlete" name="athlete" required maxlength="80" autocomplete="off">
<div class="grid" style="gap:12px"><div><label for="sc_age">Age</label><input id="sc_age" name="age" type="number" min="5" max="40" inputmode="numeric"></div>
<div><label for="sc_level">Level</label><select id="sc_level" name="level"><option>Rec</option><option>Travel</option><option>High school</option><option>College</option><option>Pro</option></select></div></div>
<label for="sc_city">City / State</label><input id="sc_city" name="city" required maxlength="80" placeholder="Hialeah, FL" autocomplete="address-level2">
<label for="sc_name">Parent's name (or yours, if you're 18+)</label><input id="sc_name" name="name" required maxlength="80" autocomplete="name">
<label for="sc_phone">Phone</label><input id="sc_phone" name="phone" type="tel" required autocomplete="tel" placeholder="(305) 555-0142">
<label for="sc_email">Email (optional)</label><input id="sc_email" name="email" type="email" autocomplete="email">
<label style="display:flex;flex-direction:row;gap:10px;align-items:flex-start;margin-top:16px;font-weight:400"><input type="checkbox" name="agree" value="yes" required style="width:20px;height:20px;flex:0 0 20px;margin:2px 0 0"><span>I'm the parent or guardian (or 18+), and JC Hitting Performance may contact me about this swing check. The video stays private.</span></label>
</form>
<h3 style="margin-top:20px">Your swing video</h3><p class="muted" style="font-size:14px">Phone horizontal, from the side, whole body in the frame. 3–5 swings, about 1 minute.</p>
${uploader({ url: '', done: '', button: 'Send my free swing check', noteLabel: 'What should JC look at? (optional)', note: 'He pops up a lot, late on fastballs…' }).replace('class="vupl"', 'class="vupl" data-start="scStart" data-replace="sccard"')}
</div>
<script>window.scStart=function(f,go,msg,btn){var form=document.getElementById('scf');if(!form.reportValidity())return;btn.disabled=true;msg.textContent='Checking…';
fetch('/portal/swing-check',{method:'POST',body:new URLSearchParams(new FormData(form))}).then(function(r){return r.json()}).then(function(j){if(j.ok){go('/portal/swing-check/'+j.id+'/video?t='+j.t)}else{btn.disabled=false;msg.textContent=j.error||'Something went wrong. Please try again.'}}).catch(function(){btn.disabled=false;msg.textContent='Something went wrong. Check the internet and try again.'})};</script>${UPLOAD_JS}` });
}

async function startCheck(db, request) {
  const f = await request.formData();
  const bad = (msg) => json({ error: msg });
  if (String(f.get('website') || '').trim()) return bad('Something went wrong. Please try again.');
  const t = parseInt(String(f.get('t') || ''), 36), age = Date.now() - t;
  if (!t || age < 3000 || age > 6 * 3600 * 1000) return bad('Something went wrong. Please try again.');
  const athlete = clip(f.get('athlete'), 80), name = clip(f.get('name'), 80), phone = clip(f.get('phone'), 30), email = clip(f.get('email'), 120).toLowerCase();
  if (!athlete || !name) return bad("Please fill in the athlete's name and your name.");
  if (!okName(athlete) || !okName(name) || looksLikeSpam(email.split('@')[0])) return bad('Names can only have letters. Please remove any links or web addresses.');
  if (!phoneOk(phone)) return bad('Please enter a real phone number, like (305) 555-0142.');
  if (email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return bad('Please check the email address.');
  if (f.get('agree') !== 'yes') return bad('Please check the box to continue.');
  const city = clip(f.get('city'), 80);
  if (!city) return bad('Please enter your city and state.');
  if (looksLikeSpam(city)) return bad('Please check the city and state.');
  const area = areaOf(city);
  const digits = phoneDigits(phone);
  const prior = await one(db, 'SELECT id FROM swing_checks WHERE phone_digits = ? AND lower(athlete) = lower(?) AND video_key IS NOT NULL', digits, athlete);
  if (prior) return bad('This athlete already has a free swing check. Text us at (786) 580-8385 for the full Swing Assessment.');
  const ip = 'sc:' + (request.headers.get('CF-Connecting-IP') || '');
  if (ip !== 'sc:') {
    const n = (await one(db, "SELECT COUNT(*) AS n FROM signup_ips WHERE ip = ? AND at > datetime('now', '-1 hour')", ip)).n;
    if (n >= LIMIT_PER_HOUR) return bad('Too many swing checks from this connection. Please wait an hour, or text us at (786) 580-8385.');
    await run(db, 'INSERT INTO signup_ips (ip) VALUES (?)', ip);
  }
  const ageN = parseInt(f.get('age'), 10);
  const tok = token();
  const r = await run(db, 'INSERT INTO swing_checks (athlete, age, level, name, phone, phone_digits, email, upload_token, area, city) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    athlete, ageN >= 5 && ageN <= 40 ? ageN : null, clip(f.get('level'), 30), name, phone, digits, email || null, tok, area, city || null);
  return json({ ok: true, id: r.meta?.last_row_id, t: tok });
}

async function checkVideoUpload(env, db, request, id, tok) {
  const c = await one(db, "SELECT * FROM swing_checks WHERE id = ? AND upload_token = ? AND video_key IS NULL AND created_at > datetime('now', '-3 hours')", id, String(tok || ''));
  if (!c) return json({ error: 'This upload link expired. Reload the page and try again.' }, 400);
  const v = checkVideo(env, request);
  if (v instanceof Response) return v;
  const key = `swing-checks/${c.id}-${Date.now()}.${ext(v.type)}`;
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: v.type } });
  const note = clip(new URL(request.url).searchParams.get('note'));
  const athleteId = await linkToCrm(db, c, note);
  await run(db, 'UPDATE swing_checks SET video_key = ?, video_type = ?, note = ?, athlete_id = ?, upload_token = NULL WHERE id = ?', key, v.type, note || null, athleteId, c.id);
  emailOwner(`Free swing check: ${c.athlete}`, 'New free swing check', [['Athlete', `${c.athlete}${c.age ? ` · ${c.age}` : ''}${c.level ? ` · ${c.level}` : ''}`], ['Parent', c.name], ['Phone', phoneShow(c.phone)], ['Email', c.email || '—'], ['Location', where(c)], ['Note', note || '—']], '/coach/swing-checks', 'Watch and reply');
  return json({ ok: true, html: `<div class="card"><div class="alert ok" style="margin:0"><b>Got it!</b> JC will watch ${esc(c.athlete.split(' ')[0])}'s swing and text you a video reply at ${esc(phoneShow(c.phone))}, usually within 2–3 days.</div></div>` });
}

// Put the lead in the CRM (or note it on the contact that already has this phone). No messages are sent.
async function linkToCrm(db, c, note) {
  const stamp = `Free swing check ${formatDate(nowLocal().date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${where(c)}${note ? `: ${note}` : ''}`;
  const existing = await one(db, 'SELECT id, crm_notes FROM athletes WHERE phone_digits = ? AND lower(name) = lower(?)', c.phone_digits, c.athlete)
    || await one(db, "SELECT a.id, a.crm_notes FROM athletes a JOIN users u ON u.id = a.parent_id WHERE lower(a.name) = lower(?) AND replace(replace(replace(replace(replace(u.phone, '(', ''), ')', ''), '-', ''), ' ', ''), '+', '') LIKE ?", c.athlete, '%' + c.phone_digits.slice(-10));
  if (existing) {
    await run(db, 'UPDATE athletes SET crm_notes = ? WHERE id = ?', [existing.crm_notes, stamp].filter(Boolean).join('\n').slice(0, 4000), existing.id);
    return existing.id;
  }
  const r = await run(db, `INSERT INTO athletes (parent_id, name, status, reviewed, phone, phone_digits, facility, membership, crm_notes, source, age, level)
    VALUES (0, ?, 'Inactive', 1, ?, ?, 0, 'Lead / Prospect', ?, 'swing-check', ?, ?)`, c.athlete, c.phone, c.phone_digits, `Parent: ${c.name}${c.email ? ` · ${c.email}` : ''}\n${stamp}`, c.age, c.level || null);
  return r.meta?.last_row_id;
}

function replyPage(c, user) {
  const first = c.athlete.split(' ')[0];
  return page({ title: 'Your swing check', user, body: `${UPLOAD_CSS}<h1>${esc(first)}'s swing check</h1>
<div class="card"><div class="vv2"><video controls playsinline preload="metadata" src="/portal/swing-check/r/${c.reply_token}/video#t=0.1"></video></div>
${c.reply_note ? `<p style="margin-top:12px">${para(c.reply_note)}</p>` : ''}<p class="muted" style="font-size:14px;margin-bottom:0">${esc(c.reply_by || 'JC')} · JC Hitting Performance</p></div>
${c.area === 'miami' ? `<div class="card" style="border-top:4px solid #60C9E7"><h2>Train with JC in person</h2>
<p>You're close by. Come train at our facility in Hialeah (2469 W 80th St): small groups of 2 hitters per cage, a plan built for ${esc(first)}, coach notes after every session, plus monthly report cards and performance data.</p>
<p class="muted" style="font-size:14px">Create an account to see plans and book a session. Questions? Text us.</p>
<div class="row" style="gap:10px;flex-wrap:wrap"><a class="btn" href="/portal/signup">Book a session</a><a class="btn ghost" href="sms:+17865808385">Text us</a></div>
<p class="muted" style="font-size:14px;margin:14px 0 0">Can't come in? The <b>Online Swing Assessment ($99, one time)</b> is in the portal too.</p></div>`
  : `<div class="card" style="border-top:4px solid #60C9E7"><h2>Want the full plan?</h2>
<p>The <b>Online Swing Assessment ($99, one time)</b> includes a full video review of the swing, a custom routine to follow at home, and written follow-up questions. Want weekly coaching? <b>Online Pro</b> is $179/month.</p>
<p class="muted" style="font-size:14px">Create an account, then choose your online plan in the portal.</p>
<div class="row" style="gap:10px;flex-wrap:wrap"><a class="btn" href="/portal/signup">Get the Swing Assessment</a><a class="btn ghost" href="sms:+17865808385">Text us</a></div></div>`}` });
}

// ---------------- Coach: free swing checks list

export async function swingChecksCount(db) {
  return (await one(db, 'SELECT COUNT(*) AS n FROM swing_checks WHERE video_key IS NOT NULL AND reply_key IS NULL')).n;
}

export async function handleCoachChecks(env, db, request, path, P, user, isOwner, origin) {
  const method = request.method;
  let m = path.match(/^\/coach\/swing-checks\/(\d+)\/(video|reply|delete)$/);
  if (m) {
    const c = await one(db, 'SELECT * FROM swing_checks WHERE id = ?', +m[1]);
    if (!c) return method === 'GET' ? new Response('Not found', { status: 404 }) : json({ error: 'Not found.' }, 404);
    if (m[2] === 'video' && method === 'GET') return stream(env, request, c.video_key, c.video_type);
    if (m[2] === 'reply' && method === 'PUT') {
      const v = checkVideo(env, request);
      if (v instanceof Response) return v;
      const key = `swing-checks/${c.id}-reply-${Date.now()}.${ext(v.type)}`;
      if (c.reply_key) await env.VIDEOS.delete(c.reply_key).catch(() => {});
      await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: v.type } });
      await run(db, "UPDATE swing_checks SET reply_key = ?, reply_type = ?, reply_note = ?, reply_by = ?, reply_token = COALESCE(reply_token, ?), replied_at = datetime('now') WHERE id = ?",
        key, v.type, clip(new URL(request.url).searchParams.get('note'), 2000) || null, user.name || 'JC', token(), c.id);
      return json({ ok: true, go: '/coach/swing-checks?msg=' + encodeURIComponent('Reply saved. Now text the link to the family.') + `#c${c.id}` });
    }
    if (m[2] === 'delete' && method === 'POST' && isOwner) {
      for (const k of [c.video_key, c.reply_key]) if (k && env.VIDEOS) await env.VIDEOS.delete(k).catch(() => {});
      await run(db, 'DELETE FROM swing_checks WHERE id = ?', c.id);
      return redirect('/coach/swing-checks?msg=' + encodeURIComponent('Swing check deleted. The CRM contact stays.'));
    }
    return redirect('/coach/swing-checks');
  }
  if (path !== '/coach/swing-checks') return null;
  const list = await all(db, 'SELECT * FROM swing_checks WHERE video_key IS NOT NULL ORDER BY (reply_key IS NOT NULL), id DESC LIMIT 100');
  const open = list.filter((c) => !c.reply_key).length;
  const site = origin || 'https://jchitting.com';
  const card = (c) => {
    const first = c.athlete.split(' ')[0];
    const link = c.reply_token ? `${site}/portal/swing-check/r/${c.reply_token}` : '';
    const sms = link ? `sms:${'+' + (c.phone_digits.length === 10 ? '1' + c.phone_digits : c.phone_digits)}?&body=${encodeURIComponent(`Hi ${c.name.split(' ')[0]}, this is JC from JC Hitting Performance. Here's ${first}'s free swing check: ${link}${c.area === 'miami' ? ' Come see us in Hialeah anytime.' : ''}`)}` : '';
    return `<div class="card" id="c${c.id}" style="border-left:4px solid ${c.reply_key ? '#3fb27f' : '#e0a03a'}">
<div class="row" style="justify-content:space-between;gap:10px"><h2 style="margin:0">${esc(c.athlete)}</h2><span class="pill${c.reply_key ? ' active' : ''}">${c.reply_key ? 'Replied ✓' : 'To reply'}</span></div>
<p style="margin:8px 0 0"><span class="pill${c.area === 'miami' ? ' active' : ''}">${c.area === 'miami' ? '📍 Miami · invite in person' : c.area === 'outside' ? '🌎 Online route' : 'Location not given'}</span>${c.city ? ` <span class="muted">${esc(c.city)}</span>` : ''}</p>
<p class="muted" style="margin:6px 0 10px">${[c.age ? `Age ${c.age}` : '', esc(c.level || ''), when(c.created_at)].filter(Boolean).join(' · ')}<br>${esc(c.name)} · <a href="tel:${esc(c.phone_digits)}">${esc(phoneShow(c.phone))}</a>${c.email ? ` · ${esc(c.email)}` : ''}${c.athlete_id ? ` · <a href="/coach/athletes/${c.athlete_id}">CRM contact</a>` : ''}</p>
${c.note ? `<p><b>They asked:</b> ${esc(c.note)}</p>` : ''}
<div class="vv2"><video controls playsinline preload="metadata" src="/coach/swing-checks/${c.id}/video#t=0.1"></video></div>
${c.reply_key ? `<div class="rev"><div class="t">Your reply</div><div class="vv2"><video controls playsinline preload="metadata" src="/portal/swing-check/r/${c.reply_token}/video#t=0.1"></video></div>${c.reply_note ? `<p style="margin:8px 0 0">${para(c.reply_note)}</p>` : ''}
<p class="muted" style="font-size:13px;word-break:break-all;margin:10px 0">${esc(link)}</p><div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn small" href="${esc(sms)}">Text the link to ${esc(c.name.split(' ')[0])}</a><button type="button" class="btn small ghost" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc(link)}');this.textContent='Copied ✓'">Copy link</button></div>
<details style="margin-top:10px"><summary class="muted" style="cursor:pointer;font-size:14px">Replace the reply video</summary>${uploader({ url: `/coach/swing-checks/${c.id}/reply`, done: '', button: 'Save reply', label: '📹 Pick a new reply video', noteLabel: 'Note (optional)' })}</details></div>`
      : `<h3 style="margin-top:16px">Reply</h3><p class="muted" style="font-size:14px">Record a short breakdown (30–60 sec): one thing they do well, the first fix, one drill. Then you text them the link yourself. Nothing is sent automatically.</p>
${uploader({ url: `/coach/swing-checks/${c.id}/reply`, done: '', button: 'Save reply', label: '📹 Pick your reply video', noteLabel: 'Note for the family (optional)', note: 'First fix and one drill…' })}`}
${isOwner ? `<form method="post" action="/coach/swing-checks/${c.id}/delete" onsubmit="return confirm('Delete this swing check and its videos?')" style="margin-top:12px"><button class="btn small ghost" style="color:#e57373;border-color:#4a1f1f">Delete</button></form>` : ''}</div>`;
  };
  return P({ title: 'Free swing checks', active: '/coach', body: `${UPLOAD_CSS}<p><a href="/coach/online">← Online</a></p><h1>Free swing checks</h1>
<p class="muted">${open ? `${open} waiting for a reply.` : 'All caught up.'} Families send these from <a href="/portal/swing-check" target="_blank">jchitting.com/portal/swing-check</a>. Each one is added to the CRM as a Lead / Prospect.</p>
${list.map(card).join('') || '<div class="card"><p class="muted" style="margin:0">No swing checks yet.</p></div>'}${UPLOAD_JS}` });
}
