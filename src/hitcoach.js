// Hitting Coach: a button on every /coach page that opens a side panel.
// It reads the portal's data (page-aware) and asks Claude. Suggests only: it never sends
// messages or changes anything. Coaches get the same helper without any money data.
// Needs ANTHROPIC_API_KEY in Cloudflare (JC adds it himself). Optional: HC_MODEL, HC_DAILY.
import { one, all } from './db.js';
import { nowLocal, addDays, currentPeriod, formatHour } from './schedule.js';

const MODEL = 'claude-sonnet-5-5';
const DAILY = 60; // questions per person per day, to keep the cost small

const SYSTEM = `You are "Hitting Coach", the assistant inside the JC Hitting Performance portal (a baseball hitting facility in Hialeah, FL, run by founder JC with coaches Lucas and Cleo; 2 cages, 2 hitters per cage, 4 athletes per hour).
JC's hitting system: be on time to attack (ready on time, recognize the pitch, strong position); react with the hands so the ball is hit out front; drills build muscle memory so in games hitters think only about their plan; confident, self-adjusting hitters who compete every pitch; failure is part of the game. Every swing is a unique blueprint, so each plan is tailored to the hitter.
How to answer:
- English, short and practical. Lead with the answer. Use short bullets when listing.
- Use ONLY the data given below. Never invent numbers, names or dates. If the data doesn't have it, say so in one line and say what would be needed.
- You suggest; the person decides. You cannot send messages, book, or change anything in the portal. If asked to, explain which screen to use.
- When comparing players, compare within a similar age when possible, and say how many players the average is based on.
- No medical advice. If a flag mentions pain or injury, suggest checking with the parent.`;

const STYLE = `<style>
#hcb{position:fixed;right:18px;bottom:18px;z-index:70;display:flex;align-items:center;gap:10px;height:56px;padding:0 18px 0 6px;border:0;border-radius:28px;background:#60C9E7;color:#000;font:700 15px Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.5);cursor:pointer}
#hcb span{width:44px;height:44px;border-radius:50%;background:#000;color:#60C9E7;display:flex;align-items:center;justify-content:center;font-family:Oswald,sans-serif;font-size:17px}
#hcp{position:fixed;top:0;right:0;bottom:0;z-index:80;width:min(440px,100%);background:#0b1216;border-left:1px solid #2b5666;box-shadow:-12px 0 32px rgba(0,0,0,.6);display:flex;flex-direction:column;color:#fff;font-family:Inter,system-ui,sans-serif}
#hcp[hidden]{display:none}
#hcp header{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid #22313a}
#hcp header b{font-family:Oswald,sans-serif;font-size:20px;font-weight:600;flex:1}
#hcp .hcx{background:none;border:0;color:#a8b6bd;font-size:22px;cursor:pointer;padding:4px 8px}
#hcp .hcs{padding:8px 16px;border-bottom:1px solid #22313a;font-size:12px;color:#f2c14e}
#hcl{flex:1;overflow-y:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
#hcl .m{max-width:88%;border:1px solid #22313a;border-radius:14px;padding:10px 12px;font-size:14px;line-height:1.5;white-space:normal}
#hcl .u{align-self:flex-end;background:#16303a}
#hcl .a{align-self:flex-start;background:#0d1417}
#hcl .a ul{margin:4px 0;padding-left:18px}
#hcp form{padding:10px 16px 14px;border-top:1px solid #22313a;display:flex;flex-direction:column;gap:8px}
#hcp .chips{display:flex;gap:6px;flex-wrap:wrap}
#hcp .chips button{min-height:0;margin:0;text-transform:none;letter-spacing:0;font-weight:500;background:none;border:1px solid #2a3a44;border-radius:999px;color:#fff;font-size:12px;padding:5px 10px;cursor:pointer}
#hcp .row{display:flex;gap:8px}
#hcp textarea{flex:1;resize:none;height:44px;min-height:0;max-height:44px;margin:0;box-sizing:border-box;background:#0b0e12;border:1px solid #2a3a44;border-radius:10px;color:#fff;padding:11px;font:14px Inter,system-ui,sans-serif}
#hcp .send{background:#60C9E7;color:#000;border:0;border-radius:10px;padding:0 16px;height:44px;min-height:0;margin:0;font:700 14px Inter,system-ui,sans-serif;text-transform:none;letter-spacing:0;cursor:pointer}
#hcp small{font-size:11px;color:#a8b6bd}
@media print{#hcb,#hcp{display:none}}
</style>`;

