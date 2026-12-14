// JC Hitting Performance — website + athlete portal
import { ensureSchema } from './db.js';
import { loadHours, hoursLines } from './schedule.js';
import { currentUser } from './auth.js';
import { handleParent } from './parent.js';
import { handleCoach, calendarFeed } from './coach.js';
import { handleWebhook } from './payments.js';
import { setMail } from './mail.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    const isApp = p === '/portal' || p.startsWith('/portal/') || p === '/coach' || p.startsWith('/coach/') || p.startsWith('/api/') || p.startsWith('/calendar/');
    if (!isApp) return env.ASSETS.fetch(request);

    setMail(env, ctx);
    try {
      await ensureSchema(env.DB);
      await loadHours(env.DB);
      if (p === '/api/stripe/webhook' && request.method === 'POST') return handleWebhook(request, env);
      if (p === '/api/hours') return new Response(JSON.stringify({ lines: hoursLines() }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });

      const cal = p.match(/^\/calendar\/([a-f0-9]+)\.ics$/);
      if (cal) return calendarFeed(env, cal[1]);

      // Block form posts that come from other websites
      if (request.method === 'POST') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
      }

      const user = await currentUser(env.DB, request);
      if (p === '/coach' || p.startsWith('/coach/')) return handleCoach(request, env, url, user);
      if (p === '/portal' || p.startsWith('/portal/')) return handleParent(request, env, url, user);
      return new Response('Not found', { status: 404 });
    } catch (e) {
      console.error(e);
      return new Response('Something went wrong. Please try again, or text us at (786) 580-8385.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  },
};
