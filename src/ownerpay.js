// Owner-only money view of one player: Payments tab + the "Plan & payment" box on the Overview.
// Prepaid monthly plan: paid between the 1st and the 5th (cash/Zelle) or charged on the 1st (card).
import { all, getSetting } from './db.js';
import { esc } from './html.js';
import { addDays, currentPeriod, formatDate, monthEnd, PLANS, PAY_BY_DAY, inGrace } from './schedule.js';
import { athletePayments } from './business.js';

const nextP = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const prevP = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const money = (c) => '$' + ((c || 0) / 100).toFixed(2).replace(/\.00$/, '');
const mname = (p, o = { month: 'long' }) => formatDate(p + '-01', o);
const METHOD = { cash: 'Cash', zelle: 'Zelle', card: 'Card', other: 'Other' };

export const OWNERPAY_CSS = `<style>.op-k{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0 0 14px}@media(min-width:760px){.op-k{grid-template-columns:repeat(4,minmax(0,1fr))}}
.op-k>div{border:1px solid #22313a;border-radius:14px;padding:12px 14px;background:#0d1417;min-width:0}.op-k .l{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#a8b6bd}
.op-k .v{font-family:Oswald,sans-serif;font-size:26px;line-height:1.25;margin-top:4px}.op-k .s{font-size:13px;color:#a8b6bd;margin-top:2px}.op-ok{color:#4cd28a}.op-warn{color:#f2c14e}.op-bad{color:#ef7d7d}
.op-t{width:100%;border-collapse:collapse;font-size:14px}.op-t th{text-align:left;font-size:12px;color:#a8b6bd;text-transform:uppercase;letter-spacing:.04em;padding:8px 10px;border-bottom:1px solid #22313a}.op-t td{padding:9px 10px;border-bottom:1px solid #1b262c}.op-t tr:last-child td{border-bottom:0}
.op-r{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #1b262c;font-size:14px}.op-r:first-of-type{border-top:0}</style>`;

function state(a) {
  const per = currentPeriod();
  const member = a.status === 'Active Member' && a.plan;
  const card = !!a.stripe_subscription_id;
  const paid = a.period === per;
  const grace = inGrace(a);
  const price = a.plan && a.plan_rate ? a.plan * a.plan_rate : 0;
  const nextN = a.next_plan || a.plan, nextPrice = nextN && PLANS[nextN] ? nextN * PLANS[nextN] : price;
  return { per, member, card, paid, grace, price, nextN, nextPrice, next: nextP(per) };
}

// Small box for the Overview tab
export function ownerPlanBox(a, bal) {
  const s = state(a);
  if (!s.member) return `<div class="card"><h2>Plan &amp; payment</h2><p class="muted" style="margin:0">${a.status === 'Session by Session' ? 'Pays per session' : 'No monthly plan'}${a.single_credits ? ` · ${a.single_credits} single session${a.single_credits === 1 ? '' : 's'} left` : ''}.</p></div>`;
  const month = a.cancel_at ? `<span>Ends ${esc(a.cancel_at)}</span>` : s.paid ? '<span class="op-ok">Paid ✓</span>' : s.grace ? `<span class="op-warn">Due by the ${PAY_BY_DAY}th</span>` : '<span class="op-bad">Not paid · booking paused</span>';
  return `<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:6px"><h2 style="margin:0">Plan &amp; payment</h2><button type="button" data-go="payments" style="background:none;border:0;padding:0;color:#60C9E7;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap">Payments ›</button></div>
<div class="op-r"><span>${a.plan} sessions a month · ${s.card ? 'card' : 'cash/Zelle'}</span><b>$${s.price}</b></div>
<div class="op-r"><span>${mname(s.per)}</span><b>${month}</b></div>
${a.cancel_at ? '' : `<div class="op-r"><span>Next payment</span><b>${mname(s.next, { month: 'short', day: 'numeric' })}–${PAY_BY_DAY} · $${s.nextPrice}${a.next_plan && a.next_plan !== a.plan ? ` <span class="op-warn">(${a.next_plan} a month)</span>` : ''}</b></div>`}
<div class="op-r"><span>Sessions left this month</span><b>${bal.planLeft} of ${(a.sessions_allowed || a.plan) + (a.extra_credits || 0)}</b></div></div>`;
}

