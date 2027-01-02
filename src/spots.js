// Home spots, moving a session, cancel with a reason + carry-over, and the waitlist.
//
// Rules (from the membership policies, as JC set them):
// - Home spot: 4-session plan = 1 spot a week, 8 = 2, 12 = 3. Booked automatically every week of the month
//   (until the month's sessions run out). All 4 places in an hour can be home spots.
// - Members with no home spot can pick one any time. After that, home spots change only from the 20th to the 25th,
//   for next month. Regulars (trained every week last month) pick from the 20th; everyone else from the 23rd.
// - Move: 12+ hours before → any open time that same week (same month). Inside 12 hours → only another open time
//   that same day, at least 1 hour ahead, once per session. Always confirmed with a pop-up.
// - Cancel 12+ hours before → pick a reason; the session comes back to book any open time. Not used this month →
//   carries to next month (one month only) and next month's charge is lower. Inside 12 hours → counts as used.
// - Waitlist: a full hour shows "Join waitlist". When a spot opens, everyone on it gets an alert; first to book wins.
import { one, all, run } from './db.js';
import { esc, redirect, popup } from './html.js';
import { inGrace } from './schedule.js';
import { CAPACITY, CANCEL_HOURS, PLANS, nowLocal, currentPeriod, periodOf, addDays, weekday, hoursFor, mondayOf, daysInMonth,
  hoursUntil, formatDate, formatHour, slotCounts, closedSet, isClosed, getHours } from './schedule.js';
import { emailOwner, who, parentAlert } from './mail.js';
import { pushOwner, cancelAlert } from './notify.js';
import { alertParentOf, coachChangeToday, coachAlert, bookedNotice, monthBookedNotice } from './alerts.js';


