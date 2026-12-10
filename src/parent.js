// Parent portal: sign up, log in, athletes, plans, booking, notes
import { one, all, run } from './db.js';
import { createUser, checkLogin, startSession, endSession } from './auth.js';
import { page, esc, statusPill, redirect } from './html.js';
import { stripe } from './stripe.js';
import { parentCashBox, parentCashRequest } from './cash.js';
import { parentBlueprint, parentReportExtras } from './coaching.js';
import { hasReport, hasPerf, reportUpsell, perfUpsell, addonStatus, addonAction, checkoutParams } from './addons.js';
import { logsSection } from './online.js';
import { parentOnline, parentOnlineAction, onlineOptions, onlineMonthCounts, onlinePill } from './online.js';
import {
  PLANS, SINGLE_PRICE, CAPACITY, CANCEL_HOURS, BOOK_DAYS_AHEAD, nowLocal, currentPeriod, addDays, hoursFor,
  hoursUntil, nextFirstUnix, formatHour, formatDate, sessionBalance, slotCounts, closedSet, isClosed, daysInMonth, periodOf,
} from './schedule.js';

const TABS = [['/portal', 'My athletes'], ['/portal/schedule', 'Schedule'], ['/portal/athletes/new', 'Add athlete']];
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

const LEVELS = ['Youth (4–7)', 'Rec', 'Travel', 'High school'];
const HEARD = ['Instagram', 'Friend or family', 'Google', 'Coach or team', 'Other'];
function ageFrom(dob) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) return null;
  const n = nowLocal();
  let age = n.year - +dob.slice(0, 4);
  if (n.month < +dob.slice(5, 7) || (n.month === +dob.slice(5, 7) && n.day < +dob.slice(8, 10))) age -= 1;
  return age >= 3 && age <= 70 ? age : null;
}
function readAthlete(f) {
  const dob = String(f.get('dob') || '');
  const grad = parseInt(f.get('grad_year'), 10);
  const bats = String(f.get('bats') || '');
  return {
    name: String(f.get('athlete') || f.get('name') || '').trim(),
    dob: /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : null,
    age: ageFrom(dob),
    grad_year: grad >= 2020 && grad <= 2050 ? grad : null,
    bats: ['R', 'L', 'S'].includes(bats) ? bats : null,
    level: LEVELS.includes(String(f.get('level'))) ? String(f.get('level')) : '',
    media_consent: f.get('media_consent') === 'yes' ? 1 : 0,
  };
}
const insertAthlete = (db, parentId, a) => run(db, 'INSERT INTO athletes (parent_id, name, age, dob, grad_year, bats, level, media_consent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', parentId, a.name, a.age, a.dob, a.grad_year, a.bats, a.level, a.media_consent);

