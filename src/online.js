// Online training: Online Swing Assessment ($99 one time) and Online Pro ($179/month)
// Videos are sent as links; reviews come back as coach notes; messages, routine, hitting and game logs.
import { one, all, run } from './db.js';
import { emailOwner, who } from './mail.js';
import { esc, redirect } from './html.js';
import { stripe } from './stripe.js';
import { logCommentForm, logReply } from './coaching.js';
import { nowLocal, formatDate, currentPeriod } from './schedule.js';

export const ONLINE = {
  blueprint: { price: 99, name: 'Online Swing Assessment', short: 'Swing Assessment' },
  pro: { price: 179, name: 'Online Pro', short: 'Online Pro' },
};
const BLUEPRINT_VIDEOS = 2;
const FEEL = ['', 'Bad', 'Off', 'OK', 'Good', 'Great'];
const SMS = 'sms:+17865808385';

const isUrl = (u) => /^https:\/\/[^\s"<>]+$/i.test(u);
const clip = (v, n = 2000) => String(v || '').trim().slice(0, n);
const num = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 && n < 1000 ? n : null; };
const day = (d) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
const when = (ts) => formatDate(String(ts).slice(0, 10), { month: 'short', day: 'numeric' });
const para = (t) => esc(t).replace(/\n/g, '<br>');
const row = 'display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #1e242b;padding:10px 0';

export function onlinePill(a) {
  return a.online ? ` <span class="pill active">${ONLINE[a.online].short}</span>` : '';
}

// ---------------- Parent side

export function onlineOptions(a) {
  if (a.online === 'pro' || a.status === 'Active Member') return '';
  const card = (kind, title, price, per, items, btn, primary) => `<form method="post" action="/portal/athletes/${a.id}/online-${kind}" class="card" style="margin:0">
<h3>${title}</h3><p class="stat">$${price}<span class="muted" style="font-size:16px"> ${per}</span></p>
<ul class="muted" style="padding-left:18px;margin:0 0 14px">${items.map((i) => `<li>${i}</li>`).join('')}</ul>
<button class="btn ${primary ? '' : 'ghost'}" style="width:100%">${btn}</button></form>`;
  return `<h3 style="margin-top:22px">Or train online</h3>
<p class="muted">For athletes who can't come to the facility. Send swing videos, get JC's feedback and a routine to follow at home.</p>
<div class="grid">
${a.online === 'blueprint' ? '' : card('blueprint', 'Swing Assessment', 99, 'one time', ['Video review of the swing', 'A custom routine to follow', 'Written follow-up questions'], 'Get the Assessment', false)}
${card('pro', 'Online Pro', 179, '/ month', ['Weekly video reviews', '2 video calls a month', 'Daily plan / routine', 'Messages with your coach', 'Hitting and game logs', 'Monthly report and mental game'], a.online === 'blueprint' ? 'Upgrade to Online Pro' : 'Join Online Pro', true)}
</div>`;
}

