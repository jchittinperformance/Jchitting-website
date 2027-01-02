// Email alerts to the owner (Cloudflare Email Service, send_email binding "EMAIL").
// If the binding isn't set up yet, alerts are skipped quietly — nothing breaks.
import { one, all } from './db.js';

let ENV = null, CTX = null;
export function setMail(env, ctx) { ENV = env; CTX = ctx; }

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ownerEmail = () => ENV?.OWNER_EMAIL || String(ENV?.COACH_EMAILS || '').split(',')[0].trim();
const site = () => (ENV?.SITE_URL || 'https://jchitting.com').replace(/\/$/, '');
export const usd = (cents) => '$' + (Math.round(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0 });

export function alertHtml(title, rows, link, linkText, extra = '') {
  return `<!doctype html><html><body style="margin:0;background:#f2f4f6;font-family:Helvetica,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:24px 14px">
<div style="background:#000;border-radius:14px 14px 0 0;padding:14px 22px"><table style="border-collapse:collapse"><tr><td style="padding:0 12px 0 0;vertical-align:middle"><img src="${site()}/logo.png" alt="JC Hitting Performance" width="54" height="45" style="display:block;border:0;width:54px;height:45px"></td><td style="vertical-align:middle;color:#fff;font-weight:700;letter-spacing:1px;text-transform:uppercase;font-size:15px;line-height:1.15">JC Hitting<br><span style="color:#60C9E7">Performance</span></td></tr></table></div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:22px">
<div style="font-size:22px;font-weight:700;color:#0d1014;margin:0 0 14px">${esc(title)}</div>
<table style="width:100%;border-collapse:collapse;font-size:15px">${rows.filter((r) => r[1] != null && r[1] !== '').map(([k, v]) => `<tr><td style="padding:8px 0;color:#6b7680;border-bottom:1px solid #eef1f3;width:38%;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;color:#0d1014;border-bottom:1px solid #eef1f3;font-weight:600">${esc(v)}</td></tr>`).join('')}</table>
${extra}${link ? `<a href="${esc(site() + link)}" style="display:inline-block;margin-top:18px;background:#60C9E7;color:#000;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px">${esc(linkText || 'Open in owner area')}</a>` : ''}
</div><div style="color:#8a96a1;font-size:12px;text-align:center;padding:12px">Automatic alert from jchitting.com</div></div></body></html>`;
}

// Send an alert. rows = [[label, value], ...]; link = path like /coach/athletes/12
export function emailOwner(subject, title, rows, link, linkText, extra = '') {
  const to = ownerEmail();
  if (!ENV?.EMAIL || !to) return;
  const text = `${title}\n\n${rows.filter((r) => r[1] != null && r[1] !== '').map(([k, v]) => `${k}: ${v}`).join('\n')}${link ? `\n\n${site()}${link}` : ''}`;
  const p = ENV.EMAIL.send({ to, from: { email: ENV.ALERT_FROM || 'alerts@jchitting.com', name: 'JC Hitting Alerts' }, subject, html: alertHtml(title, rows, link, linkText, extra), text })
    .catch((e) => console.error('email alert failed', e?.code, e?.message));
  if (CTX?.waitUntil) CTX.waitUntil(p); else return p;
}

// Athlete + parent details for an alert
export async function who(db, athleteId) {
  const r = await one(db, 'SELECT a.id, a.name, u.name AS parent, u.email, u.phone FROM athletes a LEFT JOIN users u ON u.id = a.parent_id WHERE a.id = ?', athleteId);
  return r ? [['Athlete', r.name], ['Parent', r.parent], ['Email', r.email], ['Phone', r.phone]] : [];
}

const KIND = { plan: 'Monthly membership', extra: 'Extra session', single: 'Single session', report: 'Report card', perf: 'Performance data (1 year)', blueprint: 'Online Swing Assessment', online: 'Online Pro' };
export const kindLabel = (k, plan) => (k === 'plan' && plan ? `${plan}-session membership` : KIND[k] || k);