export function hcWidget(isOwner) {
  const chips = ['Who needs attention today?', 'Is this player improving?', isOwner ? 'Who hasn\'t paid this month?' : 'Who is behind on sessions?', 'Who is above the average?'];
  return `${STYLE}
<button id="hcb" type="button" aria-haspopup="dialog" aria-controls="hcp"><span>HC</span>Hitting Coach</button>
<div id="hcp" role="dialog" aria-label="Hitting Coach" hidden>
<header><span style="width:36px;height:36px;border-radius:50%;background:#60C9E7;color:#000;display:flex;align-items:center;justify-content:center;font-family:Oswald,sans-serif;font-weight:700">HC</span><b>HITTING COACH</b><button class="hcx" type="button" data-new title="New chat" aria-label="New chat" style="font-size:13px">New</button><button class="hcx" type="button" data-close aria-label="Close">✕</button></header>
<div class="hcs" id="hcs"></div>
<div id="hcl" aria-live="polite"></div>
<form id="hcf"><div class="chips">${chips.map((c) => `<button type="button">${c.replace(/</g, '&lt;')}</button>`).join('')}</div>
<div class="row"><label for="hcq" class="sr-only" style="position:absolute;left:-9999px">Ask the Hitting Coach</label><textarea id="hcq" placeholder="Ask about this page…" maxlength="800"></textarea><button class="send" type="submit">Send</button></div>
<small>Suggests only. Never texts families or changes anything by itself.</small></form></div>
<script>(function(){var K='jch-hc',b=document.getElementById('hcb'),p=document.getElementById('hcp'),l=document.getElementById('hcl'),f=document.getElementById('hcf'),q=document.getElementById('hcq');
function st(){try{return JSON.parse(sessionStorage.getItem(K)||'{}')}catch(e){return{}}}function sv(s){try{sessionStorage.setItem(K,JSON.stringify(s))}catch(e){}}
var s=st();s.h=s.h||[];
var h1=document.querySelector('main h1, h1');var label=(h1?h1.textContent.trim():document.title).slice(0,60);
document.getElementById('hcs').textContent='Seeing: '+label;
function esc(t){return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function md(t){var out='',inl=false;esc(t).split('\\n').forEach(function(x){var m=x.match(/^\\s*[-•*]\\s+(.*)/);if(m){if(!inl){out+='<ul>';inl=true}out+='<li>'+m[1]+'</li>'}else{if(inl){out+='</ul>';inl=false}out+=x?x+'<br>':'<br>'}});if(inl)out+='</ul>';return out.replace(/\\*\\*(.+?)\\*\\*/g,'<b>$1</b>').replace(/(<br>)+$/,'')}
function add(r,t){var d=document.createElement('div');d.className='m '+(r==='user'?'u':'a');d.innerHTML=r==='user'?esc(t):md(t);l.appendChild(d);l.scrollTop=l.scrollHeight;return d}
function draw(){l.innerHTML='';if(!s.h.length)add('assistant','Hi! I can see the page you are on. Ask me about a player, today\\'s sessions, or the whole academy.');s.h.forEach(function(m){add(m.role,m.content)})}
function open(){p.hidden=false;b.hidden=true;s.open=1;sv(s);draw();q.focus()}function close(){p.hidden=true;b.hidden=false;s.open=0;sv(s);b.focus()}
b.onclick=open;p.querySelector('[data-close]').onclick=close;p.querySelector('[data-new]').onclick=function(){s.h=[];sv(s);draw();q.focus()};
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!p.hidden)close()});
p.querySelectorAll('.chips button').forEach(function(c){c.onclick=function(){q.value=c.textContent;f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit'))}});
q.addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();f.requestSubmit?f.requestSubmit():f.dispatchEvent(new Event('submit'))}});
var busy=false;f.onsubmit=function(e){e.preventDefault();var t=q.value.trim();if(!t||busy)return;busy=true;q.value='';add('user',t);var w=add('assistant','Thinking…');
fetch('/coach/hc',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:t,page:location.pathname+location.search,label:label,history:s.h.slice(-8)})})
.then(function(r){return r.json()}).then(function(d){var a=d.text||d.error||'No answer came back. Try again.';w.innerHTML=md(a);if(d.text){s.h.push({role:'user',content:t},{role:'assistant',content:d.text});s.h=s.h.slice(-16);sv(s)}})
.catch(function(){w.textContent='No connection. Try again.'}).finally(function(){busy=false;l.scrollTop=l.scrollHeight})};
if(s.open)open();})();</script>`;
}

