// Facility hours, Miami time, slots, plan/session accounting
import { one, all } from './db.js';

export const TZ = 'America/New_York';
export const CAPACITY = 4;
export const PLANS = { 4: 60, 8: 55, 12: 50 }; // sessions -> price per session
export const SINGLE_PRICE = 60;
export const CANCEL_HOURS = 12;
export const BOOK_DAYS_AHEAD = 21;

// Opening hours by weekday (0 = Sunday). Each number is a session start hour. JC can change these in Settings.
export const DEFAULT_HOURS = {
  0: [],
  1: [13, 14, 15, 16, 17, 18, 19, 20, 21],
  2: [13, 14, 15, 16, 17, 18, 19, 20, 21],
  3: [13, 14, 15, 16, 17, 18, 19, 20, 21],
  4: [13, 14, 15, 16, 17, 18, 19, 20, 21],
  5: [13, 14, 15, 16, 17, 18, 19, 20, 21],
  6: [9, 10, 11, 12, 13],
};
let HOURS = DEFAULT_HOURS;
export const getHours = () => HOURS;
let hoursAt = 0;
export async function loadHours(db, force = false) {
  if (!force && Date.now() - hoursAt < 30000) return; // read open hours at most every 30 seconds
  hoursAt = Date.now();
  try {
    const row = await one(db, "SELECT value FROM settings WHERE key = 'hours'");
    HOURS = row && row.value ? { ...DEFAULT_HOURS, ...JSON.parse(row.value) } : DEFAULT_HOURS;
  } catch { HOURS = DEFAULT_HOURS; }
}
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hourShort = (h) => `${h % 12 || 12}${h < 12 ? ' AM' : ' PM'}`;
// "Mon–Fri 1–10 PM · Sat 9 AM–2 PM" (closing time = last start + 1 hour)
export function hoursSummary(H = HOURS) {
  const label = (d) => { const l = H[d] || []; return l.length ? `${hourShort(l[0])}–${hourShort(l[l.length - 1] + 1)}` : ''; };
  const order = [1, 2, 3, 4, 5, 6, 0], out = [];
  for (let i = 0; i < order.length;) {
    const lab = label(order[i]);
    let j = i;
    while (j + 1 < order.length && label(order[j + 1]) === lab) j++;
    if (lab) out.push(`${DAY_NAMES[order[i]]}${j > i ? '–' + DAY_NAMES[order[j]] : ''} ${lab.replace(/ (AM|PM)–(\d+) \1$/, '–$2 $1')}`);
    i = j + 1;
  }
  return out.join(' · ') || 'Closed';
}

// Current date/time parts in Miami
export function nowLocal(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: +parts.hour, minute: +parts.minute, year: +parts.year, month: +parts.month, day: +parts.day };
}

export const periodOf = (date) => date.slice(0, 7);
export const currentPeriod = () => periodOf(nowLocal().date);

export function addDays(date, n) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay();
export const hoursFor = (date) => HOURS[weekday(date)] || [];
export const mondayOf = (date) => addDays(date, -((weekday(date) + 6) % 7));

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Hours from now until a slot starts (Miami wall clock)
export function hoursUntil(date, hour, now = new Date()) {
  const n = nowLocal(now);
  const slotMs = Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);
  const nowMs = Date.parse(`${n.date}T${String(n.hour).padStart(2, '0')}:${String(n.minute).padStart(2, '0')}:00Z`);
  return (slotMs - nowMs) / 36e5;
}

// Unix time of the next 1st of the month at 6:00 AM Miami (safe after midnight in any DST)
export function nextFirstUnix(now = new Date(), monthsAhead = 1) {
  const n = nowLocal(now);
  let y = n.year, m = n.month + monthsAhead;
  while (m > 12) { m -= 12; y += 1; }
  return Math.floor(Date.UTC(y, m - 1, 1, 11, 0, 0) / 1000);
}

