// Cash and Zelle: parents say how they'll pay, JC confirms, and access turns on right away.
import { one, all, run } from './db.js';
import { emailOwner, who } from './mail.js';
import { bookHomeSpots } from './spots.js';
import { esc, redirect } from './html.js';
import { PLANS, SINGLE_PRICE, currentPeriod, formatDate, nowLocal, PAY_BY_DAY } from './schedule.js';
import { ONLINE } from './online.js';
import { grantAddon, REPORT_PRICE, PERF_PRICE } from './addons.js';
import { alertParentOf } from './alerts.js';

const money = (cents) => '$' + Math.round((cents || 0) / 100).toLocaleString('en-US');
export const METHODS = { cash: 'Cash', zelle: 'Zelle', other: 'Other' };

// What a payment is for, its price and what it unlocks
export function options(a) {
  const rate = a?.plan_rate || 0;
  return [
    ...Object.entries(PLANS).sort(([x], [y]) => (+y === +(a?.next_plan || a?.plan)) - (+x === +(a?.next_plan || a?.plan))).map(([n, r]) => ({ key: `plan${n}`, label: `Membership · ${n} sessions/month`, price: n * r, payKind: 'plan' })),
    { key: 'single', label: 'Single session', price: SINGLE_PRICE, payKind: 'single' },
    ...(a && a.status === 'Active Member' && rate ? [{ key: 'extra', label: `Extra session (member rate)`, price: rate, payKind: 'extra' }] : []),
    { key: 'blueprint', label: 'Online Swing Assessment', price: ONLINE.blueprint.price, payKind: 'blueprint' },
    { key: 'pro', label: 'Online Pro (1 month)', price: ONLINE.pro.price, payKind: 'online' },
    { key: 'track', label: 'JC College Tracker (1 month)', price: ONLINE.track.price, payKind: 'track' },
    ...(a && a.status === 'Active Member' ? [{ key: 'report', label: 'Report card (1 month)', price: REPORT_PRICE, payKind: 'report' }, { key: 'perf', label: 'Performance data (1 year)', price: PERF_PRICE, payKind: 'perf' }] : []),
  ];
}
const findOption = (a, key) => options(a).find((o) => o.key === key);

// Turn on what was paid for. Returns a short description.
export async function applyAccess(db, a, key, sessions) {
  const period = currentPeriod();
  const m = /^plan(\d+)$/.exec(key);
  if (m && PLANS[m[1]]) {
    const n = +m[1];
    const count = sessions >= 1 && sessions <= n ? sessions : n;
    await run(db, "UPDATE athletes SET status = 'Active Member', plan = ?, plan_rate = ?, period = ?, sessions_allowed = ?, extra_credits = 0, cancel_at = NULL, next_plan = NULL WHERE id = ?", n, PLANS[n], period, count, a.id);
    await bookHomeSpots(db, await one(db, 'SELECT * FROM athletes WHERE id = ?', a.id));
    return `${n}-session membership active · ${count} session${count === 1 ? '' : 's'} this month`;
  }
  if (key === 'single') {
    await run(db, "UPDATE athletes SET single_credits = single_credits + 1, status = CASE WHEN status = 'Active Member' THEN status ELSE 'Session by Session' END WHERE id = ?", a.id);
    return '1 session added';
  }
  if (key === 'extra') {
    if (a.status === 'Active Member' && a.period === period) await run(db, 'UPDATE athletes SET extra_credits = extra_credits + 1 WHERE id = ?', a.id);
    else await run(db, 'UPDATE athletes SET single_credits = single_credits + 1 WHERE id = ?', a.id);
    return '1 extra session added';
  }
  if (key === 'blueprint') { await run(db, "UPDATE athletes SET online = CASE WHEN online IN ('pro','track') THEN online ELSE 'blueprint' END WHERE id = ?", a.id); return 'Online Swing Assessment active'; }
  if (key === 'track') { await run(db, "UPDATE athletes SET online = 'track', online_cancel_at = NULL WHERE id = ?", a.id); return 'JC College Tracker active'; }
  if (key === 'pro') { await run(db, "UPDATE athletes SET online = 'pro', online_cancel_at = NULL WHERE id = ?", a.id); return 'Online Pro active'; }
  if (key === 'report' || key === 'perf') return grantAddon(db, a, key);
  return 'Payment recorded';
}