export async function parentOnline(db, a) {
  if (!a.online) return '';
  const pro = a.online === 'pro';
  const subs = await all(db, 'SELECT * FROM submissions WHERE athlete_id = ? ORDER BY id DESC LIMIT 20', a.id);
  const msgs = await all(db, 'SELECT * FROM messages WHERE athlete_id = ? ORDER BY id DESC LIMIT 40', a.id);
  await run(db, 'UPDATE messages SET read_by_parent = 1 WHERE athlete_id = ? AND from_coach = 1 AND read_by_parent = 0', a.id);
  const canSend = pro || subs.length < BLUEPRINT_VIDEOS;

  const plan = `<div class="card" style="border-left:4px solid #60C9E7"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Online training</h2><span class="pill active">${ONLINE[a.online].name}</span></div>
<p class="muted" style="margin-bottom:0">${pro
    ? `$179/month${a.online_cancel_at ? ` · ends ${esc(a.online_cancel_at)}` : ' · renews monthly'}. Send a swing video every week, message your coach any time, and log your hitting sessions and games.`
    : 'One-time swing review and custom routine. Upgrade to Online Pro for weekly reviews, calls and logs.'}</p>
${pro ? `<div class="row" style="margin-top:14px"><a class="btn small" href="${SMS}">Text us to schedule a call</a>${a.online_cancel_at ? '' : `<form class="inline" method="post" action="/portal/athletes/${a.id}/online-cancel" onsubmit="return confirm('Cancel Online Pro? It stays active until the end of the period you paid for.')"><button class="btn small danger">Cancel Online Pro</button></form>`}</div>` : ''}</div>`;

  const routine = `<div class="card"><h2>Your routine</h2>${a.routine
    ? `<div style="white-space:normal">${para(a.routine)}</div><p class="muted" style="font-size:14px;margin-bottom:0">Updated ${a.routine_updated ? esc(formatDate(a.routine_updated, { month: 'long', day: 'numeric' })) : ''}</p>`
    : '<p class="muted" style="margin:0">Your coach will post your routine here after reviewing your swing.</p>'}</div>`;

  const send = `<div class="card"><h2>Send a swing video</h2>
${canSend ? `<details${subs.length ? '' : ' open'}><summary style="font-weight:600;cursor:pointer">How to film</summary><ul class="muted" style="padding-left:18px">
<li>Film from the side (open side) and from behind or in front.</li><li>Phone horizontal, whole body in the frame, good light.</li>
<li>3–5 swings per video, at game speed.</li><li>Upload to YouTube (unlisted), Google Drive or iCloud, and paste the share link below.</li></ul></details>
<form method="post" action="/portal/athletes/${a.id}/video">
<label for="video_url">Video link</label><input id="video_url" name="video_url" type="url" placeholder="https://" required>
<label for="vnote">Anything we should know? (optional)</label><textarea id="vnote" name="note" placeholder="Tee work, front toss, live pitching, a game at-bat…"></textarea>
<div style="margin-top:14px"><button class="btn">Send video</button></div></form>`
    : `<p class="muted">Your Swing Assessment includes ${BLUEPRINT_VIDEOS} videos. Upgrade to Online Pro to send a new video every week.</p>`}
${subs.length ? `<h3 style="margin-top:20px">Sent videos</h3>${subs.map((s) => `<div style="${row}"><span><b>${when(s.created_at)}</b> <span class="muted">${esc(s.note || '')}</span></span><span class="row" style="gap:8px">${s.reviewed_at ? '<span class="pill active">Reviewed ✓</span>' : '<span class="pill single">Waiting for review</span>'}<a class="btn small ghost" href="${esc(s.video_url)}" target="_blank" rel="noopener">Watch</a></span></div>`).join('')}
<p class="muted" style="font-size:14px">Your coach's review shows up in Coach notes and Videos below.</p>` : ''}</div>`;

  const chat = `<div class="card"><h2>Messages</h2>
<div style="display:flex;flex-direction:column;gap:10px;max-height:420px;overflow:auto;margin-bottom:12px">${msgs.slice().reverse().map((m) => `<div style="align-self:${m.from_coach ? 'flex-start' : 'flex-end'};max-width:85%;background:${m.from_coach ? '#0f2a33' : '#1a1f25'};border:1px solid ${m.from_coach ? '#235563' : '#2a323b'};border-radius:12px;padding:10px 12px">
<div class="muted" style="font-size:12px">${esc(m.author || (m.from_coach ? 'Coach' : 'You'))} · ${when(m.created_at)}</div><div>${para(m.body)}</div></div>`).join('') || `<p class="muted" style="margin:0">Ask your coach anything about the swing, the routine or your games.</p>`}</div>
<form method="post" action="/portal/athletes/${a.id}/message"><textarea name="body" placeholder="Write a message…" required maxlength="2000"></textarea><div style="margin-top:10px"><button class="btn">Send</button></div></form>
<p class="muted" style="font-size:14px;margin-bottom:0">Coaches reply within a couple of days.</p></div>`;

  return plan + routine + send + chat + (pro ? await logsSection(db, a) : '');
}