const usd = (c) => '$' + ((c || 0) / 100).toFixed(2);
const clip = (t, n = 160) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

// What the assistant may know, built fresh for each question. Money lines only for the owner.
async function context(db, page, isOwner) {
  const { date: today } = nowLocal();
  const period = currentPeriod();
  const u = new URL(page || '/coach', 'https://x');
  const lines = [`Today is ${today}. Current month: ${period}. Page open: ${u.pathname}${u.search}.`];
  const athleteId = (u.pathname.match(/^\/coach\/athletes\/(\d+)/) || [])[1];
  const day = u.pathname === '/coach/day' || u.pathname === '/coach/schedule' ? (u.searchParams.get('d') || u.searchParams.get('date') || today) : today;
  const weekEnd = addDays(today, 6), ago14 = addDays(today, -14);

  const [roster, daySess, week, quiet, avgs] = await Promise.all([
    one(db, `SELECT COUNT(*) n, SUM(status='Active') act FROM athletes`),
    all(db, `SELECT b.hour, b.status, b.confirmed_at, a.name, a.age, a.id FROM bookings b JOIN athletes a ON a.id=b.athlete_id WHERE b.date=? AND b.status IN ('booked','attended','no_show') ORDER BY b.hour, a.name`, day),
    one(db, `SELECT COUNT(*) n FROM bookings WHERE date BETWEEN ? AND ? AND status='booked'`, today, weekEnd),
    all(db, `SELECT a.id, a.name, MAX(b.date) last FROM athletes a LEFT JOIN bookings b ON b.athlete_id=a.id AND b.status IN ('booked','attended') WHERE a.status='Active' GROUP BY a.id HAVING last IS NULL OR last < ? ORDER BY last LIMIT 15`, ago14),
    one(db, `SELECT COUNT(*) n, AVG(ev) ev, AVG(bs) bs FROM (SELECT athlete_id, (SELECT exit_velo FROM rapsodo r2 WHERE r2.athlete_id=r.athlete_id AND exit_velo IS NOT NULL ORDER BY date DESC LIMIT 1) ev, (SELECT bat_speed FROM rapsodo r3 WHERE r3.athlete_id=r.athlete_id AND bat_speed IS NOT NULL ORDER BY date DESC LIMIT 1) bs FROM rapsodo r GROUP BY athlete_id)`),
  ]);
  lines.push(`Roster: ${roster?.n || 0} athletes, ${roster?.act || 0} active. Sessions booked in the next 7 days: ${week?.n || 0}.`);
  if (avgs?.n) lines.push(`Academy averages (latest test of each of ${avgs.n} players): exit velo ${avgs.ev ? avgs.ev.toFixed(1) : '?'} mph, bat speed ${avgs.bs ? avgs.bs.toFixed(1) : '?'} mph.`);
  lines.push(`Sessions on ${day}: ` + (daySess.length ? daySess.map((r) => `${formatHour(r.hour)} ${r.name}${r.age ? ` (${r.age})` : ''} [${r.status}${r.confirmed_at ? ', confirmed' : ''}]`).join('; ') : 'none') + '.');
  if (quiet.length) lines.push(`Active athletes with no session in 14+ days: ${quiet.map((r) => `${r.name} (last ${r.last || 'never'})`).join(', ')}.`);

  if (isOwner) {
    const [paid, pend, unpaid] = await Promise.all([
      one(db, `SELECT COUNT(*) n, SUM(amount) s FROM payments WHERE substr(created_at,1,7)=substr(?,1,7)`, today),
      all(db, `SELECT p.item, p.amount, p.method, p.created_at, a.name FROM pay_requests p JOIN athletes a ON a.id=p.athlete_id WHERE confirmed_at IS NULL AND declined_at IS NULL ORDER BY p.created_at LIMIT 15`),
      all(db, `SELECT a.name FROM athletes a WHERE a.status='Active' AND a.plan IS NOT NULL AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.athlete_id=a.id AND substr(p.created_at,1,7)=substr(?,1,7)) ORDER BY a.name LIMIT 40`, today),
    ]);
    lines.push(`MONEY (owner only): payments this month: ${paid?.n || 0}, total ${usd(paid?.s)}.` + (pend.length ? ` Waiting for JC to confirm: ${pend.map((r) => `${r.name} ${usd(r.amount)} ${r.method}`).join('; ')}.` : ' Nothing waiting to confirm.') + (unpaid.length ? ` Active members on a plan with no payment recorded this month: ${unpaid.map((r) => r.name).join(', ')}.` : ''));
  } else {
    lines.push('The person asking is a coach: never discuss money, prices or payments. If asked, say that is for JC.');
  }

  if (athleteId) {
    const id = Number(athleteId);
    const [a, bk, notes, tests, gr, goals, flags, plan, bp] = await Promise.all([
      one(db, `SELECT * FROM athletes WHERE id=?`, id),
      all(db, `SELECT date, hour, status FROM bookings WHERE athlete_id=? AND period=? ORDER BY date`, id, period),
      all(db, `SELECT date, coach, worked_on, cues, homework FROM notes WHERE athlete_id=? ORDER BY date DESC LIMIT 6`, id),
      all(db, `SELECT date, exit_velo, bat_speed, avg_ev, launch_angle, hard_hit FROM rapsodo WHERE athlete_id=? ORDER BY date DESC LIMIT 8`, id),
      one(db, `SELECT * FROM grades WHERE athlete_id=? ORDER BY period DESC LIMIT 1`, id),
      all(db, `SELECT text, done, period FROM goals WHERE athlete_id=? ORDER BY created_at DESC LIMIT 6`, id),
      all(db, `SELECT kind, note, created_at FROM flags WHERE athlete_id=? AND resolved_at IS NULL ORDER BY created_at DESC LIMIT 5`, id),
      one(db, `SELECT week, goal, problem, execution, cue, steps FROM week_plans WHERE athlete_id=? ORDER BY substr(week,1,7) DESC, updated_at DESC LIMIT 1`, id),
      one(db, `SELECT strengths, improve, learns, focus, date FROM blueprints WHERE athlete_id=? ORDER BY date DESC LIMIT 1`, id),
    ]);
    if (a) {
      const done = bk.filter((b) => b.status === 'attended').length, booked = bk.filter((b) => b.status === 'booked').length;
      lines.push(`PLAYER ON THIS PAGE: ${a.name}, age ${a.age ?? '?'}, level ${a.level || '?'}, status ${a.status}, bats ${a.bats || '?'}. Sessions allowed this month: ${a.sessions_allowed}; this month done ${done}, booked ${booked}, no-shows ${bk.filter((b) => b.status === 'no_show').length}.`);
      if (isOwner) lines.push(`Plan (owner only): ${a.plan ? `${a.plan} sessions/month` : 'no plan'}${a.plan_rate ? ` at ${usd(a.plan_rate)}` : ''}${a.cancel_at ? `, cancels ${a.cancel_at}` : ''}.`);
      if (tests.length) lines.push('Tests (newest first): ' + tests.map((t) => `${t.date} EV ${t.exit_velo ?? '-'} BS ${t.bat_speed ?? '-'}${t.hard_hit != null ? ` hard-hit ${t.hard_hit}%` : ''}`).join('; ') + '.');
      if (gr) lines.push(`Latest report card ${gr.period}: ` + ['timing', 'hands', 'approach', 'confidence', 'rhythm', 'balance', 'lower', 'rotation', 'bat_path', 'contact', 'quality', 'adjust', 'coachable', 'focus'].filter((k) => gr[k] != null).map((k) => `${k} ${gr[k]}`).join(', ') + (gr.strengths ? `. Strengths: ${clip(gr.strengths)}` : '') + (gr.working_on ? `. Working on: ${clip(gr.working_on)}` : '') + (gr.next_focus ? `. Next: ${clip(gr.next_focus)}` : '') + '.');
      if (plan) lines.push(`Plan of the month (${plan.week.slice(0, 7)}): focus ${clip(plan.goal)}; fixing ${clip(plan.problem)}; cue ${clip(plan.cue, 80)}; drills ${clip(plan.steps, 300)}.`);
      if (bp) lines.push(`Swing blueprint (${bp.date}): strengths ${clip(bp.strengths)}; improve ${clip(bp.improve)}; learns by ${clip(bp.learns, 60)}.`);
      if (notes.length) lines.push('Recent session notes: ' + notes.map((n) => `${n.date}${n.coach ? ` (${n.coach})` : ''}: ${clip(n.worked_on, 100)}${n.homework ? ` / homework ${clip(n.homework, 60)}` : ''}`).join('; ') + '.');
      if (goals.length) lines.push('Goals: ' + goals.map((g) => `${clip(g.text, 80)}${g.done ? ' (done)' : ''}`).join('; ') + '.');
      if (flags.length) lines.push('Open flags: ' + flags.map((f) => `${f.kind}: ${clip(f.note, 80)}`).join('; ') + '.');
    }
  }
  return lines.join('\n');
}