// ---------------- Owner: record a payment (and turn on access)

export function ownerPaymentForm(a, back) {
  const opts = options(a);
  const id = `pf${a.id}`;
  return `<form method="post" action="/coach/payments" id="${id}"><input type="hidden" name="back" value="${esc(back)}"><input type="hidden" name="athlete_id" value="${a.id}">
<label>Paid for</label><select name="key" onchange="var o=this.options[this.selectedIndex];this.form.amount.value=o.dataset.price||'';this.form.querySelector('.sess').style.display=this.value.indexOf('plan')===0?'':'none';this.form.sessions.max=o.dataset.n||12;this.form.sessions.value=o.dataset.n||''">
${opts.map((o, i) => `<option value="${o.key}" data-price="${o.price}"${o.key.startsWith('plan') ? ` data-n="${o.key.slice(4)}"` : ''}${i === 0 ? ' selected' : ''}>${esc(o.label)} · $${o.price}</option>`).join('')}
<option value="other" data-price="">Other (money only)</option></select>
<div class="row"><div style="flex:1;min-width:110px"><label>Amount ($)</label><input name="amount" inputmode="decimal" value="${opts[0].price}" required></div>
<div style="flex:1;min-width:110px"><label>Method</label><select name="method">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
<div class="sess" style="flex:1;min-width:130px"><label>Sessions this month</label><input name="sessions" type="number" min="1" max="${opts[0].key.slice(4)}" value="${opts[0].key.slice(4)}" inputmode="numeric"></div></div>
<label>Note (optional)</label><input name="note" maxlength="200">
<div style="margin-top:14px"><button class="btn small">Record payment &amp; give access</button></div></form>
<p class="muted" style="font-size:14px">The family can book right away. Joining mid-month? Lower the sessions and the amount (sessions left × plan rate).</p>`;
}

export async function recordAndApply(db, f, back) {
  const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', +f.get('athlete_id'));
  const sep = back.includes('?') ? '&' : '?';
  const fail = (m) => redirect(`${back}${sep}err=` + encodeURIComponent(m));
  if (!a) return fail('Choose an athlete.');
  const key = String(f.get('key') || 'other');
  const opt = findOption(a, key);
  if (key !== 'other' && !opt) return fail('Choose what was paid for.');
  const dollars = Number(String(f.get('amount') || '').replace(/[$,\s]/g, ''));
  if (!(dollars > 0 && dollars < 100000)) return fail('Enter the amount paid.');
  const method = METHODS[f.get('method')] ? f.get('method') : 'cash';
  const what = key === 'other' ? 'Payment recorded' : await applyAccess(db, a, key, parseInt(f.get('sessions'), 10));
  await run(db, 'INSERT INTO payments (athlete_id, kind, amount, method, note) VALUES (?, ?, ?, ?, ?)', a.id, opt ? opt.payKind : 'other', Math.round(dollars * 100), method, String(f.get('note') || '').slice(0, 200));
  await run(db, "UPDATE pay_requests SET confirmed_at = datetime('now') WHERE athlete_id = ? AND confirmed_at IS NULL AND declined_at IS NULL AND item = ?", a.id, key);
  return redirect(`${back}${sep}msg=` + encodeURIComponent(`${a.name}: ${money(dollars * 100)} ${METHODS[method]} recorded. ${what}.`));
}

// ---------------- Parent: "I'll pay with cash or Zelle"

