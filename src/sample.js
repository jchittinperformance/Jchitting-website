// Test athletes for checking the Day list on the real site. Owner only.
// - 10 made-up athletes, parents with @sample.jchitting.com emails (no password, can't log in)
// - Booked on one open weekday 30+ days out, past the 21-day booking window, so no real family loses a spot
// - Written straight to the database: nothing emails, texts or notifies anyone
// - "Delete test athletes" removes them, their parents, bookings, notes, flags and pay requests
import { one, all, run } from './db.js';
import { addDays, hoursFor, nowLocal, formatDate } from './schedule.js';
import { deleteAthlete } from './antispam.js';

export const SAMPLE_DOMAIN = '@sample.jchitting.com';

const KIDS = [
  // name, age, level, status, plan, paid this month?, parent, hour, extras
  ['Mateo Rivera', 12, 'Travel', 'Active Member', 8, true, 'Carla Rivera', 0, { focus: 'Loading on time vs. velo', conf: 'parent' }],
  ['Diego Herrera', 14, 'High school', 'Active Member', 8, true, 'Luis Herrera', 0, { focus: 'Staying through the middle', rc: 1 }],
  ['Lucas Fernández', 10, 'Rec', 'Session by Session', null, false, 'Ana Fernández', 1, { first: 1 }],
  ['Santiago Pérez', 16, 'High school', 'Active Member', 12, false, 'Marta Pérez', 1, { focus: 'Two-strike approach' }],
  ['Andrés Morales', 13, 'Travel', 'Active Member', 8, true, 'Jorge Morales', 2, { conf: 'parent', focus: 'Hands to the ball', rc: 1, perf: 1 }],
  ['Gabriel Castillo', 11, 'Travel', 'Active Member', 4, false, 'Yesenia Castillo', 2, { pending: 1, focus: 'Rhythm in the load' }],
  ['Nicolás Vargas', 15, 'High school', 'Active Member', 12, true, 'Pedro Vargas', 3, { conf: 'coach', focus: 'Contact point out front', perf: 1, flag: 1 }],
  ['Emilio Torres', 9, 'Rec', 'Session by Session', null, false, 'Diana Torres', 3, { first: 1 }],
  ['Sebastián Díaz', 17, 'College prospect', 'Active Member', 8, true, 'Raúl Díaz', 4, { conf: 'parent', focus: 'Plan vs. lefties', rc: 1 }],
  ['Joaquín Ramos', 12, 'Travel', 'Active Member', 8, true, 'Lisa Ramos', 4, { focus: 'Lower half drive' }],
];

export async function sampleCount(db) {
  return (await one(db, `SELECT COUNT(*) AS n FROM athletes a JOIN users u ON u.id = a.parent_id WHERE u.email LIKE ?`, '%' + SAMPLE_DOMAIN)).n;
}

// The first Tue–Fri with open hours, 30+ days from today
function sampleDate() {
  let d = addDays(nowLocal().date, 30);
  for (let i = 0; i < 30; i++, d = addDays(d, 1)) {
    const wd = new Date(d + 'T12:00:00Z').getUTCDay();
    const h = hoursFor(d);
    if (wd >= 2 && wd <= 5 && h && h.length >= 5) return { date: d, hours: h };
  }
  return null;
}

