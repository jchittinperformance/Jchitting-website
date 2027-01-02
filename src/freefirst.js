// New families: free first session + Swing Assessment (approved sketch "New family: free session + assessment", Jan 2 2027)
// - Sign up asks "Has your athlete trained at JC Hitting Performance before?" (Yes, current or past client / No, first time).
// - First time → one free full session at any open time in the next 7 days; the coach assesses the swing while they train.
// - The site checks the roster: same phone, or same athlete name + birth date → no free session (they see the plans).
//   Same name only → JC decides on Today (Keep free / Cancel free).
// - Max 1 new kid per hour, never a member's spot (only open places), weekly limit in Settings (starts at 6).
// - One per athlete. No-show or late cancel = used. After the session JC sends the plan; the family taps "Start this plan".
import { one, all, run, many } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, mondayOf, formatDate, formatHour, hoursFor, closedSet, isClosed, slotCounts, CAPACITY, hoursUntil, periodOf, PLANS, SINGLE_PRICE as SINGLE } from './schedule.js';
import { alertParentOf, bookedNotice } from './alerts.js';

export const FREE_DAYS = 7;
const digits = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const USED = "('booked','attended','no_show','late_cancel')";

export async function weeklyLimit(db) {
  const r = await one(db, "SELECT value FROM settings WHERE key = 'free_weekly_limit'");
  const n = parseInt(r && r.value, 10);
  return Number.isFinite(n) && n >= 0 ? n : 6;
}

// Called right after sign-up (and when a parent adds an athlete). firstTime: true = "No, first time".
export async function classifyNew(db, athleteId, firstTime, parentPhone) {
  const a = await one(db, 'SELECT id, name, dob FROM athletes WHERE id = ?', athleteId);
  if (!a) return;
  if (!firstTime) { await run(db, "UPDATE athletes SET first_time = 0, free_status = 'returning' WHERE id = ?", a.id); return; }
  const ph = digits(parentPhone);
  const name = String(a.name || '').trim().toLowerCase();
  const exact = await one(db, `SELECT a2.id, a2.name FROM athletes a2 LEFT JOIN users u ON u.id = a2.parent_id WHERE a2.id <> ? AND (
      (? <> '' AND (a2.phone_digits = ? OR substr(replace(replace(replace(replace(COALESCE(u.phone,''),'-',''),' ',''),'(',''),')',''), -10) = ?))
      OR (? <> '' AND lower(trim(a2.name)) = ? AND a2.dob = ?)) LIMIT 1`, a.id, ph, ph, ph, a.dob || '', name, a.dob || '');
  if (exact) { await run(db, "UPDATE athletes SET first_time = 1, free_status = 'blocked', free_note = ? WHERE id = ?", `Matches ${exact.name} (#${exact.id})`, a.id); return; }
  const close = name ? await one(db, 'SELECT id, name FROM athletes WHERE id <> ? AND lower(trim(name)) = ? LIMIT 1', a.id, name) : null;
  if (close) { await run(db, "UPDATE athletes SET first_time = 1, free_status = 'review', free_note = ? WHERE id = ?", `Same name as ${close.name} (#${close.id}), different phone and birth date`, a.id); return; }
  await run(db, "UPDATE athletes SET first_time = 1, free_status = 'new', free_note = NULL WHERE id = ?", a.id);
}

// Has this athlete used (or booked) the free session?
export const freeBooking = (db, a) => one(db, `SELECT * FROM bookings WHERE athlete_id = ? AND source = 'free' AND status IN ${USED} ORDER BY date, hour LIMIT 1`, a.id);
export async function freeEligible(db, a) {
  if (!a || a.online || a.status === 'Active Member') return false;
  if (!['new', 'review', 'kept'].includes(a.free_status)) return false;
  return !(await freeBooking(db, a));
}

