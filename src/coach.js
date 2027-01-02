// Coach page: Today, schedule, athletes, notes, training plans, online. Owner also gets Business, payments, statuses, closures, accounts
import { hcWidget, handleHC } from './hitcoach.js';
import { remindersCard, saveReminders } from './reminders.js';
import { ownerPayTab, ownerPlanBox, OWNERPAY_CSS } from './ownerpay.js';
import { sessionsTab, companyOnlyTab, PT_CSS, overviewCards, GIVE_REASONS } from './profiletabs.js';
import { permissionsTab, savePermissions } from './permissions.js';
import { rankingPage, compareSettingsCard, saveCompareDefault, comparePlayerCard, savePlayerCompare } from './ranking.js';
import { R_CSS, drillsPage, drillForm, saveDrill, importDrillNames, uploadDrillVideo, routinesPage, saveRoutine, assignPage, saveAssign, playerRoutineCard, saveMonthRoutine, saveSessionRoutines, routineNames } from './routines.js';
import { testEmail } from './mail.js';
import { forgetLogins } from './auth.js';
import { auditStart, changeLogCard } from './audit.js';
import { speedCard } from './perf.js';
import { assistantPage } from './assistant.js';
import { coachVideosCard, uploadVideo, deleteVideo, reportVideoCard, setMotm } from './videos.js';
import { deleteAthlete } from './antispam.js';
import { progressTab } from './progress.js';
import { coachReplyUpload, handleCoachChecks } from './swings.js';
import { contactsPage, crmCard, saveCrm, addPage, saveNew, importPage, startImport, previewImport, finishImport, exportCsv, phoneShow } from './crm.js';
import { avatar, photoScript, photoRemove } from './photos.js';
import { planEditor, savePlan, screenPage, importDailyPlan, todoPage, todoSections, plansPage } from './weekplan.js';
import { spotsOf, spotsText, spotState, spotFill, spotPicker, saveSpots, dropHomeSpots, slotOpened, movesWatchCard } from './spots.js';
import { one, all, run, getSetting, setSetting } from './db.js';
import { randomToken, setPassword } from './auth.js';
import { page, esc, statusPill, redirect } from './html.js';
import { bookingAlertsCard, markBookingsSeen, newBookingCount, notificationsCard, hoursCard, saveHours, seenAt } from './notify.js';
import { SW_JS, MANIFEST, saveSubscription, removeSubscription, sendPush } from './webpush.js';
import { cancelBooking } from './parent.js';
import { businessPage, athletePayments } from './business.js';
import { recordAndApply, pendingList, requestAction } from './cash.js';
import { alertsBody, alertRoute, unreadCount, alertParentOf, coachAlert } from './alerts.js';
import { freeOwnerCard, freeAction, sendPlanForm, sendPlan, freeSettingsCard, saveFreeSettings } from './freefirst.js';
import { coachToolsAction, todayLists } from './coaching.js';
import { coachSections, COACH_UI_CSS, ES_NOTE } from './coachui.js';
import { UI_CSS, UI_JS, tabsShell } from './parentui.js';
import { coachAddonPills, hasReport, hasPerf } from './addons.js';
import { quickNotePage, saveQuickNote, testDayPage, saveTestDay, gradesPage, saveGrades, quickSettingsCard, saveQuickSettings, templatePicker, getLists } from './quick.js';
import { sampleCard, addSamples, deleteSamples } from './sample.js';
import { resetRequestsCard, resetOwnerAction } from './resets.js';
import { weekOwnerCard, maybeCloseWeek } from './weekly.js';
import { coachOnlineCard, coachOnlineAction, coachOnlinePage, onlineCounts, onlinePill } from './online.js';
import { nowLocal, currentPeriod, addDays, hoursFor, formatHour, formatDate, sessionBalance, CAPACITY, TZ, mondayOf, hoursSummary, blockedMap } from './schedule.js';

// Menu (approved sketch): Today · Players · Routines · Ranking · Money (owner) · Settings. Schedule and Online open from Today.
const COACH_TABS = [['/coach', 'Today'], ['/coach/athletes', 'Players'], ['/coach/routines', 'Routines'], ['/coach/ranking', 'Ranking'], ['/coach/settings', 'Settings']];
const OWNER_TABS = [...COACH_TABS.slice(0, 4), ['/coach/business', 'Money'], COACH_TABS[4]];
const STATUSES = ['Active Member', 'Session by Session', 'Inactive'];

const COACH_HEAD = '<link rel="manifest" href="/coach/manifest.json"><link rel="apple-touch-icon" href="/img/app-180.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="JC Coach"><meta name="apple-mobile-web-app-status-bar-style" content="black"><meta name="theme-color" content="#000000">';
const COACH_LIVE = `<style>.lt{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:60;width:calc(100% - 24px);max-width:460px;background:#0f2a33;border:1px solid #60C9E7;border-radius:14px;padding:14px 16px;box-shadow:0 10px 40px rgba(0,0,0,.6);animation:ltin .3s ease-out}@keyframes ltin{from{transform:translate(-50%,-30px);opacity:0}}.lt b{display:block;font-family:Oswald,sans-serif;text-transform:uppercase;letter-spacing:.5px;color:#60C9E7}.lt .row{margin-top:10px}</style>
<script>(function(){if('serviceWorker' in navigator)navigator.serviceWorker.register('/coach/sw.js',{scope:'/coach/'}).catch(function(){});
var K='jch-last';function toast(items){var old=document.querySelector('.lt');if(old)old.remove();var t=document.createElement('div');t.className='lt';t.setAttribute('role','status');
var h='<b>'+(items.length>1?items.length+' new updates':'New update')+'</b>';items.slice(0,3).forEach(function(i){h+='<div></div>'});h+='<div class="row"><a class="btn small" href="/coach">See it</a><button class="btn small ghost" type="button">Close</button></div>';t.innerHTML=h;
var ds=t.querySelectorAll('div:not(.row)');items.slice(0,3).forEach(function(i,k){ds[k].textContent=i.text});t.querySelector('button').onclick=function(){t.remove()};document.body.appendChild(t);if(navigator.vibrate)navigator.vibrate(200);setTimeout(function(){t.remove()},12000)}
function poll(){if(document.hidden)return;fetch('/coach/api/alerts',{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(d){var tab=document.querySelector('.tabs a[href="/coach"]');if(tab)tab.textContent='Today'+(d.n?' · '+d.n:'');
var last=null;try{last=sessionStorage.getItem(K)}catch(e){}if(last!==null&&d.latest&&d.latest>last){toast(d.items.filter(function(i){return i.t>last}))}try{if(d.latest)sessionStorage.setItem(K,d.latest);else if(last===null)sessionStorage.setItem(K,'')}catch(e){}}).catch(function(){})}
poll();setInterval(poll,20000);document.addEventListener('visibilitychange',poll)})();</script>`;

export async function handleCoach(request, env, url, user) {
  const done = await auditStart(env.DB, request, url.pathname.replace(/\/+$/, ''), user);
  const res = await handleCoachInner(request, env, url, user);
  if (done) await done(res);
  return res;
}

