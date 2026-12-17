// JC's assistant (owner only). Step 1, works today with the WhatsApp Business app:
//  - Sunday: each family's schedule for the week + open times, ready to send with one tap (wa.me link)
//  - Payments: who paid this month and how (card / cash / Zelle), and who still owes
//  - Availability: "is there space today at 4?" answered from the real calendar
// The same functions are what the WhatsApp bot (Meta + Grok/Claude) will call later.
import { one, all } from './db.js';
import { esc } from './html.js';
import { nowLocal, addDays, mondayOf, hoursFor, slotCounts, closedSet, isClosed, CAPACITY, formatHour, formatDate, currentPeriod } from './schedule.js';

const SITE = 'https://jchitting.com';
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dEs = (d) => { const x = new Date(d + 'T12:00:00Z'); return `${DIAS[x.getUTCDay()]} ${x.getUTCDate()}`; };
const hEs = (h) => (h === 12 ? '12 pm' : h > 12 ? `${h - 12} pm` : `${h} am`);
const dEn = (d) => formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' });
const usd = (c) => '$' + Math.round((c || 0) / 100).toLocaleString('en-US');
// US numbers for wa.me: digits only, add country code 1 when it's a 10-digit number
export const waNumber = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '1' + d : d.length === 11 && d[0] === '1' ? d : ''; };
const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

// ---------- Availability (the bot's "is there space?" answer)
export async function availability(db, date, hour = null) {
  const hrs = hoursFor(date).filter((h) => hour == null || h === hour);
  const [counts, closed] = await Promise.all([slotCounts(db, date, date), closedSet(db, date, date)]);
  return hrs.map((h) => ({ hour: h, left: isClosed(closed, date, h) ? 0 : Math.max(0, CAPACITY - (counts[`${date}|${h}`] || 0)) }));
}
export function availabilityText(date, slots, lang = 'en') {
  const open = slots.filter((s) => s.left > 0);
  if (!slots.length) return lang === 'es' ? `El ${dEs(date)} estamos cerrados.` : `We're closed on ${dEn(date)}.`;
  if (slots.length === 1) {
    const s = slots[0];
    return lang === 'es' ? (s.left ? `Sí, el ${dEs(date)} a las ${hEs(s.hour)} quedan ${s.left} ${s.left === 1 ? 'espacio' : 'espacios'}. Reserva aquí: ${SITE}/portal` : `El ${dEs(date)} a las ${hEs(s.hour)} está lleno.${open.length ? '' : ''}`)
      : (s.left ? `Yes, ${dEn(date)} at ${formatHour(s.hour)} has ${s.left} spot${s.left === 1 ? '' : 's'} left. Book here: ${SITE}/portal` : `${dEn(date)} at ${formatHour(s.hour)} is full.`);
  }
  if (!open.length) return lang === 'es' ? `El ${dEs(date)} está todo lleno.` : `${dEn(date)} is fully booked.`;
  return lang === 'es' ? `Espacios el ${dEs(date)}: ${open.map((s) => `${hEs(s.hour)} (${s.left})`).join(', ')}. Reserva aquí: ${SITE}/portal`
    : `Open on ${dEn(date)}: ${open.map((s) => `${formatHour(s.hour)} (${s.left})`).join(', ')}. Book here: ${SITE}/portal`;
}

// ---------- Payments: who paid this month and how, who owes
export async function paymentsSummary(db, period = currentPeriod()) {
  const paid = await all(db, `SELECT p.amount, p.kind, p.created_at, CASE WHEN p.stripe_id IS NOT NULL THEN 'card' ELSE COALESCE(p.method, 'other') END AS how, a.id, a.name
    FROM payments p JOIN athletes a ON a.id = p.athlete_id WHERE substr(p.created_at, 1, 7) = ? ORDER BY p.created_at DESC`, period);
  const owing = await all(db, `SELECT a.id, a.name, a.plan, a.plan_rate, u.name AS parent, u.phone, u.lang FROM athletes a JOIN users u ON u.id = a.parent_id
    WHERE a.status = 'Active Member' AND (a.period IS NULL OR a.period <> ?) ORDER BY a.name`, period);
  const waiting = await all(db, 'SELECT r.*, a.name FROM pay_requests r JOIN athletes a ON a.id = r.athlete_id WHERE r.confirmed_at IS NULL AND r.declined_at IS NULL ORDER BY r.id');
  const by = {}; for (const p of paid) { by[p.how] = by[p.how] || { n: 0, total: 0 }; by[p.how].n++; by[p.how].total += p.amount; }
  return { period, paid, owing, waiting, by };
}

