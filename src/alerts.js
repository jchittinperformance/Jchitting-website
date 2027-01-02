// Alerts (approved sketch "Alerts: families + coaches", Jan 2 2027).
// Step 1: the bell inside the portal, for families and coaches. Free; nothing leaves the site.
// Email and WhatsApp come later with the paid plans, with the same alerts and JC's approved wording.
import { one, all, many } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, weekday, formatDate, formatHour, currentPeriod, monthEnd, PAY_BY_DAY } from './schedule.js';
import { parentEmails } from './mail.js';

const Y = '#f2c14e', B = '#60C9E7', G = '#4cd28a', R = '#ef7d7d';
const COLOR = { today: G, confirm: Y, tomorrow: Y, rebook: Y, renew: Y, notesmissing: Y, spot: B, notes: B, video: B, changed: B, moved: B, daylist: B, review: B, report: G, paid: G, newkid: G, cancel: R, notpaid: R };
const when = (d, h) => `${formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(h)}`;
const shortName = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };

const INSERT = 'INSERT OR IGNORE INTO alerts (user_id, kind, title, body, label, url, key) VALUES (?, ?, ?, ?, ?, ?, ?)';
const row = (userId, a) => [INSERT, userId, a.kind, a.title, a.body || '', a.label || '', a.url || '', a.key];

export async function addAlert(db, userId, a) {
  if (!userId) return;
  try { await many(db, [row(userId, a)]); } catch { /* never block the action that caused it */ }
}
export async function alertParentOf(db, athleteId, a) {
  const at = await one(db, 'SELECT parent_id FROM athletes WHERE id = ?', athleteId);
  if (at && at.parent_id) await addAlert(db, at.parent_id, a);
}

// The coach of that hour (by name on the booking), or every coach when the booking has none
const coachTargets = (coaches, name) => {
  const n = String(name || '').trim().toLowerCase();
  const hit = n ? coaches.filter((c) => { const cn = String(c.name || '').toLowerCase(); return cn === n || cn.split(/\s+/)[0] === n.split(/\s+/)[0]; }) : [];
  return hit.length ? hit : coaches;
};
const coachList = (db) => all(db, 'SELECT id, name FROM users WHERE is_coach = 1');

// A change to TODAY's cage (cancel, move, new booking): the coach of that hour hears right away
export async function coachChangeToday(db, b, kind, title, body) {
  try {
    const today = nowLocal().date;
    if (b.date !== today && !(kind === 'moved' && b.toDate === today)) return;
    const coaches = await coachList(db);
    const list = coachTargets(coaches, b.coach).map((c) => row(c.id, { kind, title, body, label: 'See today', url: '/coach', key: `${kind}-${b.id}-${b.date}-${b.hour}-${Date.now()}-u${c.id}` }));
    if (list.length) await many(db, list);
  } catch { /* best effort */ }
}
export async function coachAlert(db, coachName, a) {
  try { const list = coachTargets(await coachList(db), coachName).map((c) => row(c.id, { ...a, key: `${a.key}-u${c.id}` })); if (list.length) await many(db, list); } catch { /* best effort */ }
}

