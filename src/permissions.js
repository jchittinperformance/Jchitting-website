// Permissions (company profile only): what each family can do and see. Only the owner changes them;
// the family never sees this tab, buttons just appear or disappear in their portal.
// Stored per athlete as JSON in athletes.perms; anything not set uses the default below.
import { run, getSetting } from './db.js';
import { esc, redirect } from './html.js';
import { CANCEL_HOURS } from './schedule.js';
import { RESCHEDULES_PER_MONTH } from './spots.js';
import { COMPARE } from './ranking.js';

export const DEFAULTS = {
  book_online: true, extra: true, waitlist: true, move: true,
  pay_card: true, pay_cash: true, pay_zelle: true, grace: 5, change_plan: true,
  see_routine: true, see_notes: true, see_videos: true, see_report: true, see_tests: true,
  texts: true,
};
export function perms(a) {
  let p = {};
  try { p = JSON.parse((a && a.perms) || '{}') || {}; } catch { p = {}; }
  return { ...DEFAULTS, ...p };
}

const CSS = `<style>.pm-g{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}@media(min-width:900px){.pm-g{grid-template-columns:repeat(auto-fit,minmax(0,1fr))}}.pm-g2{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;margin-top:16px}@media(min-width:900px){.pm-g2{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pm-r{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #1b262c}.pm-r:first-of-type{border-top:0}.pm-r .t{flex:1;min-width:0}.pm-r .t b{display:block;font-size:14px;font-weight:600}.pm-r .t small{display:block;font-size:12px;color:#a8b6bd}
.pm-sw{position:relative;width:48px;height:28px;flex-shrink:0}.pm-sw input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:1}.pm-sw span{position:absolute;inset:0;border-radius:14px;background:#2a3a44;transition:.15s}.pm-sw span:after{content:'';position:absolute;left:4px;top:4px;width:20px;height:20px;border-radius:50%;background:#a8b6bd;transition:.15s}
.pm-sw input:checked+span{background:#60C9E7}.pm-sw input:checked+span:after{left:24px;background:#000}.pm-sw input:focus-visible+span{outline:2px solid #fff;outline-offset:2px}.pm-sw input:disabled{cursor:default}
.pm-r select{margin:0;width:auto;min-width:110px;max-width:52%;font-size:14px;padding:8px 10px}.pm-g h2,.pm-g2 h2{font:600 19px Oswald,sans-serif;text-transform:uppercase;margin:0 0 6px}.pm-fix{font-size:13px;color:#a8b6bd;white-space:nowrap}</style>`;

