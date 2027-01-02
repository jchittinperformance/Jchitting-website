// The week (approved sketch "Reminders (no confirm)", Jan 2 2027): booked means booked.
// - Families never confirm. Sessions stay booked unless the family changes them (move/cancel rules in Sessions).
// - One reminder per session at 8 AM the day of (alerts.js), in the portal and by email when emails are on.
// - Nothing is released automatically. JC sees the week on Today: booked, open places, cancelled with notice,
//   and members with sessions left and nothing booked (with "Text parent").
import { one, all } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, mondayOf, formatDate, formatHour, hoursFor, closedSet, isClosed, CAPACITY, currentPeriod } from './schedule.js';
import { spotsOf, spotsText } from './spots.js';
import { PT_CSS } from './profiletabs.js';

const range = (mon) => `${formatDate(mon, { month: 'short', day: 'numeric' })}–${formatDate(addDays(mon, 5), { day: 'numeric' })}`;

// The old weekly confirm is off. Kept so the Monday cron and old links do nothing harmful.
export async function maybeCloseWeek() { return; }
export const forgetWeekClose = () => {};
export async function confirmWeek(db, a) {
  return redirect(`/portal?a=${a.id}&msg=` + encodeURIComponent("You're booked. No need to confirm.") + '#sessions');
}

// ---- Family: "This week" on the Sessions tab
export async function weekCard(db, a) {
  if (a.online) return '';
  const n = nowLocal(), mon = mondayOf(n.date), nextMon = addDays(mon, 7);
  const rows = await all(db, "SELECT date, hour, status FROM bookings WHERE athlete_id = ? AND date BETWEEN ? AND ? AND status IN ('booked','attended','no_show','late_cancel') ORDER BY date, hour", a.id, mon, addDays(nextMon, 5));
  const spots = a.status === 'Active Member' ? await spotsOf(db, a.id) : [];
  if (!rows.length && !spots.length) return '';
  const day = (b) => `${formatDate(b.date, { weekday: 'short' })} ${formatHour(b.hour).replace(':00', '')}`;
  const ok = '<span style="color:#4cd28a">booked ✓</span>';
  const thisWeek = rows.filter((b) => b.date < nextMon).map((b) => {
    if (b.status === 'attended') return `<div class="wk-r">${day(b)} ✓ done</div>`;
    if (b.status !== 'booked') return `<div class="wk-r muted">${day(b)} · ${b.status === 'no_show' ? 'no-show' : 'late cancel'}</div>`;
    return `<div class="wk-r">${day(b)}${b.date === n.date ? ' · today' : ''} · ${ok}</div>`;
  });
  const next = rows.filter((b) => b.date >= nextMon && b.status === 'booked');
  const nextLine = next.length ? `<div class="wk-r">Next week: ${next.map(day).join(' · ')} · ${ok}</div>` : '';
  return `<div class="card hc"><div class="hl">This week</div>${thisWeek.join('') || '<div class="wk-r muted">Nothing booked this week.</div>'}${nextLine}
${spots.length ? `<div class="muted" style="font-size:13px;margin-top:2px">Your weekly spot (${esc(spotsText(spots))}) is booked every week. You never need to confirm.</div>` : ''}</div>`;
}
export const WEEK_CSS = '<style>.wk-r{font-size:15px;padding:2px 0}</style>';

// ---- Owner: Today card (planning, nothing released)
export async function weekOwnerCard(db) {
  const n = nowLocal(), mon = mondayOf(n.date), sat = addDays(mon, 5), per = currentPeriod();
  const [kept, cancelled, nobook] = await Promise.all([
    one(db, "SELECT COUNT(*) AS n FROM bookings WHERE date BETWEEN ? AND ? AND status IN ('booked','attended','no_show','late_cancel')", mon, sat),
    one(db, "SELECT COUNT(*) AS n FROM bookings WHERE date BETWEEN ? AND ? AND status = 'cancelled' AND cancel_reason IS NOT NULL AND cancel_reason NOT IN ('Home spot changed','Plan ended','Not renewed','Not confirmed') AND cancel_reason NOT LIKE 'Given back%'", mon, sat),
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
  const sms = (phone, text) => { const p = String(phone || '').replace(/\D/g, ''); return p ? `sms:+${p.length === 10 ? '1' + p : p}?&body=${encodeURIComponent(text)}` : ''; };
  const monthName = formatDate(per + '-01', { month: 'long' });
  const kpi = (l, v) => `<div><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const line = (k) => { const href = sms(k.phone, `Hi ${String(k.parent || '').split(' ')[0]}, ${k.name.split(' ')[0]} has ${k.left} session${k.left === 1 ? '' : 's'} left in ${monthName}. Want to book them this week? – JC Hitting`); return `<div class="row" style="align-items:center;gap:12px;padding:10px 0;border-top:1px solid #1e242b"><b style="flex:0 0 40%">${esc(k.name)}</b><span style="flex:1">${k.left} left</span>${href ? `<a class="btn small ghost" href="${href}">Text parent</a>` : ''}</div>`; };
  return `${PT_CSS}<div class="card"><h2 style="margin:0 0 4px">This week · ${range(mon)}</h2>
<div class="pt-k" style="margin:12px 0">${kpi('Booked', kept.n)}${kpi('Open places', Math.max(0, cap - kept.n))}${kpi('Cancelled with notice', cancelled.n)}</div>
${noBook.length ? `<div class="muted" style="font-size:12px;font-weight:700;letter-spacing:.04em">SESSIONS LEFT, NOTHING BOOKED · ${noBook.length}</div>${noBook.map(line).join('')}` : ''}
<p class="muted" style="font-size:13px;margin:10px 0 0">Same planning view as before, without releasing anyone. "Text parent" opens a message for you to send yourself.</p></div>`;
}