// ---------- Time-based alerts (hourly cron; also safe to run any time: each alert has a key and is added once)
export async function runAlerts(db, now = nowLocal()) {
  const today = now.date, tomorrow = addDays(today, 1), dow = weekday(today), per = currentPeriod();
  const dayListHour = dow === 6 ? 8 : 11;
  const [coaches, tdy, renew, todayRows, noNotes] = await many(db, [
    ['SELECT id, name FROM users WHERE is_coach = 1'],
    now.hour >= 8 ? ["SELECT b.id, b.hour, a.id AS aid, a.name, a.parent_id FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status = 'booked' AND b.hour > ?", today, now.hour] : ['SELECT 1 WHERE 0'],
    now.day === 28 || now.day === PAY_BY_DAY - 2 ? ["SELECT id AS aid, name, parent_id, plan, period FROM athletes WHERE status = 'Active Member' AND plan IS NOT NULL AND cancel_at IS NULL AND stripe_subscription_id IS NULL"] : ['SELECT 1 WHERE 0'],
    ["SELECT b.id, b.hour, b.coach, b.source, a.id AS aid, a.name, a.level, a.age, (SELECT COUNT(*) FROM bookings x WHERE x.athlete_id = b.athlete_id AND x.status = 'attended') AS before FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended')", today],
    ["SELECT b.hour, b.coach, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended') AND b.hour <= ? AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.athlete_id = b.athlete_id AND n.date = b.date)", today, now.hour - 1],
  ]);
  const out = [], emails = [];
  // Booked means booked: one reminder per session, 8 AM the day of (approved Jan 2 2027). Emails go out only when
  // emails to parents are on (PARENT_EMAILS), once per session.
  const todayAlerts = tdy.map((b) => ({ b, a: { kind: 'today', title: 'Booked ✓ See you today', body: `${b.name.split(' ')[0]} · ${formatHour(b.hour).replace(':00', '')}. You're booked, no need to confirm. Be here 5 minutes early to warm up.`, key: `tdy-${b.id}-${today}-${b.hour}` } }));
  if (todayAlerts.length) {
    const have = new Set((await all(db, `SELECT key FROM alerts WHERE key IN (${todayAlerts.map(() => '?').join(',')})`, ...todayAlerts.map((x) => x.a.key))).map((r) => r.key));
    for (const x of todayAlerts) {
      if (have.has(x.a.key)) continue;
      out.push(row(x.b.parent_id, x.a));
      emails.push([x.b.parent_id, `See you today at ${formatHour(x.b.hour).replace(':00', '')}`, `${x.b.name.split(' ')[0]} is booked today at ${formatHour(x.b.hour).replace(':00', '')}. No need to confirm. Be here 5 minutes early to warm up. JC Hitting Performance, 2469 W 80th Street, Hialeah.`]);
    }
  }
  const next = addDays(monthEnd(per), 1).slice(0, 7);
  for (const a of renew) {
    if (now.day === 28) out.push(row(a.parent_id, { kind: 'renew', title: `Renew ${formatDate(next + '-01', { month: 'long' })}`, body: `${a.name.split(' ')[0]} · pay between the 1st and the ${PAY_BY_DAY}th to keep your spot.`, label: 'See membership', url: `/portal?a=${a.aid}#pay`, key: `rn1-${next}-${a.aid}` }));
    else if (a.period !== per) out.push(row(a.parent_id, { kind: 'renew', title: `Renew by the ${PAY_BY_DAY}th`, body: `${a.name.split(' ')[0]}'s ${formatDate(per + '-01', { month: 'long' })} isn't renewed yet. Not renewed by the ${PAY_BY_DAY}th, the spot goes back to open.`, label: 'Pay now', url: `/portal?a=${a.aid}#pay`, key: `rn2-${per}-${a.aid}` }));
  }
  // Coaches
  if (now.hour >= dayListHour) {
    for (const c of coaches) {
      const mine = todayRows.filter((b) => coachTargets(coaches, b.coach).some((x) => x.id === c.id));
      if (mine.length) out.push(row(c.id, { kind: 'daylist', title: `Today: ${mine.length} hitter${mine.length === 1 ? '' : 's'}`, body: [...new Set(mine.map((b) => b.hour))].sort((x, y) => x - y).map((h) => `${formatHour(h)}: ${mine.filter((b) => b.hour === h).map((b) => shortName(b.name)).join(', ')}`).join(' · '), label: 'See today', url: '/coach', key: `day-${today}-u${c.id}` }));
    }
  }
  if (now.hour >= 8) {
    for (const b of todayRows.filter((x) => !x.before)) for (const c of coachTargets(coaches, b.coach)) out.push(row(c.id, { kind: 'newkid', title: `New kid at ${formatHour(b.hour)}`, body: `${b.name} · ${b.source === 'free' ? 'free first session + Swing Assessment' : 'first session'}${b.level ? ' · ' + b.level : ''}${b.age ? ' · age ' + b.age : ''}`, label: 'Open profile', url: `/coach/athletes/${b.aid}`, key: `new-${b.id}-${today}-u${c.id}` }));
  }
  const byHour = {};
  for (const b of noNotes) (byHour[b.hour] ||= []).push(b);
  for (const [h, list] of Object.entries(byHour)) {
    for (const c of coaches) {
      const mine = list.filter((b) => coachTargets(coaches, b.coach).some((x) => x.id === c.id));
      if (mine.length) out.push(row(c.id, { kind: 'notesmissing', title: 'Notes missing', body: `${formatHour(+h)}: ${mine.map((b) => shortName(b.name)).join(' and ')} ${mine.length === 1 ? 'has' : 'have'} no notes yet.`, label: 'Add notes', url: `/coach/schedule?v=day&date=${today}#h${h}`, key: `nm-${today}-${h}-u${c.id}` }));
    }
  }
  for (let i = 0; i < out.length; i += 40) await many(db, out.slice(i, i + 40));
  await parentEmails(db, emails);
  return out.length;
}