export async function addSamples(db) {
  if (await sampleCount(db)) return { error: 'The test athletes are already there. Delete them first.' };
  const day = sampleDate();
  if (!day) return { error: 'No open day found for the test athletes.' };
  const { date } = day, hours = day.hours.slice(0, 5), period = date.slice(0, 7), prev = addDays(date, -7), prev2 = addDays(date, -14);
  for (const [i, [name, age, level, status, plan, paid, parent, hi, x]] of KIDS.entries()) {
    const u = await run(db, "INSERT INTO users (email, name, phone, pass_hash, pass_salt) VALUES (?, ?, ?, '-', '-')", `test${i + 1}${SAMPLE_DOMAIN}`, parent, `(000) 555-01${String(i).padStart(2, '0')}`);
    const pid = u.meta.last_row_id;
    const a = await run(db, 'INSERT INTO athletes (parent_id, name, age, level, status, plan, plan_rate, period, reviewed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)', pid, 'TEST · ' + name, age, level, status, plan, plan ? 40 : null, paid ? period : null);
    const id = a.meta.last_row_id, hour = hours[hi];
    if (x.rc) await run(db, 'UPDATE athletes SET rc_until = ? WHERE id = ?', addDays(date, 30), id);
    if (x.perf) await run(db, 'UPDATE athletes SET perf_until = ? WHERE id = ?', addDays(date, 30), id);
    if (!x.first) for (const d of [prev2, prev]) await run(db, "INSERT INTO bookings (athlete_id, date, hour, status, source, period) VALUES (?, ?, ?, 'attended', ?, ?)", id, d, hour, plan ? 'plan' : 'single', d.slice(0, 7));
    if (x.focus) await run(db, "INSERT INTO notes (athlete_id, date, coach, worked_on) VALUES (?, ?, 'JC', ?)", id, prev, x.focus);
    await run(db, "INSERT INTO bookings (athlete_id, date, hour, status, source, period, confirmed_at, confirmed_by) VALUES (?, ?, ?, 'booked', ?, ?, ?, ?)", id, date, hour, plan ? 'plan' : 'single', period, x.conf ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, x.conf || null);
    if (x.pending) await run(db, "INSERT INTO pay_requests (athlete_id, item, amount, method) VALUES (?, 'plan', 16000, 'zelle')", id);
    if (x.flag) await run(db, "INSERT INTO flags (athlete_id, kind, note, coach) VALUES (?, 'injury', 'Test flag: sore wrist', 'JC')", id);
  }
  return { date, label: formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }) };
}

export async function deleteSamples(env, db) {
  const rows = await all(db, 'SELECT a.id FROM athletes a JOIN users u ON u.id = a.parent_id WHERE u.email LIKE ?', '%' + SAMPLE_DOMAIN);
  let n = 0;
  for (const r of rows) {
    await run(db, 'DELETE FROM pay_requests WHERE athlete_id = ?', r.id); // only test requests, never confirmed
    const res = await deleteAthlete(env, db, r.id);
    if (!res.error) n++;
  }
  await run(db, 'DELETE FROM users WHERE email LIKE ? AND is_coach = 0', '%' + SAMPLE_DOMAIN);
  return n;
}

export async function sampleCard(db) {
  const n = await sampleCount(db);
  const b = n ? await one(db, "SELECT MAX(b.date) AS d FROM bookings b JOIN athletes a ON a.id = b.athlete_id JOIN users u ON u.id = a.parent_id WHERE u.email LIKE ? AND b.status = 'booked'", '%' + SAMPLE_DOMAIN) : null;
  return `<div class="card"><h2>Test athletes</h2><p class="muted" style="font-size:14px">Adds 10 made-up athletes on one day more than 30 days out, so you can check the Day list. Nobody gets a message, and real families can't book that far ahead, so no spots are taken.</p>
${n ? `<p style="margin:8px 0">${n} test athletes are in.${b && b.d ? ` <a href="/coach/plans?d=${b.d}">Open their Plans</a> · <a href="/coach/day?d=${b.d}">Day list</a> · <a href="/coach/screen?date=${b.d}">Screen</a>` : ''}</p><form method="post" action="/coach/settings/samples-delete" onsubmit="return confirm('Delete all test athletes?')"><button class="btn small" style="background:#b3261e;border-color:#b3261e;color:#fff">Delete test athletes</button></form>`
    : '<form method="post" action="/coach/settings/samples"><button class="btn small">Add 10 test athletes</button></form>'}</div>`;
}