// The day's schedule for a booking email: every open hour, x/4 and first names, the changed hour highlighted
export async function dayScheduleHtml(db, date, hourHi, hours, capacity, fmtHour, fmtDate, tag = 'new') {
  const rows = await all(db, "SELECT b.hour, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.cancelled_at IS NULL ORDER BY b.created_at", date);
  const short = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
  const list = [...new Set([...hours, ...rows.map((r) => r.hour)])].sort((x, y) => x - y);
  const line = (h) => {
    const names = rows.filter((r) => r.hour === h).map((r) => short(r.name));
    const n = names.length, hi = h === hourHi;
    const col = n >= capacity ? '#c0392b' : n >= capacity - 1 ? '#b7880b' : n ? '#1f8fb0' : '#9aa5ae';
    return `<tr style="${hi ? 'background:#e8f7fc' : ''}"><td style="padding:7px 8px;white-space:nowrap;font-weight:${hi ? 700 : 600};color:#0d1014;border-bottom:1px solid #eef1f3;width:64px">${esc(fmtHour(h))}</td><td style="padding:7px 4px;white-space:nowrap;font-weight:700;color:${col};border-bottom:1px solid #eef1f3;width:34px">${n}/${capacity}</td><td style="padding:7px 8px;color:${n ? '#0d1014' : '#9aa5ae'};border-bottom:1px solid #eef1f3;font-size:14px">${n ? esc(names.join(', ')) : 'Open'}${hi ? ' <span style="color:#1f8fb0;font-weight:700">· ' + esc(tag) + '</span>' : ''}</td></tr>`;
  };
  return `<div style="margin-top:20px;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#6b7680">${esc(fmtDate(date))} schedule</div><table style="width:100%;border-collapse:collapse;font-size:15px;margin-top:6px">${list.map(line).join('')}</table>`;
}

// Owner's "Send test email" button: waits for the result so we can show any error
export async function testEmail() {
  const to = ownerEmail();
  if (!ENV?.EMAIL) return 'Email sending is not connected yet.';
  try {
    await ENV.EMAIL.send({ to, from: { email: ENV.ALERT_FROM || 'alerts@jchitting.com', name: 'JC Hitting Alerts' }, subject: 'Test alert ✓', html: alertHtml('Email alerts are on', [['Sent to', to], ['What you\'ll get', 'New accounts, athletes, payments, cash/Zelle requests, renewals, cancellations and bookings']], '/coach', 'Open owner area'), text: 'Email alerts are on.' });
    return null;
  } catch (e) { return `Couldn't send: ${e?.message || e}`; }
}

// Alert to a parent (waitlist etc.). Email turns on with PARENT_EMAILS = "on" (needs the paid Cloudflare plan);
// text messages turn on when Twilio is set up (TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM). Until then: nothing is sent,
// and the alert shows in the parent's portal instead.
export async function parentAlert(db, parentId, subject, text) {
  const u = await one(db, 'SELECT name, email, phone FROM users WHERE id = ?', parentId);
  if (!u || !ENV) return;
  const jobs = [];
  if (ENV.PARENT_EMAILS === 'on' && ENV.EMAIL && u.email) jobs.push(ENV.EMAIL.send({ to: u.email, from: { email: ENV.ALERT_FROM || 'alerts@jchitting.com', name: 'JC Hitting Performance' }, subject, html: alertHtml(subject, [['', text]], '/portal/schedule', 'Book it'), text }));
  const phone = String(u.phone || '').replace(/\D/g, '');
  if (ENV.TWILIO_SID && ENV.TWILIO_TOKEN && ENV.TWILIO_FROM && phone.length >= 10) {
    const to = '+' + (phone.length === 10 ? '1' + phone : phone);
    jobs.push(fetch(`https://api.twilio.com/2010-04-01/Accounts/${ENV.TWILIO_SID}/Messages.json`, { method: 'POST', headers: { Authorization: 'Basic ' + btoa(`${ENV.TWILIO_SID}:${ENV.TWILIO_TOKEN}`), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ To: to, From: ENV.TWILIO_FROM, Body: `JC Hitting: ${text}` }) }));
  }
  const p = Promise.allSettled(jobs);
  if (CTX?.waitUntil) CTX.waitUntil(p); else await p;
}

// Many parent emails at once (daily 8 AM reminders): one database trip. Only when emails to parents are on.
export async function parentEmails(db, items) {
  if (!items.length || !ENV || ENV.PARENT_EMAILS !== 'on' || !ENV.EMAIL) return 0;
  const ids = [...new Set(items.map((x) => x[0]))];
  const rows = await all(db, `SELECT id, email FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const email = Object.fromEntries(rows.map((r) => [r.id, r.email]));
  const jobs = items.filter(([pid]) => email[pid]).map(([pid, subject, text]) => ENV.EMAIL.send({ to: email[pid], from: { email: ENV.ALERT_FROM || 'alerts@jchitting.com', name: 'JC Hitting Performance' }, subject, html: alertHtml(subject, [['', text]], '/portal', 'See my sessions'), text }));
  const p = Promise.allSettled(jobs);
  if (CTX?.waitUntil) CTX.waitUntil(p); else await p;
  return jobs.length;
}
