// Company side of the player profile, laid out like the approved sketch:
// Overview · Plan · Sessions · Progress · Payments · Notes & videos · Permissions · Company only
import { one, all, many } from './db.js';
import { esc } from './html.js';
import { nowLocal, addDays, currentPeriod, formatDate, formatHour } from './schedule.js';
import { RESCHEDULES_PER_MONTH, reschedulesUsed, spotsOf, spotsText } from './spots.js';
import { routineNames } from './routines.js';

export const PT_CSS = `<style>.pt-k{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0 0 14px}@media(min-width:760px){.pt-k{grid-template-columns:repeat(4,minmax(0,1fr))}}
.pt-k>div{border:1px solid #22313a;border-radius:14px;padding:12px 14px;background:#0d1417;min-width:0}.pt-k .l{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#a8b6bd}.pt-k .v{font-family:Oswald,sans-serif;font-size:26px;line-height:1.25;margin-top:4px}.pt-k .s{font-size:13px;color:#a8b6bd;margin-top:2px}
.pt-t{width:100%;border-collapse:collapse;font-size:14px}.pt-t th{text-align:left;font-size:12px;color:#a8b6bd;text-transform:uppercase;letter-spacing:.04em;padding:8px 10px;border-bottom:1px solid #22313a}.pt-t td{padding:9px 10px;border-bottom:1px solid #1b262c}.pt-t tr:last-child td{border-bottom:0}
.pt-gb{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}@media(min-width:900px){.pt-gb{grid-template-columns:minmax(0,1fr) 420px}}.pt-gb>.card{margin:0}.pt-gb .pt-t th:nth-child(4),.pt-gb .pt-t td:nth-child(4),.pt-gb .pt-t th:nth-child(6),.pt-gb .pt-t td:nth-child(6),.pt-gb .pt-t th:nth-child(7),.pt-gb .pt-t td:nth-child(7),.pt-gb .pt-t th:nth-child(8),.pt-gb .pt-t td:nth-child(8),.pt-gb .pt-t th:nth-child(9),.pt-gb .pt-t td:nth-child(9){display:none}.pt-gbp .btn{white-space:nowrap;font-size:14px;padding-left:10px;padding-right:10px}.pt-gbp{border:2px solid #60C9E7;display:flex;flex-direction:column;gap:10px}.pt-gbp label{margin:0}.pt-gbl{font-size:12px;color:#60C9E7;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.pt-h{font:700 20px Oswald,sans-serif;margin:22px 0 10px;border-bottom:1px solid #22313a;padding-bottom:6px}.pt-ok{color:#4cd28a}.pt-bad{color:#ef7d7d}.pt-warn{color:#f2c14e}
.pt-two{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}@media(min-width:760px){.pt-two{grid-template-columns:repeat(2,minmax(0,1fr))}}.pt-two>.card{margin:0}.pt-r{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #1b262c;font-size:14px}.pt-r:first-of-type{border-top:0}</style>`;
const k = (l, v, s, cls = '') => `<div><div class="l">${l}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div></div>`;
const STATUS = { booked: ['Booked', ''], attended: ['Done ✓', 'pt-ok'], no_show: ['No-show · used', 'pt-bad'], late_cancel: ['Late cancel · used', 'pt-bad'], cancelled: ['Given back ✓', 'pt-ok'] };
const TYPE = { plan: 'Plan', extra: 'Extra', single: 'Single', makeup: 'Make-up', free: 'Free' };