export async function logsSection(db, a) {
  const logs = await all(db, 'SELECT * FROM logs WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 30', a.id);
  const today = nowLocal().date;
  const feel = (name) => `<select name="${name}"><option value="">Choose</option>${FEEL.slice(1).map((t, i) => `<option value="${i + 1}">${i + 1} · ${t}</option>`).join('')}</select>`;
  const n = (name, label) => `<div style="flex:1;min-width:70px"><label>${label}</label><input name="${name}" type="number" min="0" max="99" inputmode="numeric"></div>`;
  return `<div class="card"><h2>Hitting log</h2><p class="muted">Log every time you train at home or with your team.</p>
<details><summary style="font-weight:600;cursor:pointer;color:#60C9E7">+ Log a hitting session</summary>
<form method="post" action="/portal/athletes/${a.id}/log"><input type="hidden" name="kind" value="hitting">
<label>Date</label><input name="date" type="date" value="${today}" required>
<label>What did you work on?</label><textarea name="worked_on" placeholder="Drills from the routine, tee, front toss, live…" required></textarea>
<div class="row"><div style="flex:1;min-width:120px"><label>Swings</label><input name="swings" type="number" min="0" max="999" inputmode="numeric"></div><div style="flex:1;min-width:140px"><label>How did it feel?</label>${feel('feel')}</div></div>
<label>Notes</label><textarea name="notes" placeholder="What clicked, what felt off"></textarea>
<div style="margin-top:14px"><button class="btn">Save hitting session</button></div></form></details>
${listLogs(logs.filter((l) => l.kind === 'hitting'))}</div>
<div class="card"><h2>Game log</h2><p class="muted">Write down every game: your plan, each at-bat and what you learned.</p>
<details><summary style="font-weight:600;cursor:pointer;color:#60C9E7">+ Log a game</summary>
<form method="post" action="/portal/athletes/${a.id}/log"><input type="hidden" name="kind" value="game">
<div class="row"><div style="flex:1;min-width:150px"><label>Date</label><input name="date" type="date" value="${today}" required></div><div style="flex:2;min-width:160px"><label>Opponent</label><input name="opponent"></div></div>
<div class="row">${n('ab', 'AB')}${n('h', 'Hits')}${n('bb', 'BB')}${n('k', 'K')}${n('rbi', 'RBI')}</div>
<label>Your plan going in</label><textarea name="plan" placeholder="Pitches to look for, approach"></textarea>
<label>Each at-bat</label><textarea name="at_bats" placeholder="1st: 2-1 fastball, line drive to left&#10;2nd: …"></textarea>
<label>What went well?</label><textarea name="well"></textarea>
<label>What will you adjust?</label><textarea name="adjust"></textarea>
<label>Confidence</label>${feel('confidence')}
<div style="margin-top:14px"><button class="btn">Save game</button></div></form></details>
${listLogs(logs.filter((l) => l.kind === 'game'))}</div>`;
}

export function listLogs(logs, coach = false) {
  if (!logs.length) return '';
  return logs.map((l) => {
    const d = JSON.parse(l.data || '{}');
    const tail = coach ? logCommentForm(l) : logReply(l);
    if (l.kind === 'hitting') return `<div class="note"><div class="row" style="justify-content:space-between"><b>${day(l.date)}</b><span class="muted">${d.swings != null ? `${d.swings} swings` : ''}${d.feel ? ` · ${FEEL[d.feel]}` : ''}</span></div><p>${para(d.worked_on || '')}</p>${d.notes ? `<p class="muted">${para(d.notes)}</p>` : ''}${tail}</div>`;
    const line = d.ab != null ? `${d.h ?? 0}-for-${d.ab}${d.bb ? `, ${d.bb} BB` : ''}${d.k ? `, ${d.k} K` : ''}${d.rbi ? `, ${d.rbi} RBI` : ''}` : '';
    return `<div class="note"><div class="row" style="justify-content:space-between"><b>${day(l.date)}${d.opponent ? ` vs ${esc(d.opponent)}` : ''}</b><span class="muted">${line}${d.confidence ? ` · Confidence ${FEEL[d.confidence]}` : ''}</span></div>
${d.plan ? `<p><b>Plan:</b> ${para(d.plan)}</p>` : ''}${d.at_bats ? `<p><b>At-bats:</b><br>${para(d.at_bats)}</p>` : ''}${d.well ? `<p><b>Went well:</b> ${para(d.well)}</p>` : ''}${d.adjust ? `<p><b>Adjust:</b> ${para(d.adjust)}</p>` : ''}${tail}</div>`;
  }).join('');
}

