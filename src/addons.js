// Optional paid add-ons: Report card ($29.99/month) and Performance data ($99/year)
import { run } from './db.js';
import { emailOwner, who } from './mail.js';
import { esc, redirect } from './html.js';
import { stripe } from './stripe.js';
import { nowLocal, formatDate } from './schedule.js';
import { METRICS } from './coaching.js';
import { groupFor, bmHtml } from './benchmarks.js';

export const REPORT_PRICE = 29.99;
export const PERF_PRICE = 99;
export const PERF_START = '2027-01-01';

const today = () => nowLocal().date;
const endOfMonth = (d) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const plusYear = (d) => { const [y, m, dd] = d.split('-'); return `${+y + 1}-${m}-${dd}`; };

export const hasReport = (a) => a.online === 'pro' || a.online === 'track' || !!a.rc_sub_id || (!!a.rc_until && a.rc_until >= today());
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


// ---------------- Locked previews (example data, blurred)
const lockWrap = (inner, title, btnHtml) => `<div style="position:relative;border:1px dashed #2a323b;border-radius:12px;overflow:hidden;margin:12px 0">
<div aria-hidden="true" style="filter:blur(1px);opacity:.8;pointer-events:none;user-select:none;padding:16px 16px 150px">${inner}</div>
<div style="position:absolute;top:10px;right:10px;background:#000;border:1px solid #60C9E7;color:#60C9E7;border-radius:999px;padding:5px 12px;font-weight:700;font-size:13px;letter-spacing:.5px">🔒 EXAMPLE · NOT INCLUDED</div>
<div style="position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:10px;text-align:center;padding:60px 16px 16px;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.92) 45%)">
<div style="font-weight:600;max-width:320px">${title}</div>${btnHtml}</div></div>`;
const bar5 = (v) => `<div style="display:flex;gap:4px">${[1, 2, 3, 4, 5].map((i) => `<span style="flex:1;height:8px;border-radius:4px;background:${i <= v ? '#60C9E7' : '#1e242b'}"></span>`).join('')}</div>`;
const sampleReport = () => `<h3 style="margin:0 0 8px">Goals this month</h3>
<div style="display:flex;justify-content:space-between;border-bottom:1px solid #1e242b;padding:8px 0"><span>Load early, every pitch</span><span class="pill active">Achieved ✓</span></div>
<div style="display:flex;justify-content:space-between;border-bottom:1px solid #1e242b;padding:8px 0"><span>Hands tight to the back shoulder</span><span class="pill">Working on it</span></div>
<h3 style="margin:16px 0 8px">Grades</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">
${[['Timing', 4, 'Strong'], ['Hands / bat path', 3, 'Solid'], ['Approach', 3, 'Solid'], ['Confidence', 5, 'Elite']].map(([l, v, t]) => `<div><div style="display:flex;justify-content:space-between"><b>${l}</b><span class="muted">${t}</span></div>${bar5(v)}</div>`).join('')}</div>
<p style="margin-top:14px"><b>Coach's comment:</b> Big month. He's getting to his launch position on time and the ball is jumping off the bat.</p>
<h3 style="margin:16px 0 8px">Progress month by month</h3><div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #1e242b"><span>Nov</span><span class="muted">Timing 2 · Hands 2 · Approach 3</span></div><div style="display:flex;justify-content:space-between;padding:6px 0"><span>Dec</span><span class="muted">Timing 4 · Hands 3 · Approach 3</span></div>`;
const tile = (v, u, l, d, k) => `<div style="background:#07090b;border:1px solid #1e242b;border-radius:10px;padding:12px"><div class="stat" style="margin:0">${v}<span class="muted" style="font-size:14px">${u}</span></div><div class="muted" style="font-size:13px">${l}</div>${k && G != null ? bmHtml(METRICS.find((m) => m[0] === k), +v, G) : ''}<div style="font-size:13px;color:#60C9E7">${d}</div></div>`;
let G = null;
const samplePerf = () => `<h4 style="margin:0 0 8px;color:#60C9E7;text-transform:uppercase;letter-spacing:1px;font-size:13px">Ball flight · Rapsodo</h4>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px">${tile('74.8', ' mph', 'Max exit velo', '▲ 6.2 since Oct', 'exit_velo')}${tile('66.1', ' mph', 'Avg exit velo', '▲ 4.0 since Oct', 'avg_ev')}${tile('14', '°', 'Launch angle', '', 'launch_angle')}${tile('38', '%', 'Hard-hit rate', '▲ 11 since Oct')}</div>
<h4 style="margin:14px 0 8px;color:#60C9E7;text-transform:uppercase;letter-spacing:1px;font-size:13px">Swing · Blast Motion</h4>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px">${tile('61.5', ' mph', 'Bat speed', '▲ 6.0 since Oct', 'bat_speed')}${tile('0.158', ' sec', 'Time to contact', '▼ 0.014 faster', 'ttc')}${tile('74', '%', 'On-plane efficiency', '▲ 6 since Oct', 'ope')}${tile('11.2', ' g', 'Rotational accel.', '▲ 1.8 since Oct', 'rot_acc')}</div>`;

