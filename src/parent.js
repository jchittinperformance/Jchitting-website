import { progressTab } from './progress.js';
import { translateHtml } from './i18n.js';
import { trapFields, checkSignup, noteSignup, looksLikeSpam } from './antispam.js';
import { parentPlanCard } from './weekplan.js';
import { videosFor, videoGrid, motmFor } from './videos.js';
// Parent portal: sign up, log in, athletes, plans, booking, notes
import { one, all, run } from './db.js';
import { createUser, checkLogin, startSession, endSession } from './auth.js';
import { page, esc, statusPill, redirect } from './html.js';
import { stripe } from './stripe.js';
import { parentCashBox, parentCashRequest } from './cash.js';
import { parentBlueprint, AREAS, GRADE, METRICS, gradeGroups, gradeCompact, evalHtml, hasEval, attendance, attendanceHtml, REPORT_CSS } from './coaching.js';
import { bookedAlert, cancelAlert, bookingForParent, confirmationBody, bookingIcs, CONFIRM_SHEET } from './notify.js';
import { UI_CSS, UI_JS, shareBtn, ring, bigNumber, monthBars, spark, track, trendChart, videoTiles, tabsShell, bottomNav } from './parentui.js';
import { PERF_START, hasReport, hasPerf, reportUpsell, perfUpsell, addonStatus, addonAction, checkoutParams } from './addons.js';
import { logsSection } from './online.js';
import { groupFor, rate } from './benchmarks.js';
import { emailOwner, who, kindLabel } from './mail.js';
import { parentWorkout, saveDrillCheck, sessionRoutine } from './routines.js';
import { parentCompare } from './ranking.js';
import { perms } from './permissions.js';
import { homeSpotCard, spotPage, saveSpots, bookHomeSpots, dropHomeSpots, manageBookingBody, moveBooking, cancelWithReason, rescheduleTab, joinWaitlist, leaveWaitlist, openedForParent, slotOpened, spotsOf, spotsText, prevPeriod, nextPeriod } from './spots.js';
import { parentOnline, parentOnlineAction, onlineOptions, onlineMonthCounts, onlinePill } from './online.js';
import { avatar, photoScript, photoRemove } from './photos.js';
import {
  PLANS, SINGLE_PRICE, CAPACITY, CANCEL_HOURS, BOOK_DAYS_AHEAD, nowLocal, currentPeriod, addDays, hoursFor,
  hoursUntil, nextFirstUnix, formatHour, formatDate, sessionBalance, mondayOf, hoursSummary, slotCounts, closedSet, isClosed, daysInMonth, periodOf, monthEnd,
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
    if (!f.get('coach_form')) { // bot protection (public parent sign-up)
      const bad = await checkSignup(db, request, f, [data.name, data.athlete, data.email.split('@')[0]], data.phone);
      if (bad) return signupPage(bad.quiet ? 'Something went wrong. Please try again.' : bad.msg, bad.quiet ? {} : data);
    }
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
    await noteSignup(db, request);
    if (!coachEmails.includes(data.email)) { const nid = data.athlete ? (await one(db, 'SELECT MAX(id) AS id FROM athletes WHERE parent_id = ?', id)).id : null; emailOwner(`New account: ${data.name}${data.athlete ? ' · ' + data.athlete : ''}`, 'New parent account', [['Parent', data.name], ['Email', data.email], ['Phone', data.phone], ['Athlete', data.athlete], ['Level', data.ath?.level], ['Age', data.ath?.age], ['Heard about us', data.heard]], nid ? `/coach/athletes/${nid}` : '/coach/athletes', 'Open athlete'); }
    return redirect(coachEmails.includes(data.email) ? '/coach' : '/portal?msg=' + encodeURIComponent(`Welcome! ${data.athlete} is signed up. Choose a plan to get started.`), await startSession(db, id));
  }
  if (path === '/portal/signup') return q.get('coach') ? coachSignupPage() : signupPage();
  if (path === '/portal/logout' && method === 'POST') return redirect('/portal', await endSession(db, request));
  if (path === '/portal/coach') return user?.is_coach ? redirect('/coach') : loginPage(null, msg, true);
  if (!user) return loginPage(null, msg);

  // ---- Logged in
  if (path === '/portal') return dashboard(db, user, +(q.get('a') || 0), msg, err);
  if (path === '/portal/report-lang' && request.method === 'POST') { // reports in English or Spanish (the rest of the site is English)
    const f = await request.formData();
    const l = f.get('l') === 'es' ? 'es' : 'en';
    await run(db, 'UPDATE users SET report_lang = ? WHERE id = ?', l, user.id);
    user.report_lang = l; // the login cache holds this same row
    const aid = parseInt(f.get('a'), 10);
    return redirect(`/portal${aid ? `?a=${aid}` : ''}#report`);
  }
  if (path === '/portal/schedule') return schedulePage(db, user, +(q.get('a') || 0), +(q.get('w') || 0), msg, err);

  if (path === '/portal/athletes/new') {
    if (method === 'POST') {
      const f = await request.formData();
      const ath = readAthlete(f);
      if (!ath.name) return addAthletePage(user, 'Please enter your athlete\'s name.');
      if (looksLikeSpam(ath.name)) return addAthletePage(user, 'Names can only have letters. Please remove any links or web addresses.');
      await insertAthlete(db, user.id, ath);
      { const nid = (await one(db, 'SELECT MAX(id) AS id FROM athletes WHERE parent_id = ?', user.id)).id; emailOwner(`New athlete: ${ath.name}`, 'New athlete added', [['Athlete', ath.name], ['Level', ath.level], ['Age', ath.age], ['Parent', user.name], ['Email', user.email], ['Phone', user.phone]], `/coach/athletes/${nid}`, 'Open athlete'); }
      return redirect('/portal?msg=' + encodeURIComponent(`${ath.name} was added. Choose a plan or a single session to get started.`));
    }
    return addAthletePage(user, null, msg);
  }

  let m = path.match(/^\/portal\/athletes\/(\d+)(?:\/(book|plan|extra|single|cancel-plan|change-plan|drill|online-blueprint|online-pro|online-track|online-cancel|video|message|log|cash|addon-report|addon-perf|addon-report-cancel|spot|waitlist|waitlist-leave))?$/);
  if (m) {
    const athlete = await one(db, 'SELECT * FROM athletes WHERE id = ? AND parent_id = ?', +m[1], user.id);
    if (!athlete) return redirect('/portal?err=' + encodeURIComponent('Athlete not found.'));
    const action = m[2];
    try {
      if (!action) return redirect(`/portal?a=${athlete.id}` + (msg ? '&msg=' + encodeURIComponent(msg) : '') + (err ? '&err=' + encodeURIComponent(err) : ''));
      if (action === 'book' && method === 'GET') return redirect(`/portal/schedule?a=${athlete.id}` + (q.get('msg') ? '&msg=' + encodeURIComponent(q.get('msg')) : ''));
      if (action === 'book' && method === 'POST') return bookSlot(db, athlete, await request.formData());
      if (action === 'spot' && method === 'GET') { const body = await spotPage(db, athlete); return body ? page({ title: 'Home spot', user, tabs: TABS, active: '/portal/schedule', error: err, body }) : redirect(`/portal/schedule?a=${athlete.id}`); }
      if (action === 'spot' && method === 'POST') {
        try { const r = await saveSpots(db, athlete, (await request.formData()).getAll('spot')); return redirect(`/portal/schedule?a=${athlete.id}&msg=` + encodeURIComponent(r.target === currentPeriod() ? `Home spot saved: ${spotsText(r.spots)}. ${athlete.name.split(' ')[0]} is booked there every week.` : `Home spot for ${formatDate(r.target + '-01', { month: 'long' })} saved: ${spotsText(r.spots)}.`)); }
        catch (e) { return redirect(`/portal/athletes/${athlete.id}/spot?err=` + encodeURIComponent(e.message)); }
      }
      if ((action === 'waitlist' || action === 'waitlist-leave') && method === 'POST') {
        const f = await request.formData(), d = String(f.get('date') || ''), h = parseInt(f.get('hour'), 10), w = +(f.get('w') || 0);
        try { if (action === 'waitlist' && !perms(athlete).waitlist) throw new Error('The waitlist is off for this athlete.'); if (action === 'waitlist') await joinWaitlist(db, athlete, d, h); else await leaveWaitlist(db, athlete, d, h); }
        catch (e) { return redirect(`/portal/schedule?a=${athlete.id}&w=${w}&err=` + encodeURIComponent(e.message)); }
        return redirect(`/portal/schedule?a=${athlete.id}&w=${w}&msg=` + encodeURIComponent(action === 'waitlist' ? `On the waitlist for ${formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(h)}. We'll let you know if a spot opens.` : 'Removed from the waitlist.'));
      }
      if (method !== 'POST') return redirect(`/portal/athletes/${athlete.id}`);
      if (action === 'cash') return parentCashRequest(db, athlete, await request.formData());
      if (action.startsWith('addon-')) return addonAction(env, url, user, athlete, action, (kind) => addonCheckout(env, url, user, athlete, kind));
      if (/^(online-|video$|message$|log$)/.test(action)) return parentOnlineAction(env, url, user, athlete, action, await request.formData());
      if (action === 'plan') return startPlanCheckout(env, url, user, athlete, +(await request.formData()).get('plan'));
      if (action === 'extra') { if (!perms(athlete).extra) throw new Error('Extra sessions are off for this athlete. Text us to add one.'); return startOneTimeCheckout(env, url, user, athlete, 'extra'); }
      if (action === 'single') return startOneTimeCheckout(env, url, user, athlete, 'single');
      if ((action === 'cancel-plan' || action === 'change-plan') && !perms(athlete).change_plan) throw new Error('Text us to change or cancel the plan.');
      if (action === 'cancel-plan') return cancelPlan(env, athlete);
      if (action === 'change-plan') return changePlan(env, athlete, await request.formData());
      if (action === 'drill') return saveDrillCheck(env.DB, athlete, await request.formData());
    } catch (e) {
      return redirect(`/portal/athletes/${athlete.id}?err=` + encodeURIComponent(e.message));
    }
  }

  m = path.match(/^\/portal\/booked\/(\d+)$/);
  if (m) {
    const b = await bookingForParent(db, user, +m[1]);
    if (!b) return redirect('/portal');
    const ath = await one(db, 'SELECT * FROM athletes WHERE id = ?', b.athlete_id);
    const left = b.status === 'booked' ? (await sessionBalance(db, ath)).total : 0;
    return page({ title: 'Booked', user, tabs: TABS, active: '/portal/schedule', body: confirmationBody(b, left) });
  }
  m = path.match(/^\/portal\/bookings\/(\d+)\.ics$/);
  if (m) { const b = await bookingForParent(db, user, +m[1]); return b ? bookingIcs(b) : redirect('/portal'); }

  m = path.match(/^\/portal\/bookings\/(\d+)\/confirm$/);
  if (m && method === 'POST') {
    const b = await one(db, 'SELECT b.*, a.parent_id FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.id = ?', +m[1]);
    if (b && b.parent_id === user.id && b.status === 'booked' && !b.confirmed_at) await run(db, "UPDATE bookings SET confirmed_at = datetime('now'), confirmed_by = 'parent' WHERE id = ?", b.id);
    const back = String(request.headers.get('referer') || '').includes('/portal/schedule') ? '/portal/schedule' : `/portal?a=${b ? b.athlete_id : ''}`;
    return redirect(back + (back.includes('?') ? '&' : '?') + 'msg=' + encodeURIComponent('Session confirmed. See you there!'));
  }
  m = path.match(/^\/portal\/bookings\/(\d+)(?:\/(move|cancel))?$/);
  if (m) {
    const b = await one(db, 'SELECT b.*, a.parent_id, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.id = ?', +m[1]);
    if (!b || b.parent_id !== user.id) return redirect('/portal');
    const here = `/portal/bookings/${b.id}`;
    if (b.status !== 'booked' || hoursUntil(b.date, b.hour) <= 0) return redirect('/portal/schedule?err=' + encodeURIComponent('That session can no longer be changed.'));
    if (!m[2]) return page({ title: 'Change session', user, tabs: TABS, active: '/portal/schedule', flash: msg, error: err, body: (err || msg ? (await manageBookingBody(db, b, b)).replace(/^<div class="pop"[\s\S]*?<\/script>/, '') : await manageBookingBody(db, b, b)) + CONFIRM_SHEET });
    if (method !== 'POST') return redirect(here);
    const f = await request.formData();
    try {
      if (m[2] === 'move') {
        const d = String(f.get('date') || ''), h = parseInt(f.get('hour'), 10);
        await moveBooking(db, b, d, h);
        return redirect('/portal/schedule?msg=' + encodeURIComponent(`Moved to ${formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(h)}.`));
      }
      if (f.get('late') === '1') return cancelBooking(db, b, '/portal/schedule');
      if ((await cancelWithReason(db, b, String(f.get('reason') || ''))) === 'counted') return redirect(`/portal?a=${b.athlete_id}&msg=` + encodeURIComponent('Cancelled. You used your 2 reschedules this month, so this session counts.'));
      return redirect(`/portal?a=${b.athlete_id}&msg=` + encodeURIComponent('Cancelled. Rebook it from the Reschedule tab, up to 7 days after the month ends.') + '#reschedule');
    } catch (e) { return redirect(here + '?err=' + encodeURIComponent(e.message)); }
  }

  return redirect('/portal');
}

