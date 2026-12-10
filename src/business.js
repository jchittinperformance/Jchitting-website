// Owner-only Business page: money, members, sessions, growth. Coaches never see this.
import { one, all, run } from './db.js';
import { esc, redirect } from './html.js';
import { currentPeriod, formatDate, formatHour, hoursFor, addDays, nowLocal, CAPACITY } from './schedule.js';
import { ONLINE } from './online.js';

const money = (cents) => '$' + Math.round((cents || 0) / 100).toLocaleString('en-US');
const KIND = { plan: 'Membership', renewal: 'Membership renewal', extra: 'Extra session', single: 'Single session', blueprint: 'Swing Blueprint', online: 'Online Pro', 'online renewal': 'Online Pro renewal', other: 'Other' };
const METHODS = { card: 'Card', cash: 'Cash', zelle: 'Zelle', other: 'Other' };
const kindName = (k) => KIND[k] || k;
const prevMonth = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const nextMonth = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

export async function recordPayment(db, f, back) {
  const athleteId = +f.get('athlete_id');
  const dollars = Number(String(f.get('amount') || '').replace(/[$,\s]/g, ''));
  const method = METHODS[f.get('method')] && f.get('method') !== 'card' ? f.get('method') : 'cash';
  const kind = KIND[f.get('kind')] ? f.get('kind') : 'other';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get('date'))) ? String(f.get('date')) : nowLocal().date;
  const sep = back.includes('?') ? '&' : '?';
  if (!athleteId || !(await one(db, 'SELECT id FROM athletes WHERE id = ?', athleteId))) return redirect(`${back}${sep}err=` + encodeURIComponent('Choose an athlete.'));
  if (!(dollars > 0 && dollars < 100000)) return redirect(`${back}${sep}err=` + encodeURIComponent('Enter the amount paid.'));
  await run(db, 'INSERT INTO payments (athlete_id, kind, amount, method, note, created_at) VALUES (?, ?, ?, ?, ?, ?)', athleteId, kind, Math.round(dollars * 100), method, String(f.get('note') || '').slice(0, 200), `${date} 12:00:00`);
  return redirect(`${back}${sep}msg=` + encodeURIComponent(`Recorded ${money(dollars * 100)} (${METHODS[method]}).`));
}