export async function onlineMonthCounts(db, a) {
  const p = currentPeriod();
  const r = await one(db, "SELECT SUM(kind = 'hitting') AS hitting, SUM(kind = 'game') AS games FROM logs WHERE athlete_id = ? AND substr(date,1,7) = ?", a.id, p);
  const v = await one(db, 'SELECT COUNT(*) AS n FROM submissions WHERE athlete_id = ? AND substr(created_at,1,7) = ?', a.id, p);
  return { hitting: r?.hitting || 0, games: r?.games || 0, videos: v.n };
}

export async function parentOnlineAction(env, url, user, a, action, f) {
  const db = env.DB;
  const back = (m, err) => redirect(`/portal?a=${a.id}&${err ? 'err' : 'msg'}=` + encodeURIComponent(m));
  if (action === 'online-blueprint') {
    if (a.online) return back('You already have online training.', true);
    return checkout(env, url, user, a, 'blueprint');
  }
  if (action === 'online-pro') {
    if (a.online === 'pro') return back('Already on Online Pro.', true);
    return checkout(env, url, user, a, 'online');
  }
  if (action === 'online-cancel') {
    if (a.online !== 'pro' || !a.online_sub_id) return back('No Online Pro plan to cancel.', true);
    const sub = await stripe(env, 'POST', `subscriptions/${a.online_sub_id}`, { cancel_at_period_end: 'true' });
    const end = sub.cancel_at || sub.current_period_end || sub.items?.data?.[0]?.current_period_end;
    const endText = end ? formatDate(new Date(end * 1000).toISOString().slice(0, 10), { month: 'long', day: 'numeric', year: 'numeric' }) : 'the end of this period';
    await run(db, 'UPDATE athletes SET online_cancel_at = ? WHERE id = ?', endText, a.id);
    emailOwner(`Online Pro cancelled: ${a.name}`, 'Online Pro cancelled', [['Ends', endText], ...(await who(db, a.id))], `/coach/athletes/${a.id}#online`, 'Open athlete');
    return back(`Online Pro is cancelled and won't renew. It stays active until ${endText}.`);
  }
  if (!a.online && action !== 'log') return back('Join online training first.', true);
  if (action === 'video') {
    const link = clip(f.get('video_url'), 500);
    if (!isUrl(link)) return back('Paste the video link. It should start with https://', true);
    const sent = (await one(db, 'SELECT COUNT(*) AS n FROM submissions WHERE athlete_id = ?', a.id)).n;
    if (a.online !== 'pro' && sent >= BLUEPRINT_VIDEOS) return back('Your Swing Assessment includes 2 videos. Upgrade to Online Pro to keep sending videos.', true);
    await run(db, 'INSERT INTO submissions (athlete_id, video_url, note) VALUES (?, ?, ?)', a.id, link, clip(f.get('note'), 1000));
    return back('Video sent! Your coach will review it and post feedback here.');
  }
  if (action === 'message') {
    const body = clip(f.get('body'));
    if (!body) return back('Write a message first.', true);
    await run(db, 'INSERT INTO messages (athlete_id, from_coach, author, body, read_by_parent) VALUES (?, 0, ?, ?, 1)', a.id, user.name, body);
    return back('Message sent.');
  }
  if (action === 'log') {
    const { hasReport } = await import('./addons.js');
    if (a.online !== 'pro' && !hasReport(a)) return back('The game log is part of the report card.', true);
    const kind = f.get('kind') === 'game' ? 'game' : 'hitting';
    const date = String(f.get('date') || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return back('Choose a date.', true);
    const rate = (v) => { const n = num(v); return n >= 1 && n <= 5 ? n : null; };
    const data = kind === 'hitting'
      ? { worked_on: clip(f.get('worked_on')), swings: num(f.get('swings')), feel: rate(f.get('feel')), notes: clip(f.get('notes')) }
      : { opponent: clip(f.get('opponent'), 120), ab: num(f.get('ab')), h: num(f.get('h')), bb: num(f.get('bb')), k: num(f.get('k')), rbi: num(f.get('rbi')), plan: clip(f.get('plan')), at_bats: clip(f.get('at_bats'), 4000), well: clip(f.get('well')), adjust: clip(f.get('adjust')), confidence: rate(f.get('confidence')) };
    if (kind === 'hitting' && !data.worked_on) return back('Write what you worked on.', true);
    await run(db, 'INSERT INTO logs (athlete_id, kind, date, data) VALUES (?, ?, ?, ?)', a.id, kind, date, JSON.stringify(data));
    return back(kind === 'game' ? 'Game saved.' : 'Hitting session saved.');
  }
  return back('Something went wrong.', true);
}

async function checkout(env, url, user, a, kind) {
  const { ensureCustomer } = await import('./parent.js');
  const customer = await ensureCustomer(env, user);
  const origin = env.SITE_URL || url.origin;
  const done = `${origin}/portal?a=${a.id}&msg=` + encodeURIComponent('Payment received! Online training is active. It can take a few seconds to show.');
  const params = kind === 'blueprint'
    ? { mode: 'payment', line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: ONLINE.blueprint.price * 100, product_data: { name: `Online Swing Assessment — ${a.name}` } } } }, payment_intent_data: { metadata: { athlete_id: a.id, kind } } }
    : { mode: 'subscription', line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: ONLINE.pro.price * 100, recurring: { interval: 'month' }, product_data: { name: 'Online Pro' } } } }, subscription_data: { description: `${a.name} — Online Pro`, metadata: { athlete_id: a.id, kind } } };
  const session = await stripe(env, 'POST', 'checkout/sessions', { ...params, customer, metadata: { athlete_id: a.id, kind }, success_url: done, cancel_url: `${origin}/portal?a=${a.id}` });
  return redirect(session.url);
}

