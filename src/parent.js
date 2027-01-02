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
import { classifyNew, freeEligible, freeBooking, freeBlock, bookFree, planCards } from './freefirst.js';
import { alertsBody, alertRoute, unreadCount, alertParentOf, coachChangeToday, bookedNotice } from './alerts.js';
import { parentBlueprint, AREAS, AREA_GROUPS, GRADE, METRICS, gradeGroups, gradeCompact, evalHtml, hasEval, attendance, attendanceHtml, REPORT_CSS } from './coaching.js';
import { bookedAlert, cancelAlert, bookingForParent, confirmationBody, bookingIcs, CONFIRM_SHEET } from './notify.js';
import { UI_CSS, UI_JS, shareBtn, ring, bigNumber, monthBars, spark, track, trendChart, videoTiles, tabsShell, bottomNav } from './parentui.js';
import { PERF_START, hasReport, hasPerf, reportUpsell, perfUpsell, addonStatus, addonAction, checkoutParams } from './addons.js';
import { logsSection } from './online.js';
import { groupFor, rate } from './benchmarks.js';
import { emailOwner, who, kindLabel } from './mail.js';
import { parentWorkout, saveDrillCheck, sessionRoutine } from './routines.js';
import { parentCompare, parentCompareFull } from './ranking.js';
import { forgotPage, forgotSubmit, resetPage, resetSubmit, matchScript } from './resets.js';
import { weekCard as weeklyConfirmCard, WEEK_CSS, confirmWeek, maybeCloseWeek } from './weekly.js';
import { perms } from './permissions.js';
import { weeklySpotCard, BK_CSS, MOVE_CUTOFF_HOURS, homeSpotCard, spotPage, saveSpots, bookHomeSpots, dropHomeSpots, manageBookingBody, moveBooking, cancelWithReason, rescheduleTab, joinWaitlist, leaveWaitlist, openedForParent, slotOpened, spotsOf, spotsText, prevPeriod, nextPeriod } from './spots.js';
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
      heard: HEARD.includes(String(f.get('heard'))) ? String(f.get('heard')) : null, agreed: f.get('agree') === 'yes', ath: readAthlete(f), first: f.get('first') === 'yes' ? 'yes' : f.get('first') === 'no' ? 'no' : '' };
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
    if (!data.first && !coachSignup && !f.get('coach_form')) return signupPage('Please tell us if your athlete has trained at JC Hitting Performance before.', data);
    if (await one(db, 'SELECT id FROM users WHERE email = ?', data.email)) return signupPage('There is already an account with that email. Log in instead.', data);
    const coachEmails = String(env.COACH_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    const id = await createUser(db, data, coachEmails);
    await run(db, "UPDATE users SET heard_from = ?, agreed_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?", data.heard, data.agreed ? 1 : 0, id);
    if (data.athlete) { await insertAthlete(db, id, data.ath); const na = await one(db, 'SELECT MAX(id) AS id FROM athletes WHERE parent_id = ?', id); if (na && na.id) await classifyNew(db, na.id, data.first === 'yes', data.phone); }
    await noteSignup(db, request);
    if (!coachEmails.includes(data.email)) { const nid = data.athlete ? (await one(db, 'SELECT MAX(id) AS id FROM athletes WHERE parent_id = ?', id)).id : null; emailOwner(`New account: ${data.name}${data.athlete ? ' · ' + data.athlete : ''}`, 'New parent account', [['Parent', data.name], ['Email', data.email], ['Phone', data.phone], ['Athlete', data.athlete], ['Level', data.ath?.level], ['Age', data.ath?.age], ['Heard about us', data.heard]], nid ? `/coach/athletes/${nid}` : '/coach/athletes', 'Open athlete'); }
    return redirect(coachEmails.includes(data.email) ? '/coach' : '/portal?msg=' + encodeURIComponent(data.first === 'yes' ? `Welcome! ${data.athlete} is signed up.` : `Welcome back! ${data.athlete} is signed up. Pick a plan to get started.`) + '#sessions', await startSession(db, id));
  }
  if (path === '/portal/forgot') return method === 'POST' ? forgotSubmit(db, env, page, await request.formData()) : forgotPage(page);
  if (path === '/portal/reset') return method === 'POST' ? resetSubmit(db, page, await request.formData()) : resetPage(db, page, q.get('t'));
  if (path === '/portal/signup') return q.get('coach') ? coachSignupPage() : signupPage();
  if (path === '/portal/logout' && method === 'POST') return redirect('/portal', await endSession(db, request));
  if (path === '/portal/coach') return user?.is_coach ? redirect('/coach') : loginPage(null, msg, true);
  if (!user) return loginPage(null, msg);

  // ---- Logged in
  if (path.startsWith('/portal/alerts/')) { const r = await alertRoute(db, user, path, method, '/portal/alerts'); if (r) return r; }
  user.bell = { n: await unreadCount(db, user), href: '/portal/alerts' };
  if (path === '/portal/alerts') return page({ title: 'Alerts', user, tabs: TABS, active: '/portal/alerts', body: await alertsBody(db, user) });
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

  let m = path.match(/^\/portal\/athletes\/(\d+)(?:\/(book|plan|extra|confirm-week|free|single|cancel-plan|change-plan|drill|online-blueprint|online-pro|online-track|online-cancel|video|message|log|cash|addon-report|addon-perf|addon-report-cancel|spot|waitlist|waitlist-leave))?$/);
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
      if (action === 'cash') return await parentCashRequest(db, athlete, await request.formData());
      if (action.startsWith('addon-')) return await addonAction(env, url, user, athlete, action, (kind) => addonCheckout(env, url, user, athlete, kind));
      if (/^(online-|video$|message$|log$)/.test(action)) return await parentOnlineAction(env, url, user, athlete, action, await request.formData());
      if (action === 'plan') return await startPlanCheckout(env, url, user, athlete, +(await request.formData()).get('plan'));
      if (action === 'extra') { if (!perms(athlete).extra) throw new Error('Extra sessions are off for this athlete. Text us to add one.'); return await startOneTimeCheckout(env, url, user, athlete, 'extra'); }
      if (action === 'single') return await startOneTimeCheckout(env, url, user, athlete, 'single');
      if ((action === 'cancel-plan' || action === 'change-plan') && !perms(athlete).change_plan) throw new Error('Text us to change or cancel the plan.');
      if (action === 'cancel-plan') return await cancelPlan(env, athlete);
      if (action === 'change-plan') return await changePlan(env, athlete, await request.formData());
      if (action === 'drill') return await saveDrillCheck(env.DB, athlete, await request.formData());
      if (action === 'confirm-week') return await confirmWeek(db, athlete, await request.formData());
      if (action === 'free') { try { const m2 = await bookFree(db, athlete, await request.formData()); return redirect(`/portal?a=${athlete.id}&msg=` + encodeURIComponent(m2) + '#sessions'); } catch (e) { return redirect(`/portal?a=${athlete.id}&err=` + encodeURIComponent(e.message) + '#sessions'); } }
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
    if (!m[2]) return page({ title: 'Change session', user, tabs: TABS, active: '/portal/schedule', flash: msg, error: err, body: (await manageBookingBody(db, b, b, { cancel: q.get('cancel') === '1' })) + CONFIRM_SHEET });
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
      return redirect(`/portal?a=${b.athlete_id}&msg=` + encodeURIComponent(`Cancelled. Rebook it by ${formatDate(monthEnd(b.period), { month: 'short', day: 'numeric' })}, or it's lost.`) + '#reschedule');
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
${coach ? '' : '<div style="text-align:right;margin-top:8px"><a href="/portal/forgot" style="font-size:14px;font-weight:600">Forgot password?</a></div>'}
<div style="margin-top:18px"><button class="btn" style="width:100%">Log in</button></div></form>
${coach
    ? `<p class="muted">Forgot your password? Ask JC to reset it.</p>
<p style="margin-top:28px"><a class="btn ghost" style="width:100%;text-align:center;box-sizing:border-box" href="/portal">Parent login</a></p></div>`
    : `<p class="muted">New here? <a href="/portal/signup">Create an account</a></p>
<p style="margin-top:28px"><a class="btn ghost" style="width:100%;text-align:center;box-sizing:border-box" href="/portal/coach">Coaches</a></p></div>`}` });
}

function signupPage(error, d = {}) {
  return page({ title: 'Create account', error, body: `