// ---------- The bell and the page
export async function unreadCount(db, user) {
  if (!user) return 0;
  try { return (await one(db, 'SELECT COUNT(*) AS n FROM alerts WHERE user_id = ? AND read_at IS NULL', user.id)).n; } catch { return 0; }
}
export const bellHtml = (n, href) => `<a href="${href}" class="bell" aria-label="Alerts${n ? `, ${n} new` : ''}">🔔${n ? `<span>${n > 9 ? '9+' : n}</span>` : ''}</a>`;
export const BELL_CSS = '.bell{position:relative;font-size:20px;text-decoration:none;padding:4px 8px;align-self:center}.bell span{position:absolute;top:-4px;right:-2px;background:#ef7d7d;color:#fff;font:700 10px Inter,system-ui,sans-serif;border-radius:8px;padding:1px 5px}';

const CSS = `<style>.al-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:0 0 12px}.al-h h1{margin:0;font-family:Oswald,sans-serif;font-size:24px}
.al-h button{white-space:nowrap;background:none;border:0;color:#60C9E7;font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:0}
.al-box{background:#11181c;border:1px solid #22313a;border-radius:14px;overflow:hidden;margin:0 0 14px}.al-i{display:flex;gap:10px;padding:12px 14px}.al-i+.al-i{border-top:1px solid #1b262c}
.al-dot{width:8px;height:8px;border-radius:50%;background:#60C9E7;flex:none;margin-top:7px}.al-dot.off{background:none}.al-bar{width:4px;border-radius:2px;flex:none}
.al-t{flex:1;display:flex;flex-direction:column;gap:3px;min-width:0}.al-t>span:first-child{display:flex;justify-content:space-between;gap:8px}.al-t b{font-size:14px}.al-t small{font-size:11px;color:#8b9aa3;white-space:nowrap}
.al-t .d{font-size:13px;color:#8b9aa3;line-height:1.4}.al-t a.act{align-self:flex-start;border:1px solid #60C9E7;color:#60C9E7;border-radius:8px;padding:5px 10px;text-decoration:none;font-weight:700;font-size:12px;margin-top:4px}
.al-k{background:#11181c;border:1px solid #22313a;border-radius:14px;padding:14px;display:flex;justify-content:space-around;text-align:center;margin:0 0 14px}.al-k b{font-size:22px}.al-k span{font-size:12px;color:#8b9aa3}
.al-e{font-size:13px;color:#8b9aa3;text-align:center}</style>`;