export const MOVE_MIN_HOURS = 1;
export const MOVE_CUTOFF_HOURS = 4; // no moves in the last 4 hours before a session (coaches prepare each session)
export const RESCHEDULES_PER_MONTH = 2;
const SYS = "('Home spot changed','Plan ended','Not renewed','Not confirmed')";
export const reschedulesUsed = async (db, athleteId, period) => (await one(db, `SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND status = 'cancelled' AND cancel_reason IS NOT NULL AND cancel_reason NOT IN ${SYS} AND cancel_reason NOT LIKE 'Given back%'`, athleteId, period)).n;
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const spotsFor = (plan) => Math.max(0, Math.round((+plan || 0) / 4));
const monthName = (period) => formatDate(period + '-01', { month: 'long' });
export const nextPeriod = (period = currentPeriod()) => { const [y, m] = period.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
export const prevPeriod = (period = currentPeriod()) => { const [y, m] = period.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const spotLabel = (s) => `${DAY[s.dow]} ${formatHour(s.hour)}`;
export const spotsText = (spots) => spots.map(spotLabel).join(' · ');
const isMember = (a) => a.status === 'Active Member' && a.plan;

// ---------- Home spots

// The athlete's home spots in effect for a month (the latest set saved for that month or before). dow -1 = "none".
export async function spotsOf(db, athleteId, period = currentPeriod()) {
  const p = await one(db, 'SELECT MAX(period) AS p FROM home_spots WHERE athlete_id = ? AND period <= ?', athleteId, period);
  if (!p?.p) return [];
  return (await all(db, 'SELECT dow, hour FROM home_spots WHERE athlete_id = ? AND period = ? AND dow >= 0 ORDER BY dow, hour', athleteId, p.p));
}
// Spots saved specifically for next month (during the 20th–25th window), or null if none saved yet
async function savedFor(db, athleteId, period) {
  const rows = await all(db, 'SELECT dow, hour FROM home_spots WHERE athlete_id = ? AND period = ?', athleteId, period);
  return rows.length ? rows.filter((r) => r.dow >= 0) : null;
}

// How many members hold each weekday+hour as a home spot in a month
export async function spotFill(db, period, exceptAthlete = 0) {
  const rows = await all(db, `SELECT h.athlete_id, h.period, h.dow, h.hour FROM home_spots h JOIN athletes a ON a.id = h.athlete_id
    WHERE h.period <= ? AND a.status = 'Active Member' AND h.athlete_id != ? ORDER BY h.period`, period, exceptAthlete);
  const latest = {};
  for (const r of rows) latest[r.athlete_id] = r.period;
  const fill = {};
  for (const r of rows) if (r.period === latest[r.athlete_id] && r.dow >= 0) fill[`${r.dow}|${r.hour}`] = (fill[`${r.dow}|${r.hour}`] || 0) + 1;
  return fill;
}

// Trained every week last month (every Mon–Sun week of that month with open days)
export async function isRegular(db, athleteId, now = new Date()) {
  const prev = prevPeriod(periodOf(nowLocal(now).date));
  const [y, m] = prev.split('-').map(Number);
  const weeks = new Set();
  for (let d = 1; d <= daysInMonth(y, m); d++) { const date = `${prev}-${String(d).padStart(2, '0')}`; if (hoursFor(date).length) weeks.add(mondayOf(date)); }
  const rows = await all(db, "SELECT date FROM bookings WHERE athlete_id = ? AND period = ? AND status IN ('attended','booked')", athleteId, prev);
  const trained = new Set(rows.map((r) => mondayOf(r.date)));
  return weeks.size > 0 && [...weeks].every((w) => trained.has(w));
}

// What this athlete may do with home spots right now
export async function spotState(db, a, now = new Date()) {
  const n = nowLocal(now), period = periodOf(n.date), next = nextPeriod(period);
  const current = await spotsOf(db, a.id, period);
  const need = spotsFor(a.plan);
  const base = { need, current, period, next };
  if (!isMember(a)) return { ...base, mode: 'not-member' };
  if (!current.length) return { ...base, mode: 'first', target: period };
  if (n.day >= 20 && n.day <= 25) {
    const regular = await isRegular(db, a.id, now);
    const saved = await savedFor(db, a.id, next);
    if (n.day <= 22 && !regular) return { ...base, mode: 'wait', opens: `${monthName(period)} 23`, saved };
    return { ...base, mode: 'change', target: next, regular, saved };
  }
  const saved = n.day > 25 ? await savedFor(db, a.id, next) : null;
  return { ...base, mode: 'locked', saved, opens: n.day < 20 ? `${monthName(period)} 20` : `${monthName(next)} 20` };
}

export async function saveSpots(db, a, picks, { owner = false } = {}) {
  const st = await spotState(db, a);
  const target = owner ? (st.mode === 'change' ? st.next : st.period) : st.target;
  if (!owner && !['first', 'change'].includes(st.mode)) throw new Error(st.mode === 'wait' ? `Regulars choose first. You can pick from ${st.opens}.` : `Home spots can be changed from the 20th to the 25th.`);
  if (!target) throw new Error('Home spots are for monthly members.');
  const uniq = [...new Set(picks)].map((p) => p.split('|').map(Number)).filter(([d, h]) => Number.isInteger(d) && Number.isInteger(h));
  if (!uniq.length) throw new Error('Pick at least one day and time.');
  if (uniq.length > st.need) throw new Error(`Your plan includes ${st.need} home spot${st.need === 1 ? '' : 's'} a week.`);
  if (new Set(uniq.map(([d]) => d)).size < uniq.length) throw new Error('Pick different days for each home spot.');
  const H = getHours();
  for (const [d, h] of uniq) if (!(H[d] || []).includes(h)) throw new Error('That time is not open.');
  const fill = await spotFill(db, target, a.id);
  for (const [d, h] of uniq) if ((fill[`${d}|${h}`] || 0) >= CAPACITY) throw new Error(`${DAY[d]} ${formatHour(h)} is already full of home spots. Pick another time.`);
  await run(db, 'DELETE FROM home_spots WHERE athlete_id = ? AND period = ?', a.id, target);
  for (const [d, h] of uniq) await run(db, 'INSERT INTO home_spots (athlete_id, period, dow, hour) VALUES (?, ?, ?, ?)', a.id, target, d, h);
  if (target === currentPeriod()) {
    // Starting now (or JC changed it): drop this month's future home bookings that aren't on the new spots, then book the rest
    const keep = new Set(uniq.map(([d, h]) => `${d}|${h}`));
    const fut = await all(db, "SELECT id, date, hour FROM bookings WHERE athlete_id = ? AND period = ? AND status = 'booked' AND home = 1 AND date >= ?", a.id, target, nowLocal().date);
    for (const b of fut) if (!keep.has(`${weekday(b.date)}|${b.hour}`) && hoursUntil(b.date, b.hour) > 0) await run(db, "UPDATE bookings SET status = 'cancelled', cancelled_at = datetime('now'), cancel_reason = 'Home spot changed' WHERE id = ?", b.id);
    await bookHomeSpots(db, await one(db, 'SELECT * FROM athletes WHERE id = ?', a.id));
  }
  return { target, spots: uniq.map(([dow, hour]) => ({ dow, hour })) };
}

// Book this month's home-spot sessions from today on, up to the sessions left. Safe to run any time:
// a home date that was already booked, moved or cancelled is never booked again.
export async function bookHomeSpots(db, a) {
  if (!a || !isMember(a)) return 0;
  const period = currentPeriod();
  // Approved Jan 2027: the weekly spot is booked from the 1st. Cash/Zelle families not renewed yet see those sessions
  // "held" until the 5th; once the month is paid the hold clears; not renewed by the 5th, the times go back to open.
  const grace = a.period !== period && inGrace(a);
  if (a.period === period) { if (a.held_period) { await run(db, 'UPDATE bookings SET held = NULL WHERE athlete_id = ? AND held = 1', a.id); await run(db, 'UPDATE athletes SET held_period = NULL WHERE id = ?', a.id); } }
  else if (!grace) { if (a.held_period) await releaseHeld(db, a.id); return 0; }
  const spots = await spotsOf(db, a.id, period);
  if (!spots.length) return 0;
  const today = nowLocal().date;
  const [y, m] = period.split('-').map(Number);
  const end = `${period}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const tried = new Set((await all(db, 'SELECT home_key FROM bookings WHERE athlete_id = ? AND period = ? AND home_key IS NOT NULL', a.id, period)).map((r) => r.home_key));
  const used = (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND source IN ('plan','extra') AND status IN ('booked','attended','late_cancel','no_show')", a.id, period)).n;
  // Sessions a parent cancelled with a reason stay theirs to reschedule: home spots never use them up
  const held = (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND source IN ('plan','extra') AND status = 'cancelled' AND cancel_reason IS NOT NULL AND cancel_reason NOT IN ('Home spot changed','Plan ended','Not renewed','Not confirmed')", a.id, period)).n;
  let left = (grace ? (a.plan || 0) : (a.sessions_allowed || 0) + (a.extra_credits || 0)) - used - held;
  const counts = await slotCounts(db, today, end);
  const closed = await closedSet(db, today, end);
  let made = 0;
  for (let d = today; d <= end && left > 0; d = addDays(d, 1)) {
    for (const s of spots) {
      if (left <= 0) break;
      if (weekday(d) !== s.dow || !hoursFor(d).includes(s.hour) || hoursUntil(d, s.hour) <= 0) continue;
      const key = `${d}|${s.hour}`;
      if (tried.has(key) || isClosed(closed, d, s.hour) || (counts[key] || 0) >= CAPACITY) continue;
      if (await one(db, "SELECT id FROM bookings WHERE athlete_id = ? AND date = ? AND hour = ? AND status = 'booked'", a.id, d, s.hour)) continue;
      await run(db, "INSERT INTO bookings (athlete_id, date, hour, source, period, home, home_key, held) VALUES (?, ?, ?, 'plan', ?, 1, ?, ?)", a.id, d, s.hour, period, key, grace ? 1 : null);
      counts[key] = (counts[key] || 0) + 1; left--; made++;
    }
  }
  if (grace && made) await run(db, 'UPDATE athletes SET held_period = ? WHERE id = ?', period, a.id);
  if (made && a.parent_id) await monthBookedNotice(db, a, period, spotsText(spots));
  return made;
}

// Not renewed by the 5th: held sessions still ahead go back to open times (past ones stay as they happened)
export async function releaseHeld(db, athleteId) {
  const rows = await all(db, "SELECT date, hour FROM bookings WHERE athlete_id = ? AND held = 1 AND status = 'booked' AND date >= ?", athleteId, nowLocal().date);
  await run(db, 'UPDATE athletes SET held_period = NULL WHERE id = ?', athleteId);
  if (!rows.length) return 0;
  await run(db, "UPDATE bookings SET status = 'cancelled', cancelled_at = datetime('now'), cancel_reason = 'Not renewed' WHERE athlete_id = ? AND held = 1 AND status = 'booked' AND date >= ?", athleteId, nowLocal().date);
  for (const r of rows) await slotOpened(db, r.date, r.hour);
  return rows.length;
}
// Daily job: release every family whose hold ran out
export async function releaseAllHeld(db) {
  const list = await all(db, "SELECT DISTINCT a.* FROM athletes a JOIN bookings b ON b.athlete_id = a.id WHERE b.held = 1 AND b.status = 'booked'");
  let n = 0;
  for (const a of list) if (a.period !== currentPeriod() && !inGrace(a)) n += await releaseHeld(db, a.id);
  return n;
}

// Plan ended: free the home spot and the home sessions still ahead
export async function dropHomeSpots(db, athleteId) {
  await run(db, "UPDATE bookings SET status = 'cancelled', cancelled_at = datetime('now'), cancel_reason = 'Plan ended' WHERE athlete_id = ? AND home = 1 AND status = 'booked' AND date >= ?", athleteId, nowLocal().date);
  await run(db, 'DELETE FROM home_spots WHERE athlete_id = ? AND period >= ?', athleteId, currentPeriod());
  await run(db, "INSERT INTO home_spots (athlete_id, period, dow, hour) VALUES (?, ?, -1, -1)", athleteId, currentPeriod());
}

// ---------- Moving a session

// Open times a booking can move to right now, and which rule applies
export async function moveOptions(db, b) {
  const h = hoursUntil(b.date, b.hour);
  if (h <= 0 || b.status !== 'booked') return { rule: 'past', slots: [] };
  // Approved Jan 2 2027 ("Move within the week"): 1 move per session; 12+ hours ahead any open time that same
  // week (Mon–Sat, same month); less than 12 hours, same day up to 4 hours before. JC can turn moves off per family.
  let pm = {}; try { pm = JSON.parse(((await one(db, 'SELECT perms FROM athletes WHERE id = ?', b.athlete_id)) || {}).perms || '{}') || {}; } catch { pm = {}; }
  if (pm.move === false) return { rule: 'off', slots: [] };
  if ((b.moves || 0) >= 1) return { rule: 'moved', slots: [] };
  if (h < MOVE_CUTOFF_HOURS) return { rule: 'cutoff', slots: [] };
  const week = h >= CANCEL_HOURS;
  const today = nowLocal().date, mon = mondayOf(b.date);
  const days = week ? [0, 1, 2, 3, 4, 5].map((i) => addDays(mon, i)).filter((d) => d >= today && periodOf(d) === periodOf(b.date)) : [b.date];
  const from = days[0], to = days[days.length - 1];
  const counts = await slotCounts(db, from, to);
  const closed = await closedSet(db, from, to);
  const mine = new Set((await all(db, "SELECT date, hour FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date BETWEEN ? AND ?", b.athlete_id, from, to)).map((r) => `${r.date}|${r.hour}`));
  const slots = [], full = [];
  for (const d of days) for (const hr of hoursFor(d)) {
    const key = `${d}|${hr}`;
    if (d === b.date && hr === b.hour) continue;
    if (hoursUntil(d, hr) < MOVE_MIN_HOURS || isClosed(closed, d, hr) || mine.has(key)) continue;
    const left = CAPACITY - (counts[key] || 0);
    if (left > 0) slots.push({ date: d, hour: hr, left }); else full.push({ date: d, hour: hr });
  }
  return { rule: week ? 'week' : 'same-day', slots, full, mon };
}

export async function moveBooking(db, b, date, hour, by = 'parent') {
  const opts = await moveOptions(db, b);
  const ok = opts.slots.find((s) => s.date === date && s.hour === hour);
  if (!ok) throw new Error(opts.rule === 'cutoff' ? `Sessions can’t be moved in the last ${MOVE_CUTOFF_HOURS} hours.` : opts.rule === 'moved' ? 'This session was already moved once. It can\'t move again.' : opts.rule === 'off' ? 'Moving is off for this athlete. Text us at (786) 580-8385.' : 'That time is not available to move to.');
  const from = `${b.date}|${b.hour}`;
  // A move counts as confirming that session (weekly confirm)
  await run(db, "UPDATE bookings SET date = ?, hour = ?, moves = COALESCE(moves, 0) + 1, moved_from = ?, confirmed_at = COALESCE(confirmed_at, datetime('now')), confirmed_by = COALESCE(confirmed_by, ?) WHERE id = ?", date, hour, from, by, b.id);
  const after = await slotCounts(db, date, date);
  if ((after[`${date}|${hour}`] || 0) > CAPACITY) {
    await run(db, 'UPDATE bookings SET date = ?, hour = ?, moves = COALESCE(moves, 1) - 1, moved_from = NULL WHERE id = ?', b.date, b.hour, b.id);
    throw new Error('Sorry, that hour just filled up.');
  }
  await run(db, 'DELETE FROM waitlist WHERE athlete_id = ? AND date = ? AND hour = ?', b.athlete_id, date, hour);
  const ath = await one(db, 'SELECT name FROM athletes WHERE id = ?', b.athlete_id);
  const short = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
  const whenTxt = (d, h) => `${formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(h)}`;
  if (by === 'parent') {
    emailOwner(`Moved: ${short(ath?.name)} · ${whenTxt(b.date, b.hour)} → ${formatHour(hour)}`, 'Session moved', [['From', whenTxt(b.date, b.hour)], ['To', whenTxt(date, hour)], ...(await who(db, b.athlete_id))], `/coach/schedule?v=day&date=${date}#h${hour}`, 'Open schedule');
    await pushOwner(db, 'Session moved', `${short(ath?.name)}: ${whenTxt(b.date, b.hour)} → ${date === b.date ? formatHour(hour) : whenTxt(date, hour)}`);
    await bookedNotice(db, b.athlete_id, { id: b.id, date, hour, from: `${formatDate(b.date, { weekday: 'short' })} ${formatHour(b.hour).replace(':00', '')}` }, 'moved');
    const stamp = Date.now();
    await coachAlert(db, b.coach, { kind: 'moved', title: `Joins your ${formatHour(hour)} · ${formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}`, body: `${ath?.name || 'Athlete'} moved here from ${whenTxt(b.date, b.hour)}.`, label: 'See day', url: `/coach/schedule?v=day&date=${date}#h${hour}`, key: `mvin-${b.id}-${stamp}` });
    await coachAlert(db, b.coach, { kind: 'cancel', title: `Left your ${formatHour(b.hour)} · ${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })}`, body: `${ath?.name || 'Athlete'} moved to ${whenTxt(date, hour)}. The spot went to the waitlist.`, label: 'See day', url: `/coach/schedule?v=day&date=${b.date}#h${b.hour}`, key: `mvout-${b.id}-${stamp}` });
  } else {
    await alertParentOf(db, b.athlete_id, { kind: 'changed', title: 'Session moved by us', body: `${(ath?.name || '').split(' ')[0]}: ${whenTxt(b.date, b.hour)} → ${whenTxt(date, hour)}`, label: 'See sessions', url: `/portal?a=${b.athlete_id}#pay`, key: `mv-${b.id}-${date}-${hour}` });
  }
  await slotOpened(db, b.date, b.hour);
}

// ---------- Cancel with a reason

export async function cancelWithReason(db, b, reason) {
  const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
  if (late) throw new Error('Less than 12 hours away. Move it to another time today, or cancel and the session counts.');
  reason = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (reason.length < 3) throw new Error('Tell us why you are cancelling (for example: travel game Saturday).');
  // Up to 2 reschedules a month; after that a cancellation counts as a used session
  const over = b.source !== 'single' && (await reschedulesUsed(db, b.athlete_id, b.period)) >= RESCHEDULES_PER_MONTH;
  await run(db, "UPDATE bookings SET status = ?, cancelled_at = datetime('now'), cancel_reason = ? WHERE id = ?", over ? 'late_cancel' : 'cancelled', reason, b.id);
  if (over) { const ath = await one(db, 'SELECT name FROM athletes WHERE id = ?', b.athlete_id); await cancelAlert(db, `${ath ? ath.name : 'Athlete'} (${reason}, 3rd cancel this month)`, b.date, b.hour, true); return 'counted'; }
  if (b.source === 'single') await run(db, 'UPDATE athletes SET single_credits = single_credits + 1 WHERE id = ?', b.athlete_id);
  const ath = await one(db, 'SELECT name FROM athletes WHERE id = ?', b.athlete_id);
  await cancelAlert(db, `${ath ? ath.name : 'Athlete'} (${reason})`, b.date, b.hour, false);
  await coachChangeToday(db, b, 'cancel', `Cancelled · ${formatHour(b.hour)}`, `${ath ? ath.name : 'Athlete'} cancelled${over ? ' (3rd this month: counts as used)' : ''}.`);
  await slotOpened(db, b.date, b.hour);
}

// Sessions cancelled with a reason that can still be rescheduled (this month and last month), for the Reschedule tab
export async function rescheduleTab(db, a) {
  const { sessionBalance, rescheduleBy } = await import('./schedule.js');
  const bal = await sessionBalance(db, a);
  const period = currentPeriod(), prev = prevPeriod(period), today = nowLocal().date;
  const rows = await all(db, "SELECT * FROM bookings WHERE athlete_id = ? AND period IN (?, ?) AND status = 'cancelled' AND cancel_reason IS NOT NULL AND cancel_reason NOT IN ('Home spot changed','Plan ended','Not renewed','Not confirmed') ORDER BY date DESC", a.id, period, prev);
  const live = rows.filter((r) => today <= rescheduleBy(r.period));
  const curLeft = Math.min(rows.filter((r) => r.period === period).length, bal.planLeft);
  const waiting = bal.makeupLeft + curLeft;
  const by = bal.makeupLeft ? bal.makeupBy : rescheduleBy(period);
  const fmt = (d) => formatDate(d, { month: 'short', day: 'numeric' });
  const head = waiting
    ? `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between;align-items:center"><div><h2 style="margin:0">${waiting} to reschedule</h2><p class="muted" style="margin:4px 0 0">Book any open time by <b style="color:#fff">${fmt(by)}</b>. Not used by then, it's lost.</p></div><a class="btn small" href="/portal/schedule?a=${a.id}">Reschedule</a></div></div>`
    : `<div class="card"><h2 style="margin:0 0 6px">Reschedule</h2><p class="muted" style="margin:0">Nothing to reschedule. Sessions cancelled ${CANCEL_HOURS}+ hours ahead wait here until the end of the month.</p></div>`;
  const list = live.length ? `<div class="card"><h3 style="margin-top:0">Cancelled sessions</h3>${live.map((r) => `<div style="border-top:1px solid #1e242b;padding:10px 0"><b>${formatDate(r.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(r.hour)}</b><div class="muted" style="font-size:14px">${esc(r.cancel_reason)} · reschedule by ${fmt(rescheduleBy(r.period))}</div></div>`).join('')}</div>` : '';
  return { html: head + list, waiting };
}

// ---------- Waitlist

export async function joinWaitlist(db, a, date, hour) {
  if (!hoursFor(date).includes(hour) || hoursUntil(date, hour) <= 0) throw new Error('That time is not available.');
  if (await one(db, 'SELECT id FROM waitlist WHERE athlete_id = ? AND date = ? AND hour = ?', a.id, date, hour)) return;
  await run(db, 'INSERT INTO waitlist (athlete_id, date, hour) VALUES (?, ?, ?)', a.id, date, hour);
}
export const leaveWaitlist = (db, a, date, hour) => run(db, 'DELETE FROM waitlist WHERE athlete_id = ? AND date = ? AND hour = ?', a.id, date, hour);

// A place opened at date/hour: tell everyone waiting (portal now; text + email when turned on)
export async function slotOpened(db, date, hour) {
  if (hoursUntil(date, hour) <= 0) return 0;
  const rows = await all(db, 'SELECT w.id, w.athlete_id, a.name, a.parent_id FROM waitlist w JOIN athletes a ON a.id = w.athlete_id WHERE w.date = ? AND w.hour = ?', date, hour);
  if (!rows.length) return 0;
  await run(db, "UPDATE waitlist SET notified_at = datetime('now') WHERE date = ? AND hour = ?", date, hour);
  const when = `${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })} at ${formatHour(hour)}`;
  const stamp = new Date().toISOString().slice(0, 16);
  for (const r of rows) await alertParentOf(db, r.athlete_id, { kind: 'spot', title: 'A spot opened', body: `${when} is free for ${r.name.split(' ')[0]}. You're on the waitlist. First to book gets it.`, label: 'Take it', url: `/portal/schedule?a=${r.athlete_id}`, key: `open-${date}-${hour}-${r.athlete_id}-${stamp}` });
  for (const r of rows) await parentAlert(db, r.parent_id, `A spot opened: ${when}`, `A spot just opened ${when} for ${r.name.split(' ')[0]}. First to book gets it: jchitting.com/portal/schedule`);
  return rows.length;
}

// Waitlist spots that are open right now, for the parent's dashboard
export async function openedForParent(db, parentId) {
  const rows = await all(db, "SELECT w.*, a.name FROM waitlist w JOIN athletes a ON a.id = w.athlete_id WHERE a.parent_id = ? AND w.notified_at IS NOT NULL AND w.date >= ? ORDER BY w.date, w.hour", parentId, nowLocal().date);
  const out = [];
  for (const r of rows) {
    if (hoursUntil(r.date, r.hour) <= 0) continue;
    const c = await slotCounts(db, r.date, r.date);
    if ((c[`${r.date}|${r.hour}`] || 0) < CAPACITY) out.push(r);
  }
  return out;
}

// ---------- Pages and cards (parent side; the coach side reuses the picker)

const CSS = `<style>.hs-grid{display:grid;gap:10px}.hs-day{background:#0b0e12;border:1px solid #1e242b;border-radius:12px;padding:12px}.hs-day h3{margin:0 0 8px;font-size:17px}
.hs-hours{display:flex;flex-wrap:wrap;gap:6px}.hs-hours label{position:relative}.hs-hours input{position:absolute;opacity:0;pointer-events:none}
.hs-hours span{display:inline-flex;flex-direction:column;align-items:center;min-width:72px;padding:8px 10px;border-radius:10px;border:1px solid #2a323b;background:#0d1014;cursor:pointer;font-weight:600;font-size:14.5px}
.hs-hours span small{font-weight:500;color:#8a96a1;font-size:11.5px;margin-top:2px}.hs-hours input:checked+span{background:#60C9E7;border-color:#60C9E7;color:#000}.hs-hours input:checked+span small{color:#00303d}
.hs-hours input:disabled+span{opacity:.35;cursor:not-allowed;text-decoration:line-through}.hs-bar{position:sticky;bottom:0;background:#000;padding:12px 0;border-top:1px solid #1e242b;display:flex;gap:10px;align-items:center;justify-content:space-between}
.mv{display:flex;flex-wrap:wrap;gap:8px}.mv form{margin:0}.mv button{min-width:96px;padding:10px 12px;border-radius:10px;border:1px solid #2a323b;background:#0d1014;color:#fff;font-weight:600;cursor:pointer}.mv button small{display:block;color:#8a96a1;font-weight:500;font-size:11.5px}
.rs{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}.rs form{margin:0}.rs button{width:100%;padding:14px;border-radius:12px;border:1px solid #2a323b;background:#0d1014;color:#fff;font-weight:700;font-size:16px;cursor:pointer}</style>`;

export function spotPicker({ a, st, fill, action, owner = false }) {
  const H = getHours();
  const chosen = new Set((st.saved || (st.mode === 'change' ? st.current : [])).map((s) => `${s.dow}|${s.hour}`));
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => (H[d] || []).length);
  const grid = days.map((d) => `<div class="hs-day"><h3>${DAY[d]}</h3><div class="hs-hours">${H[d].map((h) => {
    const key = `${d}|${h}`, taken = fill[key] || 0, full = taken >= CAPACITY && !chosen.has(key);
    return `<label><input type="checkbox" name="spot" value="${key}" ${chosen.has(key) ? 'checked' : ''} ${full ? 'disabled' : ''}><span>${formatHour(h).replace(':00', '')}<small>${full ? 'Full' : `${taken}/${CAPACITY} taken`}</small></span></label>`;
  }).join('')}</div></div>`).join('');
  const forTxt = st.mode === 'change' && !owner ? `for ${monthName(st.next)}` : st.mode === 'first' || owner ? 'starting now' : '';
  return `${CSS}<form method="post" action="${action}" id="hsf">
<p class="muted">Pick <b style="color:#fff">${st.need}</b> day${st.need === 1 ? '' : 's'} and time${st.need === 1 ? '' : 's'} ${forTxt}. ${esc(a.name.split(' ')[0])} is booked there every week, automatically. Each hour holds ${CAPACITY} athletes.</p>
<div class="hs-grid">${grid}</div>
<div class="hs-bar"><span class="muted" id="hsc">0 of ${st.need} picked</span><button class="btn">Save home spot${st.need === 1 ? '' : 's'}</button></div></form>
<script>(function(){var f=document.getElementById('hsf'),n=${st.need},c=document.getElementById('hsc');function u(){var k=f.querySelectorAll('input:checked');c.textContent=k.length+' of '+n+' picked';f.querySelectorAll('input[name=spot]').forEach(function(i){if(!i.checked&&!i.dataset.full)i.disabled=k.length>=n||i.hasAttribute('data-lock')})}
f.querySelectorAll('input[name=spot]').forEach(function(i){if(i.disabled)i.dataset.full=1;i.addEventListener('change',function(){if(i.checked){f.querySelectorAll('input[name=spot]:checked').forEach(function(o){if(o!==i&&o.value.split('|')[0]===i.value.split('|')[0])o.checked=false})}u()})});u()})();</script>`;
}

// The small "Home spot" card on the parent's schedule / athlete page
// Book page (approved sketch, Jan 2027): "Your weekly spot" card, or "Pick my weekly spot" when there's none yet
export async function weeklySpotCard(db, a) {
  const st = await spotState(db, a);
  if (st.mode === 'not-member') return '';
  const link = `/portal/athletes/${a.id}/spot`;
  if (st.mode === 'first') return `<div class="card" style="border:2px solid #60C9E7"><div class="bk-lab" style="color:#60C9E7">Your weekly spot</div><div style="font:500 22px/1.2 Oswald,sans-serif;text-transform:uppercase;margin:0 0 8px">Pick your days and times</div>
<p class="bk-p">Your ${a.plan}-session plan gets ${st.need} time${st.need === 1 ? '' : 's'} a week. We book them every week for you.</p><a class="bk-btn pri" style="margin:0" href="${link}">Pick my weekly spot</a></div>`;
  const D = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const boxes = st.current.map((x) => `<div style="flex:1;text-align:center;background:#101a1f;border:1px solid #22313a;border-radius:10px;padding:8px 4px"><div style="font-size:12px;color:#a8b6bd;font-weight:700">${D[x.dow]}</div><div style="font:500 20px Oswald,sans-serif">${formatHour(x.hour).replace(':00', '')}</div></div>`).join('');
  const nm = monthName(st.next);
  const line = st.mode === 'change' ? `Want different times? <a href="${link}">Change it for ${nm}</a> until the 25th.`
    : st.mode === 'wait' ? `Regulars choose first. You can change it for ${nm} from ${st.opens}.`
      : st.saved ? `${nm}: ${esc(spotsText(st.saved))}.` : `Want different times? Change it ${monthName(st.period).slice(0, 3)} 20–25 for ${nm}.`;
  return `<div class="card"><div class="bk-lab">Your weekly spot</div><div style="display:flex;gap:8px;margin:0 0 10px">${boxes}</div>
<div style="font-size:14px;color:#dfe8eb;line-height:1.5">Booked automatically every week of ${monthName(st.period)}.</div><div style="font-size:13px;color:#a8b6bd;margin-top:4px">${line}</div></div>`;
}
export { BK_CSS };

export async function homeSpotCard(db, a) {
  const st = await spotState(db, a);
  if (st.mode === 'not-member') return '';
  const link = `/portal/athletes/${a.id}/spot`;
  const now = st.current.length ? `<div style="font:700 20px Oswald,sans-serif;color:#60C9E7;margin:4px 0">${esc(spotsText(st.current))}</div>` : '';
  let line, btn = '';
  if (st.mode === 'first') { line = `Pick ${st.need} home spot${st.need === 1 ? '' : 's'}: same day and time every week, booked automatically.`; btn = `<a class="btn small" href="${link}">Pick home spot</a>`; }
  else if (st.mode === 'change') { line = st.saved ? `${monthName(st.next)}: ${esc(spotsText(st.saved) || 'none')}. You can still change it until the 25th.` : `Changes for ${monthName(st.next)} are open until the 25th${st.regular ? ' (regulars choose first, and you\'re a regular)' : ''}. Keep it or change it.`; btn = `<a class="btn small ${st.saved ? 'ghost' : ''}" href="${link}">Change for ${monthName(st.next)}</a>`; }
  else if (st.mode === 'wait') line = `Regulars choose first. You can change your home spot for ${monthName(st.next)} from ${st.opens}.`;
  else line = st.saved ? `${monthName(st.next)}: ${esc(spotsText(st.saved))}.` : `Same time every week. Changes open ${st.opens}.`;
  return `<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><h2 style="margin:0">Home spot</h2>${now}<p class="muted" style="margin:4px 0 0;font-size:14.5px">${line}</p></div>${btn}</div></div>`;
}

export async function spotPage(db, a) {
  const st = await spotState(db, a);
  if (!['first', 'change'].includes(st.mode)) return null;
  const fill = await spotFill(db, st.target, a.id);
  return `<h1>Home spot</h1>${spotPicker({ a, st, fill, action: `/portal/athletes/${a.id}/spot` })}`;
}

// "Change" page for one session: move it, or cancel (with a reason if 12+ hours ahead)
const BK_CSS = `<style>.bk-h1{margin:0 0 10px;font:700 26px/1.15 Oswald,sans-serif;text-transform:uppercase}.bk-p{font-size:15px;color:#dfe8eb;line-height:1.5;margin:0 0 14px}
.bk-g{display:grid;grid-template-columns:1fr 1fr;gap:8px}.bk-g form{margin:0}.bk-s{width:100%;background:#101a1f;border:1px solid #2a3a44;border-radius:10px;padding:10px 6px;text-align:center;color:#fff;cursor:pointer;font:inherit}
.bk-s small{display:block;font-size:12px;color:#a8b6bd;font-weight:700}.bk-s b{display:block;font:500 20px Oswald,sans-serif}.bk-s i{display:block;font-style:normal;font-size:11px;color:#4cd28a}
.bk-lab{font-size:12px;color:#a8b6bd;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin:0 0 10px}.bk-note{font-size:13px;color:#a8b6bd;text-align:center;line-height:1.5;margin:12px 0}
.bk-red{display:block;text-align:center;color:#ff7a7a;font-weight:600;font-size:15px;margin:14px 0 4px}.bk-warn{background:#1d1214;border:1px solid #5a2a2e;border-left:5px solid #ff7a7a;border-radius:12px;padding:14px;margin:0 0 14px}
.bk-warn b{display:block;font-size:16px;margin-bottom:4px}.bk-warn span{font-size:14px;color:#dfe8eb;line-height:1.5}.bk-btn{display:block;width:100%;box-sizing:border-box;text-align:center;border-radius:12px;padding:14px;font-weight:700;font-size:16px;text-decoration:none;margin:0 0 10px;cursor:pointer;font-family:inherit}
.bk-btn.pri{background:#60C9E7;color:#000;border:1px solid #60C9E7}.bk-btn.gh{background:none;color:#fff;border:1px solid #2a3a44}.bk-btn.rd{background:none;color:#ff7a7a;border:1px solid #ff7a7a}</style>`;

// Change a session (approved sketch, Jan 2027): move to another open time the same day, up to 4 hours before.
// ?cancel=1 shows the cancel screen: 12+ hours keeps the session (2 a month); less than 12 hours counts as used.
export async function manageBookingBody(db, b, a, { cancel = false } = {}) {
  const h = hoursUntil(b.date, b.hour);
  const dayLong = formatDate(b.date, { weekday: 'long' });
  const short = `${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour).replace(':00', '')}`;
  const shortH = esc(short).replace(/ (AM|PM)$/, '&nbsp;$1');
  const when = `${formatDate(b.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}`;
  const opts = await moveOptions(db, b);
  const late = h < CANCEL_HOURS;
  const back = `<p style="margin:0 0 10px"><a href="/portal/schedule?a=${b.athlete_id}" style="text-decoration:none">‹ Back</a></p>`;
  const slot = (s) => `<form method="post" action="/portal/bookings/${b.id}/move" data-book data-title="Move session" data-btn="Move it" data-name="${esc(a.name)}" data-when="${esc(formatHour(s.hour) + ' · ' + formatDate(s.date, { weekday: 'long', month: 'short', day: 'numeric' }))}" data-uses="Moves your ${esc(formatHour(b.hour))} session."><input type="hidden" name="date" value="${s.date}"><input type="hidden" name="hour" value="${s.hour}"><button class="bk-s"><small>${formatDate(s.date, { weekday: 'short' }).toUpperCase()}</small><b>${formatHour(s.hour).replace(':00', '')}</b><i>${s.left} spot${s.left === 1 ? '' : 's'}</i></button></form>`;
  if (cancel) {
    if (late) {
      const canMove = opts.slots.length > 0;
      return `${BK_CSS}${back}<h1 class="bk-h1" style="font-size:24px">Cancel ${shortH}?</h1>
<div class="bk-warn"><b>This session will count as used</b><span>It's less than 12 hours away, so the spot can't be given to someone else in time.</span></div>
${canMove ? `<a class="bk-btn pri" href="/portal/bookings/${b.id}">Move to another time today</a><p class="bk-note" style="margin-top:-4px">Up to ${MOVE_CUTOFF_HOURS} hours before the session.</p>` : ''}
<a class="bk-btn gh" href="/portal/schedule?a=${b.athlete_id}">Keep my session</a>
<form method="post" action="/portal/bookings/${b.id}/cancel" data-book data-title="Cancel session" data-btn="Cancel anyway" data-name="${esc(a.name)}" data-when="${esc(when)}" data-uses="This session counts as used." data-note="Late cancellations and no-shows count as a used session."><input type="hidden" name="late" value="1"><button class="bk-btn rd">Cancel anyway</button></form>`;
    }
    const left = RESCHEDULES_PER_MONTH - (await reschedulesUsed(db, b.athlete_id, b.period));
    const over = left <= 0 && b.source !== 'single';
    return `${BK_CSS}${back}<h1 class="bk-h1" style="font-size:24px">Cancel ${shortH}?</h1>
<p class="bk-p">${over ? `You've used your ${RESCHEDULES_PER_MONTH} cancellations this month, so this session will count as used.` : `You keep the session and book another day this month. <b style="color:#fff">${left} of ${RESCHEDULES_PER_MONTH} cancellations left this month.</b>`}</p>
<form class="card" method="post" action="/portal/bookings/${b.id}/cancel" data-book data-title="Cancel session" data-btn="${over ? 'Cancel anyway' : 'Yes, cancel'}" data-name="${esc(a.name)}" data-when="${esc(when)}" data-uses="${over ? 'This session counts as used.' : 'The session goes back to your balance.'}"><label for="reason">Why? (for example: travel game Saturday)</label><input id="reason" name="reason" required minlength="3" maxlength="200">
<div style="margin-top:14px"><button class="bk-btn ${over ? 'rd' : 'pri'}" style="margin:0">${over ? 'Cancel anyway' : 'Cancel and keep the session'}</button></div></form>
<a class="bk-btn gh" href="/portal/schedule?a=${b.athlete_id}">Keep my session</a>`;
  }
  const cancelLinks = `<a class="bk-red" href="/portal/bookings/${b.id}?cancel=1">Can't come at all? Cancel this session</a>`;
  if (opts.rule === 'cutoff') return `${BK_CSS}${back}<h1 class="bk-h1">Move ${shortH}</h1><div class="bk-warn"><b>It can't be moved anymore</b><span>It's less than ${MOVE_CUTOFF_HOURS} hours away and the coaches are preparing it.</span></div>${cancelLinks}`;
  if (opts.rule === 'moved') return `${BK_CSS}${back}<h1 class="bk-h1">Move ${shortH}</h1><div class="bk-warn"><b>This session was already moved</b><span>1 move per session. It can't move again.</span></div>${cancelLinks}`;
  if (opts.rule === 'off') return `${BK_CSS}${back}<h1 class="bk-h1">Move ${shortH}</h1><div class="bk-warn"><b>Moving is off</b><span>Text us at (786) 580-8385 if you need a change.</span></div>${cancelLinks}`;
  const wk = opts.rule === 'week';
  const range = wk ? `${formatDate(opts.mon, { month: 'short', day: 'numeric' })}–${formatDate(addDays(opts.mon, 5), { day: 'numeric' })}` : '';
  const byDay = {};
  for (const s of [...opts.slots, ...(opts.full || []).map((x) => ({ ...x, isFull: true }))]) (byDay[s.date] ||= []).push(s);
  for (const d of Object.keys(byDay)) byDay[d].sort((x, y) => x.hour - y.hour);
  const sp = await spotsOf(db, b.athlete_id);
  const spotTxt = sp.length ? ` Next week stays ${esc(spotsText(sp))}.` : '';
  const grid = Object.keys(byDay).sort().map((d) => `<div class="mvw-d"><b>${esc(formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' }))}</b><div class="mvw-g">${byDay[d].map((s) => s.isFull ? `<label><input type="radio" disabled><span class="full">${esc(formatHour(s.hour).replace(':00', ''))}</span></label>` : `<label><input type="radio" name="slot" value="${s.date}|${s.hour}" data-t="${esc(formatDate(s.date, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + formatHour(s.hour).replace(':00', ''))}"><span>${esc(formatHour(s.hour).replace(':00', ''))}</span></label>`).join('')}</div></div>`).join('');
  return `${BK_CSS}<style>.mvw{display:flex;flex-direction:column;gap:12px}.mvw-d{display:flex;flex-direction:column;gap:6px}.mvw-d b{font-size:14px}.mvw-g{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.mvw-g label{position:relative}.mvw-g input{position:absolute;opacity:0;pointer-events:none}.mvw-g span{display:block;text-align:center;padding:9px 0;border-radius:10px;border:1px solid #2a3a44;font-size:14px;font-weight:600;cursor:pointer}.mvw-g input:checked+span{background:#60C9E7;border-color:#60C9E7;color:#000}.mvw-g span.full{color:#4a5a63;border-style:dashed;cursor:default}.mvw-n{background:#101a1f;border:1px solid #22313a;border-left:5px solid #60C9E7;border-radius:12px;padding:12px;font-size:14px;line-height:1.5;color:#dfe8eb;margin:0 0 14px}.mvw-n b{color:#fff}</style>${back}<h1 class="bk-h1">Move ${shortH}</h1>
<p class="bk-p">${wk ? `Pick an open time this week (${esc(range)}).` : `Pick another open time on ${dayLong}. You can move up to ${MOVE_CUTOFF_HOURS} hours before the session.`}</p>
${opts.slots.length ? `<form method="post" action="/portal/bookings/${b.id}/move" id="mvw"><input type="hidden" name="date"><input type="hidden" name="hour"><div class="card"><div class="mvw">${grid}${opts.full && opts.full.length ? '<span style="font-size:12px;color:#8b9aa3">Dashed = full.</span>' : ''}</div></div>
<div class="mvw-n"><b>1 move per session.</b> It doesn't use a cancellation.${spotTxt}</div>
<button class="bk-btn pri" disabled>Pick a time</button></form>
<script>(function(){var f=document.getElementById('mvw'),b=f.querySelector('button');f.addEventListener('change',function(e){var v=e.target.value.split('|');f.date.value=v[0];f.hour.value=v[1];b.disabled=false;b.textContent='Move to '+e.target.dataset.t})})();</script>`
    : `<div class="card"><p class="muted" style="margin:0">No open times ${wk ? 'this week' : 'on ' + dayLong}.</p></div>`}${cancelLinks}`;
}

// Owner Today: families who move a lot (approved sketch "Move within the week": 4+ moves this month = yellow flag)
export async function movesWatchCard(db) {
  const per = currentPeriod();
  const rows = await all(db, `SELECT a.id, a.name, a.plan, a.sessions_allowed, SUM(COALESCE(b.moves, 0)) AS mv,
    (SELECT COUNT(*) FROM bookings x WHERE x.athlete_id = a.id AND x.period = ? AND x.status = 'cancelled' AND COALESCE(x.cancel_reason, '') NOT IN ${SYS} AND COALESCE(x.cancel_reason, '') NOT LIKE 'Given back%') AS cx
    FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.period = ? AND b.status IN ('booked','attended','no_show','late_cancel') GROUP BY a.id HAVING mv >= 4 ORDER BY mv DESC LIMIT 10`, per, per);
  if (!rows.length) return '';
  const short = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
  return `<div class="card" style="border-left:4px solid #f2c14e"><h2 style="margin-top:0">Watch</h2>${rows.map((r) => `<div class="row" style="justify-content:space-between;align-items:center;border-top:1px solid #1e242b;padding:10px 0;gap:10px"><span><b>${esc(short(r.name))} moved ${r.mv} times this month</b><br><span class="muted" style="font-size:14px">${r.sessions_allowed || r.plan || 0} sessions · ${r.mv} moves · ${r.cx} cancel${r.cx === 1 ? '' : 's'}</span></span><a class="btn small ghost" href="/coach/athletes/${r.id}#sessions">Open profile</a></div>`).join('')}<p class="muted" style="font-size:13px;margin:8px 0 0">Taking advantage? Turn off Move sessions in their Permissions.</p></div>`;
}