// ---------- Sunday message: each family's sessions next week + open times
export async function sundayMessages(db, lang = 'en') {
  const lang0 = lang;
  const start = addDays(mondayOf(nowLocal().date), 7); // next Monday (on Sunday: tomorrow)
  const days = [...Array(6)].map((_, i) => addDays(start, i));
  const end = days[5];
  const rows = await all(db, `SELECT b.date, b.hour, a.id AS aid, a.name, u.id AS uid, u.name AS parent, u.phone, u.lang FROM bookings b JOIN athletes a ON a.id = b.athlete_id JOIN users u ON u.id = a.parent_id
    WHERE b.status = 'booked' AND b.date BETWEEN ? AND ? ORDER BY u.id, a.name, b.date, b.hour`, start, end);
  const fams = new Map();
  for (const r of rows) { if (!fams.has(r.uid)) fams.set(r.uid, { parent: r.parent, phone: r.phone, lang: r.lang, kids: new Map() }); const f = fams.get(r.uid); if (!f.kids.has(r.name)) f.kids.set(r.name, []); f.kids.get(r.name).push(r); }
  const [counts, closed] = await Promise.all([slotCounts(db, start, end), closedSet(db, start, end)]);
  const openLines = days.map((d) => { const o = hoursFor(d).filter((h) => !isClosed(closed, d, h) && (counts[`${d}|${h}`] || 0) < CAPACITY); return o.length ? (lang === 'es' ? `${dEs(d)}: ${o.map(hEs).join(', ')}` : `${dEn(d)}: ${o.map(formatHour).join(', ')}`) : null; }).filter(Boolean);
  const first = (n) => String(n || '').split(' ')[0];
  const weekOf = (L) => (L === 'es' ? `semana del ${dEs(start)} de ${MESES[+start.slice(5, 7) - 1]}` : `week of ${formatDate(start, { month: 'long', day: 'numeric' })}`);
  const week = weekOf(lang);
  const msgs = [...fams.values()].map((f) => {
    const lang = f.lang === 'es' || f.lang === 'en' ? f.lang : lang0, week = weekOf(lang); // each family gets the language they picked on the site
    const kids = [...f.kids.entries()].map(([n, s]) => `${first(n)}: ${s.map((x) => (lang === 'es' ? `${dEs(x.date)} ${hEs(x.hour)}` : `${formatDate(x.date, { weekday: 'short', day: 'numeric' })} ${formatHour(x.hour)}`)).join(' · ')}`).join('\n');
    const text = lang === 'es'
      ? `Hola ${first(f.parent)} 👋 Horario de JC Hitting, ${week}:\n\n${kids}\n\nSi necesitas cambiar algo, hazlo en ${SITE}/portal con 12 horas de anticipación. ¡Nos vemos! ⚾`
      : `Hi ${first(f.parent)} 👋 JC Hitting schedule, ${week}:\n\n${kids}\n\nNeed a change? Do it at ${SITE}/portal at least 12 hours ahead. See you there! ⚾`;
    return { parent: f.parent, phone: f.phone, kids: [...f.kids.keys()], text, lang };
  });
  const broadcast = lang === 'es' ? `⚾ Espacios disponibles en JC Hitting, ${week}:\n\n${openLines.join('\n') || 'Todo lleno esta semana.'}\n\nReserva en ${SITE}/portal o respóndenos aquí.`
    : `⚾ Open spots at JC Hitting, ${week}:\n\n${openLines.join('\n') || 'Fully booked this week.'}\n\nBook at ${SITE}/portal or reply here.`;
  return { start, msgs, broadcast };
}