// ---------- Pages

function loginPage(error, flash, coach = false) {
  return page({ title: coach ? 'Coach login' : 'Log in', error, flash, body: `
<div style="max-width:440px;margin:0 auto">
<h1>${coach ? 'Coach login' : 'Athlete portal'}</h1><p class="muted">${coach ? 'Schedule, athletes, notes and reports.' : 'Book sessions and see your athlete\'s plan and notes.'}</p>
<form class="card" method="post" action="/portal/login">${coach ? '<input type="hidden" name="coach" value="1">' : ''}
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<div style="margin-top:18px"><button class="btn" style="width:100%">Log in</button></div></form>
${coach
    ? `<p class="muted">Forgot your password? Ask JC to reset it.</p>
<p style="margin-top:28px"><a class="btn ghost" style="width:100%;text-align:center;box-sizing:border-box" href="/portal">Parent login</a></p></div>`
    : `<p class="muted">New here? <a href="/portal/signup">Create an account</a></p>
<p class="muted">Forgot your password? Text us at <a href="sms:+17865808385">(786) 580-8385</a> and we'll reset it.</p>
<p style="margin-top:28px"><a class="btn ghost" style="width:100%;text-align:center;box-sizing:border-box" href="/portal/coach">Coaches</a></p></div>`}` });
}

function signupPage(error, d = {}) {
  return page({ title: 'Create account', error, body: `
<div style="max-width:520px;margin:0 auto">
<h1>Sign up your athlete</h1><p class="muted">Takes about a minute. You can add more athletes later.</p>
<form class="card" method="post" action="/portal/signup" style="position:relative">${trapFields()}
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
<h1>Add an athlete</h1><p class="muted">Add each child who trains with us.</p>
<form class="card" method="post" action="/portal/athletes/new">
${athleteFields()}
<div style="margin-top:18px"><button class="btn">Add athlete</button></div></form></div>` });
}

async function dashboard(db, user, athleteId, flash, error) {
  const athletes = await all(db, 'SELECT * FROM athletes WHERE parent_id = ? ORDER BY id', user.id);
  if (!athletes.length) return page({ title: 'My athletes', user, tabs: TABS, active: '/portal', flash, error, body: `
<h1>Hi, ${esc(user.name.split(' ')[0])}</h1><div class="card"><p>You haven't added an athlete yet.</p><a class="btn" href="/portal/athletes/new">Add athlete</a></div>` });
  const a = athletes.find((x) => x.id === athleteId) || athletes[0];
  for (const x of athletes) await bookHomeSpots(db, x);
  const opened = await openedForParent(db, user.id);
  const openedCard = opened.length ? `<div class="card" style="border-left:4px solid #60C9E7"><h2 style="margin-top:0">A spot opened</h2>${opened.map((o) => `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding:10px 0"><span><b>${formatDate(o.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(o.hour)}</b><br><span class="muted" style="font-size:14px">${esc(o.name)} · first to book gets it</span></span><a class="btn small" href="/portal/schedule?a=${o.athlete_id}">Book it</a></div>`).join('')}</div>` : '';
  const picker = athletes.length > 1 ? `<div class="row" style="margin:4px 0 16px">${athletes.map((x) => `<a class="btn small ${x.id === a.id ? '' : 'ghost'}" href="/portal?a=${x.id}">${esc(x.name.split(' ')[0])}</a>`).join('')}</div>` : '';
  return page({ title: 'My athletes', user, tabs: TABS, active: '/portal', flash, error, body: `
<p class="muted" style="margin:0 0 4px">Hi, ${esc(user.name.split(' ')[0])}</p>
${openedCard}${picker}${await athleteView(db, a, user)}` });
}

