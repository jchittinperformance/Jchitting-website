// Athlete profile photos. Parents add them from the portal; coaches can too.
// Kept private in R2 (same bucket as videos): only the athlete's own family and coaches can see them.
import { one, run } from './db.js';

const MAX = 3 * 1048576; // the page shrinks photos to about 600px before sending, so they are usually ~100 KB
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const canSee = (a, user) => !!a && !!user && (user.is_coach || a.parent_id === user.id);

// /portal/athletes/:id/photo  GET = show · PUT = save · POST …/photo/delete = remove
export async function handlePhoto(env, db, request, id, user, del) {
  const a = await one(db, 'SELECT id, parent_id, photo_key FROM athletes WHERE id = ?', id);
  if (!canSee(a, user)) return new Response('Not found', { status: 404 });
  if (request.method === 'GET') {
    if (!a.photo_key || !env.VIDEOS) return new Response('Not found', { status: 404 });
    const obj = await env.VIDEOS.get(a.photo_key);
    if (!obj) return new Response('Not found', { status: 404 });
    return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (!env.VIDEOS) return json({ error: 'Photo storage is not turned on yet.' }, 503);
  if (request.method === 'POST' && del) {
    if (a.photo_key) await env.VIDEOS.delete(a.photo_key);
    await run(db, 'UPDATE athletes SET photo_key = NULL, photo_at = NULL WHERE id = ?', id);
    return new Response(null, { status: 303, headers: { Location: user.is_coach && a.parent_id !== user.id ? `/coach/athletes/${id}` : `/portal?a=${id}` } });
  }
  if (request.method !== 'PUT') return new Response('Method not allowed', { status: 405 });
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const size = +request.headers.get('Content-Length') || 0;
  if (!TYPES[type]) return json({ error: 'That file is not a photo.' }, 400);
  if (!size || size > MAX) return json({ error: 'That photo is too big. Try another one.' }, 400);
  const at = String(Date.now());
  const key = `photos/${id}-${at}.${TYPES[type]}`;
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType: type } });
  if (a.photo_key) await env.VIDEOS.delete(a.photo_key);
  await run(db, 'UPDATE athletes SET photo_key = ?, photo_at = ? WHERE id = ?', key, at, id);
  return json({ ok: true, url: photoUrl({ id, photo_key: key, photo_at: at }) });
}

export const photoUrl = (a) => (a && a.photo_key ? `/portal/athletes/${a.id}/photo?v=${a.photo_at}` : null);

const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// Round photo (or initials). With edit=true it is a button that opens the camera roll.
export function avatar(a, size = 64, edit = false) {
  const url = photoUrl(a);
  const inner = url
    ? `<img src="${url}" alt="" width="${size}" height="${size}" style="width:100%;height:100%;object-fit:cover;display:block">`
    : `<span style="font-family:'Oswald',sans-serif;font-weight:700;font-size:${Math.round(size * 0.36)}px;color:#60C9E7">${initials(a.name)}</span>`;
  const box = `position:relative;flex-shrink:0;width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;background:#101820;border:2px solid ${url ? '#60C9E7' : '#2a323b'};display:flex;align-items:center;justify-content:center`;
  if (!edit) return `<span style="${box}">${inner}</span>`;
  return `<label class="ph-edit" style="${box};cursor:pointer" title="${url ? 'Change photo' : 'Add photo'}" aria-label="${url ? 'Change photo' : 'Add photo'}">${inner}
<span style="position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.62);color:#fff;font-size:11px;font-weight:700;text-align:center;padding:3px 0 4px;letter-spacing:.3px">${url ? 'Change' : '+ Photo'}</span>
<input type="file" accept="image/*" data-photo="${a.id}" style="position:absolute;opacity:0;width:1px;height:1px;pointer-events:none"></label>`;
}

// Shrinks the picked photo to a 600px square (center crop) and sends it. Works with iPhone HEIC photos too: Safari turns them into JPEG.
export const photoRemove = (a) => (a.photo_key ? `<form method="post" action="/portal/athletes/${a.id}/photo/delete" onsubmit="return confirm('Remove this photo?')" style="margin:8px 0 0"><button class="linkbtn" style="background:none;border:0;padding:0;color:#8a96a1;font-size:13px;text-decoration:underline;cursor:pointer">Remove photo</button></form>` : '');
export const photoScript = `<p id="ph-msg" class="muted" style="display:none;margin:8px 0 0;font-size:14px"></p>
<script>(function(){document.querySelectorAll('input[data-photo]').forEach(function(inp){inp.addEventListener('change',function(){var f=inp.files&&inp.files[0];if(!f)return;var msg=document.getElementById('ph-msg');function say(t){msg.style.display='block';msg.textContent=t}say('Uploading photo…');var img=new Image();img.onload=function(){var s=Math.min(img.naturalWidth,img.naturalHeight),c=document.createElement('canvas');c.width=c.height=600;c.getContext('2d').drawImage(img,(img.naturalWidth-s)/2,(img.naturalHeight-s)/2,s,s,0,0,600,600);URL.revokeObjectURL(img.src);c.toBlob(function(b){fetch('/portal/athletes/'+inp.getAttribute('data-photo')+'/photo',{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:b}).then(function(r){return r.json()}).then(function(j){if(j.ok)location.reload();else say(j.error||'Upload failed. Try again.')}).catch(function(){say('Upload failed. Check the internet and try again.')})},'image/jpeg',0.85)};img.onerror=function(){say('We could not open that photo. Try another one.')};img.src=URL.createObjectURL(f)})})})();</script>`;