export function formatHour(h) {
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:00 ${suffix}`;
}
export function formatDate(date, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

const COUNTING = "('booked','attended','late_cancel','no_show')";

// Same-month rule (Jan 2027): sessions cancelled 12+ hours ahead are rebooked within the same month; nothing carries over.
export const RESCHEDULE_DAYS = 0;
const prevOf = (period) => { const [y, m] = period.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
export const monthEnd = (period) => { const [y, m] = period.split('-').map(Number); return `${period}-${String(daysInMonth(y, m)).padStart(2, '0')}`; };
export const rescheduleBy = (period) => addDays(monthEnd(period), RESCHEDULE_DAYS);
// Last month's sessions still waiting to be rescheduled (this month's simply go back to the plan balance)
export async function rescheduleCredits(db, athlete) {
  const today = nowLocal().date, prev = prevOf(periodOf(today));
  if (!athlete.plan || today > rescheduleBy(prev)) return { n: 0, from: prev, by: rescheduleBy(prev) };
  const reasons = (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND source IN ('plan','extra') AND status = 'cancelled' AND cancel_reason IS NOT NULL AND cancel_reason NOT IN ('Home spot changed','Plan ended','Not renewed','Not confirmed')", athlete.id, prev)).n;
  if (!reasons) return { n: 0, from: prev, by: rescheduleBy(prev) };
  const used = (await one(db, `SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND source IN ('plan','extra') AND status IN ${"('booked','attended','late_cancel','no_show')"}`, athlete.id, prev)).n;
  const unused = Math.max(0, Math.min(reasons, (athlete.plan || 0) - used));
  const rebooked = (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND source = 'makeup' AND makeup_of = ? AND status IN ('booked','attended','late_cancel','no_show')", athlete.id, prev)).n;
  return { n: Math.max(0, unused - rebooked), from: prev, by: rescheduleBy(prev) };
}

// Prepaid plans: the month is paid between the 1st and the 5th. Cash/Zelle members who paid last month
// can keep booking until the 5th while JC confirms this month's payment; on the 6th booking pauses.
export const PAY_BY_DAY = 5;
export function inGrace(a, now = nowLocal()) {
  if (!a || a.status !== 'Active Member' || a.stripe_subscription_id || !a.plan || a.cancel_at) return false;
  const period = periodOf(now.date);
  let by = PAY_BY_DAY; try { const g = JSON.parse(a.perms || '{}').grace; if (g != null) by = +g; } catch { /* default */ }
  return now.day <= by && a.period === prevOf(period);
}
// How many sessions an athlete can still book this month
export async function sessionBalance(db, athlete) {
  const period = currentPeriod();
  const grace = inGrace(athlete);
  const isMember = athlete.status === 'Active Member' && (athlete.period === period || grace);
  let planLeft = 0;
  if (isMember) {
    const used = await one(db, `SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND source IN ('plan','extra') AND status IN ${COUNTING}`, athlete.id, period);
    planLeft = Math.max(0, (grace ? athlete.plan : (athlete.sessions_allowed || 0) + (athlete.extra_credits || 0)) - used.n);
  }
  const rs = await rescheduleCredits(db, athlete);
  return { isMember, grace, planLeft, makeupLeft: rs.n, makeupBy: rs.by, makeupOf: rs.from, singleLeft: athlete.single_credits || 0, total: planLeft + rs.n + (athlete.single_credits || 0) };
}

export async function slotCounts(db, fromDate, toDate) {
  const rows = await all(db, `SELECT date, hour, COUNT(*) AS n FROM bookings WHERE date BETWEEN ? AND ? AND status IN ('booked','attended','no_show','late_cancel') GROUP BY date, hour`, fromDate, toDate);
  const map = {};
  for (const r of rows) map[`${r.date}|${r.hour}`] = r.n;
  // Places JC blocked count as taken
  for (const b of await blockedRows(db, fromDate, toDate)) map[`${b.date}|${b.hour}`] = (map[`${b.date}|${b.hour}`] || 0) + b.n;
  // Weekly spots in a month that isn't booked yet (the spot is booked on the 1st) count as taken, so nobody books
  // a member's weekly time before the 1st (Jan 2 2027). Members ending their plan don't hold next month.
  const cur = currentPeriod();
  if (periodOf(toDate) > cur) {
    const start = periodOf(fromDate) > cur ? fromDate : addDays(monthEnd(cur), 1);
    const rows = await reservedSpots(db, periodOf(start), start, toDate);
    for (let d = start; d <= toDate; d = addDays(d, 1)) {
      const dow = weekday(d);
      for (const r of rows) {
        if (r.dow !== dow || r.period_for !== periodOf(d)) continue;
        if (r.booked && r.booked.split(',').includes(`${d}|${r.hour}`)) continue; // already booked for that day: counted above
        map[`${d}|${r.hour}`] = (map[`${d}|${r.hour}`] || 0) + 1;
      }
    }
  }
  return map;
}
// Weekly spots members hold for the next month (one trip to the database)
async function reservedSpots(db, period, fromDate, toDate) {
  return all(db, `SELECT h.athlete_id, h.dow, h.hour, ? AS period_for,
      (SELECT GROUP_CONCAT(b.date || '|' || b.hour) FROM bookings b WHERE b.athlete_id = h.athlete_id AND b.date BETWEEN ? AND ? AND b.status IN ('booked','attended','no_show','late_cancel')) AS booked
    FROM home_spots h JOIN athletes a ON a.id = h.athlete_id
    WHERE h.dow >= 0 AND a.status = 'Active Member' AND a.cancel_at IS NULL
      AND h.period = (SELECT MAX(h2.period) FROM home_spots h2 WHERE h2.athlete_id = h.athlete_id AND h2.period <= ?)`, period, fromDate, toDate, period);
}

export const blockedRows = (db, fromDate, toDate) => all(db, 'SELECT date, hour, SUM(spots) AS n FROM closures WHERE date BETWEEN ? AND ? AND spots IS NOT NULL AND hour IS NOT NULL GROUP BY date, hour', fromDate, toDate);
export async function blockedMap(db, fromDate, toDate) { const m = {}; for (const b of await blockedRows(db, fromDate, toDate)) m[`${b.date}|${b.hour}`] = Math.min(b.n, CAPACITY); return m; }

export async function closedSet(db, fromDate, toDate) {
  const rows = await all(db, 'SELECT date, hour FROM closures WHERE date BETWEEN ? AND ? AND spots IS NULL', fromDate, toDate);
  const set = new Set();
  for (const r of rows) set.add(r.hour == null ? `${r.date}|all` : `${r.date}|${r.hour}`);
  return set;
}
export const isClosed = (set, date, hour) => set.has(`${date}|all`) || set.has(`${date}|${hour}`);

// Homepage hours lines, e.g. [["Mon–Fri", "1:00 PM – 10:00 PM"], ["Saturday", "9:00 AM – 2:00 PM"]]
export function hoursLines(H = HOURS, lang = 'en') {
  const es = lang === 'es';
  const NAMES = es ? ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const SHORT = es ? ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] : DAY_NAMES;
  const t = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
  const label = (d) => { const l = H[d] || []; return l.length ? `${t(l[0])} – ${t(l[l.length - 1] + 1)}` : ''; };
  const order = [1, 2, 3, 4, 5, 6, 0], out = [];
  for (let i = 0; i < order.length;) {
    const lab = label(order[i]);
    let j = i;
    while (j + 1 < order.length && label(order[j + 1]) === lab) j++;
    if (lab) out.push([j > i ? `${SHORT[order[i]]}–${SHORT[order[j]]}` : NAMES[order[i]], lab]);
    i = j + 1;
  }
  return out;
}
