// Forgot password (approved sketch, Jan 2027).
// - A parent asks for a link with their email. The page never says whether the email has an account.
// - Links work once and for 1 hour. Only a hash of the link is stored.
// - Emails to parents need the Cloudflare Workers Paid plan (PARENT_EMAILS = "on"). Until then the request shows on the
//   owner's Today page with "Text the link": JC sends it from his own phone.
import { one, all, run } from './db.js';
import { esc, redirect } from './html.js';
import { randomToken, setPassword, startSession, forgetLogins } from './auth.js';
import { emailOwner, alertHtml } from './mail.js';
import { pushOwner } from './notify.js';

const HOUR = 3600 * 1000;
const enc = new TextEncoder();
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const site = (env) => (env.SITE_URL || 'https://jchitting.com').replace(/\/$/, '');
const emailsOn = (env) => env.PARENT_EMAILS === 'on' && !!env.EMAIL;

const CSS = `<style>.fp{max-width:440px;margin:0 auto}.fp h1{text-align:center;text-transform:uppercase;font-family:Oswald,Inter,sans-serif;letter-spacing:.01em}.fp .sub{text-align:center;color:#dfe8eb;line-height:1.5;margin:0 0 6px}
.fp .note{text-align:center;color:#a8b6bd;font-size:14px;line-height:1.5}.fp .back{display:block;text-align:center;margin-top:18px;font-weight:600}.fp .ico{width:64px;height:64px;border-radius:50%;background:#12242b;color:#60C9E7;display:flex;align-items:center;justify-content:center;font-size:28px;margin:6px auto 14px}
.pwh{display:block;font-size:12px;margin-top:6px;color:#a8b6bd}.pwh.ok{color:#4cd28a}.pwh.bad{color:#ff7a7a}input.ok{border-color:#4cd28a!important}input.bad{border-color:#ff7a7a!important}</style>`;

// Live check under "Re-enter password": red ✕ "Passwords don't match" / green ✓ "Passwords match"
export const matchScript = (form) => `<script>(function(){var f=document.getElementById('${form}');if(!f)return;var a=f.querySelector('[name=password]'),b=f.querySelector('[name=password2]'),h=document.getElementById('${form}-h');
function u(){var m=b.value&&b.value===a.value;b.setCustomValidity(!b.value||m?'':"Passwords don't match");b.classList.toggle('ok',!!m);b.classList.toggle('bad',!!b.value&&!m);if(h){h.textContent=!b.value?'':m?'✓ Passwords match':"✕ Passwords don't match";h.className='pwh'+(!b.value?'':m?' ok':' bad')}}
a.addEventListener('input',u);b.addEventListener('input',u)})()</script>`;

export function forgotPage(page, error) {
  return page({ title: 'Forgot password', error, body: `${CSS}<div class="fp"><h1>Forgot password?</h1>
<p class="sub">Type the email you signed up with. We'll send you a link to set a new password.</p>
<form class="card" method="post" action="/portal/forgot"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>
<div style="margin-top:18px"><button class="btn" style="width:100%">Send me the link</button></div></form>
<a class="back" href="/portal">‹ Back to log in</a></div>` });
}

function sentPage(page, env, email) {
  const txt = emailsOn(env)
    ? `If ${esc(email)} has an account, a link is on its way. It works for 1 hour.`
    : `If ${esc(email)} has an account, JC will text a link to the phone on that account. It works for 1 hour.`;
  return page({ title: 'Check your email', body: `${CSS}<div class="fp"><h1>${emailsOn(env) ? 'Check your email' : 'Link on its way'}</h1><div class="ico">✉</div>
<p class="sub">${txt}</p><p class="note">${emailsOn(env) ? 'No email? Check spam, or text' : 'Need it sooner? Text'} us at <a href="sms:+17865808385">(786) 580-8385</a> and JC sends you the link.</p>
<a class="back" href="/portal">‹ Back to log in</a></div>` });
}

async function newLink(db, userId, env) {
  const token = randomToken(24);
  await run(db, 'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)', userId, await sha(token), Date.now() + HOUR);
  return `${site(env)}/portal/reset?t=${token}`;
}

export async function forgotSubmit(db, env, page, f) {
  const email = String(f.get('email') || '').trim().toLowerCase().slice(0, 200);
  if (!email.includes('@')) return forgotPage(page, 'Please type a valid email.');
  const u = await one(db, 'SELECT id, name, email, phone, is_coach FROM users WHERE email = ?', email);
  if (u && !u.is_coach) {
    const recent = (await one(db, 'SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND requested_at > ?', u.id, Date.now() - HOUR)).n;
    if (recent < 3) {
      if (emailsOn(env)) {
        const link = await newLink(db, u.id, env);
        await run(db, 'UPDATE password_resets SET requested_at = ?, handled_at = ? WHERE token_hash = ?', Date.now(), Date.now(), await sha(link.split('t=')[1]));
        const p = env.EMAIL.send({ to: u.email, from: { email: env.ALERT_FROM || 'alerts@jchitting.com', name: 'JC Hitting Performance' }, subject: 'Set a new password',
          html: alertHtml('Set a new password', [['Account', u.email], ['Link works', 'Once, for 1 hour']], link.replace(site(env), ''), 'Set a new password'),
          text: `Set a new password for ${u.email}:\n${link}\n\nThe link works once, for 1 hour. If you didn't ask for this, ignore this email.` }).catch((e) => console.error('reset email failed', e?.message));
        await p;
      } else {
        await run(db, 'INSERT INTO password_resets (user_id, token_hash, expires_at, requested_at) VALUES (?, NULL, 0, ?)', u.id, Date.now());
        emailOwner(`Password request: ${u.name}`, 'A parent asked for a new password', [['Parent', u.name], ['Email', u.email], ['Phone', u.phone]], '/coach', 'Open Today to text the link');
        await pushOwner(db, 'Password request', `${u.name} asked for a new password. Open Today to text the link.`);
      }
    }
  }
  return sentPage(page, env, email);
}