export async function parentCashBox(db, a) {
  const pending = await all(db, 'SELECT * FROM pay_requests WHERE athlete_id = ? AND confirmed_at IS NULL AND declined_at IS NULL ORDER BY id DESC', a.id);
  const opts = options(a).filter((o) => o.key !== a.online && !(o.key === 'blueprint' && a.online));
  const pendingHtml = pending.map((p) => { const o = findOption(a, p.item); return `<div class="alert" style="margin:10px 0 0">Waiting for us to confirm: <b>${esc(o ? o.label : p.item)}</b> · ${money(p.amount)} by ${esc(METHODS[p.method] || p.method)}. You can book once it's confirmed.</div>`; }).join('');
  return `<div id="cash" style="margin-top:18px;border-top:1px solid #1e242b;padding-top:16px;scroll-margin-top:90px">
<h3 style="margin-top:0">Paying with cash or Zelle?</h3>
<p class="muted" style="font-size:15px">Members pay each month between the 1st and the 5th. Tell us below when you've sent it, and JC confirms it.</p>
<div style="background:#07090b;border:1px solid #1e242b;border-radius:10px;padding:12px 14px;margin-bottom:12px"><b>Zelle:</b> (786) 580-8385 · JC Hitting Performance<br><span class="muted" style="font-size:14px">Zelle: add your athlete's name in the memo. Cash: pay at the facility.</span></div>
<form method="post" action="/portal/athletes/${a.id}/cash" class="row" style="align-items:flex-end">
<div style="flex:2;min-width:200px"><label>Paying for</label><select name="key">${opts.map((o) => `<option value="${o.key}"${a.plan && o.key === 'plan' + a.plan ? ' selected' : ''}>${esc(o.label)} · $${o.price}</option>`).join('')}</select></div>
<div style="flex:1;min-width:120px"><label>Method</label><select name="method">${(() => { let p = {}; try { p = JSON.parse(a.perms || '{}'); } catch { p = {}; } return [p.pay_zelle === false ? '' : '<option value="zelle">Zelle</option>', p.pay_cash === false ? '' : '<option value="cash">Cash</option>'].join(''); })()}</select></div>
<div><button class="btn ghost">Let us know</button></div></form>${pendingHtml}</div>`;
}

export async function parentCashRequest(db, a, f) {
  const key = String(f.get('key') || '');
  const opt = findOption(a, key);
  if (!opt) return redirect(`/portal?a=${a.id}&err=` + encodeURIComponent('Choose what you are paying for.'));
  const method = f.get('method') === 'cash' ? 'cash' : 'zelle';
  if (await one(db, 'SELECT id FROM pay_requests WHERE athlete_id = ? AND item = ? AND confirmed_at IS NULL AND declined_at IS NULL', a.id, key)) return redirect(`/portal?a=${a.id}&msg=` + encodeURIComponent("Already sent. We'll confirm it soon."));
  const price = opt.price;
  await run(db, 'INSERT INTO pay_requests (athlete_id, item, amount, method) VALUES (?, ?, ?, ?)', a.id, key, Math.round(price * 100), method);
  emailOwner(`${METHODS[method]} to collect: ${a.name} · $${price}`, `${METHODS[method]} payment to confirm`, [['For', opt.label], ['Amount', '$' + price], ['Method', METHODS[method]], ...(await who(db, a.id)), ['Next step', 'Confirm it in the owner area once the money is received']], '/coach', 'Confirm payment');
  return redirect(`/portal?a=${a.id}&msg=` + encodeURIComponent(`Thanks! ${method === 'zelle' ? 'Send your Zelle to (786) 580-8385 with your athlete\'s name in the memo. ' : ''}We'll confirm your ${METHODS[method]} payment, and your sessions show up as soon as it's confirmed.`));
}

// ---------------- Owner: confirm requests