// ---------------- Coach side

export async function coachOnlineCard(db, a, isOwner = true) {
  const subs = await all(db, 'SELECT * FROM submissions WHERE athlete_id = ? ORDER BY id DESC LIMIT 20', a.id);
  const msgs = await all(db, 'SELECT * FROM messages WHERE athlete_id = ? ORDER BY id DESC LIMIT 40', a.id);
  const logs = await all(db, 'SELECT * FROM logs WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 20', a.id);
  await run(db, 'UPDATE messages SET read_by_coach = 1 WHERE athlete_id = ? AND from_coach = 0 AND read_by_coach = 0', a.id);
  const planForm = !isOwner ? (a.online ? `<p>${ONLINE[a.online].name}</p>` : '<p class="muted">Not online</p>') : `<form method="post" action="/coach/athletes/${a.id}/online" class="row"><select name="online" style="flex:1"><option value="">Not online</option>${Object.entries(ONLINE).map(([k, o]) => `<option value="${k}" ${a.online === k ? 'selected' : ''}>${o.name} ($${o.price}${k === 'pro' ? '/mo' : ''})</option>`).join('')}</select><button class="btn small">Save</button></form>
<p class="muted" style="font-size:14px">Updates automatically with card payments. Set it here for cash or Zelle.</p>`;
  if (!a.online && !subs.length && !msgs.length) return `<div class="card"><h2>Online training</h2>${planForm}</div>`;
  return `<div class="card"><h2>Online training${a.online_cancel_at ? ` <span class="muted" style="font-size:15px">· ends ${esc(a.online_cancel_at)}</span>` : ''}</h2>${planForm}
<h3 style="margin-top:20px">Routine</h3>
<form method="post" action="/coach/athletes/${a.id}/routine"><textarea name="routine" rows="8" placeholder="Daily plan: drills, reps, focus points…">${esc(a.routine || '')}</textarea><div style="margin-top:10px"><button class="btn small">Save routine</button></div></form>
<h3 style="margin-top:20px">Videos sent</h3>
${subs.map((s) => `<div style="${row}"><span><b>${when(s.created_at)}</b> <span class="muted">${esc(s.note || '')}</span></span><span class="row" style="gap:8px"><a class="btn small ghost" href="${esc(s.video_url)}" target="_blank" rel="noopener">Watch</a>${s.reviewed_at ? '<span class="pill active">Reviewed</span>' : `<form class="inline" method="post" action="/coach/submissions/${s.id}/reviewed"><button class="btn small">Mark reviewed</button></form>`}</span></div>`).join('') || '<p class="muted">No videos yet.</p>'}
<p class="muted" style="font-size:14px">Post your review with "Add session note" below, with your voice-over video link.</p>
<h3 style="margin-top:20px">Messages</h3>
<div style="display:flex;flex-direction:column;gap:10px;max-height:420px;overflow:auto;margin-bottom:12px">${msgs.slice().reverse().map((m) => `<div style="align-self:${m.from_coach ? 'flex-end' : 'flex-start'};max-width:85%;background:${m.from_coach ? '#0f2a33' : '#1a1f25'};border:1px solid ${m.from_coach ? '#235563' : '#2a323b'};border-radius:12px;padding:10px 12px"><div class="muted" style="font-size:12px">${esc(m.author || '')} · ${when(m.created_at)}</div><div>${para(m.body)}</div></div>`).join('') || '<p class="muted" style="margin:0">No messages yet.</p>'}</div>
<form method="post" action="/coach/athletes/${a.id}/reply"><textarea name="body" placeholder="Reply…" required maxlength="2000"></textarea><div style="margin-top:10px"><button class="btn small">Send reply</button></div></form>
${logs.length ? `<h3 style="margin-top:20px">Hitting and game logs</h3>${listLogs(logs, true)}` : ''}</div>`;
}