export async function handleHC(env, db, request, user, isOwner) {
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return json({ error: 'POST only' }, 405);
  let body; try { body = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const q = String(body.q || '').trim().slice(0, 800);
  if (!q) return json({ error: 'Type a question.' }, 400);
  if (!env.ANTHROPIC_API_KEY) return json({ error: isOwner ? 'I\'m not turned on yet. Add your Claude key in Cloudflare as ANTHROPIC_API_KEY (Workers › jchitting › Settings › Variables and secrets), then ask again.' : 'The Hitting Coach isn\'t turned on yet. JC needs to add the key.' });
  await db.prepare(`CREATE TABLE IF NOT EXISTS hc_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, day TEXT NOT NULL, page TEXT, tokens_in INTEGER, tokens_out INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  const { date } = nowLocal();
  const used = await one(db, `SELECT COUNT(*) n FROM hc_log WHERE user_id=? AND day=?`, user.id, date);
  const limit = Number(env.HC_DAILY) || DAILY;
  if ((used?.n || 0) >= limit) return json({ error: `That's ${limit} questions today. I'll be back tomorrow.` });
  const data = await context(db, String(body.page || '/coach').slice(0, 200), isOwner);
  const hist = (Array.isArray(body.history) ? body.history : []).slice(-8)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  while (hist.length && hist[0].role !== 'user') hist.shift();
  const messages = [...hist, { role: 'user', content: q }];
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: env.HC_MODEL || MODEL, max_tokens: 900, system: `${SYSTEM}\nThe person asking: ${user.name || 'a coach'}${isOwner ? ' (owner, JC)' : ' (coach)'}. Page title: ${String(body.label || '').slice(0, 60)}.\n\nPORTAL DATA:\n${data}`, messages }),
    });
  } catch { return json({ error: 'I couldn\'t reach Claude. Try again in a minute.' }); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = out?.error?.message || `error ${r.status}`;
    return json({ error: r.status === 401 ? 'The Claude key in Cloudflare isn\'t working. Check ANTHROPIC_API_KEY.' : `Claude said: ${msg}` });
  }
  const text = (out.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim() || 'No answer.';
  await db.prepare(`INSERT INTO hc_log (user_id, day, page, tokens_in, tokens_out) VALUES (?,?,?,?,?)`).bind(user.id, date, String(body.page || '').slice(0, 200), out.usage?.input_tokens || 0, out.usage?.output_tokens || 0).run();
  return json({ text });
}
