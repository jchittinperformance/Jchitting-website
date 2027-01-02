// JC Hitting Performance — website + athlete portal
import { ensureSchema } from './db.js';
import { loadHours, hoursLines } from './schedule.js';
import { currentUser } from './auth.js';
import { handleParent } from './parent.js';
import { streamVideo } from './videos.js';
import { handlePhoto } from './photos.js';
import { parentSwingUpload, streamSwing, handleSwingCheck } from './swings.js';
import { handleCoach, calendarFeed, tvScreen } from './coach.js';
import { handleWebhook } from './payments.js';
import { setMail } from './mail.js';
import { runReminders } from './reminders.js';
import { runAlerts } from './alerts.js';
import { streamDrillVideo } from './routines.js';
import { timedDB, logPerf } from './perf.js';
import { langOf, langCookie, translateHtml, langSwitch } from './i18n.js';
import { releaseAllHeld } from './spots.js';
import { maybeCloseWeek } from './weekly.js';

// Security rules sent with every page: no framing by other sites, no content-type tricks, HTTPS only,
// forms may only post to us or Stripe checkout, and the browser's camera/mic/location stay off.
const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self)',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com; upgrade-insecure-requests",
};
function secure(res) {
  if (!res) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

export default {
  async scheduled(event, env, ctx) {
    setMail(env, ctx);
    // Monday 10 AM: close the weekly confirm. Daily 9 AM: reminders + release unpaid holds.
    // Every hour: alerts in the portal bell (families and coaches). Nothing is sent outside the site.
    if (event.cron === '5 * * * *') { ctx.waitUntil(ensureSchema(env.DB).then(() => runAlerts(env.DB)).catch((e) => console.error('alerts', e))); return; }
    if (event.cron === '0 15 * * 1') { ctx.waitUntil(ensureSchema(env.DB).then(() => maybeCloseWeek(env.DB)).catch((e) => console.error('week close', e))); return; }
    ctx.waitUntil(ensureSchema(env.DB).then(() => runReminders(env)).then(() => releaseAllHeld(env.DB)).catch((e) => console.error('reminders', e)));
  },
  async fetch(request, env, ctx) {
    try {
      return secure(await handle(request, env, ctx));
    } catch (e) {
      // Last safety net: never show Cloudflare's error page. Coach pages show the error so JC can send a screenshot.
      console.error(e);
      const coach = new URL(request.url).pathname.startsWith('/coach');
      const msg = coach ? `\n\nError for Claude: ${String(e && (e.stack || e.message) || e).slice(0, 600)}` : '';
      return new Response('Something went wrong. Please try again, or text us at (786) 580-8385.' + msg, { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  },
};

const app = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    const isApp = p.startsWith('/tv/') || p === '/portal' || p.startsWith('/portal/') || p === '/coach' || p.startsWith('/coach/') || p.startsWith('/api/') || p.startsWith('/calendar/');
    // The site is English only now: old Spanish links go to the English page
    if (p === '/es' || p.startsWith('/es/')) return new Response(null, { status: 301, headers: { Location: p.startsWith('/es/policies') ? '/policies' : '/', 'Set-Cookie': langCookie('en') } });
    if (!isApp) return env.ASSETS.fetch(request);

    setMail(env, ctx);
    try {
      await ensureSchema(env.DB);
      await loadHours(env.DB);
      if (p === '/api/stripe/webhook' && request.method === 'POST') return handleWebhook(request, env);
      if (p === '/api/hours') return new Response(JSON.stringify({ lines: hoursLines(undefined, url.searchParams.get('lang') === 'es' ? 'es' : 'en') }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });

      const tvm = p.match(/^\/tv\/([a-z0-9]{10})$/);
      if (tvm) return tvScreen(env.DB, tvm[1], url);
      const cal = p.match(/^\/calendar\/([a-f0-9]+)\.ics$/);
      if (cal) return calendarFeed(env, cal[1]);

      // Block form posts that come from other websites
      if (request.method === 'POST' || request.method === 'PUT') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
      }

      const user = await currentUser(env.DB, request);
      const dvm = p.match(/^\/portal\/drills\/(\d+)\/video$/);
      if (dvm) return user ? streamDrillVideo(env, env.DB, request, +dvm[1]) : new Response('Log in to watch', { status: 401 });
      const vm = p.match(/^\/portal\/videos\/(\d+)$/);
      if (vm) return user ? streamVideo(env, env.DB, request, +vm[1], user, !!user.is_coach) : new Response('Log in to watch', { status: 401 });
      const phm = p.match(/^\/portal\/athletes\/(\d+)\/photo(\/delete)?$/);
      if (phm) return user ? handlePhoto(env, env.DB, request, +phm[1], user, !!phm[2]) : new Response('Log in first', { status: 401 });
      const sup = p.match(/^\/portal\/athletes\/(\d+)\/swing$/);
      if (sup && request.method === 'PUT') return user ? parentSwingUpload(env, env.DB, request, +sup[1], user) : new Response('{"error":"Log in first."}', { status: 401 });
      const ssm = p.match(/^\/portal\/swings\/(\d+)$/);
      if (ssm) return streamSwing(env, env.DB, request, +ssm[1], user);
      if (p === '/portal/swing-check' || p.startsWith('/portal/swing-check/')) {
        const res = await handleSwingCheck(request, env, url, user);
        return /\/video$/.test(p) ? res : localize(res, langOf(request) || user?.lang || 'en', p + url.search);
      }
      if (p === '/coach' || p.startsWith('/coach/')) return handleCoach(request, env, url, user);
      if (p === '/portal/lang') {
        const l = SPANISH && url.searchParams.get('l') === 'es' ? 'es' : 'en';
        const r = url.searchParams.get('r') || '/portal';
        if (user) await env.DB.prepare('UPDATE users SET lang = ? WHERE id = ?').bind(l, user.id).run();
        return new Response(null, { status: 303, headers: { Location: /^\/(?!\/)/.test(r) ? r : '/portal', 'Set-Cookie': langCookie(l) } });
      }
      if (p === '/portal' || p.startsWith('/portal/')) {
        const picked = langOf(request);
        if (user && picked && user.lang !== picked) await env.DB.prepare('UPDATE users SET lang = ? WHERE id = ?').bind(picked, user.id).run(), (user.lang = picked);
        return localize(await handleParent(request, env, url, user), picked || user?.lang || 'en', p + url.search);
      }
      return new Response('Not found', { status: 404 });
    } catch (e) {
      console.error(e);
      const msg = p.startsWith('/coach') ? `\n\nError for Claude: ${String(e && (e.stack || e.message) || e).slice(0, 600)}` : '';
      return new Response('Something went wrong. Please try again, or text us at (786) 580-8385.' + msg, { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  },
};
// Parent pages in the language the parent picked (coach pages stay in English)
const SPANISH = false; // turned off Dec 2026 (English only). Set to true to bring back the Spanish portal and switch.
async function localize(res, lang, path) {
  if (!res || !(res.headers.get('Content-Type') || '').startsWith('text/html')) return res;
  let html = await res.text();
  if (!SPANISH) return new Response(html.replace('<!--LANG-->', ''), res);
  if (lang === 'es') html = translateHtml(html);
  return new Response(langSwitch(html, lang, path), res);
}
// Time app pages (coach + portal) on the server; static files are skipped
async function handle(request, env, ctx) {
  const p = new URL(request.url).pathname;
  const app_ = p === '/portal' || p.startsWith('/portal/') || p === '/coach' || p.startsWith('/coach/');
  if (!app_ || request.method !== 'GET' || p.startsWith('/coach/api/') || p.endsWith('.js') || p.endsWith('.json')) return app.fetch(request, env, ctx);
  // Page views only read: use Cloudflare's nearest read copy of the database when read replication is on
  const realDB = env.DB, readDB = typeof realDB.withSession === 'function' ? realDB.withSession('first-unconstrained') : realDB;
  const t = timedDB(readDB), start = Date.now();
  const res = await app.fetch(request, { ...env, DB: t.db }, ctx);
  const row = { path: p.replace(/\/\d+/g, '/#'), ms: Date.now() - start, db_ms: t.stat.ms, queries: t.stat.n, colo: request.cf?.colo || '' };
  const job = logPerf(realDB, row);
  if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
  return res;
}