export async function sessionsTab(db, a, bal, { isOwner = false, give = 0 } = {}) {
  const today = nowLocal().date, per = currentPeriod(), d90 = addDays(today, -90);
  const [[rows, [att]], used, spots] = await Promise.all([
    many(db, [["SELECT * FROM bookings WHERE athlete_id = ? AND (status <> 'cancelled' OR cancel_reason LIKE 'Given back%') ORDER BY date DESC, hour DESC LIMIT 40", a.id],
      ["SELECT SUM(status = 'attended') AS a, SUM(status IN ('attended','no_show','late_cancel')) AS t, SUM(status = 'no_show') AS ns FROM bookings WHERE athlete_id = ? AND date BETWEEN ? AND ?", a.id, d90, today]]),
    reschedulesUsed(db, a.id, per), spotsOf(db, a.id),
  ]);
  const names = await routineNames(db, rows.map((b) => ({ id: b.id, routine_id: b.routine_id, athlete_id: a.id, date: b.date })));
  const month = rows.filter((b) => b.period === per);
  const done = month.filter((b) => b.status === 'attended').length, booked = month.filter((b) => b.status === 'booked').length;
  const allowed = a.status === 'Active Member' ? (a.sessions_allowed || a.plan || 0) + (a.extra_credits || 0) : 0;
  const kp = `<div class="pt-k">${k('This month', allowed ? `${done} / ${allowed}` : String(done), allowed ? `${booked} booked · ${bal.planLeft} to book` : `${booked} booked`)}${k('Attendance (3 mo)', att && att.t ? `${Math.round(att.a / att.t * 100)}%` : '—', att && att.t ? `${att.ns || 0} no-show${att.ns === 1 ? '' : 's'}` : 'no sessions yet')}${k('Cancels left', String(Math.max(0, RESCHEDULES_PER_MONTH - used)), `of ${RESCHEDULES_PER_MONTH} this month`)}${k('Moves this month', String(month.reduce((t, b) => t + (b.moves || 0), 0)), '1 per session')}${k('Home spot', spots.length ? esc(spotsText(spots)) : 'None', spots.length ? 'booked every week' : 'not set')}</div>`;
  const tr = rows.map((b) => { const [st, cls] = STATUS[b.status] || [b.status, '']; return `<tr><td>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td>${formatHour(b.hour)}</td><td>${b.coach ? esc(b.coach) : '<span class="muted">To be set</span>'}</td><td>${names[b.id] ? esc(names[b.id]) : '<span class="muted">—</span>'}</td><td class="${cls}">${st}</td><td>${b.confirmed_at ? '<span class="pt-ok">Parent ✓</span>' : '—'}</td><td>${TYPE[b.source] || esc(b.source)}</td><td>${b.status === 'booked' && b.date >= today ? `<a href="/coach/day?d=${b.date}">Day list</a>` : b.status === 'attended' ? `<a href="/coach/quick?b=${b.id}">Note</a>` : ''}</td><td>${isOwner && (b.status === 'late_cancel' || b.status === 'no_show') ? `<a class="btn small ghost" style="border-color:#60C9E7;color:#60C9E7" href="/coach/athletes/${a.id}?give=${b.id}#sessions">Give session back</a>` : ''}</td></tr>`; }).join('');
  return `${PT_CSS}${kp}<div class="row" style="gap:8px;margin:0 0 14px;flex-wrap:wrap"><a class="btn" href="/coach/schedule">Book for him</a><a class="btn ghost" href="#account" data-go="account">Add extra session</a><a class="btn ghost" href="/coach/athletes/${a.id}/spot">Change home spot</a><span class="muted" style="margin-left:auto;align-self:center;font-size:13px">The family sees the same list.</span></div>
${give ? `<div class="pt-gb">` : ''}<div class="card"><div class="scroll"><table class="pt-t"><thead><tr><th>Date</th><th>Hour</th><th>Coach</th><th>Routine</th><th>Status</th><th>Confirmed</th><th>Type</th><th></th><th></th></tr></thead><tbody>${tr || '<tr><td colspan="9" class="muted">No sessions yet.</td></tr>'}</tbody></table></div></div>${give ? (await giveBackPanel(db, a, give)) + '</div>' : ''}`;
}