async function handleCoachInner(request, env, url, user) {
  const db = env.DB;
  if (url.pathname === '/coach/sw.js') return new Response(SW_JS, { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/coach/' } });
  if (url.pathname === '/coach/manifest.json') return new Response(MANIFEST, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } });
  if (!user) return redirect('/portal?msg=' + encodeURIComponent('Log in with your coach account.'));
  if (!user.is_coach) return redirect('/portal');
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;
  const q = url.searchParams;
  const owners = String(env.COACH_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const isOwner = owners.includes(String(user.email || '').toLowerCase());
  const flash = q.get('msg'), error = q.get('err');
  if (path.startsWith('/coach/alerts/')) { const r = await alertRoute(db, user, path, method, '/coach/alerts'); if (r) return r; }
  user.bell = { n: await unreadCount(db, user), href: '/coach/alerts' };
  const freshP = newBookingCount(db, user); // runs while the page loads its own data
  const P = async (opts) => { const fresh = await freshP; return page({ user, tabs: (isOwner ? OWNER_TABS : COACH_TABS).map(([h, l]) => [h, h === '/coach' && fresh ? `${l} · ${fresh}` : l]), flash, error, head: COACH_HEAD, foot: COACH_LIVE + (env.ANTHROPIC_API_KEY ? hcWidget(isOwner) : ''), coach: true, ...opts }); };
  if (path === '/coach/alerts') return P({ title: 'Alerts', active: '/coach', body: await alertsBody(db, user, { coach: true, base: '/coach/alerts' }) });
  if (path === '/coach/hc') return handleHC(env, db, request, user, isOwner);
  if (path === '/coach/api/alerts') {
    const [seen, fresh] = await Promise.all([seenAt(db, user), freshP]);
    const rows = await all(db, `SELECT b.date, b.hour, b.status, b.created_at, b.cancelled_at, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id ORDER BY COALESCE(b.cancelled_at, b.created_at) DESC LIMIT 5`);
    const items = rows.map((r) => ({ t: r.cancelled_at || r.created_at, text: `${r.name} ${r.cancelled_at ? (r.status === 'late_cancel' ? 'late-cancelled' : 'cancelled') : 'booked'} ${formatDate(r.date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${formatHour(r.hour)}` }));
    return new Response(JSON.stringify({ n: fresh, latest: items[0] ? items[0].t : '', items, seen }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  const gbm = path.match(/^\/coach\/bookings\/(\d+)\/giveback$/);
  if (gbm && method === 'POST' && isOwner) {
    const f = await request.formData();
    const b = await one(db, "SELECT * FROM bookings WHERE id = ? AND status IN ('late_cancel','no_show')", +gbm[1]);
    if (!b) return redirect('/coach');
    const reason = GIVE_REASONS.includes(String(f.get('reason'))) ? String(f.get('reason')) : '';
    if (!reason) return redirect(`/coach/athletes/${b.athlete_id}?give=${b.id}&err=${encodeURIComponent('Choose a reason.')}#sessions`);
    const note = String(f.get('note') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    await run(db, "UPDATE bookings SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, datetime('now')), cancel_reason = ? WHERE id = ?", `Given back · ${reason}`, b.id);
    await run(db, 'INSERT INTO session_givebacks (athlete_id, booking_id, reason, note, by_name) VALUES (?, ?, ?, ?, ?)', b.athlete_id, b.id, reason, note || null, user.name || user.email);
    return redirect(`/coach/athletes/${b.athlete_id}?msg=${encodeURIComponent('Session given back. It\'s back in his balance to rebook.')}#sessions`);
  }
  const rsm = path.match(/^\/coach\/resets\/(\d+)\/(link|dismiss)$/);
  if (rsm && method === 'POST' && isOwner) return resetOwnerAction(db, env, P, +rsm[1], rsm[2]);
  if (path === '/coach') return overview(db, P, isOwner, user);
  if (path === '/coach/business') return isOwner ? businessPage(db, P, q) : redirect('/coach');
  if (path === '/coach/assistant') return isOwner ? assistantPage(db, P, q) : redirect('/coach');
  if (path === '/coach/athletes') return isOwner && q.get('view') === 'contacts' ? contactsPage(db, P, q) : athleteList(db, P, q, isOwner);
  if (isOwner) { // CRM: owner only (phones and notes)
    if (path === '/coach/athletes/export.csv') return exportCsv(db, q);
    if (path === '/coach/athletes/new') return method === 'POST' ? saveNew(db, P, await request.formData()) : addPage(P);
    if (path === '/coach/athletes/import') return method === 'POST' ? startImport(db, P, request, user.email) : importPage(P, error || '');
    const im = path.match(/^\/coach\/athletes\/import\/(\d+)$/);
    if (im) return method === 'POST' ? finishImport(db, +im[1], await request.formData()) : previewImport(db, P, +im[1]);
    const dm = path.match(/^\/coach\/athletes\/(\d+)\/delete$/);
    if (dm && method === 'POST') {
      const f = await request.formData();
      if (f.get('confirm') !== 'DELETE') return redirect(`/coach/athletes/${dm[1]}?err=${encodeURIComponent('Type DELETE to confirm.')}`);
      const r = await deleteAthlete(env, db, +dm[1]);
      return r.error ? redirect(`/coach/athletes/${dm[1]}?err=${encodeURIComponent(r.error)}`) : redirect(`/coach/athletes?msg=${encodeURIComponent(`${r.name} was deleted${r.account ? ', with their parent account' : ''}.`)}`);
    }
    const cm = path.match(/^\/coach\/athletes\/(\d+)\/crm$/);
    if (cm && method === 'POST') return saveCrm(db, +cm[1], await request.formData());
  }
  if (path === '/coach/online' && method === 'GET') return coachOnlinePage(db, P);
  { const rm = path.match(/^\/coach\/submissions\/(\d+)\/reply$/); if (rm && method === 'PUT') return coachReplyUpload(env, db, request, +rm[1], user); }
  if (path === '/coach/swing-checks' || path.startsWith('/coach/swing-checks/')) { const r = await handleCoachChecks(env, db, request, path, P, user, isOwner, env.SITE_URL || url.origin); if (r) return r; }
  if (path === '/coach/quick' && method === 'GET') return quickNotePage(db, P, q);
  if (path === '/coach/tests' && method === 'GET') return testDayPage(db, P, q);
  if (path === '/coach/grades' && method === 'GET') return gradesPage(db, P);
  if (path === '/coach/plans' && method === 'GET') { const d = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') || '') ? q.get('d') : nowLocal().date; return P({ title: 'Plans', active: '/coach', body: await plansPage(db, d) }); }
  if (path === '/coach/day' && method === 'GET') return dayList(db, P, q.get('d') || nowLocal().date, isOwner);
  if (path === '/coach/schedule' && method === 'GET') return schedule(db, P, q.get('date') || nowLocal().date, isOwner, user, q.get('v'));
  const vu = path.match(/^\/coach\/athletes\/(\d+)\/videos$/);
  if (vu && method === 'PUT') return uploadVideo(env, db, request, +vu[1], user.name || 'Coach');
  if (path === '/coach/todo' && method === 'GET') return todoPage(db, P, isOwner);
  if (path === '/coach/drills' && method === 'GET') return P({ title: 'Drills', active: '/coach/routines', body: await drillsPage(db, q) });
  { const dm = path.match(/^\/coach\/drills\/(new|\d+)$/); if (dm && method === 'GET') { const body = await drillForm(db, dm[1] === 'new' ? 0 : +dm[1], env); return body ? P({ title: 'Drill', active: '/coach/routines', body }) : redirect('/coach/drills'); } }
  { const dv = path.match(/^\/coach\/drills\/(\d+)\/video$/); if (dv && method === 'PUT') return uploadDrillVideo(env, db, request, +dv[1]); }
  if (path === '/coach/ranking' && method === 'GET') return P({ title: 'Ranking', active: '/coach/ranking', body: await rankingPage(db, q) });
  if (path === '/coach/routines' && method === 'GET') return P({ title: 'Routines', active: '/coach/routines', body: await routinesPage(db, q) });
  if (path === '/coach/assign' && method === 'GET') return P({ title: 'Assign routines', active: '/coach/routines', body: await assignPage(db, q) });
  if (path === '/coach/screen' && method === 'GET') return new Response(await screenPage(db, /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : nowLocal().date, q.get('h') ? +q.get('h') : nowLocal().hour), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (path === '/coach/settings' && method === 'GET') return settings(db, P, url, user, isOwner, owners, env);

  if (method === 'POST') {
    const f = await request.formData();
    // Money, plans, statuses, closures and accounts are for the owner only
    const ownerOnly = /^\/coach\/athletes\/\d+\/(status|reviewed|credit|online)$/.test(path) || path.startsWith('/coach/closures') || /^\/coach\/bookings\/\d+\/cancel$/.test(path) || path === '/coach/settings/reset' || path.startsWith('/coach/settings/samples') || path === '/coach/settings/tv' || path === '/coach/payments' || path.startsWith('/coach/requests/');
    if (ownerOnly && !isOwner) return redirect('/coach?err=' + encodeURIComponent('Only JC can do that.'));
    const mv = path.match(/^\/coach\/athletes\/(\d+)\/motm$/);
    if (mv) { await setMotm(db, +mv[1], currentPeriod(), +f.get('video_id') || 0); return redirect(`/coach/athletes/${mv[1]}?msg=` + encodeURIComponent(+f.get('video_id') ? 'Video of the month set.' : 'Video removed from the report.') + '#report'); }
    const vd = path.match(/^\/coach\/videos\/(\d+)\/delete$/);
    if (vd) {
      const v = await deleteVideo(env, db, +vd[1]);
      return redirect(v ? `/coach/athletes/${v.athlete_id}?msg=${encodeURIComponent('Video deleted.')}#notes` : '/coach/athletes');
    }
    let wm = path.match(/^\/coach\/athletes\/(\d+)\/weekplan$/);
    if (wm) {
      const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', +wm[1]);
      if (!a) return redirect('/coach/athletes');
      await savePlan(db, a, f, user.name || 'Coach');
      if (f.get('back') === 'plans') { const d = String(f.get('d') || ''); const n = String(f.get('next') || ''); return redirect(`/coach/plans?d=${encodeURIComponent(d)}&msg=${encodeURIComponent(`${a.name.split(' ')[0]}'s plan saved.`)}${/^\d+$/.test(n) ? '#p' + n : ''}`); }
      return redirect(`/coach/athletes/${a.id}?msg=${encodeURIComponent('Plan saved for this month.')}#plan`);
    }
    if (path === '/coach/import-plan' && isOwner) {
      try {
        const r = await importDailyPlan(db, f.get('file'));
        return redirect('/coach/settings?msg=' + encodeURIComponent(`Imported ${r.plans} weekly plans for ${r.kids} athletes (${r.matched} already in the portal; the rest attach when they sign up) and ${r.drills} new drills.`));
      } catch (e) { return redirect('/coach/settings?err=' + encodeURIComponent(e.message || 'Import failed.')); }
    }
    if (path === '/coach/payments') {
      const back = String(f.get('back') || '');
      return recordAndApply(db, f, /^\/coach\/(business|athletes\/\d+)$/.test(back) ? back : '/coach/business');
    }
    if (path === '/coach/bookings-seen') { await markBookingsSeen(db, user); return redirect('/coach'); }
    if (path === '/coach/push/subscribe') { const ok = await saveSubscription(db, user, f); return new Response(JSON.stringify({ ok }), { headers: { 'Content-Type': 'application/json' } }); }
    if (path === '/coach/push/unsubscribe') { await removeSubscription(db, user, f.get('endpoint')); return new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } }); }
    if (path === '/coach/settings/test-email') { if (!isOwner) return redirect('/coach'); const err = await testEmail(); return redirect('/coach/settings?' + (err ? 'err=' + encodeURIComponent(err) : 'msg=' + encodeURIComponent('Test email sent. Check your inbox (and spam the first time).'))); }
    if (path === '/coach/push/test') { const n = await sendPush(db, { title: 'JC Hitting', body: 'Booking alerts are on for this device ✓', tag: 'test' }, user.id); return new Response(JSON.stringify({ sent: n }), { headers: { 'Content-Type': 'application/json' } }); }
    if (path === '/coach/settings/hours') { if (!isOwner) return redirect('/coach?err=' + encodeURIComponent('Only JC can do that.')); await saveHours(db, f); return redirect('/coach/settings?msg=' + encodeURIComponent('Hours saved. Parents see the new times right away.') + '#hours'); }
    const spm = path.match(/^\/coach\/athletes\/(\d+)\/spot$/);
    if (spm) {
      if (!isOwner) return redirect('/coach?err=' + encodeURIComponent('Only JC can do that.'));
      const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', +spm[1]);
      try { const r = await saveSpots(db, a, f.getAll('spot'), { owner: true }); return redirect(`/coach/athletes/${a.id}?msg=` + encodeURIComponent(`Home spot saved: ${spotsText(r.spots)}`)); }
      catch (e) { return redirect(`/coach/athletes/${spm[1]}/spot?err=` + encodeURIComponent(e.message)); }
    }
    const reqd = await requestAction(db, path, f);
    if (reqd) return reqd;
    if (path === '/coach/quick') return saveQuickNote(db, user, f);
    if (path === '/coach/tests') return saveTestDay(db, user, f);
    if (path === '/coach/grades') return saveGrades(db, user, f);
    if (path === '/coach/settings/quick') return isOwner ? saveQuickSettings(db, f) : redirect('/coach?err=' + encodeURIComponent('Only JC can do that.'));
    if (path === '/coach/settings/reminders') return isOwner ? saveReminders(db, f) : redirect('/coach?err=' + encodeURIComponent('Only JC can do that.'));
    if (path === '/coach/settings/free') return isOwner ? saveFreeSettings(db, f) : redirect('/coach?err=' + encodeURIComponent('Only JC can do that.'));
    { const fm = path.match(/^\/coach\/free\/(\d+)\/(keep|cancel)$/); if (fm) return isOwner ? freeAction(db, +fm[1], fm[2]) : redirect('/coach?err=' + encodeURIComponent('Only JC can do that.')); }
    { const sm = path.match(/^\/coach\/athletes\/(\d+)\/sendplan$/); if (sm) { const ath = await one(db, 'SELECT * FROM athletes WHERE id = ?', +sm[1]); if (!ath) return redirect('/coach/athletes'); try { return redirect(`/coach/athletes/${ath.id}?msg=` + encodeURIComponent(await sendPlan(db, ath, f))); } catch (e) { return redirect(`/coach/athletes/${ath.id}?err=` + encodeURIComponent(e.message)); } } }
    if (path === '/coach/drills/save') return saveDrill(db, f, user.name || 'Coach');
    if (path === '/coach/drills/import') return importDrillNames(db, (await getLists(db)).drills);
    { const da = path.match(/^\/coach\/drills\/(\d+)\/archive$/); if (da) { await run(db, "UPDATE drills SET archived = 1 WHERE id = ?", +da[1]); await run(db, 'DELETE FROM routine_items WHERE drill_id = ?', +da[1]); return redirect('/coach/drills?msg=' + encodeURIComponent('Drill removed.')); } }
    if (path === '/coach/routines/save') return saveRoutine(db, f, user.name || 'Coach');
    { const rd = path.match(/^\/coach\/routines\/(\d+)\/(duplicate|archive)$/); if (rd) { if (rd[2] === 'duplicate') return saveRoutine(db, f, user.name || 'Coach', 1); await run(db, 'UPDATE routines SET archived = 1 WHERE id = ?', +rd[1]); await run(db, 'UPDATE week_plans SET routine_id = NULL WHERE routine_id = ?', +rd[1]); await run(db, 'UPDATE bookings SET routine_id = NULL WHERE routine_id = ?', +rd[1]); return redirect('/coach/routines?msg=' + encodeURIComponent('Routine removed.')); } }
    if (path === '/coach/assign/save') return saveAssign(db, f);
    { const pm = path.match(/^\/coach\/athletes\/(\d+)\/permissions$/); if (pm) { if (!isOwner) return redirect('/coach?err=' + encodeURIComponent('Only JC can do that.')); const ath = await one(db, 'SELECT a.*, u.report_lang FROM athletes a LEFT JOIN users u ON u.id = a.parent_id WHERE a.id = ?', +pm[1]); return ath ? savePermissions(db, ath, f) : redirect('/coach/athletes'); } }
    if (path === '/coach/settings/compare') return isOwner ? saveCompareDefault(db, f) : redirect('/coach?err=' + encodeURIComponent('Only JC can do that.'));
    { const cm = path.match(/^\/coach\/athletes\/(\d+)\/compare$/); if (cm) { if (!isOwner) return redirect('/coach?err=' + encodeURIComponent('Only JC can do that.')); const ath = await one(db, 'SELECT * FROM athletes WHERE id = ?', +cm[1]); return ath ? savePlayerCompare(db, ath, f) : redirect('/coach/athletes'); } }
    { const mr = path.match(/^\/coach\/athletes\/(\d+)\/(month-routine|session-routines)$/); if (mr) { const ath = await one(db, 'SELECT * FROM athletes WHERE id = ?', +mr[1]); if (!ath) return redirect('/coach/athletes'); return mr[2] === 'month-routine' ? saveMonthRoutine(db, ath, f, user.name || 'Coach') : saveSessionRoutines(db, ath, f); } }
    const tool = await coachToolsAction(db, user, path, f, isOwner);
    if (tool) return tool;
    const online = await coachOnlineAction(db, user, path, f);
    if (online) return online;
    let m;
    if ((m = path.match(/^\/coach\/athletes\/(\d+)\/(status|reviewed|note|credit)$/))) {
      const id = +m[1], back = `/coach/athletes/${id}`;
      if (m[2] === 'status' && STATUSES.includes(f.get('status'))) { await run(db, 'UPDATE athletes SET status = ? WHERE id = ?', f.get('status'), id); if (f.get('status') !== 'Active Member') await dropHomeSpots(db, id); }
      if (m[2] === 'reviewed') await run(db, 'UPDATE athletes SET reviewed = 1 WHERE id = ?', id);
      if (m[2] === 'credit') await run(db, "UPDATE athletes SET single_credits = single_credits + 1, status = CASE WHEN status = 'Active Member' THEN status ELSE 'Session by Session' END WHERE id = ?", id);
      if (m[2] === 'note') {
        const video = String(f.get('video_url') || '').trim();
        if (video && !/^https:\/\//i.test(video)) return redirect(`${back}?err=` + encodeURIComponent('Video link must start with https://'));
        await run(db, 'INSERT INTO notes (athlete_id, date, coach, worked_on, cues, homework, video_url) VALUES (?, ?, ?, ?, ?, ?, ?)', id,
          String(f.get('date') || nowLocal().date), user.name, String(f.get('worked_on') || ''), String(f.get('cues') || ''), String(f.get('homework') || ''), video || null);
        { const txt = String(f.get('cues') || f.get('worked_on') || '').trim(); await alertParentOf(db, id, { kind: 'notes', title: 'Coach notes', body: `${user.name ? 'Coach ' + user.name.split(' ')[0] + ': ' : ''}${txt ? '"' + txt.slice(0, 120) + '"' : 'New notes from today.'}`, label: 'See notes', url: `/portal?a=${id}#notes`, key: `note-${id}-${Date.now()}` }); }
        const bk = f.get('booking_id');
        if (bk) await run(db, "UPDATE bookings SET status = 'attended', coach = COALESCE(coach, ?) WHERE id = ? AND status = 'booked'", user.name || null, +bk);
      }
      return redirect(`${back}?msg=Saved`);
    }
    if ((m = path.match(/^\/coach\/bookings\/(\d+)\/confirm$/))) {
      const b = await one(db, 'SELECT * FROM bookings WHERE id = ?', +m[1]);
      if (b && !b.confirmed_at) await run(db, "UPDATE bookings SET confirmed_at = datetime('now'), confirmed_by = 'coach' WHERE id = ?", b.id);
      return redirect(`/coach/day?d=${b ? b.date : ''}`);
    }
    if ((m = path.match(/^\/coach\/bookings\/(\d+)\/(attended|no_show|cancel)$/))) {
      const b = await one(db, 'SELECT * FROM bookings WHERE id = ?', +m[1]);
      const back = f.get('back') === 'today' ? '/coach' : `/coach/schedule?date=${b ? b.date : ''}`;
      if (!b) return redirect('/coach/schedule');
      if (m[2] === 'cancel') return cancelBooking(db, b, back, true);
      await run(db, 'UPDATE bookings SET status = ? WHERE id = ?', m[2], b.id);
      return redirect(back);
    }
    if (path === '/coach/closures') {
      const date = String(f.get('date')), hour = f.get('hour') === 'all' ? null : parseInt(f.get('hour'), 10);
      const places = Math.max(0, Math.min(CAPACITY - 1, parseInt(f.get('places') || '0', 10) || 0));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return redirect('/coach/schedule');
      const reason = String(f.get('reason') || '').slice(0, 120);
      if (!places) {
        await run(db, 'INSERT INTO closures (date, hour, reason) VALUES (?, ?, ?)', date, hour, reason);
        const n = (await one(db, `SELECT COUNT(*) AS n FROM bookings WHERE date = ? ${hour == null ? '' : 'AND hour = ?'} AND status = 'booked'`, ...(hour == null ? [date] : [date, hour]))).n;
        return redirect(`/coach/schedule?v=day&date=${date}&msg=` + encodeURIComponent(`Closed. Parents can no longer book that time.${n ? ` Heads up: ${n} athlete${n === 1 ? ' is' : 's are'} still booked there. Move or cancel them.` : ''}`));
      }
      const hrs = hour == null ? hoursFor(date) : [hour];
      const booked = await all(db, "SELECT hour, COUNT(*) AS n FROM bookings WHERE date = ? AND status IN ('booked','attended','no_show','late_cancel') GROUP BY hour", date);
      const bm = await blockedMap(db, date, date);
      const over = [];
      for (const h of hrs) {
        await run(db, 'INSERT INTO closures (date, hour, reason, spots) VALUES (?, ?, ?, ?)', date, h, reason, places);
        const taken = (booked.find((b) => b.hour === h)?.n || 0) + (bm[`${date}|${h}`] || 0) + places;
        if (taken > CAPACITY) over.push(formatHour(h));
      }
      return redirect(`/coach/schedule?v=day&date=${date}&msg=` + encodeURIComponent(`Blocked ${places} place${places === 1 ? '' : 's'}${hrs.length > 1 ? ' every hour' : ` at ${formatHour(hrs[0])}`}.${over.length ? ` Heads up: ${over.join(', ')} already has more athletes than places left. Move one.` : ''}`));
    }
    if ((m = path.match(/^\/coach\/closures\/(\d+)\/delete$/))) {
      const c = await one(db, 'SELECT * FROM closures WHERE id = ?', +m[1]);
      await run(db, 'DELETE FROM closures WHERE id = ?', +m[1]);
      return redirect(`/coach/schedule?date=${c ? c.date : ''}&msg=Reopened`);
    }
    if (path === '/coach/settings/coach') {
      if (!isOwner) return redirect('/coach/settings?err=' + encodeURIComponent('Only JC can add coaches.'));
      const email = String(f.get('email') || '').trim().toLowerCase();
      const name = String(f.get('name') || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return redirect('/coach/settings?err=' + encodeURIComponent('Enter a valid email.'));
      const existing = await one(db, 'SELECT id FROM users WHERE email = ?', email);
      if (existing) {
        await run(db, 'UPDATE users SET is_coach = 1 WHERE id = ?', existing.id); forgetLogins();
        return redirect('/coach/settings?msg=' + encodeURIComponent(`${email} already had an account and is now a coach. They log in with their current password.`));
      }
      if (!name) return redirect('/coach/settings?err=' + encodeURIComponent('Enter the coach\'s name.'));
      const temp = 'JCH-' + randomToken(3).toUpperCase();
      const id = (await run(db, 'INSERT INTO users (email, name, phone, pass_hash, pass_salt, is_coach) VALUES (?, ?, ?, ?, ?, 1)', email, name, '', 'x', 'x')).meta.last_row_id;
      await setPassword(db, id, temp);
      return redirect('/coach/settings?msg=' + encodeURIComponent(`Coach account created for ${name}. Email: ${email} · Temporary password: ${temp}. Share it with them privately; they log in at jchitting.com/portal/coach.`));
    }
    if (path === '/coach/settings/remove-coach') {
      if (!isOwner) return redirect('/coach/settings?err=' + encodeURIComponent('Only JC can remove coaches.'));
      const email = String(f.get('email') || '').trim().toLowerCase();
      if (owners.includes(email)) return redirect('/coach/settings?err=' + encodeURIComponent('The owner account can\'t be removed.'));
      const u = await one(db, 'SELECT id FROM users WHERE email = ? AND is_coach = 1', email);
      if (u) { await run(db, 'UPDATE users SET is_coach = 0 WHERE id = ?', u.id); forgetLogins(); await run(db, 'DELETE FROM logins WHERE user_id = ?', u.id); }
      return redirect('/coach/settings?msg=' + encodeURIComponent(`${email} no longer has coach access.`));
    }
    if (path === '/coach/settings/tv') {
      if (f.get('do') === 'off') { await setSetting(db, 'tv_token', ''); return redirect('/coach/settings?msg=' + encodeURIComponent('TV link turned off.') + '#tv'); }
      const ABC = 'abcdefghjkmnpqrstuvwxyz23456789', b = new Uint8Array(10); crypto.getRandomValues(b); // no 0/o, 1/l/i: easy to type on a TV remote
      await setSetting(db, 'tv_token', [...b].map((x) => ABC[x % ABC.length]).join(''));
      return redirect('/coach/settings?msg=' + encodeURIComponent('TV link ready. Open it on the TV.') + '#tv');
    }
    if (path === '/coach/settings/samples') {
      const r = await addSamples(db);
      return r.error ? redirect('/coach/settings?err=' + encodeURIComponent(r.error)) : redirect(`/coach/day?d=${r.date}&msg=` + encodeURIComponent(`10 test athletes added on ${r.label}. Delete them from Settings when you're done.`));
    }
    if (path === '/coach/settings/samples-delete') {
      const n = await deleteSamples(env, db);
      return redirect('/coach/settings?msg=' + encodeURIComponent(`${n} test athletes deleted.`));
    }
    if (path === '/coach/settings/reset') {
      const email = String(f.get('email') || '').trim().toLowerCase();
      const u = await one(db, 'SELECT id, is_coach FROM users WHERE email = ?', email);
      if (!u) return redirect('/coach/settings?err=' + encodeURIComponent('No account with that email.'));
      if (u.is_coach && !isOwner) return redirect('/coach/settings?err=' + encodeURIComponent('Only JC can reset a coach\'s password.'));
      if (owners.includes(email) && email !== String(user.email).toLowerCase()) return redirect('/coach/settings?err=' + encodeURIComponent('The owner\'s password can\'t be reset here.'));
      const temp = 'JCH-' + randomToken(3).toUpperCase();
      await setPassword(db, u.id, temp);
      await run(db, 'DELETE FROM logins WHERE user_id = ?', u.id); forgetLogins();
      return redirect('/coach/settings?msg=' + encodeURIComponent(`Temporary password for ${email}: ${temp} — share it with them privately.`));
    }
  }

  const sp = path.match(/^\/coach\/athletes\/(\d+)\/spot$/);
  if (sp && method === 'GET') {
    if (!isOwner) return redirect('/coach');
    const a = await one(db, 'SELECT * FROM athletes WHERE id = ?', +sp[1]);
    if (!a) return redirect('/coach/athletes');
    const st = await spotState(db, a);
    if (st.mode === 'not-member') return redirect(`/coach/athletes/${a.id}?err=` + encodeURIComponent('Home spots are for active monthly members.'));
    const target = st.mode === 'change' ? st.next : st.period;
    return P({ title: 'Home spot', active: '/coach/athletes', body: `<p><a href="/coach/athletes/${a.id}">← ${esc(a.name)}</a></p><h1>Home spot · ${esc(a.name)}</h1><p class="muted">As the owner you can set this any day. ${st.mode === 'change' ? 'It applies from next month (change window is open).' : 'It applies now and books the rest of this month.'}</p>${spotPicker({ a, st: { ...st, saved: st.current }, fill: await spotFill(db, target, a.id), action: `/coach/athletes/${a.id}/spot`, owner: true })}` });
  }
  const m = path.match(/^\/coach\/athletes\/(\d+)$/);
  if (m) return athleteDetail(db, P, +m[1], isOwner, q.get('pay') === '1', env, isOwner ? +(q.get('give') || 0) : 0);
  return redirect('/coach');
}

// Day list: every athlete coming in on one day, by hour. Any date, with arrows.
async function dayList(db, P, date, isOwner) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = nowLocal().date;
  const [rows, closures] = await Promise.all([
    all(db, `SELECT b.id, b.hour, b.status, b.source, b.routine_id, b.coach, b.confirmed_at, b.confirmed_by, b.athlete_id, a.name, a.age, a.level, a.status AS mstatus, a.plan, a.online,
      COALESCE(u.name, '') AS parent, COALESCE(u.phone, a.phone) AS phone,
      (SELECT COUNT(*) FROM bookings x WHERE x.athlete_id = b.athlete_id AND x.status = 'attended' AND x.date < b.date) AS before,
      (SELECT COUNT(*) FROM bookings x WHERE x.athlete_id = b.athlete_id AND x.period = b.period AND x.status IN ('booked','attended','no_show','late_cancel') AND (x.date < b.date OR (x.date = b.date AND x.hour <= b.hour))) AS nth,
      a.period AS paid_period, b.period AS bperiod, a.rc_until, a.perf_until, a.single_credits,
      (SELECT COUNT(*) FROM grades g WHERE g.athlete_id = b.athlete_id AND g.period = b.period) AS graded,
      (SELECT COUNT(*) FROM pay_requests p WHERE p.athlete_id = b.athlete_id AND p.confirmed_at IS NULL AND p.declined_at IS NULL) AS pending_pay,
      (SELECT COUNT(*) FROM notes n WHERE n.athlete_id = b.athlete_id AND n.date = b.date) AS noted,
      (SELECT MAX(r.date) FROM rapsodo r WHERE r.athlete_id = b.athlete_id) AS last_test,
      (SELECT n.worked_on FROM notes n WHERE n.athlete_id = b.athlete_id AND n.date < b.date ORDER BY n.date DESC, n.id DESC LIMIT 1) AS last_focus,
      (SELECT COUNT(*) FROM flags f WHERE f.athlete_id = b.athlete_id AND f.resolved_at IS NULL) AS open_flags
      FROM bookings b JOIN athletes a ON a.id = b.athlete_id LEFT JOIN users u ON u.id = a.parent_id
      WHERE b.date = ? AND b.status IN ('booked','attended','no_show') ORDER BY b.hour, a.name`, date).catch(() => all(db, `SELECT b.id, b.hour, b.status, b.source, b.athlete_id, a.name, a.age, a.level, a.status AS mstatus, a.plan, COALESCE(u.name, '') AS parent, COALESCE(u.phone, a.phone) AS phone, 0 AS before, 0 AS nth FROM bookings b JOIN athletes a ON a.id = b.athlete_id LEFT JOIN users u ON u.id = a.parent_id WHERE b.date = ? AND b.status IN ('booked','attended','no_show') ORDER BY b.hour, a.name`, date)),
    all(db, 'SELECT * FROM closures WHERE date = ?', date),
  ]);
  const hrs = hoursFor(date);
  const allDay = closures.find((c) => c.hour == null && c.spots == null);
  const byHour = {};
  for (const r of rows) (byHour[r.hour] ||= []).push(r);
  const pill = (r) => r.status === 'attended' ? '<span class="pill active">Done</span>' : r.status === 'no_show' ? '<span class="pill">No-show</span>' : '';
  const now = nowLocal();
  const isPast = (r) => date < now.date || (date === now.date && r.hour < now.hour);
  const tag = (t, cls = '', href = '') => href ? `<a class="dl-tag ${cls}" href="${href}">${t}</a>` : `<span class="dl-tag ${cls}">${t}</span>`;
  const nextDue = (period) => { const [y, m] = period.split('-').map(Number); return formatDate(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, { month: 'short', day: 'numeric' }); };
  const reportDue = (r) => r.rc_until && r.rc_until >= date && !r.graded;
  const tags = (r) => {
    const t = [], A = `/coach/athletes/${r.athlete_id}`;
    if (r.before === 0) t.push(tag('First session', 'new'));
    if (r.status === 'booked' && !isPast(r)) t.push(r.confirmed_at ? tag('Confirmed ✓', 'ok') : tag('Not confirmed', 'warn'));
    if (isOwner && r.mstatus === 'Active Member') t.push(r.paid_period && r.paid_period >= r.bperiod ? tag(`Paid · ${nextDue(r.paid_period)}`, 'ok') : tag(r.pending_pay ? 'Payment pending' : 'Payment due', 'bad', '/coach'));
    else if (isOwner && r.pending_pay) t.push(tag('Payment pending', 'bad', '/coach'));
    if (reportDue(r)) t.push(tag('Report due', 'warn', '/coach/grades'));
    if (isPast(r) && r.status !== 'no_show' && !r.noted) t.push(tag('Note needed', 'warn', `/coach/quick?b=${r.id}`));
    if (r.perf_until && r.perf_until >= date && (!r.last_test || r.last_test < addDays(date, -30))) t.push(tag('Test due', 'warn', A + '#data'));
    if (r.open_flags && isOwner) t.push(tag(`${r.open_flags} flag${r.open_flags > 1 ? 's' : ''}`, 'bad', A));
    return t.join('');
  };
  const RN = await routineNames(db, rows.map((r) => ({ id: r.id, routine_id: r.routine_id, athlete_id: r.athlete_id, date })));
  const kind = (r) => r.source === 'extra' ? 'Extra' : r.mstatus === 'Active Member' && r.plan ? `${r.nth} of ${r.plan}` : r.mstatus === 'Session by Session' ? 'Single' : '';
  const askText = (r) => `Hi ${String(r.parent || '').split(' ')[0]}, this is JC Hitting Performance. Can you confirm ${String(r.name).split(' ')[0]}'s session on ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })} at ${formatHour(r.hour)}? You can tap Confirm in the portal or reply here. Thank you! ⚾`;
  const confirmActions = (r) => r.status !== 'booked' || r.confirmed_at || isPast(r) ? '' : `<form class="inline" method="post" action="/coach/bookings/${r.id}/confirm"><button class="dl-tag dl-btn">Confirm</button></form>${isOwner && r.phone ? `<a class="dl-tag dl-btn" href="sms:${esc(String(r.phone).replace(/[^\d+]/g, ''))}?&body=${encodeURIComponent(askText(r))}">Text</a>` : ''}`;
  const row = (r) => `<div class="dl-row"><div class="dl-main"><a href="/coach/athletes/${r.athlete_id}"><b>${esc(r.name)}</b></a> ${pill(r)}<div class="dl-sub">${[r.age ? `${r.age} yrs` : '', esc(r.level || ''), kind(r)].filter(Boolean).join(' · ')}${r.coach || RN[r.id] ? `<br><span style="color:#60C9E7">${[r.coach ? `Coach ${esc(r.coach)}` : '', RN[r.id] ? `Routine: ${esc(RN[r.id])}` : ''].filter(Boolean).join(' · ')}</span>` : ''}${isOwner && (r.parent || r.phone) ? ` · ${esc(r.parent)}${r.phone ? ` <a href="tel:${esc(String(r.phone).replace(/[^\d+]/g, ''))}">${esc(r.phone)}</a>` : ''}` : ''}</div>${r.last_focus ? `<div class="dl-last">Last time: ${esc(String(r.last_focus).slice(0, 120))}</div>` : ''}</div><div class="dl-tags">${tags(r)}${confirmActions(r)}</div></div>`;
  const blocks = (allDay || !hrs.length) ? `<div class="card"><p class="muted" style="margin:0">Closed${allDay && allDay.reason ? `: ${esc(allDay.reason)}` : ''}.</p></div>`
    : hrs.map((h) => { const list = byHour[h] || []; const closed = closures.find((c) => c.hour === h && c.spots == null); return `<div class="dl-hour"><div class="dl-h"><b>${formatHour(h)}</b><span>${closed ? 'Closed' : `${list.length} / ${CAPACITY}`}</span></div>${list.length ? list.map(row).join('') : `<div class="dl-empty">${closed ? '' : 'Open'}</div>`}</div>`; }).join('');
  const prev = addDays(date, -1), next = addDays(date, 1), today = nowLocal().date;
  const firsts = rows.filter((r) => r.before === 0).length;
  const due = { conf: rows.filter((r) => r.status === 'booked' && !isPast(r) && !r.confirmed_at).length, pay: !isOwner ? 0 : rows.filter((r) => r.mstatus === 'Active Member' && !(r.paid_period && r.paid_period >= r.bperiod)).length, rep: rows.filter(reportDue).length, note: rows.filter((r) => isPast(r) && r.status !== 'no_show' && !r.noted).length };
  return P({ title: 'Day list', active: '/coach', body: `<style>
.dl-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 14px}.dl-nav input{width:auto;padding:8px 10px}
.dl-hour{background:#0d1116;border:1px solid #1e242b;border-radius:14px;margin-bottom:10px;overflow:hidden}.dl-h{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:#0f2530;border-bottom:1px solid #1f4a5c}.dl-h b{font:700 18px Oswald,sans-serif}.dl-h span{color:#a8b3bd;font-size:14px}
.dl-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid #1e242b}.dl-row:first-of-type{border-top:0}.dl-sub{color:#a8b3bd;font-size:13px;margin-top:2px}.dl-tags{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.dl-tag{font-size:12px;border:1px solid #2a323b;border-radius:999px;padding:3px 9px;color:#c9d2da;white-space:nowrap}.dl-tag.new,.dl-tag.ok{border-color:#3fb27f;color:#4cd28a}.dl-tag.warn{border-color:#8a6a1c;color:#f2c14e}.dl-tag.bad{border-color:#7a2e2e;color:#ef7d7d}a.dl-tag{text-decoration:none}.dl-btn{background:#16303a;border-color:#2b5666;color:#9fe3f5;cursor:pointer;font-family:inherit;font-size:12px;line-height:inherit}@media print{.dl-btn{display:none}}.dl-last{font-size:13px;color:#dfe8eb;margin-top:4px}.dl-key{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}.dl-empty{padding:8px 14px;color:#5d6873;font-size:14px}
@media print{header,nav,.dl-nav,.no-print{display:none!important}body{background:#fff;color:#000}.dl-hour{border-color:#999}.dl-h{background:#eee}}
</style>
<h1>Day list</h1>
<p class="muted" style="margin:0">${formatDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · <b style="color:#fff">${rows.length}</b> athlete${rows.length === 1 ? '' : 's'}${firsts ? ` · ${firsts} first session${firsts === 1 ? '' : 's'}` : ''}</p>
<form class="dl-nav" method="get" action="/coach/day"><a class="btn small ghost" href="/coach/day?d=${prev}" aria-label="Previous day">‹</a>${date !== today ? `<a class="btn small ghost" href="/coach/day">Today</a>` : ''}<a class="btn small ghost" href="/coach/day?d=${next}" aria-label="Next day">›</a><input type="date" name="d" value="${date}" onchange="this.form.submit()" aria-label="Pick a day"><button type="button" class="btn small ghost no-print" onclick="window.print()">Print</button></form>
${due.conf || due.pay || due.rep || due.note ? `<div class="dl-key">${due.conf ? `<span class="dl-tag warn">${due.conf} not confirmed</span>` : ''}${due.rep ? `<span class="dl-tag warn">${due.rep} report${due.rep > 1 ? 's' : ''} due</span>` : ''}${due.note ? `<span class="dl-tag warn">${due.note} note${due.note > 1 ? 's' : ''} to write</span>` : ''}${due.pay ? `<span class="dl-tag bad">${due.pay} payment${due.pay > 1 ? 's' : ''} due</span>` : ''}</div>` : ''}
${blocks}` });
}

async function overview(db, P, isOwner, user) {
  const today = nowLocal().date;
  const [seen, rows, closures, oc, fresh, alertsHtml, pendingHtml, listsHtml, todo] = await Promise.all([
    seenAt(db, user),
    all(db, "SELECT b.*, a.name, a.level, a.online FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended','no_show') ORDER BY b.hour, a.name", today),
    all(db, 'SELECT * FROM closures WHERE date = ?', today),
    onlineCounts(db),
    isOwner ? all(db, 'SELECT a.*, u.name AS parent, u.phone FROM athletes a JOIN users u ON u.id = a.parent_id WHERE a.reviewed = 0 ORDER BY a.id DESC LIMIT 20') : [],
    bookingAlertsCard(db, user),
    isOwner ? (async () => { await maybeCloseWeek(db); return (await weekOwnerCard(db)) + (await freeOwnerCard(db)) + (await movesWatchCard(db)) + (await resetRequestsCard(db)) + (await pendingList(db, 'today')); })() : '',
    todayLists(db, isOwner),
    todoSections(db, isOwner),
  ]);
  const byHour = {};
  for (const r of rows) (byHour[r.hour] ||= []).push(r);
  const allDay = closures.find((c) => c.hour == null && c.spots == null);
  const blk = (h) => Math.min(CAPACITY, closures.filter((c) => c.hour === h && c.spots != null).reduce((n, c) => n + c.spots, 0));
  const hrs = hoursFor(today);
  const hourHtml = hrs.map((h) => {
    const list = byHour[h] || [];
    const closed = allDay || closures.find((c) => c.hour === h && c.spots == null);
    return `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${formatHour(h)}</h3><span class="muted">${closed ? 'Closed' : `${list.length + blk(h)} / ${CAPACITY}${blk(h) ? ` · ${blk(h)} blocked` : ''}`}</span></div>
${list.map((b) => `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding-top:10px;margin-top:10px"><span><a href="/coach/athletes/${b.athlete_id}">${esc(b.name)}</a>${todo.needPlanIds.has(b.athlete_id) ? ` <a class="pill" style="border-color:#e0a03a;color:#e0a03a" href="/coach/athletes/${b.athlete_id}#plan">Needs plan</a>` : ''}${seen && b.created_at > seen ? ' <span class="pill new">New</span>' : ''}${b.level ? ` <span class="muted">· ${esc(b.level)}</span>` : ''}</span>
<div class="row">${b.status === 'booked' ? `<a class="btn small" href="/coach/quick?b=${b.id}">✓ Done</a><form class="inline" method="post" action="/coach/bookings/${b.id}/no_show"><input type="hidden" name="back" value="today"><button class="btn small ghost">No-show</button></form>` : `<span class="muted">${esc(b.status.replace('_', ' '))}</span>`}</div></div>`).join('') || (closed ? '' : '<p class="muted" style="margin:10px 0 0">Open</p>')}</div>`;
  }).join('');
  return P({ title: 'Today', active: '/coach', body: `
<h1>Today</h1>
<p class="muted">${formatDate(today, { weekday: 'long', month: 'long', day: 'numeric' })} · ${rows.length} athlete${rows.length === 1 ? '' : 's'} booked</p>
<div class="row" style="margin-bottom:16px"><a class="btn small${todo.count ? '' : ' ghost'}" href="/coach/todo">To do${todo.count ? ` · ${todo.count}` : ' ✓'}</a><a class="btn small ghost" href="/coach/schedule">Schedule</a><a class="btn small ghost" href="/coach/day">Day list</a><a class="btn small" href="/coach/plans">Plans</a><a class="btn small ghost" href="/coach/screen">Screen</a><a class="btn small ghost" href="/coach/tests">Test day</a><a class="btn small ghost" href="/coach/grades">Grade the month</a><a class="btn small ghost" href="/coach/online">Online</a></div>
${oc.review || oc.messages ? `<div class="alert"><a href="/coach/online">Online: ${oc.review} video${oc.review === 1 ? '' : 's'} to review · ${oc.messages} new message${oc.messages === 1 ? '' : 's'}</a></div>` : ''}
${alertsHtml}${pendingHtml}${listsHtml}
${fresh.length ? `<div class="card"><h2>New sign-ups</h2><div class="scroll"><table><thead><tr><th>Athlete</th><th>Parent</th><th>Status</th></tr></thead><tbody>${fresh.map((a) => `<tr><td><a href="/coach/athletes/${a.id}">${esc(a.name)}</a>${a.age ? ` <span class="muted">(${a.age})</span>` : ''}</td><td>${esc(a.parent)}<br><span class="muted">${esc(a.phone || '')}</span></td><td>${statusPill(a.status)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
${hrs.length ? hourHtml : '<p class="muted">Closed today.</p>'}
<p class="muted" style="font-size:14px">Tap ✓ Done after each session: a few taps and the note goes to the family. <a href="/coach/schedule">Other days →</a></p>` });
}

async function athleteList(db, P, q, isOwner) {
  const s = q.get('s') || '', term = (q.get('q') || '').trim();
  let sql = 'SELECT a.*, u.name AS parent, COALESCE(u.phone, a.phone) AS phone, u.email FROM athletes a LEFT JOIN users u ON u.id = a.parent_id WHERE 1=1';
  const args = [];
  if (STATUSES.includes(s)) { sql += ' AND a.status = ?'; args.push(s); }
  const digits = term.replace(/\D/g, '').slice(-10);
  if (term) { sql += isOwner ? ' AND (a.name LIKE ? OR u.name LIKE ? OR u.phone LIKE ? OR (? <> \'\' AND a.phone_digits LIKE ?))' : ' AND a.name LIKE ?'; args.push(...(isOwner ? [`%${term}%`, `%${term}%`, `%${term}%`, digits.length >= 3 ? digits : '', `%${digits}%`] : [`%${term}%`])); }
  const rows = await all(db, sql + ' ORDER BY a.name LIMIT 1500', ...args);
  const period = currentPeriod();
  const used = Object.fromEntries((await all(db, "SELECT athlete_id, COUNT(*) AS n FROM bookings WHERE period = ? AND source IN ('plan','extra') AND status IN ('booked','attended','late_cancel','no_show') GROUP BY athlete_id", period)).map((r) => [r.athlete_id, r.n]));
  const filt = ['', ...STATUSES].map((x) => `<a class="btn small ${x === s ? '' : 'ghost'}" href="/coach/athletes?s=${encodeURIComponent(x)}">${x || 'All'}</a>`).join('');
  return P({ title: 'Athletes', active: '/coach/athletes', body: `
${isOwner ? `<div class="row" style="margin-bottom:8px;align-items:center"><h1 style="margin:0;flex:1">Athletes</h1><a class="btn small" href="/coach/athletes/new">+ Add athlete</a><a class="btn small ghost" href="/coach/athletes/import">Import CSV</a></div><div class="row" style="margin-bottom:12px"><a class="btn small" href="/coach/athletes">Roster</a><a class="btn small ghost" href="/coach/athletes?view=contacts">Contacts</a></div>` : '<h1>Athletes</h1>'}
<form class="row" method="get" style="margin-bottom:12px"><input type="hidden" name="s" value="${esc(s)}"><input name="q" placeholder="${isOwner ? 'Search athlete, parent or phone' : 'Search athlete'}" value="${esc(term)}" style="flex:1;min-width:200px"><button class="btn small">Search</button></form>
<div class="row" style="margin-bottom:16px">${filt}</div>
<div class="card scroll"><table><thead><tr><th>Athlete</th>${isOwner ? '<th>Parent</th>' : '<th>Level</th>'}<th>Status</th><th>Plan</th><th>Left</th></tr></thead><tbody>
${rows.map((a) => {
    const left = (a.status === 'Active Member' && a.period === period ? Math.max(0, a.sessions_allowed + a.extra_credits - (used[a.id] || 0)) : 0) + a.single_credits;
    return `<tr><td><a href="/coach/athletes/${a.id}">${esc(a.name)}</a>${a.facility ? ' <span title="Facility client">⚾</span>' : ''}</td>${isOwner ? `<td>${a.parent_id ? esc(a.parent) : '<span class="muted">No portal account</span>'}<br><span class="muted">${esc(a.phone || '')}</span></td>` : `<td class="muted">${esc(a.level || '')}</td>`}<td>${statusPill(a.status, a.reviewed)}${onlinePill(a)}${coachAddonPills(a)}</td><td>${a.plan ? a.plan + ' / mo' : '—'}</td><td>${left}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="muted">No athletes yet.</td></tr>'}
</tbody></table></div><p class="muted">${rows.length} athlete${rows.length === 1 ? '' : 's'}</p>` });
}

async function athleteDetail(db, P, id, isOwner, openPay = false, env = {}, give = 0) {
  const a = await one(db, 'SELECT a.*, u.name AS parent, u.phone AS parent_phone, u.email, u.heard_from, u.report_lang FROM athletes a LEFT JOIN users u ON u.id = a.parent_id WHERE a.id = ?', id);
  if (a) a.contact_phone = a.parent_phone || a.phone || '';
  if (!a) return redirect('/coach/athletes');
  const [bal, bookings, notes, doneRow, S] = await Promise.all([
    sessionBalance(db, a),
    all(db, 'SELECT * FROM bookings WHERE athlete_id = ? ORDER BY date DESC, hour DESC LIMIT 30', id),
    all(db, 'SELECT * FROM notes WHERE athlete_id = ? ORDER BY date DESC, id DESC LIMIT 30', id),
    one(db, "SELECT COUNT(*) AS n FROM bookings WHERE athlete_id = ? AND status = 'attended'", id),
    coachSections(db, a, isOwner),
  ]);
  const doneAll = doneRow.n;
  const today = nowLocal().date, period = currentPeriod();
  const todays = bookings.find((b) => b.date === today && b.status === 'booked');
  const next = [...bookings].reverse().find((b) => b.status === 'booked' && b.date >= today);
  const doneMonth = bookings.filter((b) => b.period === period && b.status === 'attended').length;
  const noteHref = todays ? `/coach/quick?b=${todays.id}` : `/coach/quick?a=${a.id}`;
  const meta = [a.age ? `Age ${a.age}` : '', a.grad_year ? `Class of ${a.grad_year}` : '', a.bats ? `Bats ${a.bats === 'R' ? 'R' : a.bats === 'L' ? 'L' : 'S'}` : '', esc(a.level || '')].filter(Boolean).join(' · ');

  const phone = String(a.contact_phone || '').replace(/[^\d+]/g, '');
  const tagsH = [a.status === 'Active Member' ? '<span class="ah-t ok">Member</span>' : `<span class="ah-t">${esc(a.status)}</span>`, a.plan && a.status === 'Active Member' ? `<span class="ah-t">${a.plan} sessions / month</span>` : '', hasReport(a) ? '<span class="ah-t">Report card</span>' : '', hasPerf(a) ? '<span class="ah-t">Data</span>' : '', !a.reviewed ? '<span class="ah-t new">New</span>' : ''].join('');
  const header = `<style>.ah{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin:0 0 12px}.ah h1{margin:0;font:700 28px/1.1 Oswald,sans-serif;text-transform:uppercase}.ah-i{flex:1;min-width:220px}.ah-l{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px;font-size:13px;color:#a8b6bd}
.ah-t{font-size:12px;font-weight:700;border:1px solid #2a3a44;border-radius:999px;padding:3px 10px;color:#fff;white-space:nowrap}.ah-t.ok{color:#4cd28a;border-color:#1f5a3c}.ah-t.new{color:#cdbdf5;border-color:#4b3f7a}
.ah-b{display:flex;gap:8px;flex-wrap:wrap}.ah-b a,.ah-b button{display:inline-flex;align-items:center;min-height:42px;padding:0 14px;border-radius:10px;border:1px solid #2a3a44;color:#fff;background:none;text-decoration:none;font:700 14px Inter,sans-serif;cursor:pointer}.ah-b .p{background:#60C9E7;border-color:#60C9E7;color:#000}</style>
<p style="margin:0 0 10px"><a href="/coach/athletes">← Players</a></p><div class="ah">${avatar(a, 56, true)}<div class="ah-i"><h1>${esc(a.name)}</h1><div class="ah-l">${tagsH}<span>${meta}${meta ? ' · ' : ''}${a.media_consent ? 'OK to post' : 'No photo consent'}</span></div></div>
<div class="ah-b"><a class="p" href="${noteHref}">✓ Session note</a><a href="/coach/schedule">Book session</a>${isOwner ? `<button type="button" data-go="payments">Record payment</button>${phone ? `<a href="sms:${esc(phone)}">Text parent</a>` : ''}` : ''}</div></div>${photoRemove(a)}${photoScript}`;

  const notesList = notes.length ? `<div class="nl">${notes.map((n, i) => `<details${i === 0 ? ' open' : ''}><summary><div><b>${formatDate(n.date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>${n.coach ? ` <span class="muted" style="font-size:14px">· ${esc(n.coach)}</span>` : ''}<small>${esc(n.worked_on || n.cues || '')}</small></div></summary><div class="nb">
${n.worked_on ? `<p><b>Worked on:</b> ${esc(n.worked_on)}</p>` : ''}${n.cues ? `<p><b>Cue:</b> ${esc(n.cues)}</p>` : ''}${n.homework ? `<p><b>Homework:</b> ${esc(n.homework)}</p>` : ''}${n.video_url ? `<p><a href="${esc(n.video_url)}" target="_blank" rel="noopener">Watch video</a></p>` : ''}</div></details>`).join('')}</div>` : '<p class="muted" style="margin:0">No notes yet.</p>';

  const todo = [S.needsBlueprint && a.status === 'Active Member' ? ['plan', 'Write the swing blueprint', 'Takes a minute with the tap suggestions'] : null, S.needsGrades ? ['report', `Grade ${formatDate(period + '-01', { month: 'long' })}`, 'Pre-filled from last month'] : null].filter(Boolean);
  const overview = `${todo.map(([t, h, s]) => `<button class="jump" data-go="${t}" style="border-color:#5a4b1c;background:#17140a"><div><b>${h}</b><br><span>${s}</span></div></button>`).join('')}<div style="height:${todo.length ? 10 : 0}px"></div>
${await overviewCards(db, a, bal, isOwner, isOwner ? ownerPlanBox(a, bal).replace('<div class="card">', '<div class="ov-c">') : '')}
${notes[0] ? `<button class="jump" data-go="notes"><div><b>Last note · ${formatDate(notes[0].date, { month: 'short', day: 'numeric' })}</b><br><span>${esc((notes[0].worked_on || notes[0].cues || '').slice(0, 90))}</span></div></button>` : ''}`;

  const vidCard = await coachVideosCard(env, db, a);
  const notesTab = `${a.report_lang === 'es' ? ES_NOTE : ''}<a class="btn" style="width:100%;text-align:center;margin-bottom:12px" href="${noteHref}">✓ Quick session note</a>${vidCard}
<details class="card"><summary style="cursor:pointer;font-weight:600">${a.online ? 'Full note or video review' : 'Write a full note instead'}</summary>
<form method="post" action="/coach/athletes/${a.id}/note">${todays ? `<input type="hidden" name="booking_id" value="${todays.id}">` : ''}
<label for="date">Date</label><input id="date" name="date" type="date" value="${today}">
<label for="worked_on">What we worked on</label><textarea id="worked_on" name="worked_on"></textarea>
<label for="cues">Cues</label><input id="cues" name="cues">
<label for="homework">Homework drills</label><input id="homework" name="homework">
<label for="video_url">Video link (optional)${a.status === 'Active Member' || a.online ? '' : ' <span class="muted" style="font-weight:400">· pay-as-you-go families don\'t see videos</span>'}</label><input id="video_url" name="video_url" type="url" placeholder="https://">
<div style="margin-top:16px"><button class="btn">Save note</button></div></form></details>
<div class="card"><h2>Notes</h2>${notesList}</div>
<details class="card"><summary style="cursor:pointer;font-weight:600">Session history (${bookings.length})</summary><div class="scroll"><table><tbody>${bookings.map((b) => `<tr><td>${formatDate(b.date)}</td><td>${formatHour(b.hour)}</td><td>${esc(b.status.replace('_', ' '))}</td><td class="muted">${esc(b.source)}</td></tr>`).join('') || '<tr><td class="muted">No sessions yet.</td></tr>'}</tbody></table></div></details>`;

  const planTab = `${a.online ? '' : `${await playerRoutineCard(db, a)}${await planEditor(db, a)}<details class="card"><summary style="cursor:pointer;font-weight:600">Monthly notes (old plan box)</summary><p class="muted" style="font-size:14px">Pick a template, adjust, save. The family sees it on their portal.${a.status === 'Active Member' ? '' : ' Pay-as-you-go athletes don\'t see it.'}</p>
<form method="post" action="/coach/athletes/${a.id}/routine">${await templatePicker(db)}<label>Plan</label><textarea name="routine" rows="8" placeholder="This month's focus, drills, reps…">${esc(a.routine || '')}</textarea><div style="margin-top:10px"><button class="btn small">Save training plan</button></div></form>${a.routine_updated ? `<p class="muted" style="font-size:13px;margin-bottom:0">Updated ${formatDate(a.routine_updated)}</p>` : ''}</details>`}${S.bpHtml}`;

  const account = isOwner ? `${a.parent_id ? `<div class="card"><h2>Parent</h2><div class="sumrow"><b>${esc(a.parent)}</b><span><a href="sms:${esc(a.contact_phone)}">Text</a> · <a href="tel:${esc(a.contact_phone)}">Call</a></span></div><div class="sumrow"><span class="muted">${esc(a.contact_phone)}</span><a href="mailto:${esc(a.email)}">${esc(a.email)}</a></div>${a.heard_from ? `<p class="muted" style="font-size:13px;margin:8px 0 0">Heard about us: ${esc(a.heard_from)}${a.dob ? ` · Born ${esc(a.dob)}` : ''}</p>` : ''}</div>` : `<div class="card"><h2>Family</h2><p class="muted" style="margin:0">No portal account yet. ${a.contact_phone ? `<a href="sms:${esc(a.contact_phone)}">Text</a> · <a href="tel:${esc(a.contact_phone)}">Call</a> ${esc(a.contact_phone)}` : 'Add a phone below.'}</p></div>`}
${crmCard(a, `/coach/athletes/${a.id}`)}
<details class="card" style="border-color:#4a1f1f"><summary style="cursor:pointer;color:#e57373;font-weight:600">Delete athlete</summary>
<p class="muted" style="font-size:14px">For spam or test sign-ups. Deletes ${esc(a.name)} and all their sessions, notes and videos${a.parent_id ? ', and the parent account if it has no other athletes' : ''}. This can't be undone. Athletes with payment history can't be deleted; set them to Inactive instead.</p>
<form method="post" action="/coach/athletes/${a.id}/delete" onsubmit="return confirm('Delete this athlete for good? This cannot be undone.')"><label>Type DELETE to confirm</label><input name="confirm" autocomplete="off" placeholder="DELETE" style="max-width:200px"><div style="margin-top:10px"><button class="btn small" style="background:#b3261e;border-color:#b3261e;color:#fff">Delete for good</button></div></form></details>
${comparePlayerCard(a)}<div class="card"><h2>Plan &amp; status</h2><div class="sumrow"><span>${a.plan ? `${a.plan} sessions / month${a.cancel_at ? ` · ends ${esc(a.cancel_at)}` : ''}` : 'No plan'}</span><span class="muted">${bal.total} left to book</span></div>
${await (async () => { const sp = await spotsOf(db, a.id); return `<div class="sumrow"><span>Home spot</span><span>${sp.length ? esc(spotsText(sp)) : '<span class="muted">None yet</span>'} · <a href="/coach/athletes/${a.id}/spot">${sp.length ? 'Change' : 'Set'}</a></span></div>`; })()}
<form method="post" action="/coach/athletes/${a.id}/credit" onsubmit="return confirm('Add 1 single session (paid in cash)?')" style="margin:10px 0"><button class="btn small ghost">+1 session (paid in person)</button></form>
<form method="post" action="/coach/athletes/${a.id}/status" class="row"><select name="status" style="flex:1">${STATUSES.map((s) => `<option ${s === a.status ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn small">Save</button></form>
<p class="muted" style="font-size:13px">Status updates automatically with payments. Change it only for special cases.</p>
${a.reviewed ? '' : `<form method="post" action="/coach/athletes/${a.id}/reviewed"><button class="btn small">Mark as reviewed</button></form>`}</div>
` : '';
  const payTab = isOwner ? await ownerPayTab(db, a, bal, openPay) : '';
  const onlineTab = isOwner || a.online ? `<div id="online">${await coachOnlineCard(db, a, isOwner)}</div>` : '';

  const freeDone = a.status !== 'Active Member' && await one(db, "SELECT id FROM bookings WHERE athlete_id = ? AND source = 'free' AND status IN ('booked','attended','no_show','late_cancel') LIMIT 1", a.id);
  return P({ title: a.name, active: '/coach/athletes', body: UI_CSS + COACH_UI_CSS + header + (freeDone ? sendPlanForm(a) : '') + tabsShell(`c${a.id}`, [
    { id: 'overview', label: 'Overview', html: (isOwner ? OWNERPAY_CSS : '') + R_CSS + overview, dot: S.flagCount > 0 },
    { id: 'plan', label: 'Plan', html: planTab, dot: S.needsBlueprint && a.status === 'Active Member' },
    { id: 'sessions', label: 'Sessions', html: await sessionsTab(db, a, bal, { isOwner, give }) },
    { id: 'progress', label: 'Progress', html: (await progressTab(db, a, { report: true, perf: true })) + `${PT_CSS}<div id="sec-report"><h2 class="pt-h">Goals &amp; grades</h2>${S.reportHtml}${await reportVideoCard(env, db, a, currentPeriod(), formatDate(currentPeriod() + '-01', { month: 'long', year: 'numeric' }))}</div><div id="sec-data"><h2 class="pt-h">Test numbers</h2>${S.dataHtml}</div>`, dot: S.needsGrades },
    { id: 'payments', label: 'Payments', html: payTab },
    { id: 'notes', label: 'Notes & videos', html: notesTab },
    { id: 'online', label: 'Online', html: a.online ? onlineTab : '' },
    { id: 'permissions', label: 'Permissions', html: await permissionsTab(db, a, isOwner) },
    { id: 'account', label: 'Company only', html: (await companyOnlyTab(db, a, isOwner, S.flagsHtml)) + account + (a.online ? '' : onlineTab), dot: isOwner && !a.reviewed },
  ], openPay ? 'payments' : give ? 'sessions' : 'overview', openPay || !!give) + UI_JS });
}

async function schedule(db, P, date, isOwner, user, view) {
  view = ['day', 'week', 'month'].includes(view) ? view : 'week';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = nowLocal().date;
  const today = nowLocal().date;
  // Month calendar: Monday-first squares with each hour's x/4 and the athletes' names
  const first = date.slice(0, 8) + '01';
  const [yy, mm] = date.split('-').map(Number);
  const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const gridStart = mondayOf(first);
  const gridEnd = addDays(mondayOf(addDays(first, dim - 1)), 6);
  const cells = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) cells.push(d);
  const wMon = mondayOf(date);
  const wDays = [...Array(7)].map((_, i) => addDays(wMon, i)).filter((d, i) => i < 6 || hoursFor(d).length);
  // Every lookup this page needs, all at once
  const [seen, monthRows, monthClosed, rows, closures, wRows, wClosed, BLK] = await Promise.all([
    seenAt(db, user),
    all(db, "SELECT b.date, b.hour, b.created_at, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date BETWEEN ? AND ? AND b.status IN ('booked','attended','no_show') ORDER BY b.hour, a.name", gridStart, gridEnd),
    all(db, 'SELECT date, hour FROM closures WHERE date BETWEEN ? AND ? AND spots IS NULL', gridStart, gridEnd),
    all(db, "SELECT b.*, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date = ? AND b.status IN ('booked','attended','no_show') ORDER BY b.hour, a.name", date),
    all(db, 'SELECT * FROM closures WHERE date = ?', date),
    all(db, "SELECT b.id, b.date, b.hour, b.status, b.created_at, b.athlete_id, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date BETWEEN ? AND ? AND b.status IN ('booked','attended','no_show') ORDER BY a.name", wDays[0], wDays[wDays.length - 1]),
    all(db, 'SELECT date, hour FROM closures WHERE date BETWEEN ? AND ? AND spots IS NULL', wDays[0], wDays[wDays.length - 1]),
    blockedMap(db, gridStart < wDays[0] ? gridStart : wDays[0], gridEnd > wDays[wDays.length - 1] ? gridEnd : wDays[wDays.length - 1]),
  ]);
  const byDay = {};
  for (const r of monthRows) ((byDay[r.date] ||= {})[r.hour] ||= []).push(r);
  const prevMonth = mm === 1 ? `${yy - 1}-12-01` : `${yy}-${String(mm - 1).padStart(2, '0')}-01`;
  const nextMonth = mm === 12 ? `${yy + 1}-01-01` : `${yy}-${String(mm + 1).padStart(2, '0')}-01`;
  const fillCls = (n) => (n >= CAPACITY ? 'f4' : n >= CAPACITY - 1 ? 'f3' : 'f1');
  const firstName = (n) => String(n).split(' ')[0];
  const monthTotal = monthRows.filter((r) => r.date.slice(0, 7) === date.slice(0, 7)).length;
  const strip = `<style>
.calh{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 10px}.calh h2{margin:0}.calh .ar{font-size:22px;padding:6px 14px}
.cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:6px}
.cal .wd{text-align:center;font-size:11px;color:#a8b3bd;text-transform:uppercase;letter-spacing:1px;padding:2px 0}
.cal a.d{display:flex;flex-direction:column;min-height:64px;background:#0d1014;border:1px solid #1e242b;border-radius:10px;padding:5px;color:#fff;text-decoration:none;position:relative;overflow:hidden;min-width:0}
.cal a.d.out{opacity:.35}.cal a.d.closed{background:#070809}.cal a.d.on{border-color:#60C9E7;box-shadow:0 0 0 2px #60C9E7 inset}.cal a.d.td .n{background:#60C9E7;color:#000;border-radius:6px;padding:0 5px}
.cal .n{font:700 16px Oswald,sans-serif;align-self:flex-start;line-height:1.3}
.cal .tot{font-size:11px;color:#a8b3bd;margin-top:auto}
.cal .bars{display:flex;gap:2px;margin-top:4px}.cal .bars i{flex:1;height:5px;border-radius:2px;background:#1e242b}.cal .bars i.f1{background:#2b8fae}.cal .bars i.f3{background:#e0a03a}.cal .bars i.f4{background:#e07a7a}
.cal .hl{display:none}.cal .nd{position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:#aab4ff}
.cal .cl{font-size:10px;color:#a8b3bd;margin-top:auto}
@media (min-width:700px){.cal{gap:6px}.cal a.d{min-height:118px;padding:7px}.cal .bars,.cal .tot{display:none}.cal .hl{display:block;margin-top:4px}
.cal .hl div{font-size:12.5px;line-height:1.3;margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cal .hl b{font-weight:700}.cal .hl .c{font-weight:700;padding:0 4px;border-radius:4px;margin-left:3px}
.cal .hl .c.f1{background:#0f2a33;color:#60C9E7}.cal .hl .c.f3{background:#2a2410;color:#f0d27a}.cal .hl .c.f4{background:#3a1416;color:#ffb4b4}.cal .hl span.nm{display:block;color:#c9d2da;overflow:hidden;text-overflow:ellipsis}}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#a8b3bd;margin:0 0 14px}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}
</style>
<div class="calh"><a class="btn small ghost ar" href="?v=month&date=${prevMonth}" aria-label="Previous month">‹</a><h2>${formatDate(first, { month: 'long', year: 'numeric' })}</h2><a class="btn small ghost ar" href="?v=month&date=${nextMonth}" aria-label="Next month">›</a></div>
<div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<div class="wd">${w}</div>`).join('')}
${cells.map((d) => {
    const hrsD = hoursFor(d), day = byDay[d] || {};
    const closedAll = !hrsD.length || monthClosed.some((c) => c.date === d && c.hour == null);
    const total = Object.values(day).reduce((n, l) => n + l.length, 0);
    const fresh = Object.values(day).some((l) => l.some((r) => seen && r.created_at > seen));
    const hoursWith = Object.keys(day).map(Number).sort((x, y) => x - y);
    const cls = ['d', d.slice(0, 7) !== date.slice(0, 7) ? 'out' : '', d === date ? 'on' : '', d === today ? 'td' : '', closedAll ? 'closed' : ''].filter(Boolean).join(' ');
    return `<a class="${cls}" href="?v=day&date=${d}"${d === date ? ' aria-current="date"' : ''} aria-label="${esc(formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' }))}: ${total} session${total === 1 ? '' : 's'}"><span class="n">${+d.slice(8)}</span>${fresh ? '<span class="nd"></span>' : ''}
${closedAll ? `<span class="cl">${hrsD.length ? 'Closed' : ''}</span>` : `<div class="bars">${hrsD.map((h) => `<i class="${day[h] ? fillCls(day[h].length) : ''}"></i>`).join('')}</div>${total ? `<span class="tot"><b style="color:#fff;font-size:13px">${total}</b></span>` : ''}
<div class="hl">${hoursWith.map((h) => `<div><b>${formatHour(h).replace(':00', '').replace(' ', '')}</b><span class="c ${fillCls(day[h].length)}">${day[h].length}/${CAPACITY}</span><span class="nm">${esc(day[h].map((r) => firstName(r.name)).join(', '))}</span></div>`).join('')}</div>`}</a>`;
  }).join('')}</div>
<div class="legend"><span><i style="background:#2b8fae"></i>Open spots</span><span><i style="background:#e0a03a"></i>${CAPACITY - 1}/${CAPACITY}</span><span><i style="background:#e07a7a"></i>Full</span><span><i style="background:#aab4ff;border-radius:50%"></i>New booking</span><span>${monthTotal} sessions this month</span></div>
`;
  const allDay = closures.find((c) => c.hour == null && c.spots == null);
  const hrs = hoursFor(date);
  const byHour = {};
  for (const r of rows) (byHour[r.hour] ||= []).push(r);
  const hourHtml = hrs.map((h) => {
    const list = byHour[h] || [];
    const closed = allDay || closures.find((c) => c.hour === h && c.spots == null);
    const bk = BLK[`${date}|${h}`] || 0;
    return `<div class="card" id="h${h}" style="scroll-margin-top:12px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${formatHour(h)}</h3><span class="muted">${closed ? 'Closed' : `${list.length + bk} / ${CAPACITY}${bk ? ` · ${bk} blocked` : ''}`}</span></div>
${list.map((b) => `<div class="row" style="justify-content:space-between;border-top:1px solid #1e242b;padding-top:10px;margin-top:10px"><a href="/coach/athletes/${b.athlete_id}">${esc(b.name)}</a>${seen && b.created_at > seen ? ' <span class="pill new">New</span>' : ''}
<div class="row">${b.status === 'booked' ? `<a class="btn small" href="/coach/quick?b=${b.id}">✓ Done</a><form class="inline" method="post" action="/coach/bookings/${b.id}/no_show"><button class="btn small ghost">No-show</button></form>${isOwner ? `<form class="inline" method="post" action="/coach/bookings/${b.id}/cancel" onsubmit="return confirm('Cancel and give the session back?')"><button class="btn small ghost">Cancel</button></form>` : ''}` : `<span class="muted">${esc(b.status.replace('_', ' '))}</span>`}</div></div>`).join('')}</div>`;
  }).join('');
  // ---- Week grid: days across, hours down, each hour a group with x/4 and names
  const wHours = [...new Set(wDays.flatMap((d) => hoursFor(d)))].sort((x, y) => x - y);
  const wk = {};
  for (const r of wRows) ((wk[r.date] ||= {})[r.hour] ||= []).push(r);
  const nowH = nowLocal().hour;
  const shortNm = (n) => { const p = String(n).trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
  const fc = (n) => (n >= CAPACITY ? 'f4' : n >= CAPACITY - 1 ? 'f3' : n ? 'f1' : 'f0');
  const weekHtml = `<style>
.wg{display:grid;grid-template-columns:42px repeat(${wDays.length},minmax(0,1fr));gap:3px;margin-bottom:12px}
.wg .dh{text-align:center;text-decoration:none;color:#c9d2da;padding:4px 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid #1e242b}.wg .dh b{display:block;font:600 20px Oswald,sans-serif;color:#fff;letter-spacing:0;margin:2px auto 0;width:34px;height:34px;line-height:34px;border-radius:50%}
.wg .dh.td b{background:#e5484d;color:#fff}.wg .dh.sel b{outline:2px solid #60C9E7}
.wg .tl{font-size:11px;color:#a8b3bd;text-align:right;padding:4px 4px 0 0;white-space:nowrap}
.wg .wc{display:block;min-height:46px;border-radius:7px;padding:4px 5px;text-decoration:none;color:#fff;border:1px solid #1e242b;border-left-width:3px;background:#0b0e12;overflow:hidden;position:relative;min-width:0}
.wg .wc.x{background:repeating-linear-gradient(135deg,#07080a 0 6px,#0b0d10 6px 12px);border-color:#121519}
.wg .wc.f0{border-left-color:#1e242b}.wg .wc.f1{background:#0f2a33;border-color:#1d4c5a;border-left-color:#60C9E7}.wg .wc.f3{background:#2a2410;border-color:#5a4b1c;border-left-color:#e0a03a}.wg .wc.f4{background:#3a1416;border-color:#6b2a2e;border-left-color:#e07a7a}
.wg .wc.past{opacity:.5}.wg .wc.now{box-shadow:0 -2px 0 #e5484d}
.wg .ct{font:700 12px Inter,sans-serif;color:#a8b3bd}.wg .f1 .ct{color:#60C9E7}.wg .f3 .ct{color:#f0d27a}.wg .f4 .ct{color:#ffb4b4}
.wg .nm{display:none;font-size:12px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wg .nm.new:before{content:"● ";color:#aab4ff;font-size:9px}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#a8b3bd;margin:0 0 14px}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}
@media (min-width:700px){.wg{gap:4px;grid-template-columns:54px repeat(${wDays.length},minmax(0,1fr))}.wg .nm{display:block}.wg .wc{min-height:78px;padding:5px 7px}}
</style>
<div class="wg"><div></div>${wDays.map((d) => `<a class="dh${d === today ? ' td' : ''}" href="?v=day&date=${d}">${formatDate(d, { weekday: 'short' })}<b>${+d.slice(8)}</b></a>`).join('')}
${wHours.map((h) => `<div class="tl">${formatHour(h).replace(':00', '')}</div>${wDays.map((d) => {
    const open = hoursFor(d).includes(h) && !wClosed.some((x) => x.date === d && (x.hour == null || x.hour === h));
    if (!open) return '<div class="wc x" aria-hidden="true"></div>';
    const list = (wk[d] || {})[h] || [];
    const past = d < today || (d === today && h < nowH);
    const bk = BLK[`${d}|${h}`] || 0;
    return `<a class="wc ${fc(list.length + bk)}${past ? ' past' : ''}${d === today && h === nowH ? ' now' : ''}" href="?v=day&date=${d}#h${h}" aria-label="${esc(formatDate(d, { weekday: 'long' }))} ${formatHour(h)}: ${list.length} of ${CAPACITY}${list.length ? ', ' + esc(list.map((x) => x.name).join(', ')) : ''}"><span class="ct">${list.length + bk}/${CAPACITY}${bk ? '<small style="display:block;font-size:10px;opacity:.8">' + bk + ' blocked</small>' : ''}</span>${list.map((x) => `<span class="nm${seen && x.created_at > seen ? ' new' : ''}">${esc(shortNm(x.name))}</span>`).join('')}</a>`;
  }).join('')}`).join('')}</div>
<div class="legend"><span><i style="background:#60C9E7"></i>Open spots</span><span><i style="background:#e0a03a"></i>${CAPACITY - 1}/${CAPACITY}</span><span><i style="background:#e07a7a"></i>Full</span><span><i style="background:#aab4ff;border-radius:50%"></i>New</span><span>${wRows.length} sessions this week</span></div>`;

  const seg = `<style>main{max-width:1240px}.segv{display:inline-flex;background:#0d1014;border:1px solid #1e242b;border-radius:999px;padding:3px;gap:2px}.segv a{padding:7px 16px;border-radius:999px;text-decoration:none;color:#c9d2da;font-weight:600;font-size:14px}.segv a.on{background:#2a323b;color:#fff}
.navh{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:14px 0 10px;flex-wrap:wrap}.navh h2{margin:0;font-size:24px}.navh .r{display:flex;gap:6px;align-items:center}.navh .r a.btn{padding:6px 12px}</style>
<div class="row" style="justify-content:space-between"><h1 style="margin:0">Schedule</h1><div class="segv">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, l]) => `<a href="?v=${k}&date=${date}" class="${view === k ? 'on' : ''}">${l}</a>`).join('')}</div></div>`;
  const step = view === 'day' ? 1 : 7;
  const wLast = wDays[wDays.length - 1];
  const title = view === 'day' ? formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }) : `${formatDate(wDays[0], { month: 'short', day: 'numeric' })} – ${wDays[0].slice(5, 7) === wLast.slice(5, 7) ? +wLast.slice(8) : formatDate(wLast, { month: 'short', day: 'numeric' })}, ${wDays[0].slice(0, 4)}`;
  const nav = view === 'month' ? '' : `<div class="navh"><h2 id="day">${title}</h2><div class="r"><a class="btn small ghost" href="?v=${view}&date=${addDays(date, -step)}" aria-label="Previous">‹</a>${(view === 'day' ? date !== today : mondayOf(today) !== wMon) ? `<a class="btn small ghost" href="?v=${view}&date=${today}">Today</a>` : ''}<a class="btn small ghost" href="?v=${view}&date=${addDays(date, step)}" aria-label="Next">›</a></div></div>
${view === 'day' ? `${weekHtml.slice(0, weekHtml.indexOf('</style>') + 8)}<div class="wg" style="grid-template-columns:repeat(${wDays.length},minmax(0,1fr));margin-bottom:14px">${wDays.map((d) => { const n = Object.values(wk[d] || {}).reduce((s, l) => s + l.length, 0); return `<a class="dh${d === today ? ' td' : ''}${d === date ? ' sel' : ''}" href="?v=day&date=${d}">${formatDate(d, { weekday: 'short' })}<b>${+d.slice(8)}</b><span style="font-size:11px;color:#60C9E7;text-transform:none">${n ? n + ' booked' : '&nbsp;'}</span></a>`; }).join('')}</div>` : ''}`;

  if (view !== 'day') return P({ title: 'Schedule', active: '/coach', body: `${seg}${view === 'month' ? `<div style="margin-top:14px">${strip}</div>` : nav + weekHtml}
<p class="muted" style="font-size:14px">Tap ${view === 'month' ? 'a day' : 'an hour'} to see the athletes and mark sessions done.</p>` });
  return P({ title: 'Schedule', active: '/coach', body: `${seg}
${nav}<script>if(location.hash){var t=document.querySelector(location.hash);if(t)t.scrollIntoView()}</script>
${hrs.length ? hourHtml : '<p class="muted">Closed this day.</p>'}
<form method="get" class="row" style="margin:4px 0 16px"><span class="muted" style="font-size:14px">Jump to a date</span><input type="date" name="date" value="${date}" onchange="this.form.submit()" style="max-width:200px"></form>
${closures.length ? `<div class="card"><h3>Closed &amp; blocked</h3>${closures.map((c) => `<div class="row" style="justify-content:space-between"><span>${c.hour == null ? 'All day' : formatHour(c.hour)}${c.spots ? ` · ${c.spots} place${c.spots === 1 ? '' : 's'} blocked` : ' · closed'}${c.reason ? ` · ${esc(c.reason)}` : ''}</span>${isOwner ? `<form class="inline" method="post" action="/coach/closures/${c.id}/delete"><button class="btn small ghost">${c.spots ? 'Unblock' : 'Reopen'}</button></form>` : ''}</div>`).join('')}</div>` : ''}
${hrs.length && isOwner ? `<div class="card"><h3>Close or block a time</h3><form method="post" action="/coach/closures" class="row"><input type="hidden" name="date" value="${date}"><select name="hour" style="max-width:160px"><option value="all">All day</option>${hrs.map((h) => `<option value="${h}">${formatHour(h)}</option>`).join('')}</select><select name="places" style="max-width:170px"><option value="0">Whole hour</option>${[...Array(CAPACITY - 1)].map((_, i) => `<option value="${i + 1}">Block ${i + 1} place${i ? 's' : ''}</option>`).join('')}</select><input name="reason" placeholder="Reason (private lesson, camp…)" style="flex:1;min-width:160px"><button class="btn small">Save</button></form><p class="muted" style="font-size:13px;margin-bottom:0">Blocking places keeps the hour open with fewer spots for parents.</p></div>` : ''}` });
}

async function settings(db, P, url, user, isOwner, owners, env = {}) {
  let token = await getSetting(db, 'calendar_token');
  if (!token) { token = randomToken(16); await setSetting(db, 'calendar_token', token); }
  const coaches = await all(db, 'SELECT name, email FROM users WHERE is_coach = 1 ORDER BY name');
  const feed = `${url.origin}/calendar/${token}.ics`;
  return P({ title: 'Settings', active: '/coach/settings', body: `
<h1>Settings</h1>
<div class="card"><h2>Apple Calendar</h2><p class="muted">Add every booking to your iPad calendar automatically. Tap the button, then <b>Subscribe</b>.</p>
<p><a class="btn" href="${esc(feed.replace(/^https?:/, 'webcal:'))}">Subscribe in Calendar</a></p><p class="muted" style="font-size:13px;word-break:break-all">${esc(feed)}</p></div>
${await notificationsCard(db, user)}
${isOwner ? `<div class="card"><h2>Email alerts</h2><p class="muted">New accounts, athletes, payments, cash/Zelle requests, renewals, cancellations and bookings are emailed to you.</p><form method="post" action="/coach/settings/test-email"><button class="btn ghost">Send test email</button></form></div>` : ''}
${isOwner ? `<div class="card"><h2>Coaches</h2><p class="muted" style="font-size:14px">Only coaches on this list can open the coach page.${isOwner ? ' Only you can add or remove coaches.' : ''}</p>
<div style="display:flex;flex-direction:column;gap:8px;margin:12px 0">${coaches.map((c) => `<div class="row" style="justify-content:space-between;align-items:center;border-bottom:1px solid #1e242b;padding:8px 0"><span>${esc(c.name)} · <span class="muted">${esc(c.email)}</span>${owners.includes(c.email) ? ' <span class="muted">(owner)</span>' : ''}</span>${isOwner && !owners.includes(c.email) ? `<form method="post" action="/coach/settings/remove-coach" onsubmit="return confirm('Remove coach access for ${esc(c.email)}?')"><input type="hidden" name="email" value="${esc(c.email)}"><button class="btn small ghost">Remove</button></form>` : ''}</div>`).join('')}</div>
${isOwner ? `<h3>Add a coach</h3><form method="post" action="/coach/settings/coach"><div class="row"><input name="name" placeholder="Coach name" style="flex:1;min-width:160px"><input name="email" type="email" placeholder="coach@email.com" style="flex:1;min-width:200px" required><button class="btn small">Add coach</button></div></form>
<p class="muted" style="font-size:14px">You'll get a temporary password to send them. They log in at jchitting.com/portal/coach.</p>` : ''}</div>
${hoursCard()}${await quickSettingsCard(db)}${isOwner ? await remindersCard(db, env) : ''}${isOwner ? await freeSettingsCard(db) : ''}${isOwner ? await compareSettingsCard(db) : ''}${isOwner ? `<div id="tv">${await tvCard(db, url.origin)}</div>` : ''}${isOwner ? await sampleCard(db) : ''}
<div class="card"><h2>Reset a password</h2><form method="post" action="/coach/settings/reset" class="row"><input name="email" type="email" placeholder="parent@email.com" style="flex:1;min-width:200px" required><button class="btn small">Reset</button></form></div>` : ''}
${isOwner ? `<div class="card"><h2>Import from the Daily Plan</h2><p class="muted" style="font-size:14px">Send the Backup .zip (or database.json) from the JC Daily Plan app. Plans and drills are added; nothing already here is replaced.</p><form method="post" action="/coach/import-plan" enctype="multipart/form-data"><input type="file" name="file" accept=".zip,.json" required><div style="margin-top:10px"><button class="btn small">Import</button></div></form></div>` : ''}${isOwner ? await changeLogCard(db) : ''}${isOwner ? await speedCard(db) : ''}` });
}

// ---- Private TV link: just the Screen, no login (for the cage TV). One link at a time; JC can reset or turn it off.
export async function tvScreen(db, token, url) {
  const saved = await getSetting(db, 'tv_token');
  const head = { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (!saved || saved !== token) return new Response('<!doctype html><meta name="viewport" content="width=device-width"><body style="background:#000;color:#fff;font-family:sans-serif;padding:40px"><h1>This TV link is off.</h1><p>Open Settings in the coach portal to get the new link.</p>', { status: 404, headers: head });
  const q = url.searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : nowLocal().date;
  return new Response(await screenPage(db, date, q.get('h') ? +q.get('h') : nowLocal().hour, `/tv/${token}`), { headers: head });
}
async function tvCard(db, origin) {
  const t = await getSetting(db, 'tv_token');
  const link = t ? `${origin}/tv/${t}` : '';
  return `<div class="card"><h2>TV screen link</h2><p class="muted" style="font-size:14px">A private link that shows only the cage Screen: no login, no menus, no photos. Open it on the TV's browser (Fire TV, Chromecast or smart TV) and leave it. It moves to the next hour by itself.</p>
${t ? `<input readonly value="${esc(link)}" onclick="this.select()" style="font-size:14px"><div class="row" style="gap:8px;margin-top:8px"><button type="button" class="btn small" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc(link)}');this.textContent='Copied'">Copy link</button><a class="btn small ghost" href="${esc(link)}" target="_blank" rel="noopener">Open</a>
<form class="inline" method="post" action="/coach/settings/tv" onsubmit="return confirm('Make a new link? The old one stops working on the TV.')"><input type="hidden" name="do" value="new"><button class="btn small ghost">New link</button></form>
<form class="inline" method="post" action="/coach/settings/tv"><input type="hidden" name="do" value="off"><button class="btn small ghost">Turn off</button></form></div>`
    : '<form method="post" action="/coach/settings/tv"><input type="hidden" name="do" value="new"><button class="btn small">Make TV link</button></form>'}</div>`;
}

export async function calendarFeed(env, token) {
  const db = env.DB;
  const saved = await getSetting(db, 'calendar_token');
  if (!saved || token !== saved) return new Response('Not found', { status: 404 });
  const from = addDays(nowLocal().date, -14), to = addDays(nowLocal().date, 60);
  const rows = await all(db, "SELECT b.id, b.date, b.hour, a.name FROM bookings b JOIN athletes a ON a.id = b.athlete_id WHERE b.date BETWEEN ? AND ? AND b.status IN ('booked','attended','no_show')", from, to);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const escTxt = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c);
  const events = rows.map((r) => {
    const d = r.date.replace(/-/g, '');
    return ['BEGIN:VEVENT', `UID:jch-booking-${r.id}@jchitting.com`, `DTSTAMP:${stamp}`, `DTSTART;TZID=${TZ}:${d}T${pad(r.hour)}0000`, `DTEND;TZID=${TZ}:${d}T${pad(r.hour + 1)}0000`, `SUMMARY:${escTxt(r.name)} · JC Hitting`, 'END:VEVENT'].join('\r\n');
  });
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JC Hitting Performance//Portal//EN', 'X-WR-CALNAME:JC Hitting Sessions', `X-WR-TIMEZONE:${TZ}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', ...events, 'END:VCALENDAR'].join('\r\n');
  return new Response(body, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
}
