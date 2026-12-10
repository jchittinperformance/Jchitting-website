// Optional paid add-ons: Report card ($29.99/month) and Performance data ($99/year)
import { run } from './db.js';
import { esc, redirect } from './html.js';
import { stripe } from './stripe.js';
import { nowLocal, formatDate } from './schedule.js';

export const REPORT_PRICE = 29.99;
export const PERF_PRICE = 99;
export const PERF_START = '2027-01-01';

const today = () => nowLocal().date;
const endOfMonth = (d) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const plusYear = (d) => { const [y, m, dd] = d.split('-'); return `${+y + 1}-${m}-${dd}`; };

export const hasReport = (a) => a.online === 'pro' || !!a.rc_sub_id || (!!a.rc_until && a.rc_until >= today());
export const hasPerf = (a) => !!a.perf_until && a.perf_until >= today();

// Turn on after payment. kind: 'report' (one month, cash) | 'report-sub' (card subscription) | 'perf' (one year)
export async function grantAddon(db, a, kind, subId) {
  if (kind === 'report-sub') { await run(db, 'UPDATE athletes SET rc_sub_id = ?, rc_cancel_at = NULL WHERE id = ?', subId, a.id); return 'Report card active'; }
  if (kind === 'report') {
    const t = today();
    const from = a.rc_until && a.rc_until >= t ? (() => { const [y, m] = a.rc_until.split('-').map(Number); return `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`; })() : t;
    const until = endOfMonth(from);
    await run(db, 'UPDATE athletes SET rc_until = ? WHERE id = ?', until, a.id);
    return `Report card active through ${formatDate(until, { month: 'long', day: 'numeric' })}`;
  }
  if (kind === 'perf') {
    const t = today();
    const base = a.perf_until && a.perf_until >= t ? a.perf_until : (t < PERF_START ? PERF_START : t);
    const until = plusYear(base);
    await run(db, 'UPDATE athletes SET perf_until = ? WHERE id = ?', until, a.id);
    return `Performance data active through ${formatDate(until, { month: 'long', day: 'numeric', year: 'numeric' })}`;
  }
  return '';
}

// ---------------- Parent side

export function reportUpsell(a) {
  return `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Monthly report card</h2><span class="pill active">Highly recommended</span></div>
<p>Optional, but it's how we track and show ${esc(a.name.split(' ')[0])}'s results every month. <b>$${REPORT_PRICE}/month.</b></p>
<ul class="muted" style="padding-left:18px;margin-top:0"><li>Monthly goals, checked off when achieved</li><li>Grades: timing, hands, approach and confidence</li><li>Your coach's written comment</li><li>Progress month by month</li><li>Game log, with replies from the coach</li></ul>
<div class="row"><form class="inline" method="post" action="/portal/athletes/${a.id}/addon-report"><button class="btn">Add report card · $${REPORT_PRICE}/mo</button></form><a class="btn ghost" href="#cash">Pay cash or Zelle</a></div></div>`;
}

export function perfUpsell(a) {
  const starts = today() < PERF_START ? ' Testing starts January 2027.' : '';
  return `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Performance data</h2><span class="pill active">Highly recommended</span></div>
<p>Optional, but it's how we measure real progress. <b>$${PERF_PRICE}/year.</b> A monthly test with <b>Rapsodo</b> (exit velo, launch angle, distance, hard-hit rate, spray) and <b>Blast Motion</b> (bat speed, rotational acceleration, attack angle, on-plane efficiency, time to contact). Every number shows here with the change since the first test.${starts}</p>
<div class="row"><form class="inline" method="post" action="/portal/athletes/${a.id}/addon-perf"><button class="btn">Add performance data · $${PERF_PRICE}/yr</button></form><a class="btn ghost" href="#cash">Pay cash or Zelle</a></div></div>`;
}

export function addonStatus(a) {
  const parts = [];
  if (a.online !== 'pro' && hasReport(a)) parts.push(`Report card${a.rc_sub_id ? ` · $${REPORT_PRICE}/month by card${a.rc_cancel_at ? `, ends ${esc(a.rc_cancel_at)}` : ''}` : ` · through ${formatDate(a.rc_until, { month: 'long', day: 'numeric' })}`}${a.rc_sub_id && !a.rc_cancel_at ? ` <form class="inline" method="post" action="/portal/athletes/${a.id}/addon-report-cancel" onsubmit="return confirm('Cancel the report card? It stays active until the end of the period you paid for.')"><button class="btn small ghost">Cancel</button></form>` : ''}`);
  if (hasPerf(a)) parts.push(`Performance data · through ${formatDate(a.perf_until, { month: 'long', day: 'numeric', year: 'numeric' })}`);
  return parts.length ? `<div class="card"><h2>Add-ons</h2>${parts.map((p) => `<div style="border-bottom:1px solid #1e242b;padding:10px 0">✓ ${p}</div>`).join('')}</div>` : '';
}

export async function addonAction(env, url, user, a, action, startCheckout) {
  const db = env.DB;
  const back = (m, err) => redirect(`/portal?a=${a.id}&${err ? 'err' : 'msg'}=` + encodeURIComponent(m));
  if (action === 'addon-report') {
    if (hasReport(a)) return back(a.online === 'pro' ? 'The report card is included with Online Pro.' : 'The report card is already active.', true);
    return startCheckout('report');
  }
  if (action === 'addon-perf') return startCheckout('perf');
  if (action === 'addon-report-cancel') {
    if (!a.rc_sub_id) return back('No report card subscription to cancel.', true);
    const sub = await stripe(env, 'POST', `subscriptions/${a.rc_sub_id}`, { cancel_at_period_end: 'true' });
    const end = sub.cancel_at || sub.current_period_end || sub.items?.data?.[0]?.current_period_end;
    const endText = end ? formatDate(new Date(end * 1000).toISOString().slice(0, 10), { month: 'long', day: 'numeric' }) : 'the end of this period';
    await run(db, 'UPDATE athletes SET rc_cancel_at = ? WHERE id = ?', endText, a.id);
    return back(`Report card cancelled. It stays active until ${endText}.`);
  }
  return back('Something went wrong.', true);
}

export function checkoutParams(a, kind) {
  if (kind === 'report') return { mode: 'subscription', line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: Math.round(REPORT_PRICE * 100), recurring: { interval: 'month' }, product_data: { name: 'Monthly report card' } } } }, subscription_data: { description: `${a.name} — Report card`, metadata: { athlete_id: a.id, kind: 'report' } } };
  return { mode: 'payment', line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: PERF_PRICE * 100, product_data: { name: `Performance data (1 year) — ${a.name}` } } } }, payment_intent_data: { metadata: { athlete_id: a.id, kind: 'perf' } } };
}

export function coachAddonPills(a) {
  return `${hasReport(a) ? ' <span class="pill active">Report card</span>' : ''}${hasPerf(a) ? ' <span class="pill active">Perf data</span>' : ''}`;
}