export async function pendingList(db, back = 'today') {
  const rows = await all(db, 'SELECT r.*, a.name, a.status, a.plan_rate, a.online, a.period FROM pay_requests r JOIN athletes a ON a.id = r.athlete_id WHERE r.confirmed_at IS NULL AND r.declined_at IS NULL ORDER BY r.id');
  const period = currentPeriod();
  const due = await all(db, "SELECT id, name, plan, plan_rate, next_plan FROM athletes WHERE status = 'Active Member' AND stripe_subscription_id IS NULL AND plan IS NOT NULL AND cancel_at IS NULL AND (period IS NULL OR period < ?) ORDER BY name", period);
  const changes = await all(db, "SELECT id, name, plan, next_plan, stripe_subscription_id FROM athletes WHERE next_plan IS NOT NULL AND status = 'Active Member' AND cancel_at IS NULL ORDER BY name");
  if (!rows.length && !due.length && !changes.length) return '';
  const row = 'display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #1e242b;padding:10px 0;flex-wrap:wrap';
  return `<div class="card" style="border-left:4px solid #60C9E7"><h2>Cash &amp; Zelle</h2>
${rows.map((r) => { const o = findOption(r, r.item); return `<div style="${row}"><span><a href="/coach/athletes/${r.athlete_id}"><b>${esc(r.name)}</b></a> · ${esc(o ? o.label : r.item)}<br><span class="muted" style="font-size:14px">${money(r.amount)} by ${esc(METHODS[r.method] || r.method)} · sent ${formatDate(String(r.created_at).slice(0, 10))}</span></span>
<span class="row" style="gap:6px"><form class="inline" method="post" action="/coach/requests/${r.id}/confirm" onsubmit="return confirm('Confirm you received ${money(r.amount)} from ${esc(String(r.name).replace(/['"\\]/g, ''))}? Their access turns on now.')"><input type="hidden" name="back" value="${back}"><button class="btn small">Received · give access</button></form><form class="inline" method="post" action="/coach/requests/${r.id}/decline"><input type="hidden" name="back" value="${back}"><button class="btn small ghost">Decline</button></form></span></div>`; }).join('')}
${due.length ? `<h3 style="margin-top:16px">Cash/Zelle members, ${formatDate(period + '-01', { month: 'long' })} not paid · ${nowLocal().day <= PAY_BY_DAY ? `they can book until the ${PAY_BY_DAY}th` : 'booking paused'}</h3>${due.map((d) => { const n = d.next_plan || d.plan; return `<div style="${row}"><a href="/coach/athletes/${d.id}">${esc(d.name)}</a><span class="muted">${n} sessions · $${n * PLANS[n]}${d.next_plan ? ' (new plan)' : ''}</span></div>`; }).join('')}<p class="muted" style="font-size:14px">Record the payment when it arrives. From the 6th they can't book until it's recorded.</p>` : ''}${changes.length ? `<h3 style="margin-top:16px">Plan changes for next month</h3>${changes.map((c) => `<div style="${row}"><a href="/coach/athletes/${c.id}">${esc(c.name)}</a><span class="muted">${c.plan} → ${c.next_plan} a month${c.stripe_subscription_id ? ' · card: change it in Stripe' : ' · applied when you record next payment'}</span></div>`).join('')}` : ''}</div>`;
}

export async function requestAction(db, path, f) {
  const m = path.match(/^\/coach\/requests\/(\d+)\/(confirm|decline)$/);
  if (!m) return null;
  const back = f.get('back') === 'business' ? '/coach/business' : '/coach';
  const r = await one(db, 'SELECT * FROM pay_requests WHERE id = ? AND confirmed_at IS NULL AND declined_at IS NULL', +m[1]);
  if (!r) return redirect(back);
  const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', r.athlete_id);
  if (m[2] === 'decline') { await run(db, "UPDATE pay_requests SET declined_at = datetime('now') WHERE id = ?", r.id); await alertParentOf(db, a.id, { kind: 'notpaid', title: `We haven't received your ${money(r.amount)} yet`, body: `${r.method === 'zelle' ? 'Zelle' : 'Cash'} · check your bank app, or text us at (786) 580-8385.`, label: 'Pay now', url: `/portal?a=${a.id}#cash`, key: `np-${r.id}` }); return redirect(`${back}?msg=` + encodeURIComponent(`${a.name}: marked not received yet. The family sees it.`)); }
  const opt = findOption(a, r.item);
  const what = await applyAccess(db, a, r.item);
  await run(db, 'INSERT INTO payments (athlete_id, kind, amount, method) VALUES (?, ?, ?, ?)', a.id, opt ? opt.payKind : 'other', r.amount, r.method);
  await run(db, "UPDATE pay_requests SET confirmed_at = datetime('now') WHERE id = ?", r.id);
  await alertParentOf(db, a.id, { kind: 'paid', title: 'Payment confirmed', body: `${opt ? opt.label : r.item} · ${r.method === 'zelle' ? 'Zelle' : 'Cash'} ${money(r.amount)}`, label: opt && /^(plan|single|extra)/.test(r.item) ? 'Book' : '', url: `/portal/schedule?a=${a.id}`, key: `pd-${r.id}` });
  return redirect(`${back}?msg=` + encodeURIComponent(`${a.name}: ${money(r.amount)} confirmed. ${what}.`));
}