// Owner only: give a late-cancelled or no-show session back (real emergencies). Families never see this option.
export const GIVE_REASONS = ['Sick', 'Injury', 'Family emergency', 'School or team conflict', 'Other'];
async function giveBackPanel(db, a, id) {
  const b = await one(db, "SELECT * FROM bookings WHERE id = ? AND athlete_id = ? AND status IN ('late_cancel','no_show')", id, a.id);
  if (!b) return '';
  const hist = await all(db, "SELECT g.*, bk.date FROM session_givebacks g LEFT JOIN bookings bk ON bk.id = g.booking_id WHERE g.athlete_id = ? AND g.created_at >= datetime('now', '-12 months') ORDER BY g.id DESC", a.id);
  const recent = hist.filter((h) => h.created_at >= new Date(Date.now() - 92 * 864e5).toISOString().slice(0, 19).replace('T', ' '));
  const last = hist[0];
  const fmt = (d) => formatDate(String(d).slice(0, 10), { month: 'short', day: 'numeric' });
  const warn = recent.length ? `<div style="background:#1f1a0e;border:1px solid #5a4a1c;border-radius:10px;padding:10px 12px;font-size:14px;line-height:1.5"><b class="pt-warn">${recent.length === 1 ? 'Second' : `${recent.length + 1}th`} emergency in 3 months</b><br>Last one: ${fmt(last.date || last.created_at)} · ${esc(last.reason)} · you gave it back.</div>` : '';
  return `<form class="card pt-gbp" method="post" action="/coach/bookings/${b.id}/giveback">
<div class="pt-gbl">Give session back · owner only</div>
<div style="font:600 22px Oswald,sans-serif;text-transform:uppercase">${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour).replace(':00', '')} · ${b.status === 'no_show' ? 'No-show' : 'Late cancel'}</div>
<label for="gbr">Reason (required)</label><select id="gbr" name="reason" required><option value="">Choose one</option>${GIVE_REASONS.map((r) => `<option>${r}</option>`).join('')}</select>
<label for="gbn">Note</label><input id="gbn" name="note" maxlength="200" placeholder="Mom texted at 11 AM, fever.">
${warn}<div class="muted" style="font-size:13px">Emergencies in the last 12 months: ${hist.length}</div>
<div class="row" style="gap:10px"><button class="btn" name="do" value="give" style="flex:1">Give session back</button><a class="btn ghost" style="flex:1;text-align:center" href="/coach/athletes/${a.id}#sessions">Keep as used</a></div>
<p class="muted" style="font-size:12px;margin:0">The session goes back to his ${formatDate(b.period + '-01', { month: 'long' })} balance to rebook. Coaches don't see this button. Everything is saved in his history.</p></form>`;
}