async function findToken(db, token) {
  if (!/^[0-9a-f]{48}$/.test(token || '')) return null;
  const r = await one(db, 'SELECT r.*, u.email FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ?', await sha(token));
  return r && !r.used_at && r.expires_at > Date.now() ? r : null;
}

export async function resetPage(db, page, token, error) {
  const r = await findToken(db, token);
  if (!r) return page({ title: 'Link expired', body: `${CSS}<div class="fp"><h1>Link expired</h1><p class="sub">This link was already used or is more than 1 hour old.</p><a class="btn" style="display:block;text-align:center;margin-top:16px" href="/portal/forgot">Send me a new link</a><a class="back" href="/portal">‹ Back to log in</a></div>` });
  return page({ title: 'New password', error, body: `${CSS}<div class="fp"><h1>New password</h1><p class="sub">For ${esc(r.email)}</p>
<form class="card" id="rp" method="post" action="/portal/reset"><input type="hidden" name="t" value="${esc(token)}">
<label for="password">New password</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required><span class="pwh">At least 8 characters</span>
<label for="password2">Re-enter new password</label><input id="password2" name="password2" type="password" autocomplete="new-password" minlength="8" required><span class="pwh" id="rp-h"></span>
<div style="margin-top:18px"><button class="btn" style="width:100%">Save and log in</button></div></form></div>${matchScript('rp')}` });
}

export async function resetSubmit(db, page, f) {
  const token = String(f.get('t') || ''), pw = String(f.get('password') || ''), pw2 = String(f.get('password2') || '');
  const r = await findToken(db, token);
  if (!r) return resetPage(db, page, token);
  if (pw.length < 8) return resetPage(db, page, token, 'Use at least 8 characters.');
  if (pw !== pw2) return resetPage(db, page, token, "The passwords don't match. Please type them again.");
  await setPassword(db, r.user_id, pw);
  await run(db, 'UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL', Date.now(), r.user_id);
  await run(db, 'DELETE FROM logins WHERE user_id = ?', r.user_id); // log out other devices
  forgetLogins();
  return redirect('/portal?msg=' + encodeURIComponent('Your new password is saved.'), await startSession(db, r.user_id));
}

// ---- Owner: requests waiting on Today (only while emails to parents are off)
export async function resetRequestsCard(db) {
  const rows = await all(db, `SELECT r.id, r.requested_at, u.name, u.phone, (SELECT GROUP_CONCAT(a.name, ', ') FROM athletes a WHERE a.parent_id = u.id) AS kids
    FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash IS NULL AND r.handled_at IS NULL AND r.requested_at > ? ORDER BY r.id DESC LIMIT 10`, Date.now() - 7 * 24 * HOUR);
  if (!rows.length) return '';
  const when = (ms) => new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `<div class="card"><h2>Password requests</h2>${rows.map((r) => `<div class="row" style="justify-content:space-between;align-items:center;border-top:1px solid #1e242b;padding-top:10px;margin-top:10px">
<span><b>${esc(r.name)}</b> asked for a new password<br><span class="muted" style="font-size:14px">${r.kids ? esc(r.kids) + ' · ' : ''}${esc(r.phone || 'no phone')} · ${when(r.requested_at)}</span></span>
<span class="row" style="gap:8px"><form class="inline" method="post" action="/coach/resets/${r.id}/link"><button class="btn small">Text the link</button></form><form class="inline" method="post" action="/coach/resets/${r.id}/dismiss"><button class="btn small ghost">Dismiss</button></form></span></div>`).join('')}
<p class="muted" style="font-size:13px;margin:10px 0 0">"Text the link" opens a message on your phone with the link ready; you press send. Once emails to parents are on, links go out by themselves.</p></div>`;
}

export async function resetOwnerAction(db, env, page, id, action) {
  const r = await one(db, 'SELECT r.*, u.name, u.phone FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.id = ? AND r.token_hash IS NULL', id);
  if (!r) return redirect('/coach');
  await run(db, 'UPDATE password_resets SET handled_at = ? WHERE id = ?', Date.now(), id);
  if (action === 'dismiss') return redirect('/coach');
  const link = await newLink(db, r.user_id, env);
  const first = String(r.name || '').split(' ')[0];
  const body = `Hi ${first}, here's your link to set a new password for the JC Hitting portal (works once, for 1 hour): ${link}`;
  const phone = String(r.phone || '').replace(/\D/g, '');
  const to = phone ? '+' + (phone.length === 10 ? '1' + phone : phone) : '';
  const sms = `sms:${to}?&body=${encodeURIComponent(body)}`;
  return page({ title: 'Text the link', active: '/coach', body: `<div style="max-width:520px;margin:0 auto"><h1>Text the link to ${esc(first)}</h1>
<div class="card"><p class="muted" style="margin-top:0">This link works once, for 1 hour.</p>
<a class="btn" style="display:block;text-align:center" href="${esc(sms)}">Open Messages</a>
<label for="rl" style="margin-top:16px">Or copy it</label><textarea id="rl" rows="3" readonly onclick="this.select()">${esc(body)}</textarea></div>
<a href="/coach">‹ Back to Today</a></div>` });
}
