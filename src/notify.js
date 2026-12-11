// Booking confirmations: alerts for the owner (in the app + optional phone push) and the parent's confirmation page
import { one, all, getSetting, setSetting } from './db.js';
import { esc } from './html.js';
import { randomToken } from './auth.js';
import { formatDate, formatHour, TZ, hoursUntil, CANCEL_HOURS } from './schedule.js';

const ADDRESS = '2469 W 80th Street, Hialeah, FL';
const MAPS = 'https://maps.apple.com/?q=' + encodeURIComponent('JC Hitting Performance, ' + ADDRESS);
const SMS = 'sms:+17865808385';
const shortName = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
const when = (date, hour) => `${formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(hour)}`;

// Phone push through the free ntfy app. Only a first name, last initial and the time are sent.
export async function pushOwner(db, title, text) {
  const topic = await getSetting(db, 'ntfy_topic');
  if (!topic) return;
  try {
    await fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body: text, headers: { Title: title, Tags: 'baseball', Click: 'https://jchitting.com/coach' } });
  } catch { /* alerts are best-effort */ }
}

export const bookedAlert = (db, a, date, hour) => pushOwner(db, 'New booking', `${shortName(a.name)} booked ${when(date, hour)}`);
export const cancelAlert = (db, name, date, hour, late) => pushOwner(db, late ? 'Late cancel' : 'Booking cancelled', `${shortName(name)} cancelled ${when(date, hour)}${late ? ' (less than 12 hours, still counts)' : ''}`);

// ---- Coach "Today" card: bookings and cancellations since you last looked
export async function bookingAlertsCard(db, user) {
  const key = `seen_bookings_${user.id}`;
  let seen = await getSetting(db, key);
  if (!seen) { seen = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 19).replace('T', ' '); await setSetting(db, key, seen); }
  const rows = await all(db, `SELECT b.*, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id
    WHERE b.created_at > ? OR (b.cancelled_at IS NOT NULL AND b.cancelled_at > ?) ORDER BY COALESCE(b.cancelled_at, b.created_at) DESC LIMIT 30`, seen, seen);
  const total = rows.length;
  if (!rows.length) return '';
  const item = (r) => {
    const cancelled = r.cancelled_at && r.cancelled_at > seen;
    const tag = !cancelled ? '<span class="pill active">Booked</span>' : r.status === 'late_cancel' ? '<span class="pill single">Late cancel</span>' : '<span class="pill inactive">Cancelled</span>';
    return `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><span><a href="/coach/athletes/${r.athlete_id}"><b>${esc(r.name)}</b></a><br><span class="muted" style="font-size:14px">${esc(when(r.date, r.hour))}</span></span>${tag}</div>`;
  };
  return `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between"><h2 style="margin:0">New since you last checked · ${rows.length}</h2>
<form class="inline" method="post" action="/coach/bookings-seen"><button class="btn small">Got it</button></form></div>${rows.map(item).join('')}</div>`;
}
export async function markBookingsSeen(db, user) {
  await setSetting(db, `seen_bookings_${user.id}`, new Date().toISOString().slice(0, 19).replace('T', ' '));
}
export async function newBookingCount(db, user) {
  const seen = await getSetting(db, `seen_bookings_${user.id}`);
  if (!seen) return 0;
  return (await one(db, 'SELECT COUNT(*) AS n FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.created_at > ? OR (b.cancelled_at IS NOT NULL AND b.cancelled_at > ?)', seen, seen)).n;
}

// ---- Owner settings: phone alerts
export async function phoneAlertsCard(db) {
  const topic = await getSetting(db, 'ntfy_topic');
  if (!topic) return `<div class="card"><h2>Phone alerts</h2><p class="muted">Get a notification on your phone every time a parent books or cancels. Free, using the ntfy app.</p>
<form method="post" action="/coach/settings/alerts"><input type="hidden" name="do" value="on"><button class="btn">Turn on phone alerts</button></form></div>`;
  return `<div class="card"><h2>Phone alerts · On</h2>
<ol style="padding-left:20px;margin:0 0 12px"><li>Install <b>ntfy</b> from the App Store.</li><li>Open it, tap <b>+</b>, and type this exact name:</li></ol>
<div style="background:#07090b;border:1px solid #2a323b;border-radius:8px;padding:12px;font:600 17px ui-monospace,monospace;word-break:break-all;user-select:all">${esc(topic)}</div>
<ol start="3" style="padding-left:20px;margin:12px 0"><li>Tap <b>Subscribe</b> and allow notifications.</li></ol>
<p class="muted" style="font-size:14px">Keep this name private: anyone with it can see the alerts. Alerts only include the athlete's first name, last initial and the time.</p>
<div class="row"><form class="inline" method="post" action="/coach/settings/alerts"><input type="hidden" name="do" value="test"><button class="btn small">Send a test alert</button></form>
<form class="inline" method="post" action="/coach/settings/alerts"><input type="hidden" name="do" value="off"><button class="btn small ghost">Turn off</button></form></div></div>`;
}
export async function alertsAction(db, f) {
  const d = String(f.get('do') || '');
  if (d === 'on') { await setSetting(db, 'ntfy_topic', 'jch-' + randomToken(12)); return 'Phone alerts are on. Follow the steps to connect your phone.'; }
  if (d === 'off') { await setSetting(db, 'ntfy_topic', ''); return 'Phone alerts are off.'; }
  if (d === 'test') { await pushOwner(db, 'Test alert', 'Phone alerts are working ✓'); return 'Test alert sent. It should show on your phone in a few seconds.'; }
  return null;
}

