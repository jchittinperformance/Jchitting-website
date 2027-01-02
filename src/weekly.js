// Weekly confirm (approved sketch, Jan 2027)
// - From Thursday, members see "Next week: is he coming?" at the top of Sessions, with one Confirm button.
// - Deadline: Monday 10 AM for the whole week (Mon–Sat). Sessions booked or moved after Thursday count as confirmed.
// - Not confirmed by the deadline: the time goes back to open (the waitlist hears about it) and the family keeps the
//   session to book another day that month. Pay-as-you-go families are not asked.
// - JC sees the result on Today from Monday 10 AM: confirmed, released, members with sessions left and nothing booked.
import { one, all, run, getSetting, setSetting } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, mondayOf, weekday, formatDate, formatHour, hoursFor, closedSet, isClosed, CAPACITY, currentPeriod } from './schedule.js';
import { slotOpened } from './spots.js';
import { PT_CSS } from './profiletabs.js';

export const DEADLINE_HOUR = 10;
const MEMBER_SOURCES = "('plan','extra','makeup')";
const range = (mon) => `${formatDate(mon, { month: 'short', day: 'numeric' })}–${formatDate(addDays(mon, 5), { day: 'numeric' })}`;
// Thursday 00:00 Miami time before a given Monday, as a UTC "YYYY-MM-DD HH:MM:SS" string (bookings.created_at is UTC)
function windowOpensUtc(mon) {
  const thu = addDays(mon, -4);
  const d = new Date(thu + 'T00:00:00-05:00'); // EST; in summer this opens an hour earlier, which only helps families
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

// Which week families are confirming right now (Thursday → Monday 10 AM), or null
export function openWeek(n = nowLocal()) {
  const dow = weekday(n.date);
  if (dow === 1 && n.hour < DEADLINE_HOUR) return { mon: n.date, label: 'This week' };
  if (dow === 4 || dow === 5 || dow === 6 || dow === 0) return { mon: addDays(mondayOf(n.date), 7), label: 'Next week' };
  return null;
}
// The week whose deadline has passed and is being trained now (Monday 10 AM → Sunday), or null
export function closedWeek(n = nowLocal()) {
  const dow = weekday(n.date);
  if (dow === 1 && n.hour < DEADLINE_HOUR) return null;
  return mondayOf(n.date);
}

let lastClosed = '';
// Runs at most once a week (cron on Monday, and on any page load after the deadline as a safety net)
export async function maybeCloseWeek(db) {
  const mon = closedWeek();
  if (!mon || lastClosed === mon) return;
  if (await getSetting(db, 'week_closed_' + mon)) { lastClosed = mon; return; }
  const sat = addDays(mon, 5), opens = windowOpensUtc(mon);
  const rows = await all(db, `SELECT b.id, b.date, b.hour FROM bookings b JOIN athletes a ON a.id = b.athlete_id
    WHERE b.date BETWEEN ? AND ? AND b.status = 'booked' AND b.confirmed_at IS NULL AND b.source IN ${MEMBER_SOURCES}
      AND a.status = 'Active Member' AND b.created_at < ?`, mon, sat, opens);
  // Today's and past sessions of this week are left alone if the close runs late (only times still ahead are released)
  const n = nowLocal();
  const ahead = rows.filter((r) => r.date > n.date || (r.date === n.date && r.hour > n.hour));
  for (const r of ahead) await run(db, "UPDATE bookings SET status = 'cancelled', cancelled_at = datetime('now'), cancel_reason = 'Not confirmed' WHERE id = ? AND status = 'booked'", r.id);
  await setSetting(db, 'week_closed_' + mon, JSON.stringify({ at: new Date().toISOString(), released: ahead.length }));
  lastClosed = mon;
  for (const r of ahead) await slotOpened(db, r.date, r.hour);
}
export const forgetWeekClose = () => { lastClosed = ''; };

// Bookings in a week count as confirmed when the family tapped Confirm, or booked/moved them after Thursday
const isConfirmed = (b, mon) => b.confirmed_at || b.created_at >= windowOpensUtc(mon);

// ---- Family: card at the top of the Sessions tab
export async function weekCard(db, a, bal) {
  if (a.status !== 'Active Member' || a.online) return '';
  const w = openWeek();
  if (!w) return '';
  const sat = addDays(w.mon, 5);
  const rows = await all(db, "SELECT * FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date BETWEEN ? AND ? ORDER BY date, hour", a.id, w.mon, sat);
  const first = esc(a.name.split(' ')[0]);
  const label = `${w.label} · ${range(w.mon)}`.toUpperCase();
  const row = (b) => `<div class="hrow"><span>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</span><span>${b.coach ? `Coach ${esc(b.coach)}` : '<span class="muted">Coach to be set</span>'}</span></div>`;
  const book = `/portal/schedule?a=${a.id}`;
  if (!rows.length) {
    if (!bal || bal.planLeft <= 0) return '';
    return `<div class="wk wk-y"><div class="wk-l">${label}</div><div class="wk-t">Nothing booked yet</div>
<p class="wk-p">${first} has <b>${bal.planLeft} session${bal.planLeft === 1 ? '' : 's'} left</b> in ${formatDate(currentPeriod() + '-01', { month: 'long' })}. Pick the days for ${w.label.toLowerCase()}.</p>
<a class="wk-b" style="background:#f2c14e;border-color:#f2c14e" href="${book}">Book ${w.label.toLowerCase()}</a><p class="wk-s">Book by <b>Monday 10 AM</b> to get your usual times.</p></div>`;
  }
  if (rows.every((b) => isConfirmed(b, w.mon))) {
    return `<div class="wk wk-g"><div class="wk-l">${label}</div><div class="wk-t" style="color:#4cd28a">Confirmed ✓</div><div>${rows.map(row).join('')}</div>
<p class="wk-s" style="text-align:left">Something came up? Change a session up to 12 hours before. <a href="${book}">Change a day</a></p></div>`;
  }
  return `<div class="wk"><div class="wk-l" style="color:#60C9E7">${label}</div><div class="wk-t">Is ${first.toUpperCase()} coming?</div><div>${rows.map(row).join('')}</div>
<form method="post" action="/portal/athletes/${a.id}/confirm-week" style="margin:12px 0 0"><input type="hidden" name="mon" value="${w.mon}"><button class="wk-b">Confirm ${w.label.toLowerCase()}</button></form>
<a class="wk-c" href="${book}">Change a day</a>
<p class="wk-s">Confirm by <b>Monday 10 AM</b>.<br>No answer: the times go to the waitlist and you keep the sessions to book another day.</p></div>`;
}
export const WEEK_CSS = `<style>.wk{background:#101a1f;border:2px solid #60C9E7;border-radius:14px;padding:16px;margin:0 0 14px;display:flex;flex-direction:column;gap:6px}.wk-g{background:#0f1d17;border:1px solid #1f5a3c}.wk-y{border-color:#f2c14e}
.wk-l{font-size:12px;font-weight:700;letter-spacing:.04em}.wk-g .wk-l{color:#4cd28a}.wk-y .wk-l{color:#f2c14e}.wk-t{font:600 24px/1.2 Oswald,sans-serif;text-transform:uppercase}.wk-p{font-size:15px;color:#dfe8eb;line-height:1.5;margin:4px 0}
.wk-b{display:block;width:100%;box-sizing:border-box;text-align:center;background:#60C9E7;color:#000;border:1px solid #60C9E7;border-radius:12px;padding:15px;font-weight:700;font-size:17px;text-decoration:none;cursor:pointer;font-family:inherit}
.wk-c{display:block;text-align:center;font-weight:600;margin:8px 0 0}.wk-s{font-size:13px;color:#a8b6bd;text-align:center;line-height:1.5;margin:8px 0 0}.wk-s b{color:#fff}</style>`;

export async function confirmWeek(db, a, f) {
  const w = openWeek();
  if (!w) return redirect(`/portal?a=${a.id}&err=` + encodeURIComponent('Confirming is closed. It opens again on Thursday.') + '#sessions');
  await run(db, "UPDATE bookings SET confirmed_at = datetime('now'), confirmed_by = 'parent' WHERE athlete_id = ? AND status = 'booked' AND date BETWEEN ? AND ? AND confirmed_at IS NULL", a.id, w.mon, addDays(w.mon, 5));
  return redirect(`/portal?a=${a.id}&msg=` + encodeURIComponent(`${w.label} confirmed. See you there!`) + '#sessions');
}

// ---- Owner: Today card
export async function weekOwnerCard(db) {
  const n = nowLocal();
  const ow = openWeek(n);
  let pending = '';
  if (ow) {
    const [r] = await all(db, `SELECT SUM(b.confirmed_at IS NOT NULL OR b.created_at >= ?) AS ok, COUNT(*) AS n FROM bookings b JOIN athletes a ON a.id = b.athlete_id
      WHERE b.date BETWEEN ? AND ? AND b.status = 'booked' AND b.source IN ${MEMBER_SOURCES} AND a.status = 'Active Member'`, windowOpensUtc(ow.mon), ow.mon, addDays(ow.mon, 5));
    pending = `<div class="alert" style="margin:0 0 14px">${ow.label} (${range(ow.mon)}): <b>${r.ok || 0}</b> confirmed · <b>${(r.n || 0) - (r.ok || 0)}</b> waiting · closes Monday 10 AM.</div>`;
  }
  const mon = closedWeek(n);
  if (!mon || !(await getSetting(db, 'week_closed_' + mon))) return pending;
  const sat = addDays(mon, 5), per = currentPeriod();
  const [kept, released, nobook] = await Promise.all([
    one(db, "SELECT COUNT(*) AS n FROM bookings WHERE date BETWEEN ? AND ? AND status IN ('booked','attended','no_show','late_cancel')", mon, sat),
    all(db, "SELECT b.date, b.hour, a.id, a.name, u.name AS parent, u.phone FROM bookings b JOIN athletes a ON a.id = b.athlete_id LEFT JOIN users u ON u.id = a.parent_id WHERE b.date BETWEEN ? AND ? AND b.status = 'cancelled' AND b.cancel_reason = 'Not confirmed' ORDER BY a.name, b.date, b.hour", mon, sat),
    all(db, `SELECT a.id, a.name, u.name AS parent, u.phone,
        COALESCE(a.sessions_allowed, a.plan, 0) + COALESCE(a.extra_credits, 0) - (SELECT COUNT(*) FROM bookings x WHERE x.athlete_id = a.id AND x.period = ? AND x.source IN ('plan','extra') AND x.status IN ('booked','attended','late_cancel','no_show')) AS left
      FROM athletes a LEFT JOIN users u ON u.id = a.parent_id
      WHERE a.status = 'Active Member' AND COALESCE(a.online, '') = '' AND a.period = ?
        AND NOT EXISTS (SELECT 1 FROM bookings y WHERE y.athlete_id = a.id AND y.date BETWEEN ? AND ? AND y.status IN ('booked','attended','no_show','late_cancel'))
      ORDER BY left DESC, a.name LIMIT 40`, per, per, mon, sat),
  ]);
  const noBook = nobook.filter((x) => x.left > 0);
  let cap = 0;
  const closed = await closedSet(db, mon, sat);
  for (let d = mon; d <= sat; d = addDays(d, 1)) for (const h of hoursFor(d)) if (!isClosed(closed, d, h)) cap += CAPACITY;
  const byKid = {};
  for (const r of released) (byKid[r.id] ||= { ...r, times: [] }).times.push(`${formatDate(r.date, { weekday: 'short' })} ${formatHour(r.hour).replace(':00', '')}`);
  const sms = (phone, text) => { const p = String(phone || '').replace(/\D/g, ''); return p ? `sms:+${p.length === 10 ? '1' + p : p}?&body=${encodeURIComponent(text)}` : ''; };
  const line = (name, detail, href) => `<div class="row" style="align-items:center;gap:12px;padding:10px 0;border-top:1px solid #1e242b"><b style="flex:0 0 38%">${esc(name)}</b><span style="flex:1">${esc(detail)}</span>${href ? `<a class="btn small ghost" href="${esc(href)}">Text parent</a>` : '<span class="muted" style="font-size:13px">No phone</span>'}</div>`;
  const kpi = (l, v, s, c = '#fff') => `<div><div class="l">${l}</div><div class="v" style="color:${c}">${v}</div><div class="s">${s}</div></div>`;
  const monthName = formatDate(per + '-01', { month: 'long' });
  return `${PT_CSS}${pending}<div class="card"><h2 style="margin:0 0 4px">This week · ${range(mon)} <span class="muted" style="font:500 14px Inter,sans-serif">closed Monday 10 AM</span></h2>
<div class="pt-k" style="margin:12px 0">${kpi('Confirmed', kept.n, 'sessions this week', '#4cd28a')}${kpi('Released', released.length, 'times sent to the waitlist', '#f2c14e')}${kpi('No booking', noBook.length, 'members with sessions left', '#ff7a7a')}${kpi('Open spots', Math.max(0, cap - kept.n), `of ${cap} this week`)}</div>
<div class="pt-two"><div class="card"><div class="muted" style="font-size:12px;font-weight:700;letter-spacing:.04em">DIDN'T CONFIRM · TIMES RELEASED</div>${Object.values(byKid).map((k) => line(k.name, k.times.join(' · '), sms(k.phone, `Hi ${String(k.parent || '').split(' ')[0]}, ${k.name.split(' ')[0]}'s sessions this week (${k.times.join(', ')}) weren't confirmed, so the times were released. He still has those sessions: book another day in the portal. – JC Hitting`))).join('') || '<p class="muted" style="margin:8px 0 0">Everyone confirmed.</p>'}</div>
<div class="card"><div class="muted" style="font-size:12px;font-weight:700;letter-spacing:.04em">SESSIONS LEFT · NOTHING BOOKED</div>${noBook.map((k) => line(k.name, `${k.left} left in ${monthName}`, sms(k.phone, `Hi ${String(k.parent || '').split(' ')[0]}, ${k.name.split(' ')[0]} has ${k.left} session${k.left === 1 ? '' : 's'} left in ${monthName} and nothing booked this week. Book in the portal: jchitting.com/portal – JC Hitting`))).join('') || '<p class="muted" style="margin:8px 0 0">Nobody.</p>'}</div></div>
<p class="muted" style="font-size:13px;margin:10px 0 0">"Text parent" opens a message for you to send yourself. Nothing is sent to families automatically except the reminders in the portal.</p></div>`;
}