// ---------------- Parent side

export function reportUpsell(a) {
  const first = esc(a.name.split(' ')[0]);
  const btns = `<div class="row" style="justify-content:center"><form class="inline" method="post" action="/portal/athletes/${a.id}/addon-report"><button class="btn">Add report card · $${REPORT_PRICE}/mo</button></form><a class="btn ghost" href="#cash">Pay cash or Zelle</a></div>`;
  return `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Monthly report card</h2><span class="pill active">Highly recommended</span></div>
<p>Optional, but it's how we track and show ${first}'s results every month. <b>$${REPORT_PRICE}/month.</b> Here's what it looks like:</p>
${lockWrap(sampleReport(), `See ${first}'s goals, grades, coach comments and progress every month.`, btns)}
<p class="muted" style="font-size:14px;margin-bottom:0">Also includes the game log, with replies from the coach.</p></div>`;
}

export function perfUpsell(a) {
  const first = esc(a.name.split(' ')[0]);
  G = groupFor(a) ?? 2;
  const starts = today() < PERF_START ? ' Testing starts January 2027.' : '';
  const btns = `<div class="row" style="justify-content:center"><form class="inline" method="post" action="/portal/athletes/${a.id}/addon-perf"><button class="btn">Add performance data · $${PERF_PRICE}/yr</button></form><a class="btn ghost" href="#cash">Pay cash or Zelle</a></div>`;
  return `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Performance data</h2><span class="pill active">Highly recommended</span></div>
<p>Optional, but it's how we measure real progress. <b>$${PERF_PRICE}/year.</b> A monthly test with <b>Rapsodo</b> and <b>Blast Motion</b>.${starts} Here's what it looks like:</p>
${lockWrap(samplePerf(), `See ${first}'s exit velo, bat speed and swing numbers improve month by month.`, btns)}</div>`;
}

export function addonStatus(a) {
  const parts = [];
  if (a.online !== 'pro' && a.online !== 'track' && hasReport(a)) parts.push(`Report card${a.rc_sub_id ? ` · $${REPORT_PRICE}/month by card${a.rc_cancel_at ? `, ends ${esc(a.rc_cancel_at)}` : ''}` : ` · through ${formatDate(a.rc_until, { month: 'long', day: 'numeric' })}`}${a.rc_sub_id && !a.rc_cancel_at ? ` <form class="inline" method="post" action="/portal/athletes/${a.id}/addon-report-cancel" onsubmit="return confirm('Cancel the report card? It stays active until the end of the period you paid for.')"><button class="btn small ghost">Cancel</button></form>` : ''}`);
  if (hasPerf(a)) parts.push(`Performance data · through ${formatDate(a.perf_until, { month: 'long', day: 'numeric', year: 'numeric' })}`);
  return parts.length ? `<div class="card"><h2>Add-ons</h2>${parts.map((p) => `<div style="border-bottom:1px solid #1e242b;padding:10px 0">✓ ${p}</div>`).join('')}</div>` : '';
}

export async function addonAction(env, url, user, a, action, startCheckout) {
  const db = env.DB;
  const back = (m, err) => redirect(`/portal?a=${a.id}&${err ? 'err' : 'msg'}=` + encodeURIComponent(m));
  if (action === 'addon-report') {
    if (hasReport(a)) return back((a.online === 'pro' || a.online === 'track') ? `The report card is included with ${a.online === 'pro' ? 'Online Pro' : 'JC College Tracker'}.` : 'The report card is already active.', true);
    return startCheckout('report');
  }
  if (action === 'addon-perf') return startCheckout('perf');
  if (action === 'addon-report-cancel') {
    if (!a.rc_sub_id) return back('No report card subscription to cancel.', true);
    const sub = await stripe(env, 'POST', `subscriptions/${a.rc_sub_id}`, { cancel_at_period_end: 'true' });
    const end = sub.cancel_at || sub.current_period_end || sub.items?.data?.[0]?.current_period_end;
    const endText = end ? formatDate(new Date(end * 1000).toISOString().slice(0, 10), { month: 'long', day: 'numeric' }) : 'the end of this period';
    await run(db, 'UPDATE athletes SET rc_cancel_at = ? WHERE id = ?', endText, a.id);
    emailOwner(`Report card cancelled: ${a.name}`, 'Report card cancelled', [['Ends', endText], ...(await who(db, a.id))], `/coach/athletes/${a.id}`, 'Open athlete');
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