// Open times for the free session: next 7 days, open places only, 1 new kid per hour, weekly limit
export async function freeSlots(db) {
  const n = nowLocal(), from = n.date, to = addDays(n.date, FREE_DAYS);
  const [counts, closed, frees, limit] = await Promise.all([
    slotCounts(db, from, to), closedSet(db, from, to),
    all(db, `SELECT date, hour FROM bookings WHERE source = 'free' AND status IN ${USED} AND date BETWEEN ? AND ?`, mondayOf(from), addDays(mondayOf(to), 6)),
    weeklyLimit(db),
  ]);
  const freeHour = new Set(frees.map((f) => `${f.date}|${f.hour}`));
  const perWeek = {};
  for (const f of frees) perWeek[mondayOf(f.date)] = (perWeek[mondayOf(f.date)] || 0) + 1;
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const weekFull = (perWeek[mondayOf(d)] || 0) >= limit;
    for (const h of hoursFor(d)) {
      if (hoursUntil(d, h) < 2 || isClosed(closed, d, h)) continue;
      const key = `${d}|${h}`;
      const full = weekFull || freeHour.has(key) || (counts[key] || 0) >= CAPACITY;
      out.push({ date: d, hour: h, full });
    }
  }
  return out;
}

const CSS = `<style>.ff-tag{font-size:12px;font-weight:700;color:#000;background:#4cd28a;border-radius:8px;padding:3px 8px}.ff-h{margin:8px 0 0;font-family:Oswald,sans-serif;font-size:24px;line-height:1.15}
.ff-p{font-size:14px;color:#dfe8eb;margin:6px 0 0;line-height:1.5}.ff-box{background:#11181c;border:1px solid #22313a;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:12px;margin:14px 0}
.ff-d{display:flex;flex-direction:column;gap:6px}.ff-d small{font-size:13px;color:#8b9aa3}.ff-g{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.ff-g label{position:relative}.ff-g input{position:absolute;opacity:0;pointer-events:none}
.ff-g span{display:block;text-align:center;padding:9px 0;border-radius:10px;border:1px solid #2a3a44;font-size:14px;font-weight:600;cursor:pointer}.ff-g input:checked+span{background:#60C9E7;border-color:#60C9E7;color:#000}
.ff-g span.full{color:#4a5a63;border-style:dashed;cursor:default}.ff-n{font-size:13px;color:#8b9aa3;line-height:1.5;margin:0 0 14px}
.ff-go{display:block;width:100%;text-align:center;background:#60C9E7;color:#000;border:0;border-radius:12px;padding:15px;font:inherit;font-weight:700;font-size:17px;cursor:pointer}.ff-go:disabled{opacity:.5;cursor:default}</style>`;
const hh = (h) => formatHour(h).replace(':00', '');

// Family: the free first session screen (Sessions tab)
export async function freeBlock(db, a) {
  const first = esc(String(a.name || '').split(' ')[0]);
  const slots = await freeSlots(db);
  const byDay = {};
  for (const s of slots) (byDay[s.date] ||= []).push(s);
  const days = Object.keys(byDay).sort().filter((d) => byDay[d].some((s) => !s.full));
  const grid = days.map((d) => `<div class="ff-d"><small>${esc(formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' }))}</small><div class="ff-g">${byDay[d].map((s) => s.full
    ? `<label><input type="radio" disabled><span class="full">${hh(s.hour)}</span></label>`
    : `<label><input type="radio" name="slot" value="${s.date}|${s.hour}" data-t="${esc(formatDate(s.date, { weekday: 'short' }) + ' ' + hh(s.hour))}"><span>${hh(s.hour)}</span></label>`).join('')}</div></div>`).join('');
  return `${CSS}<div><span class="ff-tag">FREE</span><h1 class="ff-h">FREE FIRST SESSION + SWING ASSESSMENT</h1>
<p class="ff-p">A full training session. While ${first} trains, the coach assesses the swing. You leave with a plan.</p></div>
${days.length ? `<form method="post" action="/portal/athletes/${a.id}/free" id="ff"><input type="hidden" name="date"><input type="hidden" name="hour"><div class="ff-box"><b style="font-size:14px">Pick any open time · next ${FREE_DAYS} days</b>${grid}${slots.some((s) => s.full) ? '<span style="font-size:12px;color:#8b9aa3">Dashed = full.</span>' : ''}</div>
<p class="ff-n">One free first session per athlete. Booked means booked: we remind you at 8 AM that day. No-show: no free session.</p>
<button class="ff-go" disabled>Pick a time</button></form>
<script>(function(){var f=document.getElementById('ff'),b=f.querySelector('button');f.addEventListener('change',function(e){var v=e.target.value.split('|');f.date.value=v[0];f.hour.value=v[1];b.disabled=false;b.textContent='Book my free session · '+e.target.dataset.t})})();</script>`
    : `<div class="ff-box"><span>No free times open in the next ${FREE_DAYS} days. Text us at <a href="sms:+17865808385">(786) 580-8385</a> and we'll find one.</span></div>`}`;
}

