// Booking confirmations: alerts for the owner (in the app + optional phone push) and the parent's confirmation page
import { one, all, getSetting, setSetting } from './db.js';
import { emailOwner, who, dayScheduleHtml } from './mail.js';
import { esc } from './html.js';
import { sendPush, vapidKeys, deviceCount } from './webpush.js';
import { CAPACITY, formatDate, formatHour, TZ, hoursUntil, CANCEL_HOURS, getHours, hoursSummary, loadHours } from './schedule.js';

const ADDRESS = '2469 W 80th Street, Hialeah, FL';
const MAPS = 'https://maps.apple.com/?q=' + encodeURIComponent('JC Hitting Performance, ' + ADDRESS);
const SMS = 'sms:+17865808385';
const shortName = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
const when = (date, hour) => `${formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(hour)}`;

// Notifications on coaches' own devices (web push from jchitting.com, no other app)
export async function pushOwner(db, title, text) {
  try { await sendPush(db, { title, body: text, url: '/coach', tag: 'booking-' + Date.now() }); } catch { /* best effort */ }
}

export const bookedAlert = async (db, a, date, hour) => { emailOwner(`New booking: ${shortName(a.name)} · ${when(date, hour)}`, 'New booking', [['Session', when(date, hour)], ...(await who(db, a.id))], `/coach/schedule?v=day&date=${date}#h${hour}`, 'Open schedule', await daySched(db, date, hour)); return pushOwner(db, 'New booking', `${shortName(a.name)} booked ${when(date, hour)}`); };
const daySched = (db, date, hour, tag) => dayScheduleHtml(db, date, hour, getHours()[new Date(date + 'T12:00:00Z').getUTCDay()] || [], CAPACITY, formatHour, (d) => formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' }), tag);
export const cancelAlert = async (db, name, date, hour, late) => (emailOwner(`${late ? 'Late cancel' : 'Cancelled'}: ${shortName(name)} · ${when(date, hour)}`, late ? 'Late cancel (still counts)' : 'Booking cancelled', [['Athlete', name], ['Session', when(date, hour)], ['Note', late ? 'Less than 12 hours before, so the session still counts' : '']], `/coach/schedule?v=day&date=${date}#h${hour}`, 'Open schedule', await daySched(db, date, hour, 'spot opened')), pushOwner(db, late ? 'Late cancel' : 'Booking cancelled', `${shortName(name)} cancelled ${when(date, hour)}${late ? ' (less than 12 hours, still counts)' : ''}`));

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

export async function seenAt(db, user) {
  return (await getSetting(db, `seen_bookings_${user.id}`)) || '';
}

// ---- Settings: notifications on this device (any coach)
export async function notificationsCard(db, user) {
  const keys = await vapidKeys(db);
  const n = await deviceCount(db, user);
  return `<div class="card" id="alerts"><h2>Booking alerts</h2>
<p class="muted">Get a notification on this phone, iPad or computer the moment a parent books or cancels. It comes from jchitting.com, no other app needed.</p>
<div id="np-status" class="alert" style="display:none"></div>
<div id="np-ios" class="alert" style="display:none"><b>On iPhone or iPad, one step first:</b><ol style="margin:8px 0 0;padding-left:20px"><li>In Safari, tap the <b>Share</b> button, then <b>Add to Home Screen</b>.</li><li>Open <b>JC Coach</b> from your Home Screen and log in.</li><li>Come back to Settings and tap <b>Turn on alerts</b>.</li></ol></div>
<div class="row"><button type="button" class="btn" id="np-on">Turn on alerts on this device</button><button type="button" class="btn small ghost" id="np-test" style="display:none">Send a test</button><button type="button" class="btn small ghost" id="np-off" style="display:none">Turn off on this device</button></div>
<p class="muted" style="font-size:13px;margin:10px 0 0">${n ? `On for ${n} device${n === 1 ? '' : 's'} of yours.` : 'Not on for any of your devices yet.'} Turn it on separately on each device you use.</p></div>
<script>(function(){var KEY='${keys.pub}';var st=document.getElementById('np-status'),on=document.getElementById('np-on'),off=document.getElementById('np-off'),te=document.getElementById('np-test');
function say(t,err){st.style.display='';st.className='alert'+(err?' err':'');st.textContent=t}
function key(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),function(c){return c.charCodeAt(0)})}
function b64(buf){return btoa(String.fromCharCode.apply(null,new Uint8Array(buf))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}
function post(url,data){var f=new FormData();for(var k in data)f.append(k,data[k]);return fetch(url,{method:'POST',body:f,credentials:'same-origin'})}
var ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);var standalone=navigator.standalone||matchMedia('(display-mode: standalone)').matches;
var ok='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
if(!ok){on.style.display='none';if(ios&&!standalone)document.getElementById('np-ios').style.display='';else say('This browser can\\'t show notifications. Try Safari (iPhone/iPad, from the Home Screen) or Chrome.',true);return}
function show(sub){on.style.display=sub?'none':'';off.style.display=sub?'':'none';te.style.display=sub?'':'none';if(sub)say('Alerts are on for this device ✓')}
navigator.serviceWorker.register('/coach/sw.js',{scope:'/coach/'}).then(function(r){return r.pushManager.getSubscription()}).then(show).catch(function(){});
on.onclick=function(){on.disabled=true;Notification.requestPermission().then(function(p){if(p!=='granted')throw new Error('denied');return navigator.serviceWorker.ready}).then(function(r){return r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(KEY)})}).then(function(sub){var j=sub.toJSON();return post('/coach/push/subscribe',{endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth}).then(function(){show(sub);return post('/coach/push/test',{})})}).catch(function(e){say(e.message==='denied'?'Notifications are blocked. Allow them for jchitting.com in your device settings, then try again.':'Could not turn on alerts. Try again.',true)}).then(function(){on.disabled=false})};
te.onclick=function(){post('/coach/push/test',{}).then(function(){say('Test sent. It should show in a few seconds.')})};
off.onclick=function(){navigator.serviceWorker.ready.then(function(r){return r.pushManager.getSubscription()}).then(function(sub){if(!sub)return;return post('/coach/push/unsubscribe',{endpoint:sub.endpoint}).then(function(){return sub.unsubscribe()})}).then(function(){show(null);say('Alerts are off for this device.')})};
})();</script>`;
}

// ---- Settings: weekly hours (owner)
const HOUR_OPTS = [...Array(17)].map((_, i) => i + 6); // 6 AM .. 10 PM
const hlabel = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
export function hoursCard() {
  const H = getHours();
  const days = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']];
  const sel = (name, v, last, day) => `<select name="${name}" aria-label="${day} ${last ? 'closes' : 'opens'}" style="padding:9px 6px;font-size:15px">${HOUR_OPTS.map((h) => `<option value="${last ? h - 1 : h}"${(last ? h - 1 : h) === v ? ' selected' : ''}>${hlabel(h).replace(':00', '')}</option>`).join('')}</select>`;
  return `<style>.hr{display:grid;grid-template-columns:minmax(88px,1.1fr) 1fr 1fr;gap:6px;align-items:center;padding:6px 0;border-top:1px solid #1e242b}.hr label{margin:0;display:flex;gap:8px;align-items:center;font-size:15px}.hr input{width:20px;height:20px;flex:none}.hr.off select{opacity:.35}</style>
<div class="card" id="hours"><h2>Open hours</h2><p class="muted">Sessions are 1 hour. Parents can only book inside these hours. Now: <b style="color:#fff">${hoursSummary()}</b></p>
<form method="post" action="/coach/settings/hours"><div class="hr muted" style="border:0;font-size:13px;padding-bottom:0"><span>Open?</span><span>Opens</span><span>Closes</span></div>${days.map(([d, name]) => { const l = H[d] || []; return `<div class="hr${l.length ? '' : ' off'}"><label><input type="checkbox" name="open${d}" value="1"${l.length ? ' checked' : ''} onchange="this.closest('.hr').classList.toggle('off',!this.checked)"> ${name.slice(0, 3)}</label>${sel('from' + d, l.length ? l[0] : 13, false, name)}${sel('to' + d, l.length ? l[l.length - 1] : 21, true, name)}</div>`; }).join('')}
<button class="btn" style="margin-top:10px">Save hours</button></form>
<p class="muted" style="font-size:13px;margin:10px 0 0">For a one-time change (holiday, camp, tournament), close times on the Schedule page instead. Bookings already made stay as they are.</p></div>`;
}
export async function saveHours(db, f) {
  const out = {};
  for (const d of [0, 1, 2, 3, 4, 5, 6]) {
    const from = +f.get('from' + d), to = +f.get('to' + d);
    out[d] = f.get('open' + d) && from >= 5 && to >= from && to <= 22 ? [...Array(to - from + 1)].map((_, i) => from + i) : [];
  }
  await setSetting(db, 'hours', JSON.stringify(out));
  await loadHours(db, true);
  return out;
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
s.querySelector('.muted').textContent=d.title||'Confirm booking';if(d.btn)s.querySelector('button').textContent=d.btn;if(d.note)s.querySelectorAll('p.muted')[1].textContent=d.note;s.querySelector('h2').textContent=d.name;s.querySelector('.w').textContent=d.when;s.querySelector('.u').textContent=d.uses;
var bs=s.querySelectorAll('button');bs[0].onclick=function(){bs[0].disabled=true;bs[0].textContent='One moment…';f.dataset.ok=1;f.submit()};bs[1].onclick=function(){s.remove()};
s.addEventListener('click',function(ev){if(ev.target===s)s.remove()});document.body.appendChild(s);bs[0].focus()});</script>`;