export async function permissionsTab(db, a, isOwner) {
  const p = perms(a);
  const dis = isOwner ? '' : ' disabled';
  const sw = (key, label, note = '') => `<div class="pm-r"><div class="t"><b>${label}</b>${note ? `<small>${note}</small>` : ''}</div><label class="pm-sw"><input type="checkbox" name="${key}" value="1"${p[key] ? ' checked' : ''}${dis} aria-label="${esc(label.replace(/<[^>]+>/g, ''))}"><span></span></label></div>`;
  const sel = (name, label, opts, cur, note = '') => `<div class="pm-r"><div class="t"><b>${label}</b>${note ? `<small>${note}</small>` : ''}</div><select name="${name}"${dis} aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`;
  const fix = (label, val, note = 'same for everyone') => `<div class="pm-r"><div class="t"><b>${label}</b><small>${note}</small></div><span class="pm-fix">${val}</span></div>`;
  const compareDefault = (await getSetting(db, 'compare_default')) || 'off';
  const card = (title, inner) => `<div class="card" style="margin:0"><h2 style="margin-top:0">${title}</h2>${inner}</div>`;
  return `${CSS}<div class="card" style="border-color:#8a6a1c;background:#1a1608"><p style="margin:0;font-size:14px;color:#efe6cc"><b style="color:#f2c14e">Only the company changes these.</b> The family never sees this tab: buttons just appear or disappear in their portal.${isOwner ? '' : ' Coaches can look, only JC changes them.'}</p></div>
<form method="post" action="/coach/athletes/${a.id}/permissions"><div class="pm-g">
${card('Booking', sw('book_online', 'Can book online', 'Off: the portal says "Text us to book"') + fix('Max sessions a week', a.plan ? `${Math.ceil(a.plan / 4)} (from the plan)` : '—', 'from the plan') + sw('move', 'Move sessions', 'Off for a family that takes advantage. They can still cancel with the rules.') + fix('Cancels a month (keep the session)', String(RESCHEDULES_PER_MONTH)) + fix('Cancel until', `${CANCEL_HOURS} h before`) + sw('extra', 'Can book extra sessions', 'charged per session') + sw('waitlist', 'Waitlist for full hours'))}
${!isOwner ? '' : card('Payments', sw('pay_card', 'Pay by card') + sw('pay_cash', 'Pay by cash') + sw('pay_zelle', 'Pay by Zelle') + sel('grace', 'Grace days to pay', [[0, 'None'], [3, 'Until the 3rd'], [5, 'Until the 5th'], [10, 'Until the 10th']], p.grace, 'cash and Zelle: can book before paying') + sw('change_plan', 'Can change or cancel plan online'))}
${card('What they see', sw('see_routine', 'Routine and workout videos') + sw('see_notes', 'Session notes and homework') + sw('see_videos', 'Videos', 'members only') + sw('see_report', 'Report card', 'add-on active') + sw('see_tests', 'Test numbers', 'Data add-on') + sel('compare', 'Compare with academy', [['', `Default (${COMPARE[compareDefault] || 'Off'})`], ...Object.entries(COMPARE)], a.compare_view || '') + sel('report_lang', 'Report language', [['en', 'English'], ['es', 'Español']], a.report_lang || 'en'))}
</div><div class="pm-g2">
${card('Family access', `<div class="pm-r"><div class="t"><b>${esc(a.parent || 'No parent account')}</b><small>${isOwner ? esc(a.email || '') : ''}</small></div><span class="pm-fix">Owner of the account</span></div><p class="muted" style="font-size:13px;margin:8px 0 0">One login per family for now. Adding dad or the player with their own login comes later.</p>`)}
${card('Consent and safety', sw('media', 'Photos and videos on social media', a.media_consent ? 'parent said yes' : 'parent said no · never post') + sw('texts', 'Texts and emails from us') + sel('status', 'Account status', [['Active Member', 'Active member'], ['Session by Session', 'Session by session'], ['Inactive', 'Inactive']], a.status))}
</div>${isOwner ? '<div style="margin-top:16px"><button class="btn">Save permissions</button></div>' : ''}</form>`;
}

export async function savePermissions(db, a, f) {
  const p = {};
  for (const k of Object.keys(DEFAULTS)) if (k !== 'grace') p[k] = f.get(k) === '1';
  p.grace = [0, 3, 5, 10].includes(+f.get('grace')) ? +f.get('grace') : 5;
  const cmp = String(f.get('compare') || '');
  const status = ['Active Member', 'Session by Session', 'Inactive'].includes(f.get('status')) ? f.get('status') : a.status;
  await run(db, 'UPDATE athletes SET perms = ?, compare_view = ?, media_consent = ?, status = ? WHERE id = ?', JSON.stringify(p), COMPARE[cmp] ? cmp : null, f.get('media') === '1' ? 1 : 0, status, a.id);
  const lang = f.get('report_lang') === 'es' ? 'es' : 'en';
  if (a.parent_id) await run(db, 'UPDATE users SET report_lang = ? WHERE id = ?', lang, a.parent_id);
  return redirect(`/coach/athletes/${a.id}?msg=` + encodeURIComponent('Permissions saved.') + '#permissions');
}