export async function bookFree(db, a, f) {
  if (!(await freeEligible(db, a))) throw new Error('The free first session is for new athletes, one per athlete.');
  const date = String(f.get('date') || ''), hour = parseInt(f.get('hour'), 10);
  const ok = (await freeSlots(db)).find((s) => s.date === date && s.hour === hour && !s.full);
  if (!ok) throw new Error('That time is no longer open. Pick another one.');
  const ins = await run(db, "INSERT INTO bookings (athlete_id, date, hour, source, period, confirmed_at) VALUES (?, ?, ?, 'free', ?, datetime('now'))", a.id, date, hour, periodOf(date));
  await bookedNotice(db, a.id, { id: ins?.meta?.last_row_id || (await one(db, "SELECT MAX(id) AS id FROM bookings WHERE athlete_id = ? AND source = 'free'", a.id)).id, date, hour }, 'free');
  return `Booked ✓ Free first session · ${formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${hh(hour)}. No need to confirm.`;
}

// Family: plan cards (returning families and after the free session) — sketch screen 3
export function planCards(a, { welcome = false, recommended = 0, payAttr = () => '' } = {}) {
  const rec = recommended || 8;
  const step = (i, l, on) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px"><span style="width:30px;height:30px;border-radius:50%;border:2px solid ${on ? '#60C9E7' : '#2a3a44'};${on ? 'background:#60C9E7;color:#000;' : 'color:#8b9aa3;'}display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px">${i}</span><span style="font-size:12px;color:${on ? '#fff' : '#8b9aa3'}">${l}</span></div>`;
  // Same square cards as before (JC, Jan 2 2027)
  const card = ([n, r]) => `<form method="post" action="/portal/athletes/${a.id}/plan" class="card" style="margin:0"${payAttr('plan' + n)}><input type="hidden" name="plan" value="${n}">${recommended && +n === recommended ? '<span style="display:inline-block;font-size:11px;font-weight:700;color:#000;background:#60C9E7;border-radius:8px;padding:3px 8px">Recommended</span>' : ''}<h3>${n / 4}x week</h3><p class="stat">$${n * r}</p><p class="muted">${n} sessions / month<br>$${r} per session</p><button class="btn" style="width:100%">Choose plan</button></form>`;
  const single = `<form method="post" action="/portal/athletes/${a.id}/single" class="card" style="margin:0"${payAttr('single')}><h3>Single session</h3><p class="stat">$${SINGLE}</p><p class="muted">Pay as you go<br>Notes included, no training plan</p><button class="btn ghost" style="width:100%">Buy one session</button></form>`;
  return `<div id="plans" style="display:flex;flex-direction:column;gap:14px;margin:0 0 14px">${welcome ? `<div><h1 style="margin:0;font-family:Oswald,sans-serif;font-size:26px">WELCOME BACK, ${esc(String(a.name || '').split(' ')[0].toUpperCase())}</h1><div style="font-size:14px;color:#8b9aa3;margin-top:4px">Pick a plan, then your weekly spot.</div></div>` : ''}
<div style="display:flex;gap:4px">${step(1, 'Pick a plan', true)}${step(2, 'Pick your spot')}${step(3, 'Pay')}</div>
<p class="muted" style="margin:0">Monthly plans include a personal training plan. Single sessions include notes only.</p>
<style>.pgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.pgrid .card{margin:0;padding:14px 12px;display:flex;flex-direction:column;text-align:center}.pgrid h3{margin:4px 0 0;font-size:16px}.pgrid .stat{margin:6px 0;font-size:30px}.pgrid .muted{font-size:12px;margin:0 0 10px;flex:1}.pgrid .btn{padding:10px 6px;font-size:13px}@media (min-width:700px){.pgrid{grid-template-columns:repeat(4,1fr)}}</style>
<div class="pgrid">${Object.entries(PLANS).map(card).join('')}${single}</div>
<p class="muted" style="font-size:14px;margin:0">Joining mid-month? You pay only the sessions left.</p>
${welcome && a.free_status !== 'new' ? '<div style="font-size:13px;color:#8b9aa3">No free assessment for returning athletes.</div>' : ''}</div>`;
}