function ago(created) {
  const t = Date.parse(String(created).replace(' ', 'T') + 'Z');
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return m <= 1 ? 'now' : `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  if (m < 60 * 48) return 'Yesterday';
  return formatDate(String(created).slice(0, 10), { month: 'short', day: 'numeric' });
}

export async function alertsBody(db, user, { coach = false, base = '/portal/alerts' } = {}) {
  const rows = await all(db, 'SELECT * FROM alerts WHERE user_id = ? ORDER BY id DESC LIMIT 60', user.id);
  const item = (r) => `<div class="al-i"><span class="al-dot${r.read_at ? ' off' : ''}"></span><span class="al-bar" style="background:${COLOR[r.kind] || B}"></span>
<span class="al-t"><span><b>${esc(r.title)}</b><small>${ago(r.created_at)}</small></span>${r.body ? `<span class="d">${esc(r.body)}</span>` : ''}${r.label && r.url ? `<a class="act" href="${base}/${r.id}">${esc(r.label)}</a>` : ''}</span></div>`;
  const head = `<div class="al-h"><h1>${coach ? `TODAY · ${esc(formatDate(nowLocal().date, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase())}` : 'ALERTS'}</h1>${rows.some((r) => !r.read_at) ? `<form method="post" action="${base}/read" style="margin:0"><button>Mark all read</button></form>` : ''}</div>`;
  let kpis = '';
  if (coach) {
    const today = nowLocal().date;
    const [coaches, todays] = await many(db, [['SELECT id, name FROM users WHERE is_coach = 1'], ["SELECT b.coach, (SELECT COUNT(*) FROM bookings x WHERE x.athlete_id = b.athlete_id AND x.status = 'attended') AS before FROM bookings b WHERE b.date = ? AND b.status IN ('booked','attended')", today]]);
    const mine = todays.filter((b) => coachTargets(coaches, b.coach).some((x) => x.id === user.id));
    const changes = rows.filter((r) => (r.kind === 'cancel' || r.kind === 'moved' || r.kind === 'changed') && String(r.created_at).slice(0, 10) >= addDays(today, -1)).length;
    kpis = `<div class="al-k"><span><b>${mine.length}</b><br><span>hitters</span></span><span><b>${changes}</b><br><span>changes</span></span><span><b>${mine.filter((b) => !b.before).length}</b><br><span>new kid${mine.filter((b) => !b.before).length === 1 ? '' : 's'}</span></span></div>`;
  }
  const list = rows.length ? `<div class="al-box">${rows.map(item).join('')}</div>` : `<div class="al-box"><div class="al-i"><span class="al-t"><span class="d">No alerts yet. They show up here.</span></span></div></div>`;
  const foot = coach ? '<p class="al-e">Coaches never see money. Only their own players and today\'s cage.</p>' : '<p class="al-e">Email and WhatsApp alerts: coming soon.</p>';
  return `${CSS}${head}${kpis}${list}${foot}`;
}

// GET {base}/:id → mark read and go; POST {base}/read → mark all read
export async function alertRoute(db, user, path, method, base) {
  const m = path.slice(base.length).match(/^\/(\d+|read)$/);
  if (!m) return null;
  if (m[1] === 'read' && method === 'POST') { await many(db, [["UPDATE alerts SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", user.id]]); return redirect(base); }
  const r = await one(db, 'SELECT * FROM alerts WHERE id = ? AND user_id = ?', +m[1], user.id);
  if (!r) return redirect(base);
  await many(db, [["UPDATE alerts SET read_at = COALESCE(read_at, datetime('now')) WHERE id = ?", r.id]]);
  const safe = /^\/(portal|coach)(\/|\?|#|$)/.test(r.url || '') ? r.url : base;
  return redirect(safe);
}

// Family: "Booked ✓" right after booking, moving or booking the free session (approved Jan 2 2027).
// In the bell now; by email too once emails to parents are on. Button: Add to calendar.
export async function bookedNotice(db, athleteId, b, kind = 'booked') {
  try {
    const at = await one(db, 'SELECT name, parent_id FROM athletes WHERE id = ?', athleteId);
    if (!at || !at.parent_id) return;
    const first = String(at.name || '').split(' ')[0];
    const w = `${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour).replace(':00', '')}`;
    const t = kind === 'moved' ? { title: 'Moved ✓', body: `${first} · now ${w}${b.from ? ` (was ${b.from})` : ''}. No need to confirm.` }
      : kind === 'free' ? { title: 'Booked ✓ Free first session', body: `${first} · ${w}. Full session + Swing Assessment. See you there.` }
        : { title: 'Booked ✓', body: `${first} · ${w}. No need to confirm. See you there.` };
    await addAlert(db, at.parent_id, { kind: 'today', ...t, label: 'Add to calendar', url: `/portal/bookings/${b.id}.ics`, key: `bk-${kind}-${b.id}-${b.date}-${b.hour}` });
    const { parentAlert } = await import('./mail.js');
    await parentAlert(db, at.parent_id, t.title, t.body);
  } catch { /* never block the booking */ }
}
// Weekly spot booked for the month: one notice, not one per session
export async function monthBookedNotice(db, a, period, spotsTxt) {
  try {
    const key = `mb-${period}-${a.id}`;
    if (await one(db, 'SELECT id FROM alerts WHERE key = ?', key)) return;
    const title = `${formatDate(period + '-01', { month: 'long' })} is booked ✓`;
    const body = `${String(a.name || '').split(' ')[0]} · ${spotsTxt}, every week. No need to confirm.`;
    await addAlert(db, a.parent_id, { kind: 'today', title, body, label: 'See sessions', url: `/portal?a=${a.id}#sessions`, key });
    const { parentAlert } = await import('./mail.js');
    await parentAlert(db, a.parent_id, title, body);
  } catch { /* best effort */ }
}