function athleteFields(d = {}) {
  const y = nowLocal().year;
  const years = [...Array(17)].map((_, i) => y + i);
  return `<label for="athlete">Athlete's full name</label><input id="athlete" name="athlete" value="${esc(d.name)}" required>
<label for="dob">Date of birth</label><input id="dob" name="dob" type="date" value="${esc(d.dob)}" required>
<label for="level">Level</label><select id="level" name="level"><option value="">Choose one</option>${LEVELS.map((l) => `<option ${d.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select>
<p class="muted" style="font-size:14px;margin:6px 0 0">College or pro player? Text us at <a href="sms:+17865808385">(786) 580-8385</a>.</p>
<div class="row"><div style="flex:1;min-width:0"><label for="grad_year">High school grad year</label><select id="grad_year" name="grad_year"><option value="">Choose</option>${years.map((g) => `<option ${+d.grad_year === g ? 'selected' : ''}>${g}</option>`).join('')}<option value="">Already graduated</option></select></div>
<div style="flex:1;min-width:0"><label for="bats">Bats</label><select id="bats" name="bats"><option value="">Choose</option>${[['R', 'Right'], ['L', 'Left'], ['S', 'Switch']].map(([v, t]) => `<option value="${v}" ${d.bats === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
<label style="display:flex;gap:10px;align-items:flex-start;font-weight:500;margin-top:16px"><input type="checkbox" name="media_consent" value="yes" ${d.media_consent ? 'checked' : ''} style="width:22px;height:22px;flex-shrink:0;margin-top:2px"><span>I allow JC Hitting Performance to use photos and videos of my athlete on its website and social media. <span class="muted">(Optional)</span></span></label>`;
}


export async function handleParent(request, env, url, user) {
  const db = env.DB;
  const path = url.pathname.replace(/\/+$/, '') || '/portal';
  const method = request.method;
  const q = url.searchParams;
  const msg = q.get('msg'), err = q.get('err');

  // ---- Public: login / signup
  if (path === '/portal/login' && method === 'POST') {
    const f = await request.formData();
    const u = await checkLogin(db, String(f.get('email') || '').trim().toLowerCase(), String(f.get('password') || ''));
    if (!u) return loginPage('That email and password don\'t match. Try again.', null, f.get('coach') === '1');
    return redirect(u.is_coach ? '/coach' : '/portal', await startSession(db, u.id));
  }
  if (path === '/portal/signup' && method === 'POST') {
    const f = await request.formData();
    const data = { name: String(f.get('name') || '').trim(), email: String(f.get('email') || '').trim().toLowerCase(), phone: String(f.get('phone') || '').trim(), password: String(f.get('password') || ''),
      heard: HEARD.includes(String(f.get('heard'))) ? String(f.get('heard')) : null, agreed: f.get('agree') === 'yes', ath: readAthlete(f) };
    data.athlete = data.ath.name;
    if (String(f.get('password2') || '') !== data.password) return f.get('coach_form') ? coachSignupPage('The passwords don\'t match. Please type them again.', data) : signupPage('The passwords don\'t match. Please type them again.', data);
    const coachSignup = String(env.COACH_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).includes(data.email);
    if (f.get('coach_form') && (!coachSignup || !data.name || data.password.length < 8)) return coachSignupPage(coachSignup ? 'Please fill in your name and a password of at least 8 characters.' : 'Coach accounts are created by JC from the coach page.', data);
    if (f.get('coach_form') && await one(db, 'SELECT id FROM users WHERE email = ?', data.email)) return coachSignupPage('There is already an account with that email. Log in instead, or delete it in Cloudflare and try again.', data);
    if ((!data.athlete && !coachSignup) || !data.name || !emailOk(data.email) || data.password.length < 8) return signupPage('Please fill in the athlete\'s name, your name, a valid email and a password of at least 8 characters.', data);
    if (!data.agreed && !coachSignup) return signupPage('Please read and agree to the membership policies and waiver.', data);
    if (await one(db, 'SELECT id FROM users WHERE email = ?', data.email)) return signupPage('There is already an account with that email. Log in instead.', data);
    const coachEmails = String(env.COACH_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    const id = await createUser(db, data, coachEmails);
    await run(db, "UPDATE users SET heard_from = ?, agreed_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?", data.heard, data.agreed ? 1 : 0, id);
    if (data.athlete) await insertAthlete(db, id, data.ath);
    return redirect(coachEmails.includes(data.email) ? '/coach' : '/portal?msg=' + encodeURIComponent(`Welcome! ${data.athlete} is signed up. Choose a plan to get started.`), await startSession(db, id));
  }
  if (path === '/portal/signup') return q.get('coach') ? coachSignupPage() : signupPage();
  if (path === '/portal/logout' && method === 'POST') return redirect('/portal', await endSession(db, request));
  if (path === '/portal/coach') return user?.is_coach ? redirect('/coach') : loginPage(null, msg, true);
  if (!user) return loginPage(null, msg);

  // ---- Logged in
  if (path === '/portal') return dashboard(db, user, +(q.get('a') || 0), msg, err);
  if (path === '/portal/schedule') return schedulePage(db, user, +(q.get('a') || 0), +(q.get('w') || 0), msg, err);

  if (path === '/portal/athletes/new') {
    if (method === 'POST') {
      const f = await request.formData();
      const ath = readAthlete(f);
      if (!ath.name) return addAthletePage(user, 'Please enter your athlete\'s name.');
      await insertAthlete(db, user.id, ath);
      return redirect('/portal?msg=' + encodeURIComponent(`${ath.name} was added. Choose a plan or a single session to get started.`));
    }
    return addAthletePage(user, null, msg);
  }

  let m = path.match(/^\/portal\/athletes\/(\d+)(?:\/(book|plan|extra|single|cancel-plan|online-blueprint|online-pro|online-cancel|video|message|log|cash|addon-report|addon-perf|addon-report-cancel))?$/);
  if (m) {
    const athlete = await one(db, 'SELECT * FROM athletes WHERE id = ? AND parent_id = ?', +m[1], user.id);
    if (!athlete) return redirect('/portal?err=' + encodeURIComponent('Athlete not found.'));
    const action = m[2];
    try {
      if (!action) return redirect(`/portal?a=${athlete.id}` + (msg ? '&msg=' + encodeURIComponent(msg) : '') + (err ? '&err=' + encodeURIComponent(err) : ''));
      if (action === 'book' && method === 'GET') return redirect(`/portal/schedule?a=${athlete.id}` + (q.get('msg') ? '&msg=' + encodeURIComponent(q.get('msg')) : ''));
      if (action === 'book' && method === 'POST') return bookSlot(db, athlete, await request.formData());
      if (method !== 'POST') return redirect(`/portal/athletes/${athlete.id}`);
      if (action === 'cash') return parentCashRequest(db, athlete, await request.formData());
      if (action.startsWith('addon-')) return addonAction(env, url, user, athlete, action, (kind) => addonCheckout(env, url, user, athlete, kind));
      if (/^(online-|video$|message$|log$)/.test(action)) return parentOnlineAction(env, url, user, athlete, action, await request.formData());
      if (action === 'plan') return startPlanCheckout(env, url, user, athlete, +(await request.formData()).get('plan'));
      if (action === 'extra') return startOneTimeCheckout(env, url, user, athlete, 'extra');
      if (action === 'single') return startOneTimeCheckout(env, url, user, athlete, 'single');
      if (action === 'cancel-plan') return cancelPlan(env, athlete);
    } catch (e) {
      return redirect(`/portal/athletes/${athlete.id}?err=` + encodeURIComponent(e.message));
    }
  }

  m = path.match(/^\/portal\/bookings\/(\d+)\/cancel$/);
  if (m && method === 'POST') {
    const b = await one(db, 'SELECT b.*, a.parent_id FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.id = ?', +m[1]);
    if (!b || b.parent_id !== user.id || b.status !== 'booked') return redirect('/portal');
    const f = await request.formData();
    return cancelBooking(db, b, f.get('back') === 'schedule' ? '/portal/schedule' : `/portal/athletes/${b.athlete_id}`);
  }

  return redirect('/portal');
}

// ---------- Pages

function loginPage(error, flash, coach = false) {
  return page({ title: coach ? 'Coach login' : 'Log in', error, flash, body: `
<div style="max-width:440px;margin:0 auto">
<h1>${coach ? 'Coach login' : 'Athlete portal'}</h1><p class="muted">${coach ? 'Schedule, athletes, notes and reports.' : 'Log in to see your athlete\'s sessions, notes and plan, and to book training.'}</p>
<form class="card" method="post" action="/portal/login">${coach ? '<input type="hidden" name="coach" value="1">' : ''}
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<div style="margin-top:18px"><button class="btn" style="width:100%">Log in</button></div></form>
${coach
    ? `<p class="muted">Coach accounts are created by JC. Forgot your password? Ask JC to reset it.</p>
<p style="margin-top:28px"><a class="btn ghost" style="width:100%;text-align:center;box-sizing:border-box" href="/portal">Parent login</a></p></div>`
    : `<p class="muted">New here? <a href="/portal/signup">Create an account</a></p>
<p class="muted">Forgot your password? Text us at <a href="sms:+17865808385">(786) 580-8385</a> and we'll reset it.</p>
<p style="margin-top:28px"><a class="btn ghost" style="width:100%;text-align:center;box-sizing:border-box" href="/portal/coach">Coaches</a></p></div>`}` });
}

function signupPage(error, d = {}) {
  return page({ title: 'Create account', error, body: `
<div style="max-width:520px;margin:0 auto">
<h1>Sign up your athlete</h1><p class="muted">Takes about a minute. You can add more athletes later.</p>
<form class="card" method="post" action="/portal/signup">
<h3>Athlete</h3>
${athleteFields(d.ath || {})}
<h3 style="margin-top:28px">Parent or guardian</h3>
<label for="name">Parent's full name</label><input id="name" name="name" autocomplete="name" value="${esc(d.name)}" required>
<label for="phone">Phone</label><input id="phone" name="phone" type="tel" autocomplete="tel" value="${esc(d.phone)}" required>
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" value="${esc(d.email)}" required>
<label for="password">Create a password (at least 8 characters)</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
<label for="password2">Re-enter password</label><input id="password2" name="password2" type="password" autocomplete="new-password" minlength="8" required oninput="this.setCustomValidity(this.value===this.form.password.value?'':'Passwords don\\'t match')">
<label for="heard">How did you hear about us?</label><select id="heard" name="heard"><option value="">Choose one</option>${HEARD.map((h) => `<option ${d.heard === h ? 'selected' : ''}>${h}</option>`).join('')}</select>
<label style="display:flex;gap:10px;align-items:flex-start;font-weight:500;margin-top:20px"><input type="checkbox" name="agree" value="yes" required style="width:22px;height:22px;flex-shrink:0;margin-top:2px"><span>I am the parent or legal guardian, and I have read and agree to the <a href="/policies" target="_blank" rel="noopener">membership policies and waiver</a>.</span></label>
<div style="margin-top:20px"><button class="btn" style="width:100%">Create account</button></div></form>
<p class="muted">Already have an account? <a href="/portal">Log in</a></p></div>` });
}

function coachSignupPage(error, d = {}) {
  return page({ title: 'Coach account', error, body: `
<div style="max-width:440px;margin:0 auto">
<h1>Create coach account</h1><p class="muted">For coaches only. Your email must be on the coach list.</p>
<form class="card" method="post" action="/portal/signup"><input type="hidden" name="coach_form" value="1">
<label for="name">Your name</label><input id="name" name="name" autocomplete="name" value="${esc(d.name)}" required>
<label for="phone">Phone</label><input id="phone" name="phone" type="tel" autocomplete="tel" value="${esc(d.phone)}">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" value="${esc(d.email)}" required>
<label for="password">Create a password (at least 8 characters)</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
<label for="password2">Re-enter password</label><input id="password2" name="password2" type="password" autocomplete="new-password" minlength="8" required oninput="this.setCustomValidity(this.value===this.form.password.value?'':'Passwords don\\'t match')">
<div style="margin-top:20px"><button class="btn" style="width:100%">Create coach account</button></div></form>
<p class="muted">Already have an account? <a href="/portal">Log in</a></p></div>` });
}

function addAthletePage(user, error, flash) {
  return page({ title: 'Add athlete', user, tabs: TABS, active: '/portal/athletes/new', error, flash, body: `
<div style="max-width:520px">
<h1>Add an athlete</h1><p class="muted">Add each child who trains with us. Siblings get 10% off.</p>
<form class="card" method="post" action="/portal/athletes/new">
${athleteFields()}
<div style="margin-top:18px"><button class="btn">Add athlete</button></div></form></div>` });
}

async function dashboard(db, user, athleteId, flash, error) {
  const athletes = await all(db, 'SELECT * FROM athletes WHERE parent_id = ? ORDER BY id', user.id);
  if (!athletes.length) return page({ title: 'My athletes', user, tabs: TABS, active: '/portal', flash, error, body: `
<h1>Hi, ${esc(user.name.split(' ')[0])}</h1><div class="card"><p>You haven't added an athlete yet.</p><a class="btn" href="/portal/athletes/new">Add athlete</a></div>` });
  const a = athletes.find((x) => x.id === athleteId) || athletes[0];
  const picker = athletes.length > 1 ? `<div class="row" style="margin:4px 0 16px">${athletes.map((x) => `<a class="btn small ${x.id === a.id ? '' : 'ghost'}" href="/portal?a=${x.id}">${esc(x.name.split(' ')[0])}</a>`).join('')}</div>` : '';
  return page({ title: 'My athletes', user, tabs: TABS, active: '/portal', flash, error, body: `
<p class="muted" style="margin:0 0 4px">Hi, ${esc(user.name.split(' ')[0])}</p>
${picker}${await athleteView(db, a)}` });
}

async function athleteView(db, a) {
  const bal = await sessionBalance(db, a);
  const today = nowLocal().date;
  const period = currentPeriod();
  const upcoming = (await all(db, "SELECT * FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date >= ? ORDER BY date, hour", a.id, today)).filter((b) => hoursUntil(b.date, b.hour) > -1);
  const notes = await all(db, 'SELECT * FROM notes WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 50', a.id);
  const doneMonth = (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND status = 'attended'", a.id, period)).n;
  const doneAll = (await one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND status = 'attended'", a.id)).n;
  const months = await all(db, "SELECT period, SUM(status = 'attended') AS done, SUM(status IN ('no_show','late_cancel')) AS missed FROM bookings WHERE athlete_id = ? AND period < ? GROUP BY period ORDER BY period DESC LIMIT 6", a.id, period);
  const videos = notes.filter((n) => n.video_url);
  const monthName = (p) => formatDate(p + '-01', { month: 'long', year: 'numeric' });

  const stat = (n, label) => `<div style="background:#07090b;border:1px solid #1e242b;border-radius:10px;padding:14px"><div class="stat" style="margin:0">${n}</div><div class="muted" style="font-size:14px">${label}</div></div>`;
  const overview = `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Sessions overview</h2><a class="btn small" href="/portal/schedule?a=${a.id}">${bal.total ? 'Book a session' : 'See schedule'}</a></div>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:14px">
${stat(bal.total, 'Sessions to book')}${stat(upcoming.length, 'Upcoming')}${stat(doneMonth, 'Done this month')}${stat(doneAll, 'Total sessions')}</div>
<h3 style="margin-top:20px">Upcoming</h3>
${upcoming.length ? upcoming.map((b) => {
    const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
    return `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><b>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</b>
<form class="inline" method="post" action="/portal/bookings/${b.id}/cancel" onsubmit="return confirm('${late ? 'This is less than 12 hours away, so the session will still count. Cancel anyway?' : 'Cancel this session? It goes back to your balance.'}')"><button class="btn small ghost">Cancel</button></form></div>`;
  }).join('') : '<p class="muted">No sessions booked.</p>'}
<p class="muted" style="font-size:14px;margin-top:10px">Cancel at least ${CANCEL_HOURS} hours ahead or the session counts.</p></div>`;

  const oc = a.online === 'pro' ? await onlineMonthCounts(db, a) : null;
  const onlineOnlyReport = a.online && a.status === 'Inactive';
  const report = `<div class="card"><h2>Monthly report</h2>
<h3 style="margin-top:4px">${monthName(period)}</h3>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px">${onlineOnlyReport ? '' : stat(doneMonth, 'Sessions completed')}${stat(notes.filter((n) => periodOf(n.date) === period).length, onlineOnlyReport ? 'Coach reviews' : 'Coach notes')}${onlineOnlyReport ? '' : stat(videos.filter((n) => periodOf(n.date) === period).length, 'Videos')}${oc ? stat(oc.videos, 'Swing videos sent') + stat(oc.hitting, 'Hitting sessions logged') + stat(oc.games, 'Games logged') : ''}</div>
${months.length ? `<h3 style="margin-top:20px">Past months</h3>${months.map((m) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:8px 0"><span>${monthName(m.period)}</span><span class="muted">${m.done} completed${m.missed ? ` · ${m.missed} missed` : ''}</span></div>`).join('')}` : ''}
${await parentReportExtras(db, a, { report: hasReport(a), perf: hasPerf(a) })}</div>`;

  const showVideos = a.status === 'Active Member' || !!a.online;
  const videoHtml = showVideos && videos.length ? `<div class="card"><h2>Videos</h2>${videos.slice(0, 12).map((n) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><span><b>${formatDate(n.date, { month: 'short', day: 'numeric' })}</b> <span class="muted">${esc(n.worked_on || 'Session video')}</span></span><a class="btn small ghost" href="${esc(n.video_url)}" target="_blank" rel="noopener">Watch</a></div>`).join('')}</div>` : '';

  const notesHtml = notes.length ? notes.map((n) => `<div class="note"><div class="row" style="justify-content:space-between"><b>${formatDate(n.date, { weekday: 'long', month: 'long', day: 'numeric' })}</b><span class="muted">${esc(n.coach || '')}</span></div>
${n.worked_on ? `<p><b>Worked on:</b> ${esc(n.worked_on)}</p>` : ''}${n.cues ? `<p><b>Cues:</b> ${esc(n.cues)}</p>` : ''}${n.homework ? `<p><b>Homework:</b> ${esc(n.homework)}</p>` : ''}
${showVideos && n.video_url ? `<p><a class="btn small ghost" href="${esc(n.video_url)}" target="_blank" rel="noopener">Watch video</a></p>` : ''}</div>`).join('') : `<p class="muted">${a.online ? 'Your coach\'s video reviews and notes will show up here.' : 'Notes from each session will show up here.'}</p>`;

  let planHtml;
  if (a.status === 'Active Member') {
    const cashMember = !a.stripe_subscription_id;
    const unpaid = cashMember && a.period !== currentPeriod();
    planHtml = `<p><b>${a.plan}-session monthly plan</b> · $${a.plan * a.plan_rate}/month, ${cashMember ? 'paid by cash or Zelle before your first session of the month' : 'charged on the 1st'}.</p>
${unpaid ? `<div class="alert err">This month's payment hasn't been confirmed yet. Pay by cash or Zelle and let us know below. You can book as soon as it's confirmed.</div>` : ''}
<p class="muted">${bal.planLeft} of ${a.sessions_allowed + a.extra_credits} sessions left this month.${a.cancel_at ? ` Your plan ends on ${esc(a.cancel_at)}.` : ''}</p>
<div class="row"><form class="inline" method="post" action="/portal/athletes/${a.id}/extra"><button class="btn ghost">Add extra session · $${a.plan_rate}</button></form>
${a.cancel_at || cashMember ? '' : `<form class="inline" method="post" action="/portal/athletes/${a.id}/cancel-plan" onsubmit="return confirm('Cancel the monthly plan? Cancel by the 25th to avoid the next charge on the 1st.')"><button class="btn small danger">Cancel plan</button></form>`}</div>`;
  } else {
    planHtml = `<p class="muted">A monthly plan includes an individual training plan built around your athlete's schedule. Single sessions are pay as you go, with notes only.</p>
<div class="grid">${Object.entries(PLANS).map(([n, rate]) => `<form method="post" action="/portal/athletes/${a.id}/plan" class="card" style="margin:0"><input type="hidden" name="plan" value="${n}"><h3>${n} sessions / month</h3><p class="stat">$${n * rate}</p><p class="muted">$${rate} per session</p><button class="btn" style="width:100%">Choose plan</button></form>`).join('')}
<form method="post" action="/portal/athletes/${a.id}/single" class="card" style="margin:0"><h3>Single session</h3><p class="stat">$${SINGLE_PRICE}</p><p class="muted">Pay as you go. Notes included, no training plan.</p><button class="btn ghost" style="width:100%">Buy one session</button></form></div>
<p class="muted" style="font-size:14px">Joining mid-month? Your first charge and sessions are prorated for the rest of the month.</p>`;
  }
  planHtml += onlineOptions(a) + await parentCashBox(db, a);

  const payGo = a.status !== 'Active Member' && !a.online ? `<div class="card" style="border-left:4px solid #60C9E7"><h2 style="margin-top:0">Pay as you go</h2>
<p>${esc(a.name.split(' ')[0])} pays one session at a time and gets coach notes after each session.</p>
<p><b>Pay-as-you-go athletes don't get an individual training plan.</b> A plan needs a set schedule: we build it around the days your athlete trains, follow it week by week and adjust it as they progress. Without knowing when your athlete will come, we can't build or track one.</p>
<p class="muted" style="margin-bottom:0">Members get the swing blueprint, an individual monthly plan, session videos, a reserved weekly spot and a lower price per session.</p></div>` : '';
  const planCard = `<div class="card"><h2>${a.status === 'Active Member' ? 'Plan' : a.online ? 'Train in person' : 'Choose a plan'}</h2>${planHtml}</div>`;
  const onlineOnly = a.online && a.status === 'Inactive' && !bal.total && !upcoming.length;
  const planFirst = (!bal.total && a.status !== 'Active Member' && !a.online) || (a.status === 'Active Member' && !a.stripe_subscription_id && a.period !== currentPeriod());
  return `<div class="row" style="justify-content:space-between;align-items:center"><h1 style="margin:0">${esc(a.name)}</h1><span>${onlineOnly ? '' : statusPill(a.status)}${onlinePill(a)}</span></div>
<div style="margin-top:16px">${planFirst ? planCard : ''}${await parentOnline(db, a)}${!a.online && a.status === 'Active Member' && a.routine ? `<div class="card"><h2>Training plan</h2><div>${esc(a.routine).replace(/\n/g, '<br>')}</div>${a.routine_updated ? `<p class="muted" style="font-size:14px;margin-bottom:0">Updated ${formatDate(a.routine_updated, { month: 'long', day: 'numeric' })}</p>` : ''}</div>` : ''}${await parentBlueprint(db, a)}${onlineOnly ? '' : overview}</div>
${a.status === 'Active Member' || a.online === 'pro' ? report : payGo}
${a.status === 'Active Member' && !hasReport(a) ? reportUpsell(a) : ''}${a.status === 'Active Member' && !a.online && hasReport(a) ? await logsSection(db, a) : ''}
${a.status === 'Active Member' && !hasPerf(a) ? perfUpsell(a) : ''}
${videoHtml}
<div class="card"><h2>${a.online ? 'Coach reviews &amp; notes' : 'Coach notes'}</h2>${notesHtml}</div>
${addonStatus(a)}${planFirst ? '' : planCard}`;
}

async function upcomingCard(db, user, limit = 50, button = true) {
  const rows = await all(db, "SELECT b.*, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE a.parent_id = ? AND b.status = 'booked' AND b.date >= ? ORDER BY b.date, b.hour LIMIT ?", user.id, nowLocal().date, limit);
  const list = rows.filter((b) => hoursUntil(b.date, b.hour) > -1);
  const items = list.map((b) => {
    const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
    return `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><div><b>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</b><div class="muted" style="font-size:14px">${esc(b.name)}</div></div>
<form class="inline" method="post" action="/portal/bookings/${b.id}/cancel" onsubmit="return confirm('${late ? 'This is less than 12 hours away, so the session will still count. Cancel anyway?' : 'Cancel this session? It goes back to your balance.'}')"><input type="hidden" name="back" value="schedule"><button class="btn small ghost">Cancel</button></form></div>`;
  }).join('');
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Upcoming sessions</h2>${button ? '<a class="btn small" href="/portal/schedule">Book</a>' : ''}</div>
${items || '<p class="muted" style="margin:12px 0 0">No sessions booked yet.</p>'}</div>`;
}

async function schedulePage(db, user, athleteId, w, flash, error) {
  w = Math.max(0, Math.min(2, w || 0));
  const athletes = await all(db, 'SELECT * FROM athletes WHERE parent_id = ? ORDER BY id', user.id);
  if (!athletes.length) return redirect('/portal/athletes/new');
  const bals = {};
  for (const x of athletes) bals[x.id] = await sessionBalance(db, x);
  const a = athletes.find((x) => x.id === athleteId) || athletes.find((x) => bals[x.id].total) || athletes[0];
  const bal = bals[a.id];
  const today = nowLocal().date;
  const start = addDays(today, w * 7);
  const days = [...Array(7)].map((_, i) => addDays(start, i)).filter((d) => d <= addDays(today, BOOK_DAYS_AHEAD));
  const end = days[days.length - 1] || start;
  const counts = await slotCounts(db, start, end);
  const closed = await closedSet(db, start, end);
  const mineRows = await all(db, "SELECT b.date, b.hour, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE a.parent_id = ? AND b.status = 'booked' AND b.date BETWEEN ? AND ?", user.id, start, end);
  const mine = {};
  for (const r of mineRows) (mine[`${r.date}|${r.hour}`] ||= []).push(r.name.split(' ')[0]);
  const thisAthlete = new Set((await all(db, "SELECT date, hour FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date BETWEEN ? AND ?", a.id, start, end)).map((b) => `${b.date}|${b.hour}`));

  const dayHtml = days.map((d) => {
    const hrs = hoursFor(d).filter((h) => hoursUntil(d, h) > 0);
    if (!hrs.length) return '';
    const slots = hrs.map((h) => {
      const key = `${d}|${h}`, left = CAPACITY - (counts[key] || 0);
      let cls = '', label = `${left} spot${left === 1 ? '' : 's'} left`, disabled = false;
      if (thisAthlete.has(key)) { cls = 'mine'; label = 'Booked ✓'; disabled = true; }
      else if (isClosed(closed, d, h)) { cls = 'closed'; label = 'Closed'; disabled = true; }
      else if (left <= 0) { cls = 'full'; label = 'Full'; disabled = true; }
      else if (!bal.total) { cls = 'view'; disabled = true; }
      if (mine[key] && !thisAthlete.has(key)) label += ` · ${esc(mine[key].join(', '))}`;
      return `<form method="post" action="/portal/athletes/${a.id}/book"><input type="hidden" name="date" value="${d}"><input type="hidden" name="hour" value="${h}"><input type="hidden" name="w" value="${w}"><button class="slot ${cls}" ${disabled ? 'disabled' : ''}><b>${formatHour(h)}</b><small>${label}</small></button></form>`;
    }).join('');
    return `<div class="card"><h3>${formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' })}</h3><div class="slots">${slots}</div></div>`;
  }).join('');

  const picker = athletes.length > 1 ? `<div class="row" style="margin-bottom:12px">${athletes.map((x) => `<a class="btn small ${x.id === a.id ? '' : 'ghost'}" href="?a=${x.id}&w=${w}">${esc(x.name.split(' ')[0])}</a>`).join('')}</div>` : '';
  const info = bal.total
    ? `<p class="muted">Booking for <b style="color:#fff">${esc(a.name)}</b> · <b style="color:#fff">${bal.total}</b> session${bal.total === 1 ? '' : 's'} to book. Tap an open time to book it.</p>`
    : `<div class="alert">${esc(a.name)} has no sessions to book right now. <a href="/portal/athletes/${a.id}">Choose a plan or a single session</a> to book a time.</div>`;

  return page({ title: 'Schedule', user, tabs: TABS, active: '/portal/schedule', flash, error, body: `
<h1>Schedule</h1>
${await upcomingCard(db, user, 50, false)}
<h2 style="margin-top:28px">Open times</h2>
${picker}${info}
<p class="muted" style="font-size:14px">Mon–Fri 1–10 PM · Sat 9 AM–2 PM · Up to ${CAPACITY} athletes per hour · Cancel or move up to ${CANCEL_HOURS} hours before.</p>
<div class="row" style="margin-bottom:16px">${[0, 1, 2].map((i) => `<a class="btn small ${i === w ? '' : 'ghost'}" href="?a=${a.id}&w=${i}">${i === 0 ? 'This week' : i === 1 ? 'Next week' : 'In 2 weeks'}</a>`).join('')}</div>
${dayHtml || '<p class="muted">No open days this week.</p>'}` });
}

// ---------- Actions

async function bookSlot(db, a, f) {
  const date = String(f.get('date') || ''), hour = parseInt(f.get('hour'), 10);
  const back = `/portal/schedule?a=${a.id}&w=${Math.max(0, Math.min(2, +(f.get('w') || 0)))}`;
  const fail = (m) => redirect(`${back}&err=` + encodeURIComponent(m));
  const today = nowLocal().date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !hoursFor(date).includes(hour)) return fail('That time is not available.');
  if (date > addDays(today, BOOK_DAYS_AHEAD) || hoursUntil(date, hour) <= 0) return fail('That time is not available.');
  const closed = await closedSet(db, date, date);
  if (isClosed(closed, date, hour)) return fail('We are closed at that time.');
  if (await one(db, "SELECT id FROM bookings WHERE athlete_id = ? AND date = ? AND hour = ? AND status = 'booked'", a.id, date, hour)) return fail('Already booked for that time.');
  const bal = await sessionBalance(db, a);
  if (!bal.total) return fail('No sessions left to book.');
  // Plan sessions count only inside the month they belong to
  const source = bal.planLeft > 0 && periodOf(date) === currentPeriod() ? 'plan' : bal.singleLeft > 0 ? 'single' : null;
  if (!source) return fail('Your plan sessions are for this month. Choose a date this month.');
  const counts = await slotCounts(db, date, date);
  if ((counts[`${date}|${hour}`] || 0) >= CAPACITY) return fail('Sorry, that hour just filled up.');
  await run(db, 'INSERT INTO bookings (athlete_id, date, hour, source, period) VALUES (?, ?, ?, ?, ?)', a.id, date, hour, source, periodOf(date));
  // Re-check capacity in case two people booked at once
  const after = await slotCounts(db, date, date);
  if ((after[`${date}|${hour}`] || 0) > CAPACITY) {
    await run(db, "DELETE FROM bookings WHERE id = (SELECT MAX(id) FROM bookings WHERE athlete_id = ? AND date = ? AND hour = ?)", a.id, date, hour);
    return fail('Sorry, that hour just filled up.');
  }
  if (source === 'single') await run(db, 'UPDATE athletes SET single_credits = single_credits - 1 WHERE id = ?', a.id);
  return redirect(`${back}&msg=` + encodeURIComponent(`Booked ${a.name}: ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })} at ${formatHour(hour)}.`));
}

export async function cancelBooking(db, b, back, byCoach = false) {
  const late = !byCoach && hoursUntil(b.date, b.hour) < CANCEL_HOURS;
  await run(db, "UPDATE bookings SET status = ?, cancelled_at = datetime('now') WHERE id = ?", late ? 'late_cancel' : 'cancelled', b.id);
  if (!late && b.source === 'single') await run(db, 'UPDATE athletes SET single_credits = single_credits + 1 WHERE id = ?', b.athlete_id);
  return redirect(`${back}?msg=` + encodeURIComponent(late ? 'Cancelled. Because it was less than 12 hours away, the session still counts.' : 'Cancelled. The session is back in your balance.'));
}

async function addonCheckout(env, url, user, a, kind) {
  const customer = await ensureCustomer(env, user);
  const origin = env.SITE_URL || url.origin;
  const session = await stripe(env, 'POST', 'checkout/sessions', { ...checkoutParams(a, kind), customer, metadata: { athlete_id: a.id, kind },
    success_url: `${origin}/portal?a=${a.id}&msg=` + encodeURIComponent('Payment received! It can take a few seconds to show.'), cancel_url: `${origin}/portal?a=${a.id}` });
  return redirect(session.url);
}

export async function ensureCustomer(env, user) {
  if (user.stripe_customer_id) return user.stripe_customer_id;
  const c = await stripe(env, 'POST', 'customers', { email: user.email, name: user.name, phone: user.phone || undefined, metadata: { user_id: user.id } });
  await run(env.DB, 'UPDATE users SET stripe_customer_id = ? WHERE id = ?', c.id, user.id);
  return c.id;
}

async function startPlanCheckout(env, url, user, a, plan) {
  const rate = PLANS[plan];
  if (!rate) throw new Error('Choose a 4, 8 or 12-session plan.');
  if (a.status === 'Active Member') throw new Error(`${a.name} already has a plan.`);
  const customer = await ensureCustomer(env, user);
  const origin = env.SITE_URL || url.origin;
  const session = await stripe(env, 'POST', 'checkout/sessions', {
    mode: 'subscription',
    customer,
    line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: plan * rate * 100, recurring: { interval: 'month' }, product_data: { name: `${plan}-Session Monthly Plan` } } } },
    subscription_data: { billing_cycle_anchor: nextFirstUnix(), proration_behavior: 'create_prorations', description: `${a.name} — ${plan}-session plan`, metadata: { athlete_id: a.id, plan } },
    metadata: { athlete_id: a.id, kind: 'plan', plan },
    success_url: `${origin}/portal/athletes/${a.id}?msg=` + encodeURIComponent('Payment received! Your plan is active. It can take a few seconds to show.'),
    cancel_url: `${origin}/portal/athletes/${a.id}`,
  });
  return redirect(session.url);
}

async function startOneTimeCheckout(env, url, user, a, kind) {
  let amount, name;
  if (kind === 'extra') {
    if (a.status !== 'Active Member') throw new Error('Extra sessions are for members. Buy a single session instead.');
    amount = a.plan_rate; name = 'Extra session (member rate)';
  } else {
    amount = SINGLE_PRICE; name = 'Single session';
  }
  const customer = await ensureCustomer(env, user);
  const origin = env.SITE_URL || url.origin;
  const session = await stripe(env, 'POST', 'checkout/sessions', {
    mode: 'payment',
    customer,
    line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: amount * 100, product_data: { name: `${name} — ${a.name}` } } } },
    payment_intent_data: { metadata: { athlete_id: a.id, kind } },
    metadata: { athlete_id: a.id, kind, period: currentPeriod() },
    success_url: `${origin}/portal/athletes/${a.id}/book?msg=` + encodeURIComponent('Payment received! Pick a time below.'),
    cancel_url: `${origin}/portal/athletes/${a.id}`,
  });
  return redirect(session.url);
}

async function cancelPlan(env, a) {
  if (!a.stripe_subscription_id) throw new Error('No active plan to cancel.');
  const n = nowLocal();
  const endsAt = nextFirstUnix(new Date(), n.day <= 25 ? 1 : 2);
  await stripe(env, 'POST', `subscriptions/${a.stripe_subscription_id}`, { cancel_at: endsAt, proration_behavior: 'none' });
  const endDate = new Date(endsAt * 1000).toISOString().slice(0, 10);
  await run(env.DB, 'UPDATE athletes SET cancel_at = ? WHERE id = ?', formatDate(endDate, { month: 'long', day: 'numeric', year: 'numeric' }), a.id);
  return redirect(`/portal/athletes/${a.id}?msg=` + encodeURIComponent(n.day <= 25 ? 'Your plan is cancelled and won\'t renew. You can use your sessions until the end of the month.' : 'Cancelled after the 25th, so next month is still charged. Your plan ends after next month.'));
}

// First-month sessions are prorated for the days left in the month
export function proratedSessions(plan) {
  const n = nowLocal();
  const dim = daysInMonth(n.year, n.month);
  const left = dim - n.day + 1;
  return Math.max(1, Math.round((plan * left) / dim));
}
