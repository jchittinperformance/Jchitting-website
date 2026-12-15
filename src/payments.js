// Stripe webhook: keeps athlete status and sessions in sync with payments automatically
import { one, run } from './db.js';
import { verifyWebhook } from './stripe.js';
import { PLANS, currentPeriod } from './schedule.js';
import { proratedSessions } from './parent.js';
import { grantAddon } from './addons.js';
import { emailOwner, who, usd, kindLabel } from './mail.js';
import { bookHomeSpots, dropHomeSpots } from './spots.js';

export async function handleWebhook(request, env) {
  const payload = await request.text();
  if (!(await verifyWebhook(env, payload, request.headers.get('Stripe-Signature')))) return new Response('bad signature', { status: 400 });
  const event = JSON.parse(payload);
  const db = env.DB;
  const obj = event.data.object;

  // Record each payment once (Stripe may send the same event twice)
  const already = async (id) => !!(await one(db, 'SELECT id FROM payments WHERE stripe_id = ?', id));

  if (event.type === 'checkout.session.completed' && obj.payment_status === 'paid') {
    const athleteId = +obj.metadata?.athlete_id;
    const kind = obj.metadata?.kind;
    const athlete = athleteId && (await one(db, 'SELECT * FROM athletes WHERE id = ?', athleteId));
    if (!athlete || (await already(obj.id))) return ok();
    await run(db, 'INSERT INTO payments (athlete_id, kind, amount, stripe_id) VALUES (?, ?, ?, ?)', athleteId, kind, obj.amount_total || 0, obj.id);
    emailOwner(`Paid: ${kindLabel(kind, obj.metadata?.plan)} · ${athlete.name} · ${usd(obj.amount_total || 0)}`, 'Card payment received', [['For', kindLabel(kind, obj.metadata?.plan)], ['Amount', usd(obj.amount_total || 0)], ...(await who(db, athleteId))], `/coach/athletes/${athleteId}`, 'Open athlete');

    if (kind === 'plan') {
      const plan = +obj.metadata.plan;
      await run(db, "UPDATE athletes SET status = 'Active Member', plan = ?, plan_rate = ?, period = ?, sessions_allowed = ?, extra_credits = 0, stripe_subscription_id = ?, cancel_at = NULL WHERE id = ?",
        plan, PLANS[plan], currentPeriod(), proratedSessions(plan), obj.subscription, athleteId);
      await bookHomeSpots(db, await one(db, 'SELECT * FROM athletes WHERE id = ?', athleteId));
    } else if (kind === 'extra') {
      if (athlete.period === currentPeriod()) await run(db, 'UPDATE athletes SET extra_credits = extra_credits + 1 WHERE id = ?', athleteId);
      else await run(db, 'UPDATE athletes SET single_credits = single_credits + 1 WHERE id = ?', athleteId);
    } else if (kind === 'report') {
      await grantAddon(db, athlete, 'report-sub', obj.subscription);
    } else if (kind === 'perf') {
      await grantAddon(db, athlete, 'perf');
    } else if (kind === 'blueprint') {
      await run(db, "UPDATE athletes SET online = CASE WHEN online IN ('pro','track') THEN online ELSE 'blueprint' END WHERE id = ?", athleteId);
    } else if (kind === 'online' || kind === 'track') {
      await run(db, "UPDATE athletes SET online = ?, online_sub_id = ?, online_cancel_at = NULL WHERE id = ?", kind === 'track' ? 'track' : 'pro', obj.subscription, athleteId);
    } else if (kind === 'single') {
      await run(db, "UPDATE athletes SET single_credits = single_credits + 1, status = CASE WHEN status = 'Active Member' THEN status ELSE 'Session by Session' END WHERE id = ?", athleteId);
    }
    return ok();
  }

  // Monthly renewal on the 1st: new month, full sessions again
  if (event.type === 'invoice.paid' && obj.billing_reason === 'subscription_cycle') {
    const subId = obj.subscription || obj.parent?.subscription_details?.subscription;
    const athlete = subId && (await one(db, 'SELECT * FROM athletes WHERE stripe_subscription_id = ?', subId));
    const rcAthlete = !athlete && subId && (await one(db, 'SELECT * FROM athletes WHERE rc_sub_id = ?', subId));
    if (rcAthlete && !(await already(obj.id))) await run(db, 'INSERT INTO payments (athlete_id, kind, amount, stripe_id) VALUES (?, ?, ?, ?)', rcAthlete.id, 'report renewal', obj.amount_paid || 0, obj.id);
    const onlineAthlete = !athlete && subId && (await one(db, 'SELECT * FROM athletes WHERE online_sub_id = ?', subId));
    if (onlineAthlete && !(await already(obj.id))) {
      await run(db, 'INSERT INTO payments (athlete_id, kind, amount, stripe_id) VALUES (?, ?, ?, ?)', onlineAthlete.id, 'online renewal', obj.amount_paid || 0, obj.id);
      if (!onlineAthlete.online || onlineAthlete.online === 'blueprint') await run(db, "UPDATE athletes SET online = 'pro' WHERE id = ?", onlineAthlete.id);
    }
    if (!athlete || (await already(obj.id))) return ok();
    await run(db, 'INSERT INTO payments (athlete_id, kind, amount, stripe_id) VALUES (?, ?, ?, ?)', athlete.id, 'renewal', obj.amount_paid || 0, obj.id);
    emailOwner(`Renewed: ${athlete.name} · ${usd(obj.amount_paid || 0)}`, 'Membership renewed', [['Plan', athlete.plan ? `${athlete.plan}-session membership` : ''], ['Amount', usd(obj.amount_paid || 0)], ...(await who(db, athlete.id))], `/coach/athletes/${athlete.id}`, 'Open athlete');
    await run(db, "UPDATE athletes SET status = 'Active Member', period = ?, sessions_allowed = plan, extra_credits = 0 WHERE id = ?", currentPeriod(), athlete.id);
    await bookHomeSpots(db, await one(db, 'SELECT * FROM athletes WHERE id = ?', athlete.id));
    return ok();
  }

  // Plan ended or payment failed for good → Inactive
  if (event.type === 'customer.subscription.deleted') {
    await run(db, 'UPDATE athletes SET online = NULL, online_sub_id = NULL, online_cancel_at = NULL WHERE online_sub_id = ?', obj.id);
    await run(db, 'UPDATE athletes SET rc_sub_id = NULL, rc_cancel_at = NULL WHERE rc_sub_id = ?', obj.id);
    const athlete = await one(db, 'SELECT * FROM athletes WHERE stripe_subscription_id = ?', obj.id);
    if (athlete) {
      await dropHomeSpots(db, athlete.id);
      emailOwner(`Plan ended: ${athlete.name}`, 'Membership ended', [['Plan', athlete.plan ? `${athlete.plan}-session membership` : ''], ...(await who(db, athlete.id))], `/coach/athletes/${athlete.id}`, 'Open athlete');
      const next = athlete.single_credits > 0 ? 'Session by Session' : 'Inactive';
      await run(db, 'UPDATE athletes SET status = ?, plan = NULL, plan_rate = NULL, stripe_subscription_id = NULL, cancel_at = NULL, sessions_allowed = 0, extra_credits = 0 WHERE id = ?', next, athlete.id);
    }
    return ok();
  }

  return ok();
}

const ok = () => new Response('ok');