// The Payments tab
export async function ownerPayTab(db, a, bal, openPay) {
  const s = state(a);
  const pays = await all(db, 'SELECT kind, amount, method, created_at FROM payments WHERE athlete_id = ? ORDER BY created_at DESC LIMIT 60', a.id);
  // (reminder_log read below is skipped while reminders are off)
  const remOn = (await getSetting(db, 'pay_reminders')) === 'on';
  const KINDS = { week: '7 days before', first: 'the 1st', last: 'the 4th' };
  let sent = [];
  if (remOn) { try { sent = await all(db, 'SELECT period, kind, sent_at FROM reminder_log WHERE athlete_id = ? ORDER BY sent_at DESC LIMIT 6', a.id); } catch { sent = []; } }
  // Month by month: the last 6 months of the plan
  const months = []; let p = s.per;
  const since = String(a.created_at || '').slice(0, 7);
  for (let i = 0; i < 6 && (i === 0 || !since || p >= since); i++) { months.push(p); p = prevP(p); }
  const planPays = pays.filter((x) => x.kind === 'plan');
  const rows = months.map((m) => {
    const py = planPays.find((x) => String(x.created_at).slice(0, 7) === m) || (m === a.period ? planPays.find((x) => String(x.created_at).slice(0, 7) === prevP(m) && +String(x.created_at).slice(8, 10) >= 20) : null);
    const st = !py && m === a.period ? '<span class="op-ok">Paid</span>' : py ? (+String(py.created_at).slice(8, 10) > PAY_BY_DAY && String(py.created_at).slice(0, 7) === m ? '<span class="op-warn">Paid late</span>' : '<span class="op-ok">Paid</span>')
      : m === s.per && s.member ? (s.grace ? `<span class="op-warn">Due by the ${PAY_BY_DAY}th</span>` : s.card ? '<span class="muted">Card · charged on the 1st</span>' : '<span class="op-bad">Not paid</span>') : '<span class="muted">—</span>';
    return `<tr><td>${mname(m, { month: 'short', year: 'numeric' })}</td><td>${py ? money(py.amount) : ''}</td><td>${py ? formatDate(String(py.created_at).slice(0, 10), { month: 'short', day: 'numeric' }) : ''}</td><td>${py ? esc(METHOD[py.method] || py.method || 'Card') : ''}</td><td>${st}</td></tr>`;
  }).join('');
  const thisMonth = !s.member ? ['—', 'No monthly plan', ''] : a.cancel_at ? [`Ends`, esc(a.cancel_at), ''] : s.paid ? ['Paid ✓', s.card ? 'Card' : 'Confirmed', 'op-ok'] : s.grace ? [`Due by ${PAY_BY_DAY}th`, 'Can still book', 'op-warn'] : s.card ? ['Card', 'Charged on the 1st', ''] : ['Not paid', 'Booking paused', 'op-bad'];
  const k = (l, v, sub, cls = '') => `<div><div class="l">${l}</div><div class="v ${cls}">${v}</div><div class="s">${sub}</div></div>`;
  const kpis = `<div class="op-k">${k('Plan', s.member ? `${a.plan} / month` : 'None', s.member ? `$${s.price} · ${s.card ? 'card' : 'cash or Zelle'}` : esc(a.status))}${k(mname(s.per), thisMonth[0], thisMonth[1], thisMonth[2])}${k('Next payment', s.member && !a.cancel_at ? `${mname(s.next, { month: 'short' })} 1–${PAY_BY_DAY}` : '—', s.member && !a.cancel_at ? `$${s.nextPrice}` : '')}${k('Sessions left', s.member ? `${bal.planLeft} of ${(a.sessions_allowed || a.plan) + (a.extra_credits || 0)}` : String(bal.total), s.member ? `use by ${formatDate(monthEnd(s.per), { month: 'short', day: 'numeric' })}` : 'to book')}</div>`;
  const remDays = s.member && !a.cancel_at ? [[formatDate(addDays(monthEnd(s.per), -6), { month: 'short', day: 'numeric' }), '7 days before'], [mname(s.next, { month: 'short' }) + ' 1', 'payment opens'], [mname(s.next, { month: 'short' }) + ' 4', 'last day tomorrow']] : [];
  const reminders = `<div class="card"><h2>Reminders</h2>${s.member && !a.cancel_at ? remDays.map(([d, t], i) => `<div class="op-r"><span>${d} · ${t}</span><b class="muted" style="font-weight:500">${s.card && i ? 'Card: not needed' : remOn ? 'Planned' : 'Reminders off'}</b></div>`).join('') : '<p class="muted" style="margin:0">No reminders: no active plan.</p>'}
${sent.length ? `<p class="muted" style="font-size:13px;margin:10px 0 0">Sent: ${sent.map((r) => `${KINDS[r.kind] || esc(r.kind)} (${formatDate(String(r.sent_at).slice(0, 10), { month: 'short', day: 'numeric' })})`).join(', ')}</p>` : ''}<p class="muted" style="font-size:13px;margin:8px 0 0">Turn reminders on or off in <a href="/coach/settings#reminders">Settings</a>.</p></div>`;
  const changes = `<div class="card"><h2>Plan changes</h2>${a.next_plan && a.next_plan !== a.plan ? `<div class="op-r"><span>From ${mname(s.next, { month: 'long', day: 'numeric' })}</span><b class="op-warn">${a.plan} → ${a.next_plan} a month · $${a.next_plan * PLANS[a.next_plan]}</b></div><p class="muted" style="font-size:13px;margin:6px 0 0">${s.card ? 'Card: change it in Stripe.' : 'Applied when you record next month\'s payment.'}</p>` : ''}${a.cancel_at ? `<div class="op-r"><span>Cancelled</span><b>Ends ${esc(a.cancel_at)}</b></div>` : ''}${!a.cancel_at && !(a.next_plan && a.next_plan !== a.plan) ? '<p class="muted" style="margin:0">No changes requested.</p>' : ''}</div>`;
  return `${OWNERPAY_CSS}${kpis}<div class="card"><h2>Month by month</h2><div class="scroll"><table class="op-t"><thead><tr><th>Month</th><th>Amount</th><th>Date</th><th>How</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>${reminders}${changes}${await athletePayments(db, { ...a, _openPay: openPay })}`;
}
