// Web Push (RFC 8291 + VAPID) with WebCrypto only: booking alerts on coaches' phones, iPads and computers
import { one, all, run, getSetting, setSetting } from './db.js';

const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const concat = (...arrs) => { const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; } return out; };

export async function vapidKeys(db) {
  const saved = await getSetting(db, 'vapid');
  if (saved) return JSON.parse(saved);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = { jwk: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) };
  await setSetting(db, 'vapid', JSON.stringify(v));
  return v;
}

async function vapidAuth(keys, endpoint) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://jchitting.com' })));
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.pub}`;
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

// aes128gcm content encoding (RFC 8188 / 8291)
export async function encryptPayload(sub, payload) {
  const uaPub = unb64u(sub.p256dh), auth = unb64u(sub.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, concat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(payload), new Uint8Array([2]))));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  return concat(header, asPub, ct);
}

async function deliver(db, keys, s, payload) {
  try {
    const r = await fetch(s.endpoint, {
      method: 'POST', body: await encryptPayload(s, payload),
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Authorization: await vapidAuth(keys, s.endpoint) },
    });
    if (r.status === 404 || r.status === 410) await run(db, 'DELETE FROM push_subs WHERE id = ?', s.id);
    return r.ok;
  } catch { return false; }
}

// Send to every coach device that turned notifications on (or one user's devices)
export async function sendPush(db, msg, userId = null) {
  const subs = userId ? await all(db, 'SELECT * FROM push_subs WHERE user_id = ?', userId) : await all(db, 'SELECT * FROM push_subs');
  if (!subs.length) return 0;
  const keys = await vapidKeys(db);
  const payload = JSON.stringify({ title: msg.title || 'JC Hitting', body: msg.body || '', url: msg.url || '/coach', tag: msg.tag || 'jch' });
  const res = await Promise.all(subs.map((s) => deliver(db, keys, s, payload)));
  return res.filter(Boolean).length;
}

export async function saveSubscription(db, user, f) {
  const endpoint = String(f.get('endpoint') || ''), p256dh = String(f.get('p256dh') || ''), auth = String(f.get('auth') || '');
  if (!/^https:\/\//.test(endpoint) || unb64u(p256dh).length !== 65 || unb64u(auth).length < 16) return false;
  await run(db, `INSERT INTO push_subs (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, user.id, endpoint, p256dh, auth);
  return true;
}
export const removeSubscription = (db, user, endpoint) => run(db, 'DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?', String(endpoint || ''), user.id);
export const deviceCount = async (db, user) => (await one(db, 'SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?', user.id)).n;

export const SW_JS = `self.addEventListener('install',function(){self.skipWaiting()});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim())});
self.addEventListener('push',function(e){var d={};try{d=e.data.json()}catch(x){d={title:'JC Hitting',body:e.data?e.data.text():''}}
e.waitUntil(self.registration.showNotification(d.title||'JC Hitting',{body:d.body,icon:'/logo.png',badge:'/logo.png',tag:d.tag,renotify:true,data:{url:d.url||'/coach'}}))});
self.addEventListener('notificationclick',function(e){e.notification.close();var u=(e.notification.data&&e.notification.data.url)||'/coach';
e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(function(cs){for(var i=0;i<cs.length;i++){if('focus' in cs[i]){cs[i].navigate(u);return cs[i].focus()}}return clients.openWindow(u)}))});`;

export const MANIFEST = JSON.stringify({ name: 'JC Hitting · Coach', short_name: 'JC Coach', start_url: '/coach', scope: '/coach/', display: 'standalone', background_color: '#000000', theme_color: '#000000', icons: [{ src: '/img/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/img/app-180.png', sizes: '180x180', type: 'image/png' }] });