export function paymentForm(athletes, back, athleteId) {
  return `<form method="post" action="/coach/payments"><input type="hidden" name="back" value="${esc(back)}">
${athleteId ? `<input type="hidden" name="athlete_id" value="${athleteId}">` : `<label>Athlete</label><select name="athlete_id" required><option value="">Choose athlete</option>${athletes.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>`}
<div class="row"><div style="flex:1;min-width:110px"><label>Amount ($)</label><input name="amount" inputmode="decimal" placeholder="60" required></div>
<div style="flex:1;min-width:120px"><label>Method</label><select name="method"><option value="cash">Cash</option><option value="zelle">Zelle</option><option value="other">Other</option></select></div>
<div style="flex:1;min-width:150px"><label>For</label><select name="kind"><option value="plan">Membership</option><option value="single">Single session</option><option value="extra">Extra session</option><option value="blueprint">Swing Blueprint</option><option value="online">Online Pro</option><option value="other">Other</option></select></div>
<div style="flex:1;min-width:150px"><label>Date</label><input name="date" type="date" value="${nowLocal().date}"></div></div>
<label>Note (optional)</label><input name="note" maxlength="200">
<div style="margin-top:14px"><button class="btn small">Record payment</button></div></form>
<p class="muted" style="font-size:14px">Card payments are recorded automatically. Use this for cash and Zelle. To also give sessions, use +1 session on the athlete's page.</p>`;
}

export async function athletePayments(db, athleteId) {
  const rows = await all(db, 'SELECT * FROM payments WHERE athlete_id = ? ORDER BY created_at DESC, id DESC LIMIT 30', athleteId);
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Payments</h2><span class="muted">Total ${money(total)}</span></div>
${rows.length ? `<div class="scroll"><table><tbody>${rows.map((r) => `<tr><td>${formatDate(String(r.created_at).slice(0, 10))}</td><td>${esc(kindName(r.kind))}</td><td class="muted">${esc(METHODS[r.method || 'card'] || r.method)}</td><td style="text-align:right">${money(r.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No payments yet.</p>'}
<details style="margin-top:12px"><summary style="cursor:pointer;color:#60C9E7;font-weight:600">+ Record cash or Zelle payment</summary>${paymentForm([], `/coach/athletes/${athleteId}`, athleteId)}</details></div>`;
}

export async function businessPage(db, P, q) {
  const cur = currentPeriod();
  let p = String(q.get('m') || cur);
  if (!/^\d{4}-\d{2}$/.test(p) || p > cur) p = cur;
  const last = prevMonth(p);
  const pay = await all(db, 'SELECT p.*, a.name FROM payments p LEFT JOIN athletes a ON a.id = p.athlete_id WHERE substr(p.created_at,1,7) = ? ORDER BY p.created_at DESC, p.id DESC', p);
  const lastTotal = (await one(db, 'SELECT COALESCE(SUM(amount),0) AS c FROM payments WHERE substr(created_at,1,7) = ?', last)).c;
  const total = pay.reduce((s, r) => s + (r.amount || 0), 0);
  const card = pay.filter((r) => !r.method || r.method === 'card').reduce((s, r) => s + r.amount, 0);
  const byKind = {};
  for (const r of pay) byKind[r.kind] = (byKind[r.kind] || 0) + r.amount;
  const change = lastTotal ? Math.round(((total - lastTotal) / lastTotal) * 100) : null;

  const counts = Object.fromEntries((await all(db, 'SELECT status, COUNT(*) AS n FROM athletes GROUP BY status')).map((r) => [r.status, r.n]));
  const onl = Object.fromEntries((await all(db, 'SELECT online, COUNT(*) AS n FROM athletes WHERE online IS NOT NULL GROUP BY online')).map((r) => [r.online, r.n]));
  const recurring = (await one(db, "SELECT COALESCE(SUM(plan * plan_rate),0) AS d FROM athletes WHERE status = 'Active Member' AND plan IS NOT NULL AND cancel_at IS NULL")).d
    + (await one(db, "SELECT COUNT(*) AS n FROM athletes WHERE online = 'pro' AND online_cancel_at IS NULL")).n * ONLINE.pro.price;
  const ending = await all(db, "SELECT id, name, cancel_at, online_cancel_at FROM athletes WHERE cancel_at IS NOT NULL OR online_cancel_at IS NOT NULL ORDER BY name");
  const newSignups = (await one(db, 'SELECT COUNT(*) AS n FROM athletes WHERE substr(created_at,1,7) = ?', p)).n;
  const heard = await all(db, "SELECT COALESCE(u.heard_from, 'Not answered') AS h, COUNT(*) AS n FROM athletes a JOIN users u ON u.id = a.parent_id WHERE substr(a.created_at,1,7) = ? GROUP BY h ORDER BY n DESC", p);

  const sess = Object.fromEntries((await all(db, 'SELECT status, COUNT(*) AS n FROM bookings WHERE period = ? GROUP BY status', p)).map((r) => [r.status, r.n]));
  const used = (sess.attended || 0) + (sess.booked || 0) + (sess.no_show || 0) + (sess.late_cancel || 0);
  let slots = 0;
  for (let d = `${p}-01`; d.startsWith(p); d = addDays(d, 1)) slots += hoursFor(d).length * CAPACITY;
  const fill = slots ? Math.round((used / slots) * 100) : 0;
  const busy = await all(db, "SELECT hour, COUNT(*) AS n FROM bookings WHERE period = ? AND status IN ('booked','attended','no_show','late_cancel') GROUP BY hour ORDER BY n DESC LIMIT 5", p);
  const coachNotes = await all(db, "SELECT COALESCE(coach,'—') AS coach, COUNT(*) AS n FROM notes WHERE substr(date,1,7) = ? GROUP BY coach ORDER BY n DESC", p);
  const athletes = await all(db, 'SELECT id, name FROM athletes ORDER BY name');

  const stat = (v, label, sub = '') => `<div class="card" style="margin:0"><div class="stat" style="margin:0">${v}</div><div class="muted">${label}</div>${sub ? `<div class="muted" style="font-size:13px">${sub}</div>` : ''}</div>`;
  const grid = (x) => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px">${x}</div>`;
  const line = (l, r) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:8px 0"><span>${l}</span><span class="muted">${r}</span></div>`;
  const monthName = formatDate(`${p}-01`, { month: 'long', year: 'numeric' });

  return P({ title: 'Business', active: '/coach/business', body: `
<div class="row" style="justify-content:space-between;align-items:center"><h1 style="margin:0">Business</h1>
<div class="row"><a class="btn small ghost" href="?m=${last}">←</a><b>${monthName}</b>${p < cur ? `<a class="btn small ghost" href="?m=${nextMonth(p)}">→</a>` : ''}</div></div>
<p class="muted">Only you can see this page.</p>
<h2>Money</h2>
${grid(stat(money(total), 'Collected', change == null ? '' : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change)}% vs ${formatDate(`${last}-01`, { month: 'long' })}`) + stat(money(card), 'By card') + stat(money(total - card), 'Cash &amp; Zelle') + stat('$' + recurring.toLocaleString('en-US'), 'Expected each month', 'Active memberships + Online Pro'))}
<div class="card"><h3 style="margin-top:0">By type</h3>${Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => line(esc(kindName(k)), money(v))).join('') || '<p class="muted">No payments this month.</p>'}</div>
<div class="card"><h3 style="margin-top:0">Record cash or Zelle payment</h3>${paymentForm(athletes, '/coach/business')}</div>
<div class="card scroll"><h3 style="margin-top:0">Payments · ${monthName}</h3><table><thead><tr><th>Date</th><th>Athlete</th><th>For</th><th>Method</th><th style="text-align:right">Amount</th></tr></thead><tbody>
${pay.map((r) => `<tr><td>${formatDate(String(r.created_at).slice(0, 10))}</td><td>${r.athlete_id ? `<a href="/coach/athletes/${r.athlete_id}">${esc(r.name || '—')}</a>` : '—'}</td><td>${esc(kindName(r.kind))}</td><td class="muted">${esc(METHODS[r.method || 'card'] || r.method)}</td><td style="text-align:right">${money(r.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No payments yet.</td></tr>'}
</tbody></table></div>
<h2>Athletes</h2>
${grid(stat(counts['Active Member'] || 0, 'Active members') + stat(counts['Session by Session'] || 0, 'Session by session') + stat(counts['Inactive'] || 0, 'Inactive') + stat(onl.pro || 0, 'Online Pro') + stat(onl.blueprint || 0, 'Swing Blueprint') + stat(newSignups, 'New sign-ups', monthName))}
${ending.length ? `<div class="card"><h3 style="margin-top:0">Plans ending</h3>${ending.map((a) => line(`<a href="/coach/athletes/${a.id}">${esc(a.name)}</a>`, [a.cancel_at ? `Membership ends ${esc(a.cancel_at)}` : '', a.online_cancel_at ? `Online Pro ends ${esc(a.online_cancel_at)}` : ''].filter(Boolean).join(' · '))).join('')}</div>` : ''}
<div class="card"><h3 style="margin-top:0">How new families found us · ${monthName}</h3>${heard.map((h) => line(esc(h.h), h.n)).join('') || '<p class="muted">No sign-ups this month.</p>'}</div>
<h2>Sessions</h2>
${grid(stat(sess.attended || 0, 'Attended') + stat(sess.booked || 0, 'Booked, not yet done') + stat(sess.no_show || 0, 'No-shows') + stat(sess.late_cancel || 0, 'Late cancels') + stat(fill + '%', 'Spots filled', `${used} of ${slots} spots`))}
<div class="grid">
<div class="card"><h3 style="margin-top:0">Busiest hours</h3>${busy.map((b) => line(formatHour(b.hour), `${b.n} session${b.n === 1 ? "" : "s"}`)).join('') || '<p class="muted">No sessions yet.</p>'}</div>
<div class="card"><h3 style="margin-top:0">Coach notes written</h3>${coachNotes.map((c) => line(esc(c.coach), c.n)).join('') || '<p class="muted">No notes yet.</p>'}</div>
</div>` });
}