// ---------- Owner page
export async function assistantPage(db, P, q) {
  const tab = ['sunday', 'payments', 'space'].includes(q.get('t')) ? q.get('t') : 'sunday';
  const lang = q.get('lang') === 'es' ? 'es' : 'en';
  const T = (k, l) => `<a class="btn small${tab === k ? '' : ' ghost'}" href="/coach/assistant?t=${k}&lang=${lang}">${l}</a>`;
  const L = (l, t) => `<a class="pill${lang === l ? ' active' : ''}" href="/coach/assistant?t=${tab}&lang=${l}">${t}</a>`;
  const copyBtn = (id) => `<button type="button" class="btn small ghost" onclick="var t=document.getElementById('${id}').innerText;navigator.clipboard&&navigator.clipboard.writeText(t).then(()=>{this.textContent='Copied ✓'})">Copy</button>`;
  const bubble = (id, text) => `<div id="${id}" style="white-space:pre-wrap;background:#0b0e12;border:1px solid #1e242b;border-radius:12px;padding:12px;font-size:15px;margin:8px 0">${esc(text)}</div>`;
  let body = '';
  if (tab === 'sunday') {
    const S = await sundayMessages(db, lang);
    body = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Open spots</h2>${copyBtn('bc')}</div><p class="muted" style="font-size:14px">For your WhatsApp broadcast list or Status.</p>${bubble('bc', S.broadcast)}</div>
<div class="card"><h2>Message for each family (${S.msgs.length})</h2><p class="muted" style="font-size:14px">Tap <b>Send</b>: WhatsApp opens with the message ready. Just hit send. Families who picked Spanish on the website get theirs in Spanish (marked ES).</p>
${S.msgs.map((m, i) => `<div style="border-top:1px solid #1e242b;padding:12px 0"><div class="row" style="justify-content:space-between;align-items:center;gap:8px"><b>${esc(m.parent)}</b>${m.lang === 'es' ? ' <span class="pill">ES</span>' : ''}${waNumber(m.phone) ? `<a class="btn small" href="${waLink(m.phone, m.text)}" target="_blank" rel="noopener">Send on WhatsApp</a>` : '<span class="pill" style="border-color:#e0a03a;color:#e0a03a">No phone</span>'}</div>${bubble('m' + i, m.text)}</div>`).join('') || '<p class="muted">No one booked for next week yet.</p>'}</div>`;
  }
  if (tab === 'payments') {
    const S = await paymentsSummary(db);
    const label = { card: 'Card', cash: 'Cash', zelle: 'Zelle', other: 'Other' };
    body = `<div class="grid">${['card', 'cash', 'zelle'].map((k) => `<div class="card"><div class="stat">${usd(S.by[k]?.total)}</div><div class="muted">${label[k]} · ${S.by[k]?.n || 0} payments</div></div>`).join('')}</div>
${S.waiting.length ? `<div class="card" style="border-color:#e0a03a"><h2>To confirm (${S.waiting.length})</h2><p class="muted" style="font-size:14px">They say they paid. Confirm when the money arrives.</p>${S.waiting.map((r) => `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding:8px 0"><span><a href="/coach/athletes/${r.athlete_id}">${esc(r.name)}</a> · ${esc(r.item)}</span><span>${usd(r.amount)} · ${esc(label[r.method] || r.method)}</span></div>`).join('')}<a class="btn small" href="/coach/payments" style="margin-top:8px">Confirm payments</a></div>` : ''}
<div class="card"><h2>Owe this month (${S.owing.length})</h2>${S.owing.map((a) => { const pf = String(a.parent || '').split(' ')[0], kf = String(a.name).split(' ')[0], amt = (a.plan || 0) * (a.plan_rate || 0); const t = (a.lang || lang) === 'es' ? `Hola ${pf}, un recordatorio amable: el pago de ${kf} para este mes ($${amt}) está pendiente. Zelle: (786) 580-8385, o en efectivo en la academia. ¡Gracias! ⚾` : `Hi ${pf}, a friendly reminder: ${kf}'s payment for this month ($${amt}) is still pending. Zelle: (786) 580-8385, or cash at the facility. Thank you! ⚾`; return `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding:8px 0;gap:8px"><span><a href="/coach/athletes/${a.id}">${esc(a.name)}</a> <span class="muted">· ${esc(a.parent || '')}${a.plan ? ` · $${a.plan * a.plan_rate}` : ''}</span></span>${waNumber(a.phone) ? `<a class="btn small ghost" href="${waLink(a.phone, t)}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`; }).join('') || '<p class="muted">Nobody owes. ✓</p>'}</div>
<div class="card"><h2>Paid this month (${S.paid.length})</h2>${S.paid.map((p) => `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding:8px 0"><span><a href="/coach/athletes/${p.id}">${esc(p.name)}</a> <span class="muted">· ${esc(String(p.created_at).slice(5, 10))}</span></span><span>${usd(p.amount)} · ${label[p.how] || esc(p.how)}</span></div>`).join('') || '<p class="muted">No payments yet this month.</p>'}</div>`;
  }
  if (tab === 'space') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : nowLocal().date;
    const hour = q.get('h') ? +q.get('h') : null;
    const slots = await availability(db, date, Number.isFinite(hour) ? hour : null);
    const text = availabilityText(date, slots, lang);
    body = `<div class="card"><h2>Is there space?</h2><form class="row" style="gap:8px" method="get"><input type="hidden" name="t" value="space"><input type="hidden" name="lang" value="${lang}"><input type="date" name="date" value="${date}" style="margin:0;max-width:180px"><select name="h" style="margin:0;max-width:140px"><option value="">All day</option>${hoursFor(date).map((h) => `<option value="${h}" ${h === hour ? 'selected' : ''}>${formatHour(h)}</option>`).join('')}</select><button class="btn small">Check</button></form>
<div class="row" style="justify-content:space-between;align-items:center;margin-top:12px"><b>Reply ready to send</b>${copyBtn('av')}</div>${bubble('av', text)}
${slots.length > 1 ? `<div style="margin-top:8px">${slots.map((s) => `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding:6px 0"><span>${formatHour(s.hour)}</span><span class="${s.left ? '' : 'muted'}">${s.left ? `${s.left} open` : 'Full'}</span></div>`).join('')}</div>` : ''}</div>`;
  }
  return P({ title: 'Assistant', active: '/coach/business', body: `<p><a href="/coach/business">← Business</a></p><div class="row" style="justify-content:space-between;align-items:center"><h1 style="margin:0">Assistant</h1><span class="row" style="gap:6px">${L('en', 'Messages in English')}${L('es', 'Messages in Spanish')}</span></div>
<p class="muted" style="font-size:14px">Step 1: works today with your WhatsApp Business. Later the bot does this by itself.</p><div class="row" style="gap:8px;margin-bottom:14px">${T('sunday', 'Sunday')}${T('payments', 'Payments')}${T('space', 'Is there space?')}</div>${body}` });
}