// "Company only" (owner): money summary, risk, where he came from, then the old Account tools
export async function companyOnlyTab(db, a, isOwner, flagsHtml) {
  const today = nowLocal().date, d90 = addDays(today, -90);
  const R = await many(db, [['SELECT COALESCE(SUM(amount),0) AS s, COUNT(DISTINCT substr(created_at,1,7)) AS m FROM payments WHERE athlete_id = ?', a.id],
    ["SELECT MIN(date) AS d FROM bookings WHERE athlete_id = ? AND status = 'attended'", a.id],
    ["SELECT SUM(status = 'attended') AS a, SUM(status IN ('attended','no_show','late_cancel')) AS t FROM bookings WHERE athlete_id = ? AND date BETWEEN ? AND ?", a.id, d90, today],
    ["SELECT MAX(date) AS d FROM bookings WHERE athlete_id = ? AND status IN ('booked','attended')", a.id],
    ["SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND status = 'attended'", a.id],
    ["SELECT coach, COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND status = 'attended' AND coach IS NOT NULL GROUP BY coach ORDER BY n DESC", a.id]]);
  const [pay, first, att, last] = [isOwner ? R[0][0] : null, R[1][0], R[2][0], R[3][0]];
  const attPct = att && att.t ? Math.round(att.a / att.t * 100) : null;
  const quiet = last && last.d ? Math.round((Date.parse(today) - Date.parse(last.d)) / 864e5) : null;
  const risk = attPct == null ? ['—', ''] : attPct < 70 || (quiet != null && quiet > 14) ? ['High', 'pt-bad'] : attPct < 85 ? ['Medium', 'pt-warn'] : ['Low', 'pt-ok'];
  const sessions = R[4][0].n;
  const mix = R[5];
  const mixN = mix.reduce((t, m) => t + m.n, 0);
  const money = isOwner ? `<div class="pt-k">${k('Paid all time', `$${Math.round(pay.s / 100).toLocaleString('en-US')}`, `${pay.m} month${pay.m === 1 ? '' : 's'}`)}${k('Per month', pay.m ? `$${Math.round(pay.s / 100 / pay.m).toLocaleString('en-US')}` : '—', 'average')}${k('Per session', sessions ? `$${(pay.s / 100 / sessions).toFixed(2)}` : '—', `${sessions} sessions done`)}${k('Risk', risk[0], attPct == null ? 'not enough sessions' : `attendance ${attPct}%${quiet != null && quiet > 14 ? ` · ${quiet} days without a session` : ''}`, risk[1])}</div>` : `<div class="pt-k">${k('Risk', risk[0], attPct == null ? 'not enough sessions' : `attendance ${attPct}%`, risk[1])}${k('Sessions done', String(sessions), 'all time')}</div>`;
  const from = `<div class="card"><h2 style="margin-top:0">Where he came from</h2><div class="pt-r"><span>Source</span><b>${esc(a.source || a.heard_from || '—')}</b></div><div class="pt-r"><span>First session</span><b>${first && first.d ? formatDate(first.d, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</b></div><div class="pt-r"><span>Last booking</span><b>${last && last.d ? formatDate(last.d, { month: 'short', day: 'numeric' }) : '—'}</b></div></div>`;
  const coachMix = `<div class="card"><h2 style="margin-top:0">Coach mix</h2>${mix.length ? mix.map((m) => `<div class="pt-r"><span>${esc(m.coach)}</span><b>${Math.round(m.n / mixN * 100)}% · ${m.n} session${m.n === 1 ? '' : 's'}</b></div>`).join('') : '<p class="muted" style="margin:0">Fills in as coaches mark sessions Done.</p>'}</div>`;
  return `${PT_CSS}${money}<div class="pt-two">${from}${coachMix}</div><div class="card"><h2 style="margin-top:0">Flags and internal notes</h2>${flagsHtml}</div>`;
}

// ---------------- Overview (as in the sketch): a grid of cards, "Shared" vs "Company only"
import { sessionRoutine, thumb } from './routines.js';
const tag = (t) => t === 's' ? '<span class="ov-tag">Shared</span>' : '<span class="ov-tag c">Company only</span>';
export const OV_CSS = `<style>.ov-leg{display:flex;gap:10px;align-items:center;font-size:13px;color:#a8b6bd;margin:0 0 12px;flex-wrap:wrap}.ov-tag{font-size:11px;color:#60C9E7;border:1px solid #2b5666;border-radius:999px;padding:2px 8px;font-weight:700;white-space:nowrap}.ov-tag.c{color:#f2c14e;border-color:#8a6a1c}
.ov-g{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;margin:0 0 14px}@media(min-width:900px){.ov-g{grid-template-columns:repeat(3,minmax(0,1fr))}.ov-g .w2{grid-column:span 2}}
.ov-c{background:#0d1417;border:1px solid #22313a;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;min-width:0}.ov-c h2{margin:0;font:600 18px Oswald,sans-serif}.ov-hd{display:flex;justify-content:space-between;align-items:center;gap:10px}
.ov-big{font:700 28px/1.15 Oswald,sans-serif}.ov-r{display:flex;justify-content:space-between;gap:10px;font-size:14px;color:#dfe8eb}.ov-r b{font-weight:600}.ov-m{font-size:13px;color:#a8b6bd}
.ov-bar{height:10px;background:#16202a;border-radius:5px;display:flex;overflow:hidden}.ov-bar i{display:block;height:100%}
.ov-rt{background:#60C9E7;color:#000;border-radius:10px;padding:9px 12px;font:700 22px Oswald,sans-serif}
.ov-co{background:#1a1608;border:1px solid #5c4a16;border-radius:14px;padding:14px 16px;margin:0 0 14px}.ov-co h2{margin:0;font:600 18px Oswald,sans-serif;color:#f2c14e}.ov-cog{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:10px}@media(min-width:760px){.ov-cog{grid-template-columns:repeat(4,minmax(0,1fr))}}.ov-cog .l{font-size:12px;color:#d9c79a;font-weight:600}.ov-cog .v{font:600 24px Oswald,sans-serif}</style>`;

