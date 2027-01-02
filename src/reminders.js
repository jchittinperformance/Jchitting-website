// Payment reminders for the prepaid monthly plan. Runs once a day (cron in wrangler.jsonc).
// - 7 days before the 1st: every active member (card: "charged on the 1st"; cash/Zelle: "due the 1st–5th")
// - the 1st and the 4th: cash/Zelle members who haven't paid this month yet
// OFF until JC turns it on in Settings. Channels: email (PARENT_EMAILS = "on") and text (Twilio) via parentAlert;
// the Pay tab always shows the same information. WhatsApp and app notifications come later.
import { one, all, run, getSetting, setSetting } from './db.js';
import { esc, redirect } from './html.js';
import { nowLocal, addDays, periodOf, monthEnd, formatDate, PLANS, PAY_BY_DAY } from './schedule.js';
import { parentAlert } from './mail.js';

const nextP = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const price = (a) => { const n = a.next_plan || a.plan; return n && PLANS[n] ? n * PLANS[n] : (a.plan || 0) * (a.plan_rate || 0); };
const mon = (p, d) => formatDate(`${p}-${d}`, { month: 'long', day: 'numeric' });

// Who gets which reminder on a given day (nothing is sent here)
export async function remindersFor(db, now = nowLocal()) {
  const per = periodOf(now.date), next = nextP(per);
  const out = [];
  if (now.date === addDays(monthEnd(per), -6)) {
    const rows = await all(db, "SELECT id, parent_id, name, plan, plan_rate, next_plan, stripe_subscription_id FROM athletes WHERE status = 'Active Member' AND plan IS NOT NULL AND cancel_at IS NULL");
    for (const a of rows) out.push({ a, kind: 'week', period: next, subject: `${a.name}: ${formatDate(next + '-01', { month: 'long' })} plan`,
      text: a.stripe_subscription_id ? `Your card will be charged $${price(a)} on ${mon(next, '01')} for ${a.name}'s plan.` : `${a.name}'s plan for ${formatDate(next + '-01', { month: 'long' })} is $${price(a)}. Pay by cash or Zelle between ${mon(next, '01')} and ${mon(next, '05')}.` });
  }
  if (now.day === 1 || now.day === PAY_BY_DAY - 1) {
    const rows = await all(db, "SELECT id, parent_id, name, plan, plan_rate, next_plan FROM athletes WHERE status = 'Active Member' AND plan IS NOT NULL AND cancel_at IS NULL AND stripe_subscription_id IS NULL AND (period IS NULL OR period < ?)", per);
    for (const a of rows) out.push({ a, kind: now.day === 1 ? 'first' : 'last', period: per, subject: now.day === 1 ? `${a.name}: payment due by the 5th` : `${a.name}: last day to pay is tomorrow`,
      text: now.day === 1 ? `${a.name}'s plan for ${formatDate(per + '-01', { month: 'long' })} is $${price(a)}. Pay by cash or Zelle by ${mon(per, '05')} to keep booking.` : `Tomorrow (${mon(per, '05')}) is the last day to pay $${price(a)} for ${a.name}'s plan. From the 6th, booking pauses until it's paid.` });
  }
  return out;
}

export async function runReminders(env, now = nowLocal()) {
  const db = env.DB;
  await run(db, 'CREATE TABLE IF NOT EXISTS reminder_log (id INTEGER PRIMARY KEY AUTOINCREMENT, athlete_id INTEGER NOT NULL, period TEXT NOT NULL, kind TEXT NOT NULL, sent_at TEXT NOT NULL DEFAULT (datetime(\'now\')), UNIQUE(athlete_id, period, kind))');
  const list = await remindersFor(db, now);
  if ((await getSetting(db, 'pay_reminders')) !== 'on') return { sent: 0, due: list.length, off: true };
  let sent = 0;
  for (const r of list) {
    const done = await one(db, 'SELECT 1 FROM reminder_log WHERE athlete_id = ? AND period = ? AND kind = ?', r.a.id, r.period, r.kind);
    if (done) continue;
    await run(db, 'INSERT OR IGNORE INTO reminder_log (athlete_id, period, kind) VALUES (?, ?, ?)', r.a.id, r.period, r.kind);
    await parentAlert(db, r.a.parent_id, r.subject, r.text);
    sent++;
  }
  return { sent, due: list.length };
}

// Owner Settings card: on/off, which channels work, and a preview of the next reminders
export async function remindersCard(db, env) {
  const on = (await getSetting(db, 'pay_reminders')) === 'on';
  const now = nowLocal(), per = periodOf(now.date);
  const days = [addDays(monthEnd(per), -6), `${nextP(per)}-01`, `${nextP(per)}-0${PAY_BY_DAY - 1}`].filter((d) => d >= now.date);
  const thisMonth = [`${per}-01`, `${per}-0${PAY_BY_DAY - 1}`].filter((d) => d >= now.date);
  const upcoming = [...thisMonth, ...days].slice(0, 3);
  const preview = [];
  for (const d of upcoming) { const list = await remindersFor(db, { date: d, day: +d.slice(8) }); preview.push(`<li><b>${formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}</b>: ${list.length ? `${list.length} famil${list.length === 1 ? 'y' : 'ies'}` : 'nobody'}${list[0] ? ` <span class="muted">· e.g. "${esc(list[0].text)}"</span>` : ''}</li>`); }
  const ch = [['Email', env.PARENT_EMAILS === 'on'], ['Text message', !!(env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_FROM)], ['WhatsApp', false], ['App notification', false]];
  return `<div class="card" id="reminders"><h2>Payment reminders</h2>
<p class="muted" style="font-size:14px;margin-top:0">7 days before the 1st (every member), then on the 1st and the 4th (cash/Zelle members who haven't paid). The Pay tab always shows the same information.</p>
<form method="post" action="/coach/settings/reminders" class="row" style="align-items:center;gap:12px;margin:0 0 12px"><b style="font-size:16px">${on ? 'On' : 'Off'}</b><input type="hidden" name="on" value="${on ? '' : 'on'}"><button class="btn small ${on ? 'ghost' : ''}">${on ? 'Turn off' : 'Turn on'}</button></form>
<p style="margin:0 0 6px;font-size:14px"><b>Channels:</b> ${ch.map(([n, ok]) => `${n} ${ok ? '<span style="color:#4cd28a">ready</span>' : '<span class="muted">not set up yet</span>'}`).join(' · ')}</p>
<ul style="margin:8px 0 0;padding-left:18px;font-size:14px;line-height:1.6">${preview.join('')}</ul></div>`;
}

export async function saveReminders(db, f) {
  await setSetting(db, 'pay_reminders', f.get('on') === 'on' ? 'on' : 'off');
  return redirect('/coach/settings?msg=' + encodeURIComponent(f.get('on') === 'on' ? 'Payment reminders are on.' : 'Payment reminders are off.') + '#reminders');
}