// ---- Parent: confirmation page and calendar file
export async function bookingForParent(db, user, id) {
  return one(db, 'SELECT b.*, a.name, a.parent_id FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.id = ? AND a.parent_id = ?', id, user.id);
}

export function confirmationBody(b, left) {
  const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
  return `<style>@keyframes pop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}@keyframes draw{from{stroke-dashoffset:40}}</style>
<div class="card" style="text-align:center;padding:28px 20px;background:linear-gradient(135deg,#0d1014,#0b1820)">
<svg width="84" height="84" viewBox="0 0 84 84" style="animation:pop .5s ease-out both"><circle cx="42" cy="42" r="40" fill="#60C9E7"/><path d="M26 43l11 11 21-23" fill="none" stroke="#000" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" style="stroke-dasharray:40;animation:draw .5s .3s ease-out both"/></svg>
<h1 style="margin:16px 0 4px">You're booked!</h1>
<p class="muted" style="margin:0">Confirmation #${b.id}</p>
<div style="background:#07090b;border:1px solid #1e242b;border-radius:12px;padding:16px;margin:20px 0 0;text-align:left">
<div class="muted" style="font-size:13px;text-transform:uppercase;letter-spacing:1px">Athlete</div><div style="font:700 22px Oswald,sans-serif;text-transform:uppercase">${esc(b.name)}</div>
<div class="muted" style="font-size:13px;text-transform:uppercase;letter-spacing:1px;margin-top:12px">When</div><div style="font:700 22px Oswald,sans-serif;color:#60C9E7">${esc(formatDate(b.date, { weekday: 'long', month: 'long', day: 'numeric' }))} · ${esc(formatHour(b.hour))}</div>
<div class="muted" style="font-size:13px;text-transform:uppercase;letter-spacing:1px;margin-top:12px">Where</div><div><a href="${MAPS}" target="_blank" rel="noopener">${ADDRESS}</a></div></div>
<div class="row" style="justify-content:center;margin-top:18px"><a class="btn" href="/portal/bookings/${b.id}.ics">Add to calendar</a><a class="btn ghost" href="/portal/schedule?a=${b.athlete_id}">${left ? `Book another · ${left} left` : 'See schedule'}</a></div>
<p class="muted" style="font-size:14px;margin:18px 0 0">${late ? 'This session is less than 12 hours away, so it counts even if you cancel.' : `Need to change it? Cancel at least ${CANCEL_HOURS} hours before from your schedule.`} Bring a bat, helmet and water. Questions? <a href="${SMS}">Text us</a>.</p></div>
<p style="text-align:center"><a href="/portal?a=${b.athlete_id}">Back to ${esc(b.name.split(' ')[0])}'s page</a></p>`;
}

export function bookingIcs(b) {
  const pad = (n) => String(n).padStart(2, '0');
  const d = b.date.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JC Hitting Performance//Booking//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:jch-parent-${b.id}@jchitting.com`, `DTSTAMP:${stamp}`, `DTSTART;TZID=${TZ}:${d}T${pad(b.hour)}0000`, `DTEND;TZID=${TZ}:${d}T${pad(b.hour + 1)}0000`,
    `SUMMARY:${String(b.name).replace(/[\\;,]/g, (c) => '\\' + c)} · JC Hitting session`, `LOCATION:JC Hitting Performance\\, ${ADDRESS.replace(/,/g, '\\,')}`,
    'DESCRIPTION:Bring a bat\\, helmet and water. Cancel at least 12 hours before at jchitting.com/portal.',
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Hitting session in 2 hours', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return new Response(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="jc-hitting-${b.date}.ics"`, 'Cache-Control': 'no-store' } });
}

// Tap-to-confirm sheet on the schedule page
export const CONFIRM_SHEET = `<style>.bk{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.75);display:flex;align-items:flex-end;justify-content:center}
.bk>div{background:#0d1014;border:1px solid #1e242b;border-radius:18px 18px 0 0;width:100%;max-width:520px;padding:22px 20px calc(22px + env(safe-area-inset-bottom));animation:up .22s ease-out}
@keyframes up{from{transform:translateY(100%)}}@media (min-width:600px){.bk{align-items:center}.bk>div{border-radius:18px}}</style>
<script>document.addEventListener('submit',function(e){var f=e.target;if(!f.matches('form[data-book]')||f.dataset.ok)return;e.preventDefault();
var d=f.dataset,s=document.createElement('div');s.className='bk';s.innerHTML='<div role="dialog" aria-modal="true"><div class="muted" style="font-size:13px;text-transform:uppercase;letter-spacing:1px">Confirm booking</div><h2 style="margin:6px 0 4px"></h2><div class="w" style="font:700 22px Oswald,sans-serif;color:#60C9E7"></div><p class="muted u" style="margin:12px 0 0"></p><p class="muted" style="font-size:14px">Cancel at least 12 hours before or the session counts.</p><div class="row" style="margin-top:16px"><button class="btn" style="flex:1">Confirm booking</button><button class="btn ghost" type="button">Back</button></div></div>';
s.querySelector('h2').textContent=d.name;s.querySelector('.w').textContent=d.when;s.querySelector('.u').textContent=d.uses;
var bs=s.querySelectorAll('button');bs[0].onclick=function(){bs[0].disabled=true;bs[0].textContent='Booking…';f.dataset.ok=1;f.submit()};bs[1].onclick=function(){s.remove()};
s.addEventListener('click',function(ev){if(ev.target===s)s.remove()});document.body.appendChild(s);bs[0].focus()});</script>`;