<div style="max-width:520px;margin:0 auto">
<h1>Sign up your athlete</h1><p class="muted">Takes about a minute. You can add more athletes later.</p>
<form class="card" id="su" method="post" action="/portal/signup" style="position:relative">${trapFields()}
<h3>Athlete</h3>
${athleteFields(d.ath || {})}
<h3 style="margin-top:28px">Parent or guardian</h3>
<label for="name">Parent's full name</label><input id="name" name="name" autocomplete="name" value="${esc(d.name)}" required>
<label for="phone">Phone</label><input id="phone" name="phone" type="tel" autocomplete="tel" value="${esc(d.phone)}" required>
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" value="${esc(d.email)}" required>
<label for="password">Create a password (at least 8 characters)</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
<label for="password2">Re-enter password</label><input id="password2" name="password2" type="password" autocomplete="new-password" minlength="8" required><span class="pwh" id="su-h"></span>
<fieldset style="border:0;padding:0;margin:20px 0 0"><legend style="font-weight:700;font-size:17px;margin-bottom:10px">Has your athlete trained at JC Hitting Performance before?</legend>
<label class="ffc"><input type="radio" name="first" value="no" ${d.first === 'no' ? 'checked' : ''} required><span>Yes, current or past client</span></label>
<label class="ffc"><input type="radio" name="first" value="yes" ${d.first === 'yes' ? 'checked' : ''} required><span>No, this is our first time</span></label></fieldset>
<style>.ffc{display:flex;align-items:center;gap:12px;border:1px solid #2a3a44;border-radius:12px;padding:16px;margin:0 0 10px;font-weight:700;font-size:16px;cursor:pointer}.ffc input{width:22px;height:22px;margin:0;accent-color:#60C9E7;flex-shrink:0}.ffc:has(input:checked){border:2px solid #60C9E7}</style>
<label for="heard">How did you hear about us?</label><select id="heard" name="heard"><option value="">Choose one</option>${HEARD.map((h) => `<option ${d.heard === h ? 'selected' : ''}>${h}</option>`).join('')}</select>
<label style="display:flex;gap:10px;align-items:flex-start;font-weight:500;margin-top:20px"><input type="checkbox" name="agree" value="yes" required style="width:22px;height:22px;flex-shrink:0;margin-top:2px"><span>I am the parent or legal guardian, and I have read and agree to the <a href="/policies" target="_blank" rel="noopener">membership policies and waiver</a>.</span></label>
<div style="margin-top:20px"><button class="btn" style="width:100%">Create account</button></div></form>
<p class="muted">Already have an account? <a href="/portal">Log in</a></p></div><style>.pwh{display:block;font-size:12px;margin-top:6px;color:#a8b6bd}.pwh.ok{color:#4cd28a}.pwh.bad{color:#ff7a7a}input.ok{border-color:#4cd28a!important}input.bad{border-color:#ff7a7a!important}</style>${matchScript('su')}` });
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
<label for="password2">Re-enter password</label><input id="password2" name="password2" type="password" autocomplete="new-password" minlength="8" required><span class="pwh" id="su-h"></span>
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
  await maybeCloseWeek(db);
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
${b.home ? '<span class="pill active" style="margin-left:6px">Home</span>' : ''}<span>${'<span class="pill active" style="margin-right:6px">Booked ✓</span>'}<a class="btn small ghost" href="/portal/bookings/${b.id}">Change</a></span></div>`;
  }).join('') + `<p class="muted" style="font-size:13px;margin:10px 0 0">Change or cancel ${CANCEL_HOURS}+ hours ahead. Later: move once, same day.</p>` : '<p class="muted" style="margin:0">No sessions booked.</p>';
  const goalsDone = goals.filter((g) => g.done).length;
  const spots = onlineOnly ? [] : await spotsOf(db, a.id);
  const nx = upcoming[0];
  const lbl = (t) => `<div class="hl">${t}</div>`;
  const nxToday = nx && nx.date === today;
  const nextCard = onlineOnly ? '' : `<div class="card hc"><div style="display:flex;justify-content:space-between;align-items:center">${lbl(nxToday ? 'Today' : 'Next session')}${nx ? '<span style="font-size:12px;font-weight:700;color:#000;background:#4cd28a;border-radius:8px;padding:3px 8px">BOOKED ✓</span>' : ''}</div>${nx ? `<div class="hbig">${nxToday ? formatHour(nx.hour) : `${formatDate(nx.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(nx.hour)}`}</div>
<div style="font-size:14px;color:#dfe8eb">You're booked. No need to confirm. Be here 5 minutes early.</div>
<div class="h2b"><a class="hbtn" href="/portal/bookings/${nx.id}">Change</a></div>` : `<p class="muted" style="margin:4px 0 0">No session booked yet.</p>`}</div>
<a class="hbook" href="/portal/schedule?a=${a.id}">${bal.total ? 'Book a session' : 'See schedule'}</a>`;
  const allowedN = member ? Math.max(allowed, 1) : Math.max(doneMonth + upcoming.length, 1);
  const bookedMonth = upcoming.filter((b) => b.period === period).length;
  const attRow = await one(db, "SELECT SUM(status = 'attended') AS a, SUM(status IN ('attended','no_show','late_cancel')) AS t FROM bookings WHERE athlete_id = ? AND date >= ?", a.id, addDays(today, -90));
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
    // Prepaid: no balances or amounts owed. Families see the plan, what it costs, when it renews.
    const cashMember = !a.stripe_subscription_id;
    const per = currentPeriod(), nextP = nextPeriod(per);
    const paid = a.period === per, grace = bal.grace;
    const price = a.plan && a.plan_rate ? a.plan * a.plan_rate : 0;
    const nextPrice = a.next_plan && PLANS[a.next_plan] ? a.next_plan * PLANS[a.next_plan] : price;
    const hist = await all(db, "SELECT amount, method, kind, created_at FROM payments WHERE athlete_id = ? ORDER BY created_at DESC LIMIT 12", a.id);
    const ends = a.cancel_at;
    const mon = (p) => formatDate(p + '-01', { month: 'long' });
    const d1 = formatDate(nextP + '-01', { month: 'short', day: 'numeric' }), d5 = formatDate(nextP + '-05', { month: 'short', day: 'numeric' });
    const chip = ends ? `<span class="hchip">Ends ${esc(ends)}</span>` : paid ? '<span class="hchip ok">Active ✓</span>' : grace ? '<span class="hchip warn">Renew by the 5th</span>' : '<span class="hchip bad">Paused</span>';
    const state = paid ? `${mon(per)} is covered ✓` : grace ? `Renew ${mon(per)} by ${formatDate(per + '-05', { month: 'short', day: 'numeric' })}` : `Booking is paused until ${mon(per)} is renewed`;
    const renew = ends ? `Ends ${esc(ends)}. Nothing renews after it.`
      : cashMember ? `<b>Renews ${d1} · $${nextPrice}</b>, with cash or Zelle between ${d1} and ${d5}.`
        : `<b>Renews ${d1} · $${nextPrice}</b>, automatic with your card.`;
    const small = ends ? '' : cashMember ? `Pay by ${d5} to keep your spot. Change or cancel before ${d1}.` : `Cash or Zelle? Renew between ${d1} and ${d5} to keep your spot. Change or cancel before ${d1}.`;
    const choices = Object.entries(PLANS).map(([k, rate]) => `<button class="btn ${+k === (a.next_plan || a.plan) ? '' : 'ghost'}" style="width:100%;margin:0" name="plan" value="${k}"${+k === (a.next_plan || a.plan) ? ' aria-pressed="true"' : ''}>${k} sessions · $${k * rate} a month${+k === a.plan ? ' · now' : ''}</button>`).join('');
    const change = ends || !PM.change_plan ? '' : `<div id="mp-change" hidden style="border-top:1px solid #22313a;padding-top:10px">
<form method="post" action="/portal/athletes/${a.id}/change-plan" style="margin:0"><p class="pm">Pick a plan. The change starts on ${formatDate(nextP + '-01', { month: 'long', day: 'numeric' })}.</p><div style="display:grid;gap:8px">${choices}</div></form>
<form method="post" action="/portal/athletes/${a.id}/cancel-plan" style="margin:14px 0 0" onsubmit="return confirm('Cancel the monthly plan? You keep this month and nothing renews after it.')"><p class="pm">Cancel any time before the 1st. You keep this month's sessions and nothing renews after it.</p><button class="btn danger" style="width:100%;margin:0">Cancel my plan</button></form></div>`;
    const open = `onclick="var x=document.getElementById('mp-change');if(x){x.hidden=false;x.scrollIntoView({behavior:'smooth',block:'nearest'})}"`;
    const methodL = (m) => ({ cash: 'cash', zelle: 'Zelle', card: 'card', other: 'other' }[m] || m || '');
    const hrow = (h, i) => `<div class="hrow mp-h"${i > 1 ? ' hidden' : ''}><span>${h.kind === 'plan' ? mon(h.created_at.slice(0, 7)) : esc(kindLabel(h.kind))}${h.method ? ` · ${esc(methodL(h.method))}` : ''} · $${(h.amount / 100).toFixed(2).replace(/\.00$/, '')}<br><small class="muted">${formatDate(h.created_at.slice(0, 10), { month: 'short', day: 'numeric' })}</small></span><b style="color:#4cd28a;font-weight:600">${h.kind === 'plan' ? 'Renewed ✓' : 'Paid ✓'}</b></div>`;
    planHtml = `<div class="card hc" id="membership">${lbl('My membership')}<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="hmid" style="font-size:20px">${a.plan ? `${a.plan} SESSIONS A MONTH` : 'MONTHLY MEMBERSHIP'}</span>${chip}</div>
<div style="font-size:14px;color:#dfe8eb">${price ? `$${price} a month · ` : ''}prepaid · ${state}</div>
${a.next_plan && a.next_plan !== a.plan && !ends ? `<div style="font-size:14px;color:#60C9E7">Changing to ${a.next_plan} a month from ${formatDate(nextP + '-01', { month: 'long', day: 'numeric' })}.</div>` : ''}
<div style="font-size:14px;color:#dfe8eb;border-top:1px solid #22313a;padding-top:8px">${renew}</div>${small ? `<div class="muted" style="font-size:13px">${small}</div>` : ''}
${change ? `<div class="h2b"><button type="button" class="hbtn" ${open}>See plans</button><button type="button" class="hbtn" ${open}>Change or cancel</button></div>${change}` : ''}</div>
${hist.length ? `<div class="card hc">${lbl('Renewals')}${hist.map(hrow).join('')}${hist.length > 2 ? `<button type="button" class="hlink" onclick="document.querySelectorAll('.mp-h').forEach(function(x){x.hidden=false});this.remove()">See all</button>` : ''}</div>` : ''}`;
  } else {
    planHtml = `<p class="muted">Monthly plans include a personal training plan. Single sessions include notes only.</p>
<div class="grid">${Object.entries(PLANS).map(([n, rate]) => `<form method="post" action="/portal/athletes/${a.id}/plan" class="card" style="margin:0"><input type="hidden" name="plan" value="${n}"><h3>${n / 4}x week</h3><p class="stat">$${n * rate}</p><p class="muted">${n} sessions / month · $${rate} per session</p><button class="btn" style="width:100%">Choose plan</button></form>`).join('')}
<form method="post" action="/portal/athletes/${a.id}/single" class="card" style="margin:0"><h3>Single session</h3><p class="stat">$${SINGLE_PRICE}</p><p class="muted">Pay as you go. Notes included, no training plan.</p><button class="btn ghost" style="width:100%">Buy one session</button></form></div>
<p class="muted" style="font-size:14px">Joining mid-month? You pay only the sessions left.</p>`;
  }
  const cashBox = await parentCashBox(db, a);
  planHtml += member ? `${onlineOptions(a)}${cashBox ? `<div class="card">${cashBox}</div>` : ''}` : onlineOptions(a) + cashBox;
  const payGo = !member && !a.online ? `<div class="card" style="border-left:4px solid #60C9E7"><h2 style="margin-top:0">Pay as you go</h2>
<p>${esc(first)} pays per session and gets coach notes.</p>
<p><b>Pay-as-you-go athletes don't get an individual training plan.</b> A training plan needs a set weekly schedule, so it comes with a membership.</p>
<p class="muted" style="margin-bottom:0">Members get a swing blueprint, monthly plan, videos, a weekly spot and a lower price.</p></div>` : '';
  // New families (Jan 2 2027): first time → free first session + Swing Assessment; returning → plan cards
  const payAttr = () => ''; // pay window (card/Zelle/cash in one place) comes with Stripe
  const freeOk = !member && !a.online && await freeEligible(db, a);
  const freeBk = !member && !a.online && !freeOk ? await freeBooking(db, a) : null;
  const newCards = !member && !a.online ? planCards(a, { welcome: !freeBk && a.first_time === 0 || a.free_status === 'blocked', recommended: a.rec_plan || 0, payAttr }) : '';
  const singleCard = !member && !a.online ? `<form method="post" action="/portal/athletes/${a.id}/single" class="card" style="margin:0 0 14px"${payAttr('single')}><h3 style="margin-top:0">Single session · $${SINGLE_PRICE}</h3><p class="muted">Pay as you go. Notes included, no training plan.</p><button class="btn ghost" style="width:100%">Buy one session</button></form>` : '';
  const planTab = member ? `${planHtml}${addonStatus(a)}` : freeOk ? '' : a.online ? `<div class="card"><h2>Train in person</h2>${planHtml}</div>${addonStatus(a)}${payGo}` : `${newCards}${singleCard}${onlineOptions(a)}${cashBox}${addonStatus(a)}${payGo}`;

  // ---------------- Two tabs (approved sketch, Jan 2027): Training and Sessions
  const rs = await rescheduleTab(db, a);
  if (member && rs.waiting > 0 && monthEnd(period) <= addDays(today, 7)) await alertParentOf(db, a.id, { kind: 'rebook', title: `Rebook ${rs.waiting} session${rs.waiting === 1 ? '' : 's'} before ${formatDate(monthEnd(period), { month: 'short', day: 'numeric' })}`, body: 'Cancelled with notice. Not used by the end of the month, they\'re lost.', label: 'Book', url: `/portal/schedule?a=${a.id}`, key: `rb-${period}-${a.id}` });
  const sec = (id, html) => (html ? `<div id="sec-${id}">${html}</div>` : '');
  // Detail sections open from a "›" link on a Training card and stay hidden until then
  const more = (id, html) => (html ? `<div id="sec-${id}" class="pmore" hidden><button type="button" class="hlink" data-back>‹ Back to Training</button>${html}</div>` : '');
  const mAbbr = (p) => formatDate(p + '-01', { month: 'short' });
  const monthEndTxt = formatDate(monthEnd(period), { month: 'short', day: 'numeric' });
  const nextMonthName = formatDate(nextPeriod(period) + '-01', { month: 'long' });

  // My plan (the month's routine)
  const mr = member && !a.online && PM.see_routine ? await sessionRoutine(db, a.id, today, null) : null;
  const wp = mr ? await one(db, "SELECT goal, cue FROM week_plans WHERE athlete_id = ? AND substr(week, 1, 7) = ? ORDER BY week DESC LIMIT 1", a.id, period) : null;
  const mrCue = (wp && wp.cue) || (mr && (mr.items.find((d) => d.cue) || {}).cue) || '';
  const myPlan = mr ? `<div class="card hc">${lbl(`My plan · ${formatDate(period + '-01', { month: 'long' })}`)}<div class="hmid">${esc(mr.name.toUpperCase())}</div>
<div style="font-size:14px;color:#dfe8eb;line-height:1.5">${(wp && wp.goal) || mr.fixes ? `<b>Goal:</b> ${esc((wp && wp.goal) || mr.fixes)}${mrCue ? '<br>' : ''}` : ''}${mrCue ? `<b>Key cue:</b> <span style="color:#60C9E7;font-weight:700">"${esc(mrCue.replace(/^"|"$/g, ''))}"</span>` : ''}</div></div>` : '';

  // My numbers vs last month
  const vsLast = (k) => {
    const l = lastWith(k); if (!l) return null;
    const prev = [...rap].reverse().find((r) => r[k] != null && r.date.slice(0, 7) < l.date.slice(0, 7));
    return { v: +l[k], d: prev ? +l[k] - +prev[k] : null };
  };
  const seeNums = perf && PM.see_tests;
  const ntile = (label, key, unitTxt, dec) => {
    const x = seeNums ? vsLast(key) : null;
    const d = x && x.d != null && Math.abs(x.d) > 1e-9 ? `<small class="${x.d < 0 ? 'dn' : ''}">${x.d < 0 ? '▼' : '▲'} ${x.d > 0 ? '+' : '−'}${Math.abs(x.d).toFixed(dec)}</small>` : '';
    return `<div class="htile"><div class="l">${label}</div><div class="v">${x ? `${x.v.toFixed(dec)}${unitTxt}` : '—'}</div>${d}</div>`;
  };
  const cmp = member ? await parentCompareFull(db, a) : { html: '', line: '' };
  const attTile = `<div class="htile"><div class="l">Attendance</div><div class="v">${attRow && attRow.t ? `${Math.round(attRow.a / attRow.t * 100)}%` : '—'}</div>${attRow && attRow.t ? `<small>${attRow.a} of ${attRow.t}</small>` : ''}</div>`;
  const numbers = member ? `<div class="card hc">${lbl('My numbers · vs last month')}<div class="htiles">${ntile('Exit velo', 'exit_velo', ' mph', 1)}${ntile('Bat speed', 'bat_speed', ' mph', 1)}${ntile('Hard-hit', 'hard_hit', '%', 0)}${attTile}</div>
${cmp.line ? `<div class="muted" style="font-size:13px">${esc(cmp.line)}</div>` : ''}<button type="button" class="hlink" data-go="data">All my numbers ›</button></div>` : '';

  // Report card (latest month with grades)
  const lastG = [grades, ...pastGrades].filter(gradeRow);
  const rg = lastG[0], rgPrev = lastG[1];
  const grpAvg = (g, name) => { const v = AREAS.filter((x) => x[2] === name).map(([k]) => g[k]).filter(Boolean); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const gbar = (name) => { const v = grpAvg(rg, name); return v == null ? '' : `<div class="hgr"><span>${name}</span><div><i style="width:${(v / 5 * 100).toFixed(0)}%"></i></div><b>${v.toFixed(1)}</b></div>`; };
  const quote = rg && (rg.strengths || rg.comment || rg.next_focus);
  const reportCard = !member || !PM.see_report ? '' : report && rg ? `<div class="card hc">${lbl(`Report card · ${formatDate(rg.period + '-01', { month: 'long' })}`)}<div style="display:flex;align-items:baseline;gap:8px"><span class="hbig">${avg(rg).toFixed(1)}</span><span class="muted" style="font-size:14px">out of 5${rgPrev ? ` · ${avg(rg) >= avg(rgPrev) ? 'up' : 'down'} from ${avg(rgPrev).toFixed(1)}` : ''}</span></div>
${AREA_GROUPS.map(gbar).join('')}${quote ? `<div style="font-size:14px;color:#dfe8eb;line-height:1.5;border-top:1px solid #22313a;padding-top:8px"><i>"${esc(quote.slice(0, 200))}"</i> · ${esc(rg.coach || 'Coach')}</div>` : ''}<button type="button" class="hlink" data-go="report">Open full report · past reports ›</button></div>`
    : `<div class="card hc">${lbl('Report card')}<div class="muted" style="font-size:14px">${report ? `The ${formatDate(period + '-01', { month: 'long' })} report card shows here at the end of the month.` : 'Monthly grades on 12 areas of the swing, plus the coach\'s evaluation.'}</div><button type="button" class="hlink" data-go="report">${report ? 'Open report ›' : 'See the report card ›'}</button></div>`;

  // Coach notes (last two)
  const noteLine = (n) => `<div style="font-size:14px;color:#dfe8eb;line-height:1.5"><b>${formatDate(n.date, { month: 'short', day: 'numeric' })}${n.coach ? ` · Coach ${esc(n.coach)}` : ''}:</b> ${esc(n.worked_on || n.cues || '')}${n.homework ? ` Homework: ${esc(n.homework)}` : ''}</div>`;
  const coachNotes = PM.see_notes && notes.length ? `<div class="card hc hnotes">${lbl('Coach notes')}${notes.slice(0, 2).map(noteLine).join('')}<button type="button" class="hlink" data-go="notes">All notes ›</button></div>` : '';

  const workout = member && !a.online && PM.see_routine ? await parentWorkout(db, a) : '';
  const trainMain = a.online || !member
    ? [sec('workout', workout), sec('training', training), sec('notes', PM.see_notes ? notesTab : ''), sec('videos', videosTab), sec('report', PM.see_report ? shareTop + reportTab : ''), sec('data', (await progressTab(db, a, { report, perf })) + (PM.see_tests ? dataTab : ''))].join('')
    : myPlan + workout + numbers + reportCard + coachNotes
      + more('data', (await progressTab(db, a, { report, perf })) + (PM.see_tests ? dataTab : '') + (cmp.html ? `<div id="sec-compare">${cmp.html}</div>` : ''))
      + more('report', shareTop + reportTab) + more('notes', notesTab + videosTab)
      + (mr ? '' : sec('training', training));
  const trainingTab = hero + (trainMain.trim() || '<div class="card"><p class="muted" style="margin:0">Nothing here yet.</p></div>');

  // Sessions tab: one alert at a time, then next session, book, sessions, membership, renewals
  let alertBox = '';
  if (member && !a.cancel_at) {
    const per = currentPeriod(), paidNow = a.period === per;
    const daysToNext = Math.round((Date.parse(nextPeriod(per) + '-01T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 864e5);
    const al = (cls, t, x, btn = '') => `<div class="halert ${cls}"><b>${t}</b><span>${x}</span>${btn}</div>`;
    if (!paidNow && !bal.grace) alertBox = al('bad', `${formatDate(per + '-01', { month: 'long' })} isn't renewed yet`, 'Booking is paused until it\'s renewed.', `<button type="button" class="hbtn pri" data-go="membership">Renew</button>`);
    else if (!paidNow && bal.grace) alertBox = al('warn', `Renew by ${formatDate(per + '-05', { month: 'short', day: 'numeric' })} (cash or Zelle)`, `Bring cash or send Zelle by ${formatDate(per + '-05', { month: 'short', day: 'numeric' })} to keep your spot.`);
    else if (paidNow && nowLocal().day <= 3) alertBox = al('ok', `Plan renewed for ${formatDate(per + '-01', { month: 'long' })}`, `${formatDate(per + '-01', { month: 'long' })} is covered.`);
    else if (rs.waiting > 0) alertBox = al('warn', `You have ${rs.waiting} session${rs.waiting === 1 ? '' : 's'} to rebook before ${monthEndTxt}`, `${rs.waiting === 1 ? 'It was' : 'They were'} cancelled with notice. Not used by ${monthEndTxt}, ${rs.waiting === 1 ? "it's" : "they're"} lost.`, `<a class="hbtn pri" href="/portal/schedule?a=${a.id}">Book</a>`);
    else if (bal.planLeft > 0 && bal.planLeft <= 2) alertBox = al('warn', `${bal.planLeft} session${bal.planLeft === 1 ? '' : 's'} left this month`, `Book ${bal.planLeft === 1 ? 'it' : 'them'} before ${monthEndTxt}, or add an extra session.`);
    else if (allowed && bal.planLeft === 0 && doneMonth >= allowed) alertBox = al('warn', 'Last session of the month', `Session ${allowed} of ${allowed} is done. See you in ${nextMonthName}.`);
    else if (daysToNext <= 7) alertBox = al('info', `Your plan renews on ${formatDate(nextPeriod(per) + '-01', { month: 'short', day: 'numeric' })}`, a.stripe_subscription_id ? `Nothing to do if you pay by card. Want to change or cancel? Do it before ${formatDate(nextPeriod(per) + '-01', { month: 'short', day: 'numeric' })}.` : `Renew with cash or Zelle between the 1st and the 5th.`);
  }
  const pastMonth = member ? await all(db, "SELECT date, hour FROM bookings WHERE athlete_id = ? AND period = ? AND status = 'attended' ORDER BY date DESC, hour DESC LIMIT 3", a.id, period) : [];
  const monthUp = upcoming.filter((b) => b.period === period);
  const rowsS = [...monthUp.map((b) => `<div class="hrow"><span>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</span><span style="color:#4cd28a">Booked ✓</span></div>`),
    ...pastMonth.map((b) => `<div class="hrow muted"><span>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</span><span>Done ✓</span></div>`)].slice(0, 3);
  const sessions2 = onlineOnly ? '' : `<div class="card hc">${lbl(`Sessions · ${formatDate(period + '-01', { month: 'long' })}`)}${member ? `<div style="display:flex;align-items:baseline;gap:8px"><span class="hbig" style="color:#f2c14e">${bal.planLeft}</span><span style="font-size:15px;color:#dfe8eb">left · use them by ${monthEndTxt}</span></div>` : ''}
<div class="hbar"><i style="width:${Math.min(100, doneMonth / allowedN * 100)}%;background:#60C9E7"></i><i style="width:${Math.min(100, bookedMonth / allowedN * 100)}%;background:#2b6a7c"></i></div>
<div class="muted" style="font-size:14px">${doneMonth} done · ${bookedMonth} booked${member ? ` · ${bal.planLeft} to book` : ''}</div>
${rowsS.join('')}${member ? `<div class="hrow"><span>Home spot</span><span>${spots.length ? esc(spotsText(spots)) : '<span class="muted">Not picked</span>'} · <a href="/portal/athletes/${a.id}/spot">${spots.length ? 'Change' : 'Pick'}</a></span></div>` : ''}
${member && a.plan_rate && (a.period === period || bal.grace) && PM.extra ? `<form method="post" action="/portal/athletes/${a.id}/extra" style="margin:0"><button class="hlink">Add an extra session ›</button></form>` : ''}</div>`;
  const resched = !onlineOnly && rs.waiting > 0 ? sec('reschedule', rs.html) : '';
  const planFirstBox = freeOk ? await freeBlock(db, a) : '';
  const wkCard = await weeklyConfirmCard(db, a, bal);
  const emptyNew = !member && !nx && (freeOk || !(await one(db, "SELECT id FROM bookings WHERE athlete_id = ? AND status IN ('booked','attended','no_show','late_cancel') LIMIT 1", a.id)));
  const sessionsTab = emptyNew
    ? `${WEEK_CSS}<h1 class="ptitle">Sessions</h1>${alertBox}${planFirstBox}${planTab}`
    : `${WEEK_CSS}<h1 class="ptitle">Sessions</h1>${alertBox}${planFirstBox}${resched}${nextCard}${wkCard}${sessions2}${planTab}`;

  const SESS_CSS = `<style>.ptitle{margin:0 0 14px;font:700 26px/1.1 Oswald,sans-serif;text-transform:uppercase}
.halert{display:flex;flex-direction:column;gap:4px;background:#101a1f;border:1px solid #22313a;border-left:5px solid #60C9E7;border-radius:12px;padding:12px 14px;margin:0 0 14px;font-size:14px;color:#dfe8eb}.halert b{font-size:15px;color:#fff}.halert.warn{border-color:#f2c14e}.halert.bad{border-color:#ef7d7d}.halert.ok{border-color:#4cd28a}.halert .hbtn{margin-top:6px}
.hgr{display:flex;align-items:center;gap:10px;font-size:14px}.hgr span{width:84px;color:#dfe8eb}.hgr div{flex:1;height:8px;background:#16202a;border-radius:4px;overflow:hidden}.hgr i{display:block;height:100%;background:#60C9E7}.hgr b{width:30px;text-align:right}
.hnotes>div+div{border-top:1px solid #1b262c;padding-top:8px}.htile small{display:block}.pm{margin:6px 0 8px;font-size:14px;color:#dfe8eb}</style>`;
  return UI_CSS + HOME_CSS + SESS_CSS + tabsShell(`a${a.id}`, [
    { id: 'train', label: 'Training', sub: 'Plan · numbers · reports', html: trainingTab },
    { id: 'sessions', label: 'Sessions', sub: 'Book · plan · renewals', html: sessionsTab, dot: planFirst || (rs.waiting > 0 && !onlineOnly) },
  ], planFirst ? 'sessions' : 'train', planFirst, true) + UI_JS;
}

const CONFIRM_HOURS = 72; // the Confirm button shows 3 days before the session
async function upcomingCard(db, user, limit = 50, button = true) {
  const rows = await all(db, "SELECT b.*, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE a.parent_id = ? AND b.status = 'booked' AND b.date >= ? ORDER BY b.date, b.hour LIMIT ?", user.id, nowLocal().date, limit);
  const list = rows.filter((b) => hoursUntil(b.date, b.hour) > -1);
  const items = list.map((b) => {
    const late = hoursUntil(b.date, b.hour) < CANCEL_HOURS;
    return `<div class="row" style="justify-content:space-between;border-bottom:1px solid #1e242b;padding:10px 0"><div><b>${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}</b><div class="muted" style="font-size:14px">${esc(b.name)}${b.home ? ' · <span style="color:#60C9E7">Home spot</span>' : ''}</div></div>
<span>${'<span class="pill active" style="margin-right:6px">Booked ✓</span>'}<a class="btn small ghost" href="/portal/bookings/${b.id}">Change</a></span></div>`;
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
  await maybeCloseWeek(db);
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
  const weekChips = `<div class="row" style="margin-bottom:16px">${weeks.map((m, i) => `<a class="btn small ${i === w ? '' : 'ghost'}" href="?a=${a.id}&w=${i}#all">${m === mondayOf(nowLocal().date) ? 'This week' : m === addDays(mondayOf(nowLocal().date), 7) ? 'Next week' : formatDate(m, { month: 'short', day: 'numeric' })}</a>`).join('')}</div>`;
  const grid = `${weekChips}${dayHtml || '<p class="muted">No open days this week.</p>'}`;

  // Members: weekly spot → this month → upcoming → book/extra (approved sketch, Jan 2027)
  let top = '', showGrid = true;
  if (bal.isMember) {
    const period = currentPeriod(), paid = a.period === period, held = !paid && bal.grace;
    const spotCard = await weeklySpotCard(db, a);
    const hasSpot = !spotCard.includes('Pick my weekly spot');
    const allowed = held ? (a.plan || 0) : (a.sessions_allowed || 0) + (a.extra_credits || 0);
    const [[cnt], up] = await Promise.all([
      all(db, "SELECT SUM(status IN ('booked','attended','late_cancel','no_show')) AS used, SUM(status = 'booked' AND date >= ?) AS ahead FROM bookings WHERE athlete_id = ? AND period = ? AND source IN ('plan','extra')", today, a.id, period),
      all(db, "SELECT * FROM bookings WHERE athlete_id = ? AND status = 'booked' AND (date > ? OR (date = ? AND hour > ?)) ORDER BY date, hour LIMIT 40", a.id, today, today, nowLocal().hour ?? 0),
    ]);
    const used = (cnt && cnt.used) || 0;
    const p5 = formatDate(period + '-05', { month: 'short', day: 'numeric' });
    const monthCard = `<div class="card"><div class="bk-lab">${formatDate(period + '-01', { month: 'long' })} · ${allowed} sessions</div>
<div style="display:flex;align-items:baseline;gap:8px"><span style="font:600 36px Oswald,sans-serif;color:${held ? '#f2c14e' : hasSpot && used ? '#4cd28a' : '#f2c14e'}">${held ? used : hasSpot ? used : bal.planLeft}</span><span style="font-size:15px;color:#dfe8eb">${held ? `held for you until ${p5}` : hasSpot ? 'booked with your spot' : 'to book'}</span></div>
<div style="height:10px;background:#16202a;border-radius:5px;overflow:hidden;margin:8px 0"><div style="width:${allowed ? Math.min(100, used / allowed * 100) : 0}%;height:100%;background:#60C9E7"></div></div>
<div style="font-size:14px;color:#a8b6bd">${held ? `Not renewed by ${p5}: they go back to open times.` : hasSpot ? `${used} booked · ${bal.planLeft} to book` : 'Or book them one by one below.'}</div></div>`;
    const upRow = (x, i) => `<div class="hrow"${i > 2 ? ' data-more hidden' : ''}><span>${formatDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(x.hour)}${x.held ? ' <span style="font-size:12px;color:#f2c14e;border:1px solid #f2c14e;border-radius:999px;padding:1px 8px;margin-left:4px">Held</span>' : ''}</span><a href="/portal/bookings/${x.id}">Change</a></div>`;
    const upcomingCard = up.length ? `<div class="card hc">${`<div class="bk-lab" style="margin:0">Upcoming</div>`}${up.map(upRow).join('')}${up.length > 3 ? `<button type="button" class="hlink" onclick="document.querySelectorAll('[data-more]').forEach(function(x){x.hidden=false});this.remove()">See all ${up.length} ›</button>` : ''}
<div style="font-size:13px;color:#a8b6bd">12+ hours ahead: move to any open time that week. Same day: up to ${MOVE_CUTOFF_HOURS} hours before. 1 move per session.</div></div>` : '';
    // The 3 closest open times: books a plan session while there are some left, otherwise it's an extra session
    const sug = [];
    if (perms(a).book_online) {
      const hz = addDays(today, 14), c2 = await slotCounts(db, today, hz), cl2 = await closedSet(db, today, hz);
      const mineAll = new Set(up.map((x) => `${x.date}|${x.hour}`));
      for (let d = today; d <= hz && sug.length < 3; d = addDays(d, 1)) for (const hh of hoursFor(d)) {
        if (sug.length >= 3) break;
        const k = `${d}|${hh}`, left = CAPACITY - (c2[k] || 0);
        if (hoursUntil(d, hh) < 2 || left <= 0 || isClosed(cl2, d, hh) || mineAll.has(k) || periodOf(d) !== period) continue;
        sug.push({ d, hh, left });
      }
    }
    const sbtn = (x) => `<form method="post" action="/portal/athletes/${a.id}/book" data-book data-name="${esc(a.name)}" data-when="${esc(formatDate(x.d, { weekday: 'long', month: 'short', day: 'numeric' }) + ' · ' + formatHour(x.hh))}" data-uses="${esc(`Uses 1 of ${bal.total} session${bal.total === 1 ? '' : 's'} to book.`)}" style="flex:1;margin:0"><input type="hidden" name="date" value="${x.d}"><input type="hidden" name="hour" value="${x.hh}"><input type="hidden" name="w" value="0"><button class="bk-s"><small>${formatDate(x.d, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase().replace(',', '')}</small><b>${formatHour(x.hh).replace(':00', '')}</b><i>${x.left} spot${x.left === 1 ? '' : 's'}</i></button></form>`;
    const extraPrice = a.plan_rate ? `$${a.plan_rate}` : '';
    const bookCard = bal.total > 0
      ? `<div class="card"><div class="bk-lab">Book a session · ${bal.total} to book</div><div style="font-size:14px;color:#dfe8eb;margin:0 0 8px">Closest open times:</div>${sug.length ? `<div style="display:flex;gap:8px">${sug.map(sbtn).join('')}</div>` : '<p class="muted" style="margin:0">No open times in the next two weeks.</p>'}<a href="#all" class="hlink" style="display:inline-block;margin-top:10px" onclick="var x=document.getElementById('all');x.hidden=false">See all open times ›</a></div>`
      : perms(a).extra && a.plan_rate && (paid || bal.grace) ? `<div class="card"><div class="bk-lab">Extra session${extraPrice ? ' · ' + extraPrice : ''}</div><p class="bk-p" style="margin-bottom:10px">All of ${esc(a.name.split(' ')[0])}'s sessions this month are booked. Add an extra one, then pick the time.</p><form method="post" action="/portal/athletes/${a.id}/extra" style="margin:0"><button class="bk-btn pri" style="margin:0">Add an extra session${extraPrice ? ' · ' + extraPrice : ''}</button></form></div>` : '';
    const heldBox = held ? `<div class="halert warn"><b>Renew ${formatDate(period + '-01', { month: 'long' })} by ${p5}</b><span>Your spot is booked. Send Zelle or bring cash by ${p5} to keep these sessions.</span></div>` : '';
    top = `${heldBox}${spotCard}${monthCard}${upcomingCard}${bookCard}`;
    showGrid = !hasSpot || w > 0 || flash || error;
  }
  const info = bal.isMember ? '' : bal.total
    ? `<p class="muted">Booking for <b style="color:#fff">${esc(a.name)}</b> · <b style="color:#fff">${bal.total}</b> session${bal.total === 1 ? '' : 's'} to book. Tap an open time.</p>`
    : `<div class="alert">${esc(a.name)} has no sessions to book right now. <a href="/portal/athletes/${a.id}">Choose a plan or a single session</a> to book a time.</div>`;

  return page({ title: 'Book', user, tabs: TABS, active: '/portal/schedule', flash, error, body: `${athleteId ? UI_CSS : ''}${BK_CSS}<style>.hrow{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #1b262c;font-size:15px}.hrow[hidden]{display:none}.hlink{background:none;border:0;color:#60C9E7;font:inherit;font-size:14px;font-weight:600;padding:8px 0 0;cursor:pointer;text-decoration:underline;text-align:left}.hc{display:flex;flex-direction:column;gap:2px}.halert{display:flex;flex-direction:column;gap:4px;background:#101a1f;border:1px solid #22313a;border-left:5px solid #f2c14e;border-radius:12px;padding:12px 14px;margin:0 0 14px;font-size:14px;color:#dfe8eb}.halert b{font-size:15px;color:#fff}</style>
<h1 class="bk-h1">Book</h1>
${picker}${top}${info}
<div id="all"${showGrid ? '' : ' hidden'}>${bal.isMember ? `<h2 style="margin:22px 0 6px;font:600 20px Oswald,sans-serif;text-transform:uppercase">All open times</h2>` : ''}<p class="muted" style="font-size:14px">${hoursSummary()}</p>${grid}</div>${CONFIRM_SHEET}${athleteId ? bottomNav(athleteId, 'sessions') : ''}` });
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
  await bookedNotice(db, a.id, { id: made.id, date, hour });
  await coachChangeToday(db, { id: made.id, date, hour, coach: null }, 'changed', `New booking · ${formatHour(hour)}`, `${a.name} booked ${formatHour(hour)} today.`);
  return redirect(`/portal/booked/${made.id}`);
}

export async function cancelBooking(db, b, back, byCoach = false) {
  const late = !byCoach && hoursUntil(b.date, b.hour) < CANCEL_HOURS;
  await run(db, "UPDATE bookings SET status = ?, cancelled_at = datetime('now') WHERE id = ?", late ? 'late_cancel' : 'cancelled', b.id);
  if (!late && b.source === 'single') await run(db, 'UPDATE athletes SET single_credits = single_credits + 1 WHERE id = ?', b.athlete_id);
  if (!late) await slotOpened(db, b.date, b.hour);
  if (!byCoach) { const ath = await one(db, 'SELECT name FROM athletes WHERE id = ?', b.athlete_id); await cancelAlert(db, ath ? ath.name : 'Athlete', b.date, b.hour, late); await coachChangeToday(db, b, 'cancel', `Cancelled · ${formatHour(b.hour)}`, `${ath ? ath.name : 'Athlete'} cancelled${late ? ' (late: counts as used)' : ''}.`); }
  else await alertParentOf(db, b.athlete_id, { kind: 'changed', title: 'Session cancelled by us', body: `${formatDate(b.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(b.hour)}. It's back in your balance to book again.`, label: 'Book', url: `/portal/schedule?a=${b.athlete_id}`, key: `cx-${b.id}` });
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
