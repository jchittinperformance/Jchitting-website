// Owner change log: every change made in the coach area, who did it and when. Only JC can see it; nobody can edit it.
import { one, all, run } from './db.js';
import { esc } from './html.js';


// Not worth logging: device alerts, "seen" markers, the test email
const SKIP = /^\/coach\/(push\/|bookings-seen|settings\/test-email|api\/)/;
const clip = (s, n = 80) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const METHOD = { cash: 'cash', zelle: 'Zelle', other: 'other' };
const ITEM = (k) => ({ single: 'Single session', extra: 'Extra session', blueprint: 'Online Swing Assessment', pro: 'Online Pro (1 month)', report: 'Report card (1 month)', perf: 'Performance data (1 year)', other: 'Other' }[k] || (/^plan(\d+)$/.test(k) ? `${k.slice(4)}-session membership` : k));
const money = (v) => (v ? '$' + String(v).replace(/^\$/, '') : '');

function describe(path, f) {
  const g = (k) => clip(f.get(k));
  let m;
  if (path === '/coach/payments') return [`Recorded ${METHOD[g('method')] || ''} payment ${money(g('amount'))}`.replace(/\s+/g, ' '), g('key') && `For: ${ITEM(g('key'))}`];
  if ((m = path.match(/^\/coach\/requests\/\d+\/(confirm|decline)$/))) return [m[1] === 'confirm' ? 'Confirmed a cash/Zelle payment' : 'Declined a cash/Zelle request'];
  if ((m = path.match(/^\/coach\/athletes\/\d+\/([a-z-]+)$/))) {
    const k = m[1];
    if (k === 'status') return [`Changed status to ${g('status')}`];
    if (k === 'reviewed') return ['Marked new sign-up as reviewed'];
    if (k === 'credit') return ['Added 1 single session (paid in cash)'];
    if (k === 'note') return ['Added a session note', g('worked_on')];
    if (k === 'online') return [`Changed online plan to ${g('online') || 'none'}`];
    if (k === 'routine') return ['Updated training plan'];
    if (k === 'blueprint') return ['Updated swing blueprint'];
    if (k === 'rapsodo') return ['Saved performance numbers'];
    if (k === 'goal' || k === 'grades') return ['Updated goals & grades'];
    if (k === 'flag') return ['Updated flags'];
    if (k === 'reply') return ['Replied to a message', g('body')];
    return [`Changed ${k.replace(/-/g, ' ')}`];
  }
  if ((m = path.match(/^\/coach\/bookings\/\d+\/([a-z_]+)$/))) return [m[1] === 'cancel' ? 'Cancelled a booking' : `Marked booking ${m[1].replace('_', '-')}`];
  if (path === '/coach/closures' && +g('places')) return [`Blocked ${g('places')} place(s) ${g('date')}${g('hour') && g('hour') !== 'all' ? ' at ' + g('hour') + ':00' : ' (every hour)'}`, g('reason')];
  if (path === '/coach/closures') return [`Closed ${g('date')}${g('hour') && g('hour') !== 'all' ? ' at ' + g('hour') + ':00' : ' (all day)'}`, g('reason')];
  if (/^\/coach\/closures\/\d+/.test(path)) return ['Reopened a closed time'];
  if (path === '/coach/settings/coach') return [`Added coach ${g('name')}`, g('email')];
  if (path === '/coach/settings/remove-coach') return ['Removed a coach'];
  if (path === '/coach/settings/reset') return [`Reset password for ${g('email')}`];
  if (path === '/coach/settings/hours') return ['Changed open hours'];
  if (path === '/coach/settings/quick') return ['Changed quick buttons / plan templates'];
  if (path === '/coach/quick') return ['Saved quick session notes'];
  if (path === '/coach/tests') return ['Saved test day numbers'];
  if (path === '/coach/grades') return ['Saved monthly grades'];
  if (/^\/coach\/goals\//.test(path)) return ['Updated a goal'];
  if (/^\/coach\/flags\//.test(path)) return ['Updated a flag'];
  if (/^\/coach\/logs\//.test(path)) return ['Replied to a game log'];
  if (/^\/coach\/submissions\//.test(path)) return ['Reviewed a swing video'];
  return [`Changed ${path.replace('/coach/', '').replace(/\/\d+/g, '').replace(/[/-]/g, ' ')}`];
}

async function athleteFor(db, path, f) {
  let m;
  if ((m = path.match(/^\/coach\/athletes\/(\d+)/))) return +m[1];
  if (f.get('athlete_id')) return +f.get('athlete_id') || null;
  if ((m = path.match(/^\/coach\/bookings\/(\d+)/))) return (await one(db, 'SELECT athlete_id FROM bookings WHERE id = ?', +m[1]))?.athlete_id ?? null;
  if ((m = path.match(/^\/coach\/requests\/(\d+)/))) return (await one(db, 'SELECT athlete_id FROM pay_requests WHERE id = ?', +m[1]))?.athlete_id ?? null;
  return null;
}

// Call before the change runs (request.clone() so the handler can still read the form); logs only if it worked
export async function auditStart(db, request, path, user) {
  if (request.method !== 'POST' || SKIP.test(path) || !user?.is_coach) return null;
  let f;
  try { f = await request.clone().formData(); } catch { return null; }
  const [action, details] = describe(path, f);
  const athleteId = await athleteFor(db, path, f);
  return async (res) => {
    const loc = res?.headers?.get('Location') || '';
    if (!res || res.status >= 400 || /[?&]err=/.test(loc)) return;
    try { await run(db, 'INSERT INTO audit_log (user_id, user_name, action, athlete_id, details) VALUES (?, ?, ?, ?, ?)', user.id, user.name, action, athleteId, details || null); } catch (e) { console.error('audit', e); }
  };
}

// Which tab a log line goes under
const CATS = [['pay', 'Payments'], ['ath', 'Athletes'], ['coach', 'Coaching'], ['sched', 'Schedule'], ['acct', 'Accounts']];
function catOf(a) {
  if (/payment|cash\/zelle|single session/i.test(a)) return 'pay';
  if (/status|online plan|sign-up/i.test(a)) return 'ath';
  if (/booking|closed|reopened|open hours/i.test(a)) return 'sched';
  if (/coach |password|quick buttons/i.test(a)) return 'acct';
  return 'coach';
}

export async function changeLogCard(db) {
  const rows = await all(db, 'SELECT l.*, a.name AS athlete FROM audit_log l LEFT JOIN athletes a ON a.id = l.athlete_id ORDER BY l.id DESC LIMIT 200');
  const tz = { timeZone: 'America/New_York' };
  const d = (t) => new Date(t.replace(' ', 'T') + 'Z');
  const dayKey = (t) => d(t).toLocaleDateString('en-CA', tz);
  const today = new Date().toLocaleDateString('en-CA', tz), yest = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', tz);
  const dayLabel = (k, t) => k === today ? 'Today' : k === yest ? 'Yesterday' : d(t).toLocaleDateString('en-US', { ...tz, weekday: 'long', month: 'short', day: 'numeric' });
  const time = (t) => d(t).toLocaleTimeString('en-US', { ...tz, hour: 'numeric', minute: '2-digit' });
  const count = Object.fromEntries(CATS.map(([k]) => [k, 0]));
  let last = '', html = '';
  for (const r of rows) {
    const c = catOf(r.action); count[c]++;
    const k = dayKey(r.created_at);
    if (k !== last) { html += `<div class="cl-day">${esc(dayLabel(k, r.created_at))}</div>`; last = k; }
    html += `<div class="cl-row" data-c="${c}"><span class="cl-t">${esc(time(r.created_at))}</span><span><b>${esc(r.action)}</b>${r.athlete ? ` · <a href="/coach/athletes/${r.athlete_id}">${esc(r.athlete)}</a>` : ''}${r.details ? `<span class="cl-d">${esc(r.details)}</span>` : ''}<span class="cl-w">by ${esc(r.user_name || 'Coach')}</span></span></div>`;
  }
  return `<div class="card" id="changelog"><h2>Change log</h2><p class="muted" style="font-size:14px;margin-top:-4px">Who changed what, and when. Only you can see this; nobody can edit it.</p>
<style>.cl-tabs{display:flex;gap:6px;overflow-x:auto;margin:6px 0 10px;padding-bottom:2px}.cl-tabs button{flex:none;background:#0b0e12;border:1px solid #1e242b;color:#c9d2da;border-radius:999px;padding:7px 13px;font:600 13.5px inherit;cursor:pointer}.cl-tabs button.on{background:#60C9E7;border-color:#60C9E7;color:#000}.cl-tabs i{font-style:normal;opacity:.65;margin-left:4px}
.cl-list{max-height:440px;overflow:auto}.cl-day{font:700 12px Oswald,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#60C9E7;padding:12px 0 4px}.cl-row{display:grid;grid-template-columns:68px 1fr;gap:10px;padding:8px 0;border-top:1px solid #1e242b;font-size:14.5px}.cl-t{color:#8a96a1;font-size:13px;padding-top:1px}.cl-d,.cl-w{display:block;color:#8a96a1;font-size:12.5px}.cl-hide{display:none}</style>
${rows.length ? `<div class="cl-tabs"><button type="button" class="on" data-f="">All<i>${rows.length}</i></button>${CATS.map(([k, l]) => `<button type="button" data-f="${k}">${l}<i>${count[k]}</i></button>`).join('')}</div><div class="cl-list">${html}</div>
<script>(function(){var c=document.getElementById('changelog');c.querySelectorAll('.cl-tabs button').forEach(function(b){b.onclick=function(){c.querySelectorAll('.cl-tabs button').forEach(function(x){x.classList.toggle('on',x===b)});var f=b.dataset.f;c.querySelectorAll('.cl-row').forEach(function(r){r.classList.toggle('cl-hide',!!f&&r.dataset.c!==f)});c.querySelectorAll('.cl-day').forEach(function(dy){var n=dy.nextElementSibling,any=false;while(n&&!n.classList.contains('cl-day')){if(!n.classList.contains('cl-hide'))any=true;n=n.nextElementSibling}dy.classList.toggle('cl-hide',!any)})}})})();</script>` : '<p class="muted">Nothing yet. Changes will show here as they happen.</p>'}</div>`;
}