export async function coachOnlineAction(db, user, path, f) {
  let m = path.match(/^\/coach\/athletes\/(\d+)\/(online|routine|reply)$/);
  if (m) {
    const id = +m[1], back = `/coach/athletes/${id}`;
    if (m[2] === 'online') {
      const v = ONLINE[f.get('online')] ? f.get('online') : null;
      await run(db, 'UPDATE athletes SET online = ?, online_cancel_at = CASE WHEN ? IS NULL THEN NULL ELSE online_cancel_at END WHERE id = ?', v, v, id);
    }
    if (m[2] === 'routine') await run(db, 'UPDATE athletes SET routine = ?, routine_updated = ? WHERE id = ?', clip(f.get('routine'), 8000), nowLocal().date, id);
    if (m[2] === 'reply') {
      const body = clip(f.get('body'));
      if (body) await run(db, 'INSERT INTO messages (athlete_id, from_coach, author, body, read_by_coach) VALUES (?, 1, ?, ?, 1)', id, user.name, body);
    }
    return redirect(`${back}?msg=Saved#online`);
  }
  m = path.match(/^\/coach\/submissions\/(\d+)\/reviewed$/);
  if (m) {
    const s = await one(db, 'SELECT * FROM submissions WHERE id = ?', +m[1]);
    if (s) await run(db, "UPDATE submissions SET reviewed_at = datetime('now') WHERE id = ?", s.id);
    return redirect(f.get('back') === 'online' ? '/coach/online?msg=Reviewed' : `/coach/athletes/${s ? s.athlete_id : ''}?msg=Reviewed`);
  }
  return null;
}

export async function onlineCounts(db) {
  const r = await one(db, 'SELECT COUNT(*) AS n FROM submissions WHERE reviewed_at IS NULL');
  const m = await one(db, 'SELECT COUNT(DISTINCT athlete_id) AS n FROM messages WHERE from_coach = 0 AND read_by_coach = 0');
  return { review: r.n, messages: m.n };
}