export async function overviewCards(db, a, bal, isOwner, planBox) {
  const today = nowLocal().date, per = currentPeriod();
  const [up, month, tests, [grade], [att], [pay], [doneAll]] = await many(db, [
    ["SELECT id, date, hour, coach, confirmed_at, routine_id FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date >= ? ORDER BY date, hour LIMIT 4", a.id, today],
    ["SELECT status FROM bookings WHERE athlete_id = ? AND period = ? AND status IN ('booked','attended','no_show','late_cancel')", a.id, per],
    ['SELECT date, exit_velo, bat_speed FROM rapsodo WHERE athlete_id = ? ORDER BY date', a.id],
    ['SELECT * FROM grades WHERE athlete_id = ? ORDER BY period DESC LIMIT 1', a.id],
    ["SELECT SUM(status = 'attended') AS a, SUM(status IN ('attended','no_show','late_cancel')) AS t FROM bookings WHERE athlete_id = ? AND date BETWEEN ? AND ?", a.id, addDays(today, -90), today],
    ['SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE athlete_id = ?', a.id],
    ["SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND status = 'attended'", a.id]]);
  const nx = up[0];
  const next = `<div class="ov-c"><div class="ov-hd"><h2>NEXT SESSION</h2>${tag('s')}</div>${nx ? `<div class="ov-big">${formatDate(nx.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(nx.hour)}</div><div class="ov-r"><span>${nx.coach ? `Coach ${esc(nx.coach)}` : '<span class="ov-m">Coach to be set</span>'}</span></div><div class="ov-m" style="color:${nx.confirmed_at ? '#4cd28a' : '#a8b6bd'}">${nx.confirmed_at ? 'Confirmed by parent' : 'Not confirmed yet'}</div>${up.slice(1).map((b) => `<div class="ov-r"><span>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</span><span class="ov-m">${b.coach ? esc(b.coach) : 'Coach to be set'}</span></div>`).join('')}` : '<div class="ov-m">No session booked.</div>'}</div>`;
  const done = month.filter((s) => s.status === 'attended').length, booked = month.filter((s) => s.status === 'booked').length;
  const allowed = a.status === 'Active Member' ? (a.sessions_allowed || a.plan || 0) + (a.extra_credits || 0) : Math.max(done + booked, 1);
  const sess = `<div class="ov-c"><div class="ov-hd"><h2>SESSIONS · ${formatDate(per + '-01', { month: 'long' }).toUpperCase()}</h2>${tag('s')}</div><div style="display:flex;align-items:baseline;gap:8px"><span class="ov-big">${done}</span><span class="ov-m">done${a.status === 'Active Member' ? ` of ${allowed}` : ''} · ${booked} booked${a.status === 'Active Member' ? ` · ${bal.planLeft} to book` : ''}</span></div><div class="ov-bar"><i style="width:${Math.min(100, done / allowed * 100)}%;background:#60C9E7"></i><i style="width:${Math.min(100, booked / allowed * 100)}%;background:#2b6a7c"></i></div><div class="ov-m">■ Done · <span style="color:#2b6a7c">■</span> Booked · □ To book</div></div>`;
  const r = await sessionRoutine(db, a.id, nx ? nx.date : today, nx || null);
  const routine = `<div class="ov-c w2"><div class="ov-hd"><h2>ROUTINE · ${formatDate(per + '-01', { month: 'long' }).toUpperCase()}</h2>${tag('s')}</div>${r ? `<div class="ov-rt">${esc(r.name.toUpperCase())}</div><div class="ov-m">${r.fixes ? `Fixing: ${esc(r.fixes)} · ` : ''}${r.items.length} drill${r.items.length === 1 ? '' : 's'}${r.minutes ? ` · about ${r.minutes} min` : ''}</div><div class="rt-strip" style="grid-template-columns:repeat(auto-fill,minmax(110px,1fr))">${r.items.slice(0, 6).map((d, i) => `<div>${thumb(d)}<b>${i + 1}. ${esc(d.name)}</b><span>${esc(d.item_reps || d.reps || '')}</span></div>`).join('')}</div>` : `<div class="ov-m">No routine yet. <button type="button" data-go="plan" style="background:none;border:0;padding:0;color:#60C9E7;font:inherit;cursor:pointer">Set one in Plan ›</button></div>`}</div>`;
  const last = (k) => { for (let i = tests.length - 1; i >= 0; i--) if (tests[i][k] != null) return tests[i][k]; return null; };
  const first = (k) => { const t = tests.find((x) => x[k] != null); return t ? t[k] : null; };
  const diff = (k) => { const l = last(k), f = first(k); return l != null && f != null && l !== f ? ` <span style="color:${l > f ? '#4cd28a' : '#ef7d7d'}">${l > f ? '+' : ''}${(l - f).toFixed(1)}</span>` : ''; };
  const gv = grade ? ['timing', 'hands', 'approach', 'confidence', 'rhythm', 'balance', 'lower', 'rotation', 'bat_path', 'contact', 'quality', 'adjust', 'coachable', 'focus'].map((k) => grade[k]).filter((v) => v != null) : [];
  const prog = `<div class="ov-c"><div class="ov-hd"><h2>PROGRESS</h2>${tag('s')}</div><div class="ov-r"><span>Exit velo</span><b>${last('exit_velo') != null ? `${last('exit_velo')} mph${diff('exit_velo')}` : '—'}</b></div><div class="ov-r"><span>Bat speed</span><b>${last('bat_speed') != null ? `${last('bat_speed')} mph${diff('bat_speed')}` : '—'}</b></div><div class="ov-r"><span>Report card avg</span><b>${gv.length ? `${(gv.reduce((s, x) => s + x, 0) / gv.length).toFixed(1)} / 5` : '—'}</b></div><div class="ov-r"><span>Attendance</span><b>${att && att.t ? `${Math.round(att.a / att.t * 100)}%` : '—'}</b></div></div>`;
  const co = isOwner ? `<div class="ov-co"><div style="display:flex;gap:10px;align-items:center"><h2>COMPANY ONLY</h2><span style="font-size:13px;color:#d9c79a">Never shown to the player or family</span></div><div class="ov-cog"><div><div class="l">Paid all time</div><div class="v">$${Math.round(pay.s / 100).toLocaleString('en-US')}</div></div><div><div class="l">Plan</div><div class="v">${a.plan ? `$${a.plan * (a.plan_rate || 0)}/mo` : '—'}</div></div><div><div class="l">Sessions done</div><div class="v">${doneAll ? doneAll.n : 0}</div></div><div><div class="l">More</div><div class="v" style="font-size:16px;margin-top:6px"><button type="button" data-go="account" style="background:none;border:0;padding:0;color:#f2c14e;font:600 15px Inter,sans-serif;cursor:pointer">Company only ›</button></div></div></div></div>` : '';
  return `${OV_CSS}<div class="ov-leg">${tag('s')} the player sees this too ${isOwner ? `${tag('c')} never shown to the player` : ''}</div>
<div class="ov-g">${next}${sess}${planBox || prog}</div><div class="ov-g">${routine}${planBox ? prog : ''}</div>${co}`;
}