// Owner Today: free first sessions this week
export async function freeOwnerCard(db) {
  const n = nowLocal(), mon = mondayOf(n.date), sat = addDays(mon, 5);
  const [rows, limit, review] = await Promise.all([
    all(db, `SELECT b.id, b.date, b.hour, a.id AS aid, a.name, a.level, a.free_status, a.free_note FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.source = 'free' AND b.status IN ${USED} AND b.date BETWEEN ? AND ? ORDER BY b.date, b.hour`, mon, sat),
    weeklyLimit(db),
    all(db, `SELECT a.id AS aid, a.name, a.level, a.free_status, a.free_note, b.date, b.hour FROM athletes a LEFT JOIN bookings b ON b.athlete_id = a.id AND b.source = 'free' AND b.status = 'booked' WHERE a.free_status = 'review' AND (b.id IS NULL OR b.date < ? OR b.date > ?) ORDER BY a.id DESC LIMIT 10`, mon, sat),
  ]);
  if (!rows.length && !review.length) return '';
  const short = (nm) => { const p = String(nm || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
  const when = (r) => r.date ? `${formatDate(r.date, { weekday: 'short' })} ${hh(r.hour)}` : 'not booked yet';
  const btns = (r) => `<span class="row" style="gap:6px;flex-wrap:nowrap"><form class="inline" method="post" action="/coach/free/${r.aid}/keep"><button class="btn small ghost" style="white-space:nowrap">Keep free</button></form><form class="inline" method="post" action="/coach/free/${r.aid}/cancel" onsubmit="return confirm('Cancel the free session? They will see the plans instead.')"><button class="btn small" style="white-space:nowrap">Cancel free</button></form></span>`;
  const line = (r) => r.free_status === 'review'
    ? `<div style="background:#1f1a0e;border:1px solid #5a4a1c;border-left:5px solid #f2c14e;border-radius:12px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;margin:8px 0"><span><b>${esc(short(r.name))} · ${when(r)}</b><br><span style="font-size:13px;color:#dfe8eb">Said "first time". ${esc(r.free_note || '')}</span></span>${btns(r)}</div>`
    : `<div style="background:#11181c;border:1px solid #22313a;border-radius:12px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;margin:8px 0"><span><b><a href="/coach/athletes/${r.aid}">${esc(short(r.name))}</a> · ${when(r)}</b><br><span class="muted" style="font-size:13px">${esc(r.level || 'New athlete')} · no match</span></span><span style="font-size:12px;font-weight:700;color:#000;background:#4cd28a;border-radius:8px;padding:3px 8px">NEW ✓</span></div>`;
  return `<div class="card"><h2 style="margin-top:0">Free first sessions · this week · ${rows.length} of ${limit}</h2>${rows.map(line).join('')}${review.map(line).join('')}
<p class="muted" style="font-size:13px;margin:8px 0 0">Any open time, max 1 new kid per hour, never a member's spot. Weekly limit in Settings.</p></div>`;
}

export async function freeAction(db, aid, action) {
  const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', aid);
  if (!a) return redirect('/coach');
  if (action === 'keep') { await run(db, "UPDATE athletes SET free_status = 'kept' WHERE id = ?", a.id); return redirect('/coach?msg=' + encodeURIComponent(`${a.name}: free session kept.`)); }
  await many(db, [
    ["UPDATE athletes SET free_status = 'blocked' WHERE id = ?", a.id],
    ["UPDATE bookings SET status = 'cancelled', cancel_reason = 'Free session: returning athlete', cancelled_at = datetime('now') WHERE athlete_id = ? AND source = 'free' AND status = 'booked'", a.id],
  ]);
  await alertParentOf(db, a.id, { kind: 'changed', title: 'Welcome back!', body: 'The free first session is for new athletes. Pick a plan to book your sessions.', label: 'See plans', url: `/portal?a=${a.id}#plans`, key: `ffx-${a.id}` });
  return redirect('/coach?msg=' + encodeURIComponent(`${a.name}: free session cancelled. They see the plans now.`));
}

// After the session: JC sends the plan (2 lines + recommended plan) → family taps "Start this plan"
export function sendPlanForm(a) {
  return `<div class="card" style="border-left:4px solid #4cd28a"><h2 style="margin-top:0">Send the plan</h2><p class="muted" style="margin-top:0">After the free session: 2 lines for the family and the plan you recommend.</p>
<form method="post" action="/coach/athletes/${a.id}/sendplan"><label for="sp-t">What you saw and the goal</label><textarea id="sp-t" name="text" rows="3" maxlength="300" required placeholder="Late on time, hands drift. Goal: on time to attack, hands inside."></textarea>
<label for="sp-p">Recommended</label><select id="sp-p" name="plan">${Object.keys(PLANS).map((n) => `<option value="${n}" ${+n === 8 ? 'selected' : ''}>${n / 4}× a week (${n} sessions a month)</option>`).join('')}</select>
<label for="sp-w">For how long</label><select id="sp-w" name="weeks">${[4, 8, 12].map((w) => `<option value="${w}" ${w === 8 ? 'selected' : ''}>${w} weeks</option>`).join('')}</select>
<div style="margin-top:12px"><button class="btn">Send plan</button></div></form></div>`;
}
export async function sendPlan(db, a, f) {
  const text = String(f.get('text') || '').trim().slice(0, 300), plan = PLANS[f.get('plan')] ? +f.get('plan') : 8, weeks = [4, 8, 12].includes(+f.get('weeks')) ? +f.get('weeks') : 8;
  if (!text) throw new Error('Write what you saw and the goal.');
  await run(db, 'UPDATE athletes SET rec_plan = ? WHERE id = ?', plan, a.id);
  await alertParentOf(db, a.id, { kind: 'report', title: 'Your plan from JC', body: `${String(a.name).split(' ')[0]}: ${text} Recommended: ${plan / 4}× a week for ${weeks} weeks.`, label: 'Start this plan', url: `/portal?a=${a.id}#plans`, key: `plan-${a.id}-${Date.now()}` });
  return `Plan sent to ${a.name}'s family.`;
}

// Settings: weekly limit of free first sessions
export async function freeSettingsCard(db) {
  const n = await weeklyLimit(db);
  return `<div class="card"><h2>Free first sessions</h2><p class="muted" style="margin-top:0">New athletes get one free session + Swing Assessment at any open time (max 1 new kid per hour). How many a week?</p>
<form method="post" action="/coach/settings/free" class="row" style="align-items:center;gap:10px"><input name="limit" type="number" min="0" max="40" value="${n}" style="width:100px"><span class="muted">a week (0 = off)</span><button class="btn small">Save</button></form></div>`;
}
export async function saveFreeSettings(db, f) {
  const n = Math.max(0, Math.min(40, parseInt(f.get('limit'), 10) || 0));
  await run(db, "INSERT INTO settings (key, value) VALUES ('free_weekly_limit', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(n));
  return redirect('/coach/settings?msg=' + encodeURIComponent(`Free first sessions: ${n} a week.`));
}