async function athleteView(db, a, user = {}) {
  const today = nowLocal().date;
  const period = currentPeriod();
  const first = a.name.split(' ')[0];
  const [bal, upcomingRaw, notes, doneMonthRow, doneAllRow, months, rap, goals, grades, pastGrades] = await Promise.all([
    sessionBalance(db, a),
    all(db, "SELECT * FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date >= ? ORDER BY date, hour", a.id, today),
    all(db, 'SELECT * FROM notes WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 50', a.id),
    one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND period = ? AND status = 'attended'", a.id, period),
    one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND status = 'attended'", a.id),
    all(db, "SELECT period, SUM(status = 'attended') AS done, SUM(status IN ('no_show','late_cancel')) AS missed FROM bookings WHERE athlete_id = ? AND period < ? GROUP BY period ORDER BY period DESC LIMIT 6", a.id, period),
    all(db, 'SELECT * FROM rapsodo WHERE athlete_id = ? ORDER BY date, id', a.id),
    all(db, 'SELECT * FROM goals WHERE athlete_id = ? AND period = ? ORDER BY id', a.id, period),
    one(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period = ?', a.id, period),
    all(db, 'SELECT * FROM grades WHERE athlete_id = ? AND period < ? ORDER BY period DESC LIMIT 6', a.id, period),
  ]);
  const upcoming = upcomingRaw.filter((b) => hoursUntil(b.date, b.hour) > -1);
  const doneMonth = doneMonthRow.n, doneAll = doneAllRow.n;
  const videos = notes.filter((n) => n.video_url);
  const uploads = await videosFor(db, a.id);
  const monthName = (p) => formatDate(p + '-01', { month: 'long', year: 'numeric' });
  const shortMonth = (p) => formatDate(p + '-01', { month: 'short' });
  const member = a.status === 'Active Member';
  const PM = perms(a);
  const showVideos = (member || !!a.online) && PM.see_videos;
  const report = hasReport(a), perf = hasPerf(a);
  const onlineOnly = a.online && a.status === 'Inactive' && !bal.total && !upcoming.length;
  const planFirst = (!bal.total && !member && !a.online) || (member && !a.stripe_subscription_id && a.period !== currentPeriod() && !bal.grace);
  const gradeRow = (g) => g && AREAS.some(([k]) => g[k]);
  const avg = (g) => { const v = AREAS.map(([k]) => g[k]).filter(Boolean); return v.reduce((x, y) => x + y, 0) / v.length; };
  const lastWith = (k) => [...rap].reverse().find((r) => r[k] != null);
  const firstWith = (k) => rap.find((r) => r[k] != null);
  const unit = (u) => (u === '°' || u === '%' ? u : ' ' + u);
  const metricInfo = (m) => {
    const [k, , , , , dec, , better] = m;
    const l = lastWith(k); if (!l) return null;
    const f0 = firstWith(k);
    const diff = f0 && f0 !== l ? l[k] - f0[k] : null;
    const good = better == null || !diff ? null : better === 'up' ? diff > 0 : diff < 0;
    const dtxt = diff == null || Math.abs(diff) < 1e-9 ? '' : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(dec)} since ${formatDate(f0.date, { month: 'short', year: 'numeric' })}`;
    return { m, v: (+l[k]).toFixed(dec), dtxt, good, hist: rap.map((r) => r[k]) };
  };
  const metrics = METRICS.map(metricInfo).filter(Boolean);

  // ---- Player card
  const allowed = (a.sessions_allowed || 0) + (a.extra_credits || 0);
  const next = upcoming[0];
  const keyMetric = metrics.find((x) => x.m[0] === 'exit_velo') || metrics[0];
  const cardShare = { k: monthName(period), t: a.name, s: a.level ? `${a.level} · JC Hitting Performance` : 'JC Hitting Performance',
    stats: [[String(doneMonth), 'Sessions this month'], [String(doneAll), 'Total sessions'], ...(keyMetric && perf ? [[keyMetric.v, keyMetric.m[1]]] : [])],
    ...(report && gradeRow(grades) ? { bars: AREAS.filter(([k]) => grades[k]).map(([k, l]) => [l, grades[k], GRADE[grades[k]]]) } : {}) };
  const hero = `<div class="ph-head">${avatar(a, 52, true)}<div style="min-width:0;flex:1"><h1>${esc(a.name)}</h1><div class="ph-sub">${member && a.plan ? `Member · ${a.plan} sessions a month` : onlineOnly ? 'Online training' : esc(a.status)}${onlinePill(a)}</div></div></div>${photoRemove(a)}${photoScript}`;
  const shareTop = `<div style="display:flex;justify-content:flex-end;margin:0 0 8px">${shareBtn(cardShare)}</div>`;

  // ---- Home
  const monthsChart = [...months].reverse().map((m) => ({ label: shortMonth(m.period), value: m.done || 0 })).concat([{ label: shortMonth(period), value: doneMonth, current: true }]);
  const upcomingHtml = upcoming.length ? upcoming.map((b) => {
    const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
    return `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><b>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</b>
${b.home ? '<span class="pill active" style="margin-left:6px">Home</span>' : ''}<span>${b.confirmed_at ? '<span class="pill active" style="margin-right:6px">Confirmed ✓</span>' : hoursUntil(b.date, b.hour) <= CONFIRM_HOURS ? `<form class="inline" method="post" action="/portal/bookings/${b.id}/confirm" style="margin-right:6px"><button class="btn small">Confirm</button></form>` : ''}<a class="btn small ghost" href="/portal/bookings/${b.id}">Change</a></span></div>`;
  }).join('') + `<p class="muted" style="font-size:13px;margin:10px 0 0">Change or cancel ${CANCEL_HOURS}+ hours ahead. Later: move once, same day.</p>` : '<p class="muted" style="margin:0">No sessions booked.</p>';
  const lastNote = notes[0];
  const goalsDone = goals.filter((g) => g.done).length;
  const spots = onlineOnly ? [] : await spotsOf(db, a.id);
  const nx = upcoming[0];
  const lbl = (t) => `<div class="hl">${t}</div>`;
  const nextCard = onlineOnly ? '' : `<div class="card hc">${lbl('Next session')}${nx ? `<div class="hbig">${formatDate(nx.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(nx.hour)}</div>
${nx.coach ? `<div class="hcoach"><span class="hav">${esc(nx.coach.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>Your coach: <b>${esc(nx.coach)}</b></div>` : '<div class="muted" style="font-size:14px">Coach to be set</div>'}
<div class="h2b">${nx.confirmed_at ? '<span class="hbtn ok">Confirmed ✓</span>' : hoursUntil(nx.date, nx.hour) <= CONFIRM_HOURS ? `<form method="post" action="/portal/bookings/${nx.id}/confirm" style="margin:0"><button class="hbtn pri">Confirm</button></form>` : '<span class="hbtn muted">Confirm opens 72 h before</span>'}<a class="hbtn" href="/portal/bookings/${nx.id}">Change</a></div>` : '<p class="muted" style="margin:4px 0 0">No session booked yet.</p>'}</div>
<a class="hbook" href="/portal/schedule?a=${a.id}">${bal.total ? 'Book a session' : 'See schedule'}</a>`;
  const allowedN = member ? Math.max(allowed, 1) : Math.max(doneMonth + upcoming.length, 1);
  const bookedMonth = upcoming.filter((b) => b.period === period).length;
  const sessCard = onlineOnly ? '' : `<div class="card hc">${lbl(`Sessions · ${formatDate(period + '-01', { month: 'long' })}`)}<div style="display:flex;align-items:baseline;gap:8px"><span class="hbig">${doneMonth}</span><span class="muted" style="font-size:14px">done${member ? ` of ${allowed}` : ''} · ${bookedMonth} booked${member ? ` · ${bal.planLeft} left to book` : ''}</span></div>
<div class="hbar"><i style="width:${Math.min(100, doneMonth / allowedN * 100)}%;background:#60C9E7"></i><i style="width:${Math.min(100, bookedMonth / allowedN * 100)}%;background:#2b6a7c"></i></div>
${upcoming.slice(0, 3).map((b) => `<div class="hrow"><span>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</span><span class="${b.coach ? '' : 'muted'}">${b.coach ? `Coach ${esc(b.coach)}` : 'Coach to be set'}</span></div>`).join('')}
${member ? `<div class="hrow"><span>Home spot</span><span>${spots.length ? esc(spotsText(spots)) : '<span class="muted">Not picked</span>'} · <a href="/portal/athletes/${a.id}/spot">${spots.length ? 'Change' : 'Pick'}</a></span></div>` : ''}</div>`;
  const paid = a.period === period;
  const planCard = member && a.plan ? `<div class="card hc">${lbl('Your plan')}<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="hmid">${a.plan} SESSIONS A MONTH</span>${a.cancel_at ? `<span class="hchip">Ends ${esc(a.cancel_at)}</span>` : paid ? `<span class="hchip ok">${formatDate(period + '-01', { month: 'long' })} paid ✓</span>` : bal.grace ? '<span class="hchip warn">Pay by the 5th</span>' : '<span class="hchip bad">Not paid</span>'}</div>
<div style="font-size:14px;color:#dfe8eb">${bal.planLeft} session${bal.planLeft === 1 ? '' : 's'} left${a.cancel_at ? '' : ` · next payment ${formatDate(nextPeriod(period) + '-01', { month: 'short', day: 'numeric' })}–5 · $${(a.next_plan && PLANS[a.next_plan] ? a.next_plan * PLANS[a.next_plan] : a.plan * (a.plan_rate || 0))}`}</div>
<button type="button" class="hlink" data-go="pay">Pay, change or cancel ›</button></div>` : '';
  const wr = member && !a.online && PM.see_routine ? await sessionRoutine(db, a.id, nx ? nx.date : today, nx || null) : null;
  const wn = wr ? wr.items.filter((d) => d.block !== 'Homework').length : 0;
  const workCard = wr && wn ? `<button type="button" class="hwork" data-go="workout"><span class="k">${nx && nx.date === today ? "Today's workout" : 'Next workout'}${nx ? ` · session ${upcoming.length ? doneMonth + 1 : doneMonth} of ${allowed || '?'}` : ''}</span><span class="n">${esc(wr.name.toUpperCase())}</span><span class="s">${wn} drill${wn === 1 ? '' : 's'} with videos${wr.minutes ? ` · about ${wr.minutes} min` : ''}</span><span class="go">Start workout ›</span></button>` : '';
  const tile = (l, v, d) => `<div class="htile"><div class="l">${l}</div><div class="v">${v}${d ? ` <small class="${d.startsWith('▼') ? 'dn' : ''}">${d.replace('▲ ', '+').replace('▼ ', '−').replace(/ since.*/, '')}</small>` : ''}</div></div>`;
  const ev = metrics.find((x) => x.m[0] === 'exit_velo'), bs = metrics.find((x) => x.m[0] === 'bat_speed');
  const gvals = grades ? AREAS.map(([k]) => grades[k]).filter((v) => v != null) : [];
  const attRow = await one(db, "SELECT SUM(status = 'attended') AS a, SUM(status IN ('attended','no_show','late_cancel')) AS t FROM bookings WHERE athlete_id = ? AND date >= ?", a.id, addDays(today, -90));
  const progCard = member ? `<div class="card hc">${lbl('Progress')}<div class="htiles">${tile('Exit velo', ev && perf && PM.see_tests ? ev.v : '—', ev && perf && PM.see_tests ? ev.dtxt : '')}${tile('Bat speed', bs && perf && PM.see_tests ? bs.v : '—', bs && perf && PM.see_tests ? bs.dtxt : '')}${tile('Report card', gvals.length && report ? `${(gvals.reduce((x, y) => x + y, 0) / gvals.length).toFixed(1)} / 5` : '—', '')}${tile('Attendance', attRow && attRow.t ? `${Math.round(attRow.a / attRow.t * 100)}%` : '—', '')}</div>
<button type="button" class="hlink" data-go="progress">${report ? 'Report and video of the month ›' : 'See progress ›'}</button></div>` : '';
  const noteCard = lastNote && PM.see_notes ? `<div class="card hc">${lbl(`Last session · ${formatDate(lastNote.date, { month: 'short', day: 'numeric' })}${lastNote.coach ? ` · Coach ${esc(lastNote.coach)}` : ''}`)}<div style="font-size:15px;line-height:1.5">${lastNote.worked_on ? `Worked on: ${esc(lastNote.worked_on)}.` : ''}${lastNote.homework ? ` Homework: ${esc(lastNote.homework)}.` : ''}</div></div>` : '';
  const HOME_CSS = `<style>.ph-head{display:flex;align-items:center;gap:14px;margin:0 0 14px}.ph-head h1{margin:0;font:700 26px/1.1 Oswald,sans-serif;text-transform:uppercase}.ph-sub{font-size:14px;color:#a8b6bd;margin-top:3px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.hc{display:flex;flex-direction:column;gap:8px}.hl{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#a8b6bd}.hbig{font:700 30px/1.15 Oswald,sans-serif}.hmid{font:600 22px/1.2 Oswald,sans-serif}
.hcoach{display:flex;align-items:center;gap:8px;font-size:15px}.hav{width:28px;height:28px;border-radius:50%;background:#2a2340;color:#cdbdf5;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
.h2b{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px}.h2b form{display:contents}.hbtn{display:flex;align-items:center;justify-content:center;min-height:44px;border:1px solid #2a3a44;border-radius:10px;color:#fff;text-decoration:none;font:700 15px Inter,sans-serif;background:none;width:100%;cursor:pointer;text-align:center;padding:0 8px;box-sizing:border-box}.hbtn.ok{border-color:#1f5a3c;color:#4cd28a}.hbtn.pri{background:#60C9E7;border-color:#60C9E7;color:#000}.hbtn.muted{color:#a8b6bd;font-weight:600;font-size:13px}
.hbook{display:block;text-align:center;background:#60C9E7;color:#000;border-radius:14px;padding:15px;font:700 17px Inter,sans-serif;text-decoration:none;margin:0 0 14px}
.hbar{height:10px;background:#16202a;border-radius:5px;display:flex;overflow:hidden}.hbar i{display:block;height:100%}.hrow{display:flex;justify-content:space-between;gap:10px;font-size:14px;color:#dfe8eb;padding-top:6px;border-top:1px solid #1b262c}
.hchip{font-size:12px;font-weight:700;border:1px solid #2a3a44;border-radius:999px;padding:3px 10px;white-space:nowrap}.hchip.ok{color:#4cd28a;border-color:#1f5a3c}.hchip.warn{color:#f2c14e;border-color:#8a6a1c}.hchip.bad{color:#ef7d7d;border-color:#6b2a2a}
.hlink{background:none;border:0;padding:0;color:#60C9E7;font:600 14px Inter,sans-serif;text-decoration:underline;text-align:left;cursor:pointer;align-self:flex-start}
.hwork{display:flex;flex-direction:column;gap:4px;width:100%;text-align:left;background:#60C9E7;color:#000;border:0;border-radius:14px;padding:14px 16px;margin:0 0 14px;cursor:pointer;font-family:Inter,sans-serif}.hwork .k{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase}.hwork .n{font:700 22px/1.15 Oswald,sans-serif}.hwork .s{font-size:14px;font-weight:600}.hwork .go{align-self:flex-start;background:#000;color:#fff;border-radius:10px;padding:10px 14px;font-weight:700;font-size:14px;margin-top:6px}
.htiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.htile{border:1px solid #22313a;border-radius:12px;padding:10px 12px}.htile .l{font-size:12px;color:#a8b6bd}.htile .v{font:600 24px Oswald,sans-serif}.htile small{font-size:13px;color:#4cd28a}.htile small.dn{color:#ef7d7d}</style>`;
  const home = `${HOME_CSS}${planFirst ? `<div class="alert err" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>${member ? "This month isn't paid yet, so booking is paused." : 'Choose a plan or a single session to start booking.'}</span><button class="btn small" data-go="pay">${member ? 'Pay now' : 'See options'}</button></div>` : ''}
${nextCard}${sessCard}${planCard}${workCard}${progCard}${noteCard}`;

  // ---- Training
  const routineCard = !a.online && member && a.routine ? `<div class="card"><h2>Training plan</h2><div>${esc(a.routine).replace(/\n/g, '<br>')}</div>${a.routine_updated ? `<p class="muted" style="font-size:14px;margin-bottom:0">Updated ${formatDate(a.routine_updated, { month: 'long', day: 'numeric' })}</p>` : ''}</div>` : '';
  const weekCard = !a.online && member ? await parentPlanCard(db, a) : '';
  const training = member || a.online ? `${await parentOnline(db, a)}${weekCard}${routineCard}${await parentBlueprint(db, a)}${member && !a.online && report ? await logsSection(db, a, false) : ''}` : '';

  // ---- Report
  const oc = (a.online === 'pro' || a.online === 'track') ? await onlineMonthCounts(db, a) : null;
  const onlineOnlyReport = a.online && a.status === 'Inactive';
  const notesMonth = notes.filter((n) => periodOf(n.date) === period).length;
  const vidsMonth = videos.filter((n) => periodOf(n.date) === period).length + uploads.filter((v) => periodOf(v.date) === period).length;
  const stats = [...(onlineOnlyReport ? [] : [[doneMonth, 'Sessions']]), [notesMonth, onlineOnlyReport ? 'Coach reviews' : 'Coach notes'], ...(onlineOnlyReport ? [] : [[vidsMonth, 'Videos']]), ...(oc ? [[oc.videos, 'Swing videos'], [oc.hitting, 'Hitting logs'], [oc.games, 'Games']] : [])];
  let reportBody = `<div class="mini" style="grid-template-columns:repeat(${Math.min(3, stats.length)},1fr)">${stats.map(([n, l]) => `<div><b data-count="${n}">${n}</b><span>${l}</span></div>`).join('')}</div>`;
  if (report) {
    if (goals.length) reportBody += `<h3 style="margin-top:20px">Goals</h3><div class="goalbar">${track(goalsDone / goals.length)}<b style="white-space:nowrap">${goalsDone}/${goals.length}</b></div>${goals.map((g) => `<div class="gl"><i class="${g.done ? 'ok' : ''}">${g.done ? '✓' : ''}</i><span>${esc(g.text)}</span></div>`).join('')}`;
    if (!onlineOnlyReport && member) reportBody += `${REPORT_CSS}<h3 style="margin-top:20px">Attendance</h3>${attendanceHtml(await attendance(db, a, period))}`;
    if (gradeRow(grades)) reportBody += `${REPORT_CSS}<h3 style="margin-top:20px">Grades</h3>${gradeCompact(grades)}`;
    if (hasEval(grades)) reportBody += `${REPORT_CSS}<h3 style="margin-top:20px">Coach's evaluation</h3>${evalHtml(grades)}`;
    const motm = (member || a.online) ? await motmFor(db, a.id, period) : null;
    if (motm) reportBody += `<h3 style="margin-top:20px">Video of the month</h3>${videoGrid([motm])}`;
    const rows = [grades, ...pastGrades].filter(gradeRow);
    if (rows.length > 1) reportBody += `<h3 style="margin-top:20px">Progress</h3><p class="muted" style="margin:-6px 0 6px;font-size:14px">Average grade, month by month</p>${trendChart([...rows].reverse().map((g) => ({ label: shortMonth(g.period), avg: avg(g) })))}
<details style="margin-top:8px"><summary style="cursor:pointer;color:#60C9E7;font-weight:600">See all grades</summary><div class="scroll"><table><thead><tr><th>Month</th>${AREAS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows.map((g) => `<tr><td style="white-space:nowrap">${formatDate(g.period + '-01', { month: 'short', year: 'numeric' })}</td>${AREAS.map(([k]) => `<td>${g[k] ? `${g[k]} · ${GRADE[g[k]]}` : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
    if (!goals.length && !gradeRow(grades) && !hasEval(grades)) reportBody += `<p class="muted" style="margin:16px 0 0">${monthName(period)} goals and grades show here.</p>`;
  }
  if (months.length) reportBody += `<details style="margin-top:16px"><summary style="cursor:pointer;color:#60C9E7;font-weight:600">Past months</summary>${months.map((m) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:8px 0"><span>${monthName(m.period)}</span><span class="muted">${m.done} completed${m.missed ? ` · ${m.missed} missed` : ''}</span></div>`).join('')}</details>`;
  const reportShare = { k: `Report card · ${monthName(period)}`, t: a.name, s: 'JC Hitting Performance',
    stats: stats.slice(0, 3).map(([n, l]) => [String(n), l]),
    ...(report && gradeRow(grades) ? { bars: AREAS.filter(([k]) => grades[k]).map(([k, l]) => [l, grades[k], GRADE[grades[k]]]) } : {}),
    ...(report && goals.length ? { goals: goals.map((g) => [g.text, g.done ? 1 : 0]) } : {}),
    ...(report && grades && (grades.strengths || grades.comment) ? { q: (grades.strengths || grades.comment).slice(0, 240), by: grades.coach || 'Coach' } : {}) };
  let reportTab = member || a.online === 'pro' || a.online === 'track' ? `<div class="card"><div class="hd"><div><h2>Monthly report</h2><div class="muted" style="font-size:14px">${monthName(period)}</div></div>${report ? shareBtn(reportShare) : ''}</div>${reportBody}</div>${member && !report ? reportUpsell(a) : ''}` : '';
  if (reportTab && report) {
    const rl = user.report_lang;
    const pick = (l, label, on) => `<form class="inline" method="post" action="/portal/report-lang"><input type="hidden" name="l" value="${l}"><input type="hidden" name="a" value="${a.id}"><button class="btn${on ? '' : ' ghost'} small">${label}</button></form>`;
    const ask = !rl ? `<div class="card" style="border-color:#1f4a5c"><h3 style="margin:0 0 4px">Do you want your reports in English or Spanish?</h3><p class="muted" style="margin:0 0 12px;font-size:14px">¿Quieres los reportes en inglés o en español?</p><div class="row" style="gap:8px">${pick('en', 'English', false)}${pick('es', 'Español', false)}</div></div>` : '';
    const body = rl === 'es' ? translateHtml(reportTab) : reportTab;
    reportTab = ask + body + (rl ? `<p class="muted" style="font-size:13px;margin:4px 0 0">Report language: ${rl === 'es' ? 'Español' : 'English'} · ${pick(rl === 'es' ? 'en' : 'es', rl === 'es' ? 'Switch to English' : 'Cambiar a español', false).replace('class="btn ghost small"', 'style="background:none;border:0;padding:0;color:#60C9E7;font:inherit;text-decoration:underline;cursor:pointer"')}</p>` : '');
  }

  // ---- Data
  let dataTab = '';
  if (perf) {
    const ag = groupFor(a);
    const grp = (g, title) => { const list = metrics.filter((x) => x.m[6] === g); return list.length ? `<div class="grp">${title}</div><div class="mt">${list.map((x) => `<div><div class="v"><span data-count="${x.v}" data-dec="${x.m[5]}">${x.v}</span><small>${esc(x.m[2])}</small></div><div class="l">${esc(x.m[1])}</div>${(() => { const r = rate(x.m, +x.v, ag); return r ? `<div class="bm"><b style="color:${r.color};border-color:${r.color}55">${r.label}</b><span>${esc(r.range.startsWith('avg') ? (/^[CP]/.test(r.group) ? r.group : 'Age ' + r.group) + ' ' + r.range : r.range)}</span></div>` : ''; })()}${x.dtxt ? `<div class="d" style="color:${x.good === false ? '#e07a7a' : x.good ? '#60C9E7' : '#a8b3bd'}">${esc(x.dtxt)}</div>` : ''}${spark(x.hist, x.good === false ? '#e07a7a' : '#60C9E7')}</div>`).join('')}</div>` : ''; };
    const sprayRow = lastWith('spray');
    const pick = ['exit_velo', 'bat_speed', 'avg_ev', 'distance', 'hard_hit', 'ttc'].map((k) => metrics.find((x) => x.m[0] === k)).filter(Boolean).sort((x, y) => (y.hist.filter((v) => v != null).length > 1) - (x.hist.filter((v) => v != null).length > 1)).slice(0, 4);
    const dataShare = { k: `Performance data · ${rap.length ? formatDate(rap[rap.length - 1].date, { month: 'long', year: 'numeric' }) : ''}`, t: a.name, s: 'Rapsodo + Blast Motion · JC Hitting Performance',
      metrics: pick.map((x) => [x.v, x.m[2], x.m[1], x.dtxt, x.good == null ? null : x.good ? 1 : 0, x.hist.filter((v) => v != null).slice(-8)]) };
    dataTab = rap.length ? `<div class="card"><div class="hd"><div><h2>Performance data</h2><div class="muted" style="font-size:14px">Last test ${formatDate(rap[rap.length - 1].date, { month: 'long', day: 'numeric' })}${rap.length > 1 ? ` · ${rap.length} tests` : ''}</div></div>${shareBtn(dataShare)}</div>
${grp('Rapsodo', 'Ball flight · Rapsodo')}${sprayRow ? `<p style="margin:10px 0 0"><b>Spray:</b> ${esc(sprayRow.spray)}</p>` : ''}${grp('Blast', 'Swing · Blast Motion')}</div>`
      : `<div class="card"><h2>Performance data</h2><p class="muted" style="margin:0">${today < PERF_START ? 'Testing starts in January 2027.' : 'Results from the first test day show up here.'} Every test adds a point to the charts so you can watch ${esc(first)} improve.</p></div>`;
  } else if (member) dataTab = perfUpsell(a);

  // ---- Videos & notes
  const videosTab = showVideos && (videos.length || uploads.length) ? `<div class="card"><h2>Videos</h2>${videoGrid(uploads)}${videos.length ? `<div style="margin-top:${uploads.length ? 14 : 0}px">${videoTiles(videos.slice(0, 20), (d) => formatDate(d, { month: 'short', day: 'numeric' }))}</div>` : ''}</div>` : '';
  const notesTab = `<div class="card"><h2>${a.online ? 'Coach reviews &amp; notes' : 'Coach notes'}</h2>${notes.length ? `<div class="nl">${notes.map((n, i) => `<details${i === 0 ? ' open' : ''}><summary><div><b>${formatDate(n.date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>${n.coach ? ` <span class="muted" style="font-size:14px">· ${esc(n.coach)}</span>` : ''}<small>${esc(n.worked_on || n.cues || '')}</small></div></summary><div class="nb">
${n.worked_on ? `<p><b>Worked on:</b> ${esc(n.worked_on)}</p>` : ''}${n.cues ? `<p><b>Cues:</b> ${esc(n.cues)}</p>` : ''}${n.homework ? `<p><b>Homework:</b> ${esc(n.homework)}</p>` : ''}
${showVideos && n.video_url ? `<p><a class="btn small ghost" href="${esc(n.video_url)}" target="_blank" rel="noopener">Watch video</a></p>` : ''}</div></details>`).join('')}</div>` : `<p class="muted" style="margin:0">${a.online ? 'Video reviews and notes show here.' : 'Session notes show here.'}</p>`}</div>`;

  // ---- Plan & payments (prepaid monthly plan)
  let planHtml;
  if (member) {
    const cashMember = !a.stripe_subscription_id;
    const n = nowLocal(), per = currentPeriod(), nextP = nextPeriod(per);
    const paid = a.period === per, grace = bal.grace;
    const price = a.plan && a.plan_rate ? a.plan * a.plan_rate : 0;
    const daysTo = Math.round((Date.parse(nextP + '-01T12:00:00Z') - Date.parse(n.date + 'T12:00:00Z')) / 864e5);
    const hist = await all(db, "SELECT amount, method, kind, created_at FROM payments WHERE athlete_id = ? ORDER BY created_at DESC LIMIT 4", a.id);
    const ends = a.cancel_at;
    const box = (label, inner, extra = '') => `<div class="paybox"${extra}><div class="pl">${label}</div>${inner}</div>`;
    const status = ends ? `<span class="chip">Ends ${esc(ends)}</span>` : '<span class="chip ok">Active</span>';
    const monthBox = paid
      ? box(`${formatDate(per + '-01', { month: 'long' })}`, `<div class="pv ok">Paid ✓</div><p class="pm">${bal.planLeft} of ${allowed} sessions left · use them by ${formatDate(monthEnd(per), { month: 'short', day: 'numeric' })}</p><div class="goalbar">${track(allowed ? (allowed - bal.planLeft) / allowed : 0)}</div>`)
      : grace
        ? box(`${formatDate(per + '-01', { month: 'long' })}`, `<div class="pv warn">Pay by ${formatDate(per + '-05', { month: 'short', day: 'numeric' })}</div><p class="pm">You can keep booking until the 5th. ${bal.planLeft} of ${a.plan} sessions left.</p>`, ' style="border-color:#8a6a1c"')
        : box(`${formatDate(per + '-01', { month: 'long' })}`, `<div class="pv bad">Booking paused</div><p class="pm">This month isn't paid yet. Pay by cash or Zelle below; you can book again once JC confirms it.</p>`, ' style="border-color:#6b2a2a"');
    const nextBox = ends ? '' : box('Next payment', `<div class="pv">$${price} <small>${formatDate(nextP + '-01', { month: 'short', day: 'numeric' })}–${formatDate(nextP + '-05', { month: 'short', day: 'numeric' })}</small></div><p class="pm">${cashMember ? `Due in ${daysTo} day${daysTo === 1 ? '' : 's'}. Pay by cash or Zelle between the 1st and the 5th.` : `Your card is charged automatically on ${formatDate(nextP + '-01', { month: 'short', day: 'numeric' })}.`} We send a reminder 7 days before${cashMember ? ', on the 1st and on the 4th' : ''}.</p>`);
    const choices = Object.entries(PLANS).map(([k, rate]) => `<button class="btn ${+k === (a.next_plan || a.plan) ? '' : 'ghost'}" style="width:100%;margin:0" name="plan" value="${k}"${+k === (a.next_plan || a.plan) ? ' aria-pressed="true"' : ''}>${k} sessions · $${k * rate}${+k === a.plan ? ' · now' : ''}</button>`).join('');
    planHtml = `<style>.paybox{border:1px solid #22313a;border-radius:14px;padding:14px 16px;margin:0 0 12px;background:#0d1417}.paybox .pl{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#a8b6bd;margin-bottom:6px}.paybox .pv{font-family:Oswald,sans-serif;font-size:26px;line-height:1.2}.paybox .pv small{font-family:Inter,sans-serif;font-size:14px;color:#a8b6bd}.paybox .pm{margin:6px 0 0;font-size:14px;color:#dfe8eb}.pv.ok{color:#4cd28a}.pv.warn{color:#f2c14e}.pv.bad{color:#ef7d7d}.chip{display:inline-block;font-size:12px;font-weight:700;border:1px solid #2a3a44;border-radius:999px;padding:3px 10px;white-space:nowrap}.chip.ok{color:#4cd28a;border-color:#1f5a3c}.chip.warn{color:#f2c14e;border-color:#8a6a1c}.chip.bad{color:#ef7d7d;border-color:#6b2a2a}.payhist{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #1b262c;font-size:14px}.payhist:first-of-type{border-top:0}</style>
${box('Your plan', `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div class="pv">${a.plan ? `${a.plan} sessions a month` : 'Monthly membership'}</div>${status}</div><p class="pm">${price ? `$${price} a month · ` : ''}prepaid · ${cashMember ? 'cash or Zelle' : 'card'}</p>${a.next_plan && a.next_plan !== a.plan && !ends ? `<p class="pm" style="color:#60C9E7">Changing to ${a.next_plan} a month from ${formatDate(nextP + '-01', { month: 'long', day: 'numeric' })}.</p>` : ''}`)}
${monthBox}${nextBox}
${a.plan_rate && (paid || grace) && PM.extra ? `<form method="post" action="/portal/athletes/${a.id}/extra" style="margin:0 0 12px"><button class="btn ghost" style="width:100%">Add an extra session · $${a.plan_rate}</button></form>` : ''}
${ends || !PM.change_plan ? '' : `<details class="paybox"><summary style="cursor:pointer;font-weight:700">Change or cancel my plan</summary>
<form method="post" action="/portal/athletes/${a.id}/change-plan" style="margin:12px 0 0"><p class="pm" style="margin:0 0 8px">Pick a plan. The change starts on ${formatDate(nextP + '-01', { month: 'long', day: 'numeric' })}.</p><div style="display:grid;gap:8px">${choices}</div></form>
<form method="post" action="/portal/athletes/${a.id}/cancel-plan" style="margin:14px 0 0" onsubmit="return confirm('Cancel the monthly plan? You keep this month and nothing is charged after it.')"><p class="pm" style="margin:0 0 8px">Cancel any time before the 1st. You keep this month's sessions and nothing is charged after it.</p><button class="btn danger" style="width:100%;margin:0">Cancel my plan</button></form></details>`}
${hist.length ? box('Payment history', hist.map((h) => `<div class="payhist"><span>${esc(h.kind === 'plan' ? 'Monthly plan' : kindLabel(h.kind))}<br><small class="muted">${formatDate(h.created_at.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}${h.method ? ` · ${esc({ cash: 'Cash', zelle: 'Zelle', card: 'Card', other: 'Other' }[h.method] || h.method)}` : ''}</small></span><b style="color:#4cd28a">$${(h.amount / 100).toFixed(2).replace(/\.00$/, '')}</b></div>`).join('')) : ''}`;
  } else {
    planHtml = `<p class="muted">Monthly plans include a personal training plan. Single sessions include notes only.</p>
<div class="grid">${Object.entries(PLANS).map(([n, rate]) => `<form method="post" action="/portal/athletes/${a.id}/plan" class="card" style="margin:0"><input type="hidden" name="plan" value="${n}"><h3>${n / 4}x week</h3><p class="stat">$${n * rate}</p><p class="muted">${n} sessions / month · $${rate} per session</p><button class="btn" style="width:100%">Choose plan</button></form>`).join('')}
<form method="post" action="/portal/athletes/${a.id}/single" class="card" style="margin:0"><h3>Single session</h3><p class="stat">$${SINGLE_PRICE}</p><p class="muted">Pay as you go. Notes included, no training plan.</p><button class="btn ghost" style="width:100%">Buy one session</button></form></div>
<p class="muted" style="font-size:14px">Joining mid-month? You pay only the sessions left.</p>`;
  }
  planHtml += onlineOptions(a) + await parentCashBox(db, a);
  const payGo = !member && !a.online ? `<div class="card" style="border-left:4px solid #60C9E7"><h2 style="margin-top:0">Pay as you go</h2>
<p>${esc(first)} pays per session and gets coach notes.</p>
<p><b>Pay-as-you-go athletes don't get an individual training plan.</b> A training plan needs a set weekly schedule, so it comes with a membership.</p>
<p class="muted" style="margin-bottom:0">Members get a swing blueprint, monthly plan, videos, a weekly spot and a lower price.</p></div>` : '';
  const planTab = `<div class="card"><h2>${member ? 'Pay' : a.online ? 'Train in person' : 'Choose a plan'}</h2>${planHtml}</div>${addonStatus(a)}${payGo}`;

  const rs = await rescheduleTab(db, a);
  // 5 tabs. Old tab links (#data, #notes, #videos, #reschedule) still land in the right place (see UI_JS).
  const sec = (id, html) => (html ? `<div id="sec-${id}">${html}</div>` : '');
  const resched = !onlineOnly && rs.waiting > 0 ? sec('reschedule', rs.html) : '';
  const homeHtml = resched + (home.trim() || (resched ? '' : '<div class="card"><p class="muted" style="margin:0">Nothing here yet.</p></div>'));
  const progressHtml = shareTop + (await progressTab(db, a, { report, perf })) + sec('report', PM.see_report ? reportTab : '') + sec('compare', await parentCompare(db, a)) + sec('data', PM.see_tests ? dataTab : '');
  const workout = member && !a.online && PM.see_routine ? await parentWorkout(db, a) : '';
  const trainingHtml = [sec('workout', workout), sec('notes', PM.see_notes ? notesTab : ''), sec('videos', videosTab), sec('training', training)].join('');
  return UI_CSS + `<style>.ph-head h1{margin:0;font:700 26px/1.1 Oswald,sans-serif;text-transform:uppercase}.ph-head{display:flex;align-items:center;gap:14px;margin:0 0 14px}.ph-sub{font-size:14px;color:#a8b6bd;margin-top:3px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}</style>` + hero + tabsShell(`a${a.id}`, [
    { id: 'home', label: 'Home', html: homeHtml, dot: rs.waiting > 0 && !onlineOnly },
    ...(onlineOnly ? [] : [{ id: 'book', label: 'Book', href: `/portal/schedule?a=${a.id}` }]),
    { id: 'train', label: a.online ? 'Online' : 'Plan', html: trainingHtml },
    { id: 'pay', label: member ? 'Pay' : 'Plans', html: planTab, dot: planFirst },
    { id: 'progress', label: 'Progress', html: progressHtml },
  ], planFirst ? 'pay' : 'home', planFirst, true) + UI_JS;
}

const CONFIRM_HOURS = 72; // the Confirm button shows 3 days before the session
async function upcomingCard(db, user, limit = 50, button = true) {
  const rows = await all(db, "SELECT b.*, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE a.parent_id = ? AND b.status = 'booked' AND b.date >= ? ORDER BY b.date, b.hour LIMIT ?", user.id, nowLocal().date, limit);
  const list = rows.filter((b) => hoursUntil(b.date, b.hour) > -1);
  const items = list.map((b) => {
    const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
    return `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><div><b>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</b><div class="muted" style="font-size:14px">${esc(b.name)}${b.home ? ' · <span style="color:#60C9E7">Home spot</span>' : ''}</div></div>
<span>${b.confirmed_at ? '<span class="pill active" style="margin-right:6px">Confirmed ✓</span>' : hoursUntil(b.date, b.hour) <= CONFIRM_HOURS ? `<form class="inline" method="post" action="/portal/bookings/${b.id}/confirm" style="margin-right:6px"><button class="btn small">Confirm</button></form>` : ''}<a class="btn small ghost" href="/portal/bookings/${b.id}">Change</a></span></div>`;
  }).join('');
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Upcoming sessions</h2>${button ? '<a class="btn small" href="/portal/schedule">Book</a>' : ''}</div>
${items || '<p class="muted" style="margin:12px 0 0">No sessions booked yet.</p>'}</div>`;
}

async function schedulePage(db, user, athleteId, w, flash, error) {
  const lastDay = addDays(nowLocal().date, BOOK_DAYS_AHEAD);
  const weeks = [];
  for (let m = mondayOf(nowLocal().date); m <= lastDay; m = addDays(m, 7)) if ([...Array(7)].some((_, i) => { const d = addDays(m, i); return d >= nowLocal().date && d <= lastDay && hoursFor(d).length; })) weeks.push(m);
  w = Math.max(0, Math.min(weeks.length - 1, w || 0));
  const athletes = await all(db, 'SELECT * FROM athletes WHERE parent_id = ? ORDER BY id', user.id);
  if (!athletes.length) return redirect('/portal/athletes/new');
  for (const x of athletes) await bookHomeSpots(db, x);
  const bals = {};
  for (const x of athletes) bals[x.id] = await sessionBalance(db, x);
  const a = athletes.find((x) => x.id === athleteId) || athletes.find((x) => bals[x.id].total) || athletes[0];
  const bal = bals[a.id];
  const today = nowLocal().date;
  const start = weeks[w];
  const days = [...Array(7)].map((_, i) => addDays(start, i)).filter((d) => d >= today && d <= lastDay);
  const end = days[days.length - 1] || start;
  const counts = await slotCounts(db, start, end);
  const closed = await closedSet(db, start, end);
  const mineRows = await all(db, "SELECT b.date, b.hour, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE a.parent_id = ? AND b.status = 'booked' AND b.date BETWEEN ? AND ?", user.id, start, end);
  const mine = {};
  for (const r of mineRows) (mine[`${r.date}|${r.hour}`] ||= []).push(r.name.split(' ')[0]);
  const waiting = new Set((await all(db, 'SELECT date, hour FROM waitlist WHERE athlete_id = ? AND date BETWEEN ? AND ?', a.id, start, end)).map((r) => `${r.date}|${r.hour}`));
  const thisAthlete = new Set((await all(db, "SELECT date, hour FROM bookings WHERE athlete_id = ? AND status = 'booked' AND date BETWEEN ? AND ?", a.id, start, end)).map((b) => `${b.date}|${b.hour}`));

  const dayHtml = days.map((d) => {
    const hrs = hoursFor(d).filter((h) => hoursUntil(d, h) > 0);
    if (!hrs.length) return '';
    const slots = hrs.map((h) => {
      const key = `${d}|${h}`, left = CAPACITY - (counts[key] || 0);
      let cls = '', label = `${left} spot${left === 1 ? '' : 's'} left`, disabled = false;
      if (thisAthlete.has(key)) { cls = 'mine'; label = 'Booked ✓'; disabled = true; }
      else if (isClosed(closed, d, h)) { cls = 'closed'; label = 'Closed'; disabled = true; }
      else if (left <= 0) {
        const on = waiting.has(key);
        return `<form method="post" action="/portal/athletes/${a.id}/${on ? 'waitlist-leave' : 'waitlist'}"><input type="hidden" name="date" value="${d}"><input type="hidden" name="hour" value="${h}"><input type="hidden" name="w" value="${w}"><button class="slot full wl"><b>${formatHour(h)}</b><span>${on ? 'On waitlist ✓ · tap to leave' : 'Full · Join waitlist'}</span></button></form>`;
      }
      else if (!bal.total) { cls = 'view'; disabled = true; }
      if (mine[key] && !thisAthlete.has(key)) label += ` · ${esc(mine[key].join(', '))}`;
      const uses = bal.makeupLeft > 0 && d <= bal.makeupBy ? `Reschedules 1 of ${bal.makeupLeft} cancelled session${bal.makeupLeft === 1 ? '' : 's'} (book by ${formatDate(bal.makeupBy, { month: 'short', day: 'numeric' })}).` : bal.planLeft > 0 && periodOf(d) === currentPeriod() ? `Uses 1 of ${bal.planLeft} plan session${bal.planLeft === 1 ? '' : 's'} left this month.` : `Uses 1 of ${bal.singleLeft} session${bal.singleLeft === 1 ? '' : 's'} you've paid for.`;
      return `<form method="post" action="/portal/athletes/${a.id}/book" data-book data-name="${esc(a.name)}" data-when="${esc(formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' }) + ' · ' + formatHour(h))}" data-uses="${esc(uses)}"><input type="hidden" name="date" value="${d}"><input type="hidden" name="hour" value="${h}"><input type="hidden" name="w" value="${w}"><button class="slot ${cls}" ${disabled ? 'disabled' : ''}><b>${formatHour(h)}</b><small>${label}</small></button></form>`;
    }).join('');
    return `<div class="card"><h3>${formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' })}</h3><div class="slots">${slots}</div></div>`;
  }).join('');

  const picker = athletes.length > 1 ? `<div class="row" style="margin-bottom:12px">${athletes.map((x) => `<a class="btn small ${x.id === a.id ? '' : 'ghost'}" href="?a=${x.id}&w=${w}">${esc(x.name.split(' ')[0])}</a>`).join('')}</div>` : '';
  const info = bal.total
    ? `<p class="muted">Booking for <b style="color:#fff">${esc(a.name)}</b> · <b style="color:#fff">${bal.total}</b> session${bal.total === 1 ? '' : 's'} to book. Tap an open time.</p>`
    : bal.isMember ? `<div class="alert">All of ${esc(a.name.split(' ')[0])}'s sessions this month are booked. Need one more? <a href="/portal/athletes/${a.id}">Add an extra session</a>.</div>`
    : `<div class="alert">${esc(a.name)} has no sessions to book right now. <a href="/portal/athletes/${a.id}">Choose a plan or a single session</a> to book a time.</div>`;

  return page({ title: 'Schedule', user, tabs: TABS, active: '/portal/schedule', flash, error, body: `${athleteId ? UI_CSS + bottomNav(athleteId, 'book') : ''}
<h1>Schedule</h1>
${await upcomingCard(db, user, 50, false)}
<h2 style="margin-top:28px">Open times</h2>
${picker}${await homeSpotCard(db, a)}${info}
<p class="muted" style="font-size:14px">${hoursSummary()} · Change or cancel ${CANCEL_HOURS}+ hours before.</p>
<div class="row" style="margin-bottom:16px">${weeks.map((m, i) => `<a class="btn small ${i === w ? '' : 'ghost'}" href="?a=${a.id}&w=${i}">${m === mondayOf(nowLocal().date) ? 'This week' : m === addDays(mondayOf(nowLocal().date), 7) ? 'Next week' : 'Week of ' + formatDate(m, { month: 'short', day: 'numeric' })}</a>`).join('')}</div>
${dayHtml || '<p class="muted">No open days this week.</p>'}${CONFIRM_SHEET}` });
}

// ---------- Actions

async function bookSlot(db, a, f) {
  const date = String(f.get('date') || ''), hour = parseInt(f.get('hour'), 10);
  const back = `/portal/schedule?a=${a.id}&w=${Math.max(0, Math.min(4, +(f.get('w') || 0)))}`;
  const fail = (m) => redirect(`${back}&err=` + encodeURIComponent(m));
  if (!perms(a).book_online) return fail('Online booking is off for this athlete. Text us at (786) 580-8385 to book.');
  const today = nowLocal().date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !hoursFor(date).includes(hour)) return fail('That time is not available.');
  if (date > addDays(today, BOOK_DAYS_AHEAD) || hoursUntil(date, hour) <= 0) return fail('That time is not available.');
  const closed = await closedSet(db, date, date);
  if (isClosed(closed, date, hour)) return fail('We are closed at that time.');
  if (await one(db, "SELECT id FROM bookings WHERE athlete_id = ? AND date = ? AND hour = ? AND status = 'booked'", a.id, date, hour)) return fail('Already booked for that time.');
  const bal = await sessionBalance(db, a);
  if (!bal.total) return fail('No sessions left to book.');
  // Plan sessions count only inside the month they belong to
  // Use a session waiting to be rescheduled first (it expires), then this month's plan, then paid singles
  const source = bal.makeupLeft > 0 && date <= bal.makeupBy ? 'makeup' : bal.planLeft > 0 && periodOf(date) === currentPeriod() ? 'plan' : bal.singleLeft > 0 ? 'single' : null;
  if (!source) return fail(bal.makeupLeft > 0 ? `Reschedule by ${formatDate(bal.makeupBy, { month: 'short', day: 'numeric' })}. Choose an earlier date.` : 'Your plan sessions are for this month. Choose a date this month.');
  const counts = await slotCounts(db, date, date);
  if ((counts[`${date}|${hour}`] || 0) >= CAPACITY) return fail('Sorry, that hour just filled up.');
  await run(db, 'INSERT INTO bookings (athlete_id, date, hour, source, period, makeup_of) VALUES (?, ?, ?, ?, ?, ?)', a.id, date, hour, source, periodOf(date), source === 'makeup' ? bal.makeupOf : null);
  // Re-check capacity in case two people booked at once
  const after = await slotCounts(db, date, date);
  if ((after[`${date}|${hour}`] || 0) > CAPACITY) {
    await run(db, "DELETE FROM bookings WHERE id = (SELECT MAX(id) FROM bookings WHERE athlete_id = ? AND date = ? AND hour = ?)", a.id, date, hour);
    return fail('Sorry, that hour just filled up.');
  }
  if (source === 'single') await run(db, 'UPDATE athletes SET single_credits = single_credits - 1 WHERE id = ?', a.id);
  const made = await one(db, "SELECT MAX(id) AS id FROM bookings WHERE athlete_id = ? AND date = ? AND hour = ? AND status = 'booked'", a.id, date, hour);
  await bookedAlert(db, a, date, hour);
  return redirect(`/portal/booked/${made.id}`);
}

export async function cancelBooking(db, b, back, byCoach = false) {
  const late = !byCoach && hoursUntil(b.date, b.hour) < CANCEL_HOURS;
  await run(db, "UPDATE bookings SET status = ?, cancelled_at = datetime('now') WHERE id = ?", late ? 'late_cancel' : 'cancelled', b.id);
  if (!late && b.source === 'single') await run(db, 'UPDATE athletes SET single_credits = single_credits + 1 WHERE id = ?', b.athlete_id);
  if (!late) await slotOpened(db, b.date, b.hour);
  if (!byCoach) { const ath = await one(db, 'SELECT name FROM athletes WHERE id = ?', b.athlete_id); await cancelAlert(db, ath ? ath.name : 'Athlete', b.date, b.hour, late); }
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
    success_url: `${origin}/portal/athletes/${a.id}?msg=` + encodeURIComponent('Payment received. Your plan is active.'),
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
  if (a.status !== 'Active Member' || a.cancel_at) throw new Error('No active plan to cancel.');
  const endDate = monthEnd(currentPeriod());
  if (a.stripe_subscription_id) await stripe(env, 'POST', `subscriptions/${a.stripe_subscription_id}`, { cancel_at: nextFirstUnix(new Date(), 1), proration_behavior: 'none' });
  const ends = formatDate(endDate, { month: 'long', day: 'numeric', year: 'numeric' });
  await run(env.DB, 'UPDATE athletes SET cancel_at = ?, next_plan = NULL WHERE id = ?', ends, a.id);
  emailOwner(`Plan cancelled: ${a.name}`, 'Membership cancelled', [['Plan', a.plan ? `${a.plan}-session membership` : ''], ['Ends', ends], ...(await who(env.DB, a.id))], `/coach/athletes/${a.id}`, 'Open athlete');
  return redirect(`/portal/athletes/${a.id}?msg=` + encodeURIComponent(`Your plan is cancelled. You keep your sessions until ${ends} and nothing is charged after that.`) + '#pay');
}

// Plan change: starts next month. JC applies it when the next month is paid (cash) or in Stripe (card).
async function changePlan(env, a, f) {
  const n = Number(f.get('plan'));
  if (a.status !== 'Active Member' || !PLANS[n]) throw new Error('Pick a plan.');
  await run(env.DB, 'UPDATE athletes SET next_plan = ? WHERE id = ?', n === a.plan ? null : n, a.id);
  if (n !== a.plan) emailOwner(`Plan change: ${a.name}`, 'Plan change for next month', [['Now', `${a.plan} sessions a month`], ['From next month', `${n} sessions a month · $${n * PLANS[n]}`], ['Pays by', a.stripe_subscription_id ? 'Card (change it in Stripe)' : 'Cash or Zelle'], ...(await who(env.DB, a.id))], `/coach/athletes/${a.id}`, 'Open athlete');
  return redirect(`/portal/athletes/${a.id}?msg=` + encodeURIComponent(n === a.plan ? `You stay on ${n} sessions a month.` : `Done. From next month your plan is ${n} sessions a month ($${n * PLANS[n]}).`) + '#pay');
}

// First-month sessions are prorated for the days left in the month
export function proratedSessions(plan) {
  const n = nowLocal();
  const dim = daysInMonth(n.year, n.month);
  const left = dim - n.day + 1;
  return Math.max(1, Math.round((plan * left) / dim));
}
