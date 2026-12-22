// Keeps bots out of the public sign-up form, and lets the owner delete junk accounts.
import { one, all, run } from './db.js';

// 1. Invisible trap field + 2. time check: both go inside the form
export const trapFields = () => `<div aria-hidden="true" style="position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div><input type="hidden" name="t" value="${Date.now().toString(36)}">`;

// 3. Links or code typed where a name should go
export const looksLikeSpam = (s) => /(https?:\/\/|www\.|<\s*\/?\s*[a-z]|href\s*=|\[url|\.(cc|ru|xyz|top|click|link|site|online|biz|info|io)\b|\b[a-z0-9-]+\.(com|net|org)\b)/i.test(String(s || ''));

// 4. A real phone: 10 US digits (1 in front is fine), or an international number written with +
export function phoneOk(p) {
  const raw = String(p || '').trim(), d = raw.replace(/\D/g, '');
  if (d.length === 10) return /^[2-9]\d{2}[2-9]/.test(d);
  if (d.length === 11 && d[0] === '1') return /^1[2-9]\d{2}[2-9]/.test(d);
  return raw.startsWith('+') && d.length >= 8 && d.length <= 15 && d[0] !== '1';
}

const MIN_MS = 3000, MAX_MS = 6 * 3600 * 1000, PER_HOUR = 3;
// Returns null if the sign-up looks human, or what went wrong. `quiet` = a bot: show a plain message, save nothing.
export async function checkSignup(db, request, f, texts, phone) {
  if (String(f.get('website') || '').trim()) return { quiet: true, why: 'trap' };
  const t = parseInt(String(f.get('t') || ''), 36), age = Date.now() - t;
  if (!t || age < MIN_MS || age > MAX_MS) return { quiet: true, why: 'time' };
  if (texts.some(looksLikeSpam)) return { why: 'links', msg: 'Names can only have letters. Please remove any links or web addresses.' };
  if (!phoneOk(phone)) return { why: 'phone', msg: 'Please enter a real phone number, like (305) 555-0142.' };
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (ip) {
    const n = (await one(db, "SELECT COUNT(*) AS n FROM signup_ips WHERE ip = ? AND at > datetime('now', '-1 hour')", ip)).n;
    if (n >= PER_HOUR) return { why: 'rate', msg: 'Too many sign-ups from this connection. Please wait an hour, or text us at (786) 580-8385.' };
  }
  return null;
}
export async function noteSignup(db, request) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!ip) return;
  await run(db, 'INSERT INTO signup_ips (ip) VALUES (?)', ip);
  await run(db, "DELETE FROM signup_ips WHERE at < datetime('now', '-1 day')");
}

// 6. Delete an athlete (owner only). Refuses if money was ever recorded, so real records are never lost by mistake.
const KID_TABLES = ['bookings', 'notes', 'submissions', 'messages', 'blueprints', 'goals', 'grades', 'flags', 'rapsodo', 'logs', 'home_spots', 'waitlist', 'week_plans', 'videos'];
export async function deleteAthlete(env, db, id) {
  const a = await one(db, 'SELECT a.*, u.is_coach FROM athletes a LEFT JOIN users u ON u.id = a.parent_id WHERE a.id = ?', id);
  if (!a) return { error: 'That athlete is already gone.' };
  const paid = (await one(db, "SELECT (SELECT COUNT(*) FROM payments WHERE athlete_id = ?) + (SELECT COUNT(*) FROM pay_requests WHERE athlete_id = ? AND confirmed_at IS NOT NULL) AS n", id, id)).n;
  if (paid) return { error: `${a.name} has payment history, so they can't be deleted. Set them to Inactive instead.` };
  if (env.VIDEOS) {
    const keys = (await all(db, 'SELECT r2_key FROM videos WHERE athlete_id = ? AND r2_key IS NOT NULL', id).catch(() => [])).map((v) => v.r2_key);
    if (a.photo_key) keys.push(a.photo_key);
    for (const k of keys) await env.VIDEOS.delete(k).catch(() => {});
  }
  for (const t of KID_TABLES) await run(db, `DELETE FROM ${t} WHERE athlete_id = ?`, id).catch(() => {});
  await run(db, 'DELETE FROM pay_requests WHERE athlete_id = ?', id);
  await run(db, 'DELETE FROM athletes WHERE id = ?', id);
  let account = false;
  if (a.parent_id && !a.is_coach && !(await one(db, 'SELECT id FROM athletes WHERE parent_id = ? LIMIT 1', a.parent_id))) {
    {
      for (const t of ['logins', 'push_subs']) await run(db, `DELETE FROM ${t} WHERE user_id = ?`, a.parent_id).catch(() => {});
      await run(db, 'DELETE FROM users WHERE id = ? AND is_coach = 0', a.parent_id);
      account = true;
    }
  }
  return { name: a.name, account };
}