export async function coachOnlinePage(db, P) {
  const queue = await all(db, 'SELECT s.*, a.name FROM submissions s JOIN athletes a ON a.id = s.athlete_id WHERE s.reviewed_at IS NULL ORDER BY s.id');
  const unread = await all(db, 'SELECT a.id, a.name, COUNT(*) AS n, MAX(m.created_at) AS last FROM messages m JOIN athletes a ON a.id = m.athlete_id WHERE m.from_coach = 0 AND m.read_by_coach = 0 GROUP BY a.id ORDER BY last');
  const athletes = await all(db, `SELECT a.*, u.name AS parent, u.phone,
    (SELECT MAX(created_at) FROM submissions WHERE athlete_id = a.id) AS last_video,
    (SELECT MAX(date) FROM logs WHERE athlete_id = a.id) AS last_log
    FROM athletes a JOIN users u ON u.id = a.parent_id WHERE a.online IS NOT NULL ORDER BY a.name`);
  const pro = athletes.filter((a) => a.online === 'pro').length;
  const toReply = await all(db, "SELECT l.*, a.name FROM logs l JOIN athletes a ON a.id = l.athlete_id WHERE l.kind = 'game' AND l.coach_comment IS NULL AND l.date >= date('now', '-21 days') ORDER BY l.date DESC LIMIT 20");
  return P({ title: 'Online', active: '/coach/online', body: `
<h1>Online training</h1>
<div class="grid">
<div class="card"><div class="stat">${queue.length}</div><div class="muted">Videos to review</div></div>
<div class="card"><div class="stat">${unread.length}</div><div class="muted">Athletes with new messages</div></div>
<div class="card"><div class="stat">${pro}</div><div class="muted">Online Pro · $${(pro * ONLINE.pro.price).toLocaleString()}/mo</div></div>
<div class="card"><div class="stat">${athletes.length - pro}</div><div class="muted">Swing Assessment</div></div>
</div>
<div class="card"><h2>Needs review</h2>${queue.map((s) => `<div style="${row}"><span><a href="/coach/athletes/${s.athlete_id}#online"><b>${esc(s.name)}</b></a> <span class="muted">· ${when(s.created_at)}${s.note ? ` · ${esc(s.note)}` : ''}</span></span><span class="row" style="gap:8px"><a class="btn small ghost" href="${esc(s.video_url)}" target="_blank" rel="noopener">Watch</a><form class="inline" method="post" action="/coach/submissions/${s.id}/reviewed"><input type="hidden" name="back" value="online"><button class="btn small">Mark reviewed</button></form></span></div>`).join('') || '<p class="muted">All caught up. No videos waiting.</p>'}</div>
<div class="card"><h2>Game logs to reply</h2>${toReply.map((l) => { const d = JSON.parse(l.data || '{}'); return `<div class="note"><div class="row" style="justify-content:space-between"><a href="/coach/athletes/${l.athlete_id}#online"><b>${esc(l.name)}</b></a><span class="muted">${day(l.date)}${d.opponent ? ` vs ${esc(d.opponent)}` : ''}${d.ab != null ? ` · ${d.h ?? 0}-for-${d.ab}` : ''}</span></div>${d.adjust ? `<p class="muted">Adjust: ${para(d.adjust)}</p>` : ''}<form method="post" action="/coach/logs/${l.id}/comment"><input type="hidden" name="back" value="online"><textarea name="comment" rows="2" placeholder="Reply to this game…" required></textarea><div style="margin-top:6px"><button class="btn small">Reply</button></div></form></div>`; }).join('') || '<p class="muted">No game logs waiting.</p>'}</div>
<div class="card"><h2>New messages</h2>${unread.map((u) => `<div style="${row}"><a href="/coach/athletes/${u.id}#online"><b>${esc(u.name)}</b></a><span class="muted">${u.n} new · ${when(u.last)}</span></div>`).join('') || '<p class="muted">No new messages.</p>'}</div>
<div class="card scroll"><h2>Online athletes</h2><table><thead><tr><th>Athlete</th><th>Plan</th><th>Last video</th><th>Last log</th></tr></thead><tbody>
${athletes.map((a) => `<tr><td><a href="/coach/athletes/${a.id}#online">${esc(a.name)}</a><br><span class="muted">${esc(a.parent)}</span></td><td>${ONLINE[a.online].short}${a.online_cancel_at ? '<br><span class="muted">ending</span>' : ''}</td><td>${a.last_video ? when(a.last_video) : '—'}</td><td>${a.last_log ? day(a.last_log) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No online athletes yet.</td></tr>'}
</tbody></table></div>` });
}
