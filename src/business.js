// Owner-only Business page: money, members, sessions, growth. Coaches never see this.
import { one, all, run } from './db.js';
import { esc, redirect } from './html.js';
import { currentPeriod, formatDate, formatHour, hoursFor, addDays, nowLocal, CAPACITY } from './schedule.js';
import { ONLINE } from './online.js';
import { ownerPaymentForm, pendingList } from './cash.js';

const money = (cents) => '$' + Math.round((cents || 0) / 100).toLocaleString('en-US');
const KIND = { plan: 'Membership', renewal: 'Membership renewal', extra: 'Extra session', single: 'Single session', blueprint: 'Swing Assessment', report: 'Report card', 'report renewal': 'Report card renewal', perf: 'Performance data', online: 'Online Pro', 'online renewal': 'Online Pro renewal', other: 'Other' };
const METHODS = { card: 'Card', cash: 'Cash', zelle: 'Zelle', other: 'Other' };
const kindName = (k) => KIND[k] || k;
const prevMonth = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const nextMonth = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

export async function athletePayments(db, a) {
  const athleteId = a.id;
  const rows = await all(db, 'SELECT * FROM payments WHERE athlete_id = ? ORDER BY created_at DESC, id DESC LIMIT 30', athleteId);
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Payments</h2><span class="muted">Total ${money(total)}</span></div>
${rows.length ? `<div class="scroll"><table><tbody>${rows.map((r) => `<tr><td>${formatDate(String(r.created_at).slice(0, 10))}</td><td>${esc(kindName(r.kind))}</td><td class="muted">${esc(METHODS[r.method || 'card'] || r.method)}</td><td style="text-align:right">${money(r.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No payments yet.</p>'}
<details id="payments" style="margin-top:12px"${a._openPay ? ' open' : ''}><summary style="cursor:pointer;color:#60C9E7;font-weight:600">+ Record cash or Zelle payment</summary>${ownerPaymentForm(a, `/coach/athletes/${athleteId}`)}</details></div>`;
}

export async function businessPage(db, P, q) {
  const cur = currentPeriod();
  let p = String(q.get('m') || cur);
  if (!/^\d{4}-\d{2}$/.test(p) || p > cur) p = cur;
  const last = prevMonth(p);
  // All lookups at once (each one is a trip to the database)
  const [pay, lastRow, statusRows, onlRows, recPlan, recPro, recTrack, recRc, addons, ending, signRow, heard, sessRows, busy, coachNotes, athletes] = await Promise.all([
    all(db, 'SELECT p.*, a.name FROM payments p LEFT JOIN athletes a ON a.id = p.athlete_id WHERE substr(p.created_at,1,7) = ? ORDER BY p.created_at DESC, p.id DESC', p),
    one(db, 'SELECT COALESCE(SUM(amount),0) AS c FROM payments WHERE substr(created_at,1,7) = ?', last),
    all(db, 'SELECT status, COUNT(*) AS n FROM athletes WHERE parent_id <> 0 GROUP BY status'),
    all(db, 'SELECT online, COUNT(*) AS n FROM athletes WHERE online IS NOT NULL GROUP BY online'),
    one(db, "SELECT COALESCE(SUM(plan * plan_rate),0) AS d FROM athletes WHERE status = 'Active Member' AND plan IS NOT NULL AND cancel_at IS NULL"),
    one(db, "SELECT COUNT(*) AS n FROM athletes WHERE online = 'pro' AND online_cancel_at IS NULL"),
    one(db, "SELECT COUNT(*) AS n FROM athletes WHERE online = 'track' AND online_cancel_at IS NULL"),
    one(db, 'SELECT COUNT(*) AS n FROM athletes WHERE rc_sub_id IS NOT NULL AND rc_cancel_at IS NULL'),
    one(db, "SELECT SUM(online IN ('pro','track') OR rc_sub_id IS NOT NULL OR rc_until >= date('now')) AS rc, SUM(perf_until >= date('now')) AS perf FROM athletes"),
    all(db, "SELECT id, name, cancel_at, online_cancel_at FROM athletes WHERE cancel_at IS NOT NULL OR online_cancel_at IS NOT NULL ORDER BY name"),
    one(db, 'SELECT COUNT(*) AS n FROM athletes WHERE substr(created_at,1,7) = ?', p),
    all(db, "SELECT COALESCE(u.heard_from, 'Not answered') AS h, COUNT(*) AS n FROM athletes a JOIN users u ON u.id = a.parent_id WHERE substr(a.created_at,1,7) = ? GROUP BY h ORDER BY n DESC", p),
    all(db, 'SELECT status, COUNT(*) AS n FROM bookings WHERE period = ? GROUP BY status', p),
    all(db, "SELECT hour, COUNT(*) AS n FROM bookings WHERE period = ? AND status IN ('booked','attended','no_show','late_cancel') GROUP BY hour ORDER BY n DESC LIMIT 5", p),
    all(db, "SELECT COALESCE(coach,'—') AS coach, COUNT(*) AS n FROM notes WHERE substr(date,1,7) = ? GROUP BY coach ORDER BY n DESC", p),
    all(db, 'SELECT id, name FROM athletes ORDER BY name'),
  ]);
  const lastTotal = lastRow.c;
  const total = pay.reduce((s, r) => s + (r.amount || 0), 0);
  const card = pay.filter((r) => !r.method || r.method === 'card').reduce((s, r) => s + r.amount, 0);
  const byKind = {};
  for (const r of pay) byKind[r.kind] = (byKind[r.kind] || 0) + r.amount;
  const change = lastTotal ? Math.round(((total - lastTotal) / lastTotal) * 100) : null;
  const counts = Object.fromEntries(statusRows.map((r) => [r.status, r.n]));
  const onl = Object.fromEntries(onlRows.map((r) => [r.online, r.n]));
  const recurring = recPlan.d + recPro.n * ONLINE.pro.price + recTrack.n * ONLINE.track.price + Math.round(recRc.n * 29.99);
  const newSignups = signRow.n;
  const sess = Object.fromEntries(sessRows.map((r) => [r.status, r.n]));
  const used = (sess.attended || 0) + (sess.booked || 0) + (sess.no_show || 0) + (sess.late_cancel || 0);
  let slots = 0;
  for (let d = `${p}-01`; d.startsWith(p); d = addDays(d, 1)) slots += hoursFor(d).length * CAPACITY;
  const fill = slots ? Math.round((used / slots) * 100) : 0;

  const stat = (v, label, sub = '') => `<div class="card" style="margin:0"><div class="stat" style="margin:0">${v}</div><div class="muted">${label}</div>${sub ? `<div class="muted" style="font-size:13px">${sub}</div>` : ''}</div>`;
  const grid = (x) => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px">${x}</div>`;
  const line = (l, r) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:8px 0"><span>${l}</span><span class="muted">${r}</span></div>`;
  const monthName = formatDate(`${p}-01`, { month: 'long', year: 'numeric' });

  return P({ title: 'Business', active: '/coach/business', body: `
<div class="row" style="justify-content:space-between;align-items:center"><h1 style="margin:0">Business</h1>
<div class="row"><a class="btn small ghost" href="?m=${last}">←</a><b>${monthName}</b>${p < cur ? `<a class="btn small ghost" href="?m=${nextMonth(p)}">→</a>` : ''}</div></div>
<p class="muted">Only you can see this page.</p>
<a class="btn" href="/coach/assistant" style="display:block;text-align:center;margin-bottom:14px">Assistant · Sunday, payments, open spots</a>
<h2>Money</h2>
${grid(stat(money(total), 'Collected', change == null ? '' : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change)}% vs ${formatDate(`${last}-01`, { month: 'long' })}`) + stat(money(card), 'By card') + stat(money(total - card), 'Cash &amp; Zelle') + stat('$' + recurring.toLocaleString('en-US'), 'Expected each month', 'Memberships + Online Pro + report cards'))}
<div class="card"><h3 style="margin-top:0">By type</h3>${Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => line(esc(kindName(k)), money(v))).join('') || '<p class="muted">No payments this month.</p>'}</div>
${await pendingList(db, 'business')}
<div class="card"><h3 style="margin-top:0">Record cash or Zelle payment</h3><form class="row" onsubmit="if(this.a.value)location.href='/coach/athletes/'+this.a.value+'?pay=1#payments';return false;"><select name="a" style="flex:1;min-width:200px" required><option value="">Choose athlete</option>${athletes.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button class="btn small">Next</button></form>
<p class="muted" style="font-size:14px">Opens the athlete's page, where the payment also gives them their sessions or plan.</p></div>
<div class="card scroll"><h3 style="margin-top:0">Payments · ${monthName}</h3><table><thead><tr><th>Date</th><th>Athlete</th><th>For</th><th>Method</th><th style="text-align:right">Amount</th></tr></thead><tbody>
${pay.map((r) => `<tr><td>${formatDate(String(r.created_at).slice(0, 10))}</td><td>${r.athlete_id ? `<a href="/coach/athletes/${r.athlete_id}">${esc(r.name || '—')}</a>` : '—'}</td><td>${esc(kindName(r.kind))}</td><td class="muted">${esc(METHODS[r.method || 'card'] || r.method)}</td><td style="text-align:right">${money(r.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No payments yet.</td></tr>'}
</tbody></table></div>
<h2>Athletes</h2>
${grid(stat(counts['Active Member'] || 0, 'Active members') + stat(counts['Session by Session'] || 0, 'Session by session') + stat(counts['Inactive'] || 0, 'Inactive') + stat(onl.pro || 0, 'Online Pro') + stat(onl.track || 0, 'JC College Tracker') + stat(onl.blueprint || 0, 'Swing Assessment') + stat(addons.rc || 0, 'Report card') + stat(addons.perf || 0, 'Performance data') + stat(newSignups, 'New sign-ups', monthName))}
${ending.length ? `<div class="card"><h3 style="margin-top:0">Plans ending</h3>${ending.map((a) => line(`<a href="/coach/athletes/${a.id}">${esc(a.name)}</a>`, [a.cancel_at ? `Membership ends ${esc(a.cancel_at)}` : '', a.online_cancel_at ? `Online Pro ends ${esc(a.online_cancel_at)}` : ''].filter(Boolean).join(' · '))).join('')}</div>` : ''}
<div class="card"><h3 style="margin-top:0">How new families found us · ${monthName}</h3>${heard.map((h) => line(esc(h.h), h.n)).join('') || '<p class="muted">No sign-ups this month.</p>'}</div>
<h2>Sessions</h2>
${grid(stat(sess.attended || 0, 'Attended') + stat(sess.booked || 0, 'Booked, not yet done') + stat(sess.no_show || 0, 'No-shows') + stat(sess.late_cancel || 0, 'Late cancels') + stat(fill + '%', 'Spots filled', `${used} of ${slots} spots`))}
<div class="grid">
<div class="card"><h3 style="margin-top:0">Busiest hours</h3>${busy.map((b) => line(formatHour(b.hour), `${b.n} session${b.n === 1 ? "" : "s"}`)).join('') || '<p class="muted">No sessions yet.</p>'}</div>
<div class="card"><h3 style="margin-top:0">Coach notes written</h3>${coachNotes.map((c) => line(esc(c.coach), c.n)).join('') || '<p class="muted">No notes yet.</p>'}</div>
</div>` });
}
