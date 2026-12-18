// CRM for the owner: contact table, quick edit, Add athlete, CSV import (with preview + duplicate-phone check) and CSV export.
// Contacts added here have no parent account (parent_id = 0) and billing status 'Inactive', so they never show up in
// payments, Sunday messages, reminders or anything else that contacts families. Nothing here sends a message.
import { one, all, run } from './db.js';
import { esc, redirect } from './html.js';

export const TIERS = ['Active', 'Nov Regular - No Dec', 'New in Nov - No Return', 'Slowing Down', 'Stopped Oct', 'Stopped Aug-Sep', 'Paused'];
export const MEMBERSHIPS = ['Active Member', 'Session by Session', 'Inactive', 'Lead / Prospect'];
const CSV_COLS = ['Name', 'Tag', 'Phone', 'Retention Tier', 'Membership Status', 'Sessions', 'Paused', 'Notes'];
const MAX_ROWS = 3000, MAX_BYTES = 2 * 1048576, PAGE = 150;

// ---------- small helpers ----------
export function phoneDigits(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return d.length >= 7 ? d : '';
}
export function phoneShow(p) {
  const d = phoneDigits(p);
  if (d.length === 10) return `+1 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return d ? `+${d}` : '';
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
const dash = (s) => String(s || '').replace(/[\u2010-\u2015]/g, '-').replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim().toLowerCase();
const MAPS = new Map();
const pick = (list, v) => { if (!MAPS.has(list)) MAPS.set(list, new Map(list.map((x) => [dash(x), x]))); const k = dash(v); return k ? MAPS.get(list).get(k) || null : null; };
const yes = (v) => /^(y|yes|true|1|x|si|sí|✓|✔)$/i.test(String(v || '').trim()) || /⚾/.test(String(v || ''));
const membershipOf = (a) => a.membership || (MEMBERSHIPS.includes(a.status) && a.parent_id ? a.status : null);
const phoneOf = (a) => a.phone || a.parent_phone || '';
const enc = encodeURIComponent;

// Reads a CSV file: quotes, commas inside quotes, CRLF, BOM, semicolon or tab separated
export function parseCsv(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}
const HEAD = {
  name: ['name', 'athlete', 'athlete name', 'full name', 'contact', 'client'],
  tag: ['tag', 'facility', 'facility tag', '⚾'],
  phone: ['phone', 'phone number', 'cell', 'mobile', 'telephone'],
  tier: ['retention tier', 'tier', 'retention'],
  membership: ['membership status', 'membership', 'status'],
  sessions: ['sessions', 'session count', '# sessions'],
  paused: ['paused', 'pause'],
  notes: ['notes', 'note', 'comments'],
};
// Turns the CSV into clean rows and flags problems (no saving here)
export function readRows(text) {
  const grid = parseCsv(text);
  if (!grid.length) return { error: 'The file is empty.' };
  const head = grid[0].map((h) => String(h).replace(/[^\p{L}\p{N}⚾# ]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase());
  const col = {};
  for (const [k, names] of Object.entries(HEAD)) { const i = head.findIndex((h) => names.includes(h)); if (i >= 0) col[k] = i; }
  if (col.name == null) return { error: `No "Name" column found. The first row should be: ${CSV_COLS.join(', ')}.` };
  if (grid.length - 1 > MAX_ROWS) return { error: `That file has ${grid.length - 1} rows. Import up to ${MAX_ROWS} at a time.` };
  const get = (r, k) => (col[k] == null ? '' : String(r[col[k]] ?? '').trim());
  const rows = grid.slice(1).map((r, i) => {
    const warn = [];
    const name = get(r, 'name').replace(/\s+/g, ' ').slice(0, 120);
    const rawPhone = get(r, 'phone'), digits = phoneDigits(rawPhone);
    if (rawPhone && !digits) warn.push(`Phone "${rawPhone}" doesn't look right`);
    const tierRaw = get(r, 'tier'), tier = pick(TIERS, tierRaw);
    if (tierRaw && !tier) warn.push(`Unknown tier "${tierRaw}"`);
    const memRaw = get(r, 'membership'), membership = pick(MEMBERSHIPS, memRaw.replace(/^lead$|^prospect$/i, 'Lead / Prospect').replace(/^lead\s*\/?\s*prospect$/i, 'Lead / Prospect'));
    if (memRaw && !membership) warn.push(`Unknown membership "${memRaw}"`);
    const sRaw = get(r, 'sessions'), sessions = sRaw === '' ? null : Number.isFinite(+sRaw) ? Math.max(0, Math.round(+sRaw)) : null;
    if (sRaw !== '' && sessions == null) warn.push(`Sessions "${sRaw}" is not a number`);
    return { line: i + 2, name, facility: col.tag == null ? 1 : yes(get(r, 'tag')) ? 1 : 0, phone: digits ? phoneShow(digits) : '', digits, tier, membership, sessions, paused: yes(get(r, 'paused')) ? 1 : 0, notes: get(r, 'notes').slice(0, 2000), warn };
  });
  return { rows, missing: Object.keys(HEAD).filter((k) => col[k] == null) };
}

// Decides what happens to each row: new, update an existing contact, shared phone (sibling?), duplicate in the file, or error
export async function classify(db, rows) {
  const existing = await all(db, 'SELECT a.id, a.name, a.phone_digits, u.phone AS parent_phone FROM athletes a LEFT JOIN users u ON u.id = a.parent_id');
  const byName = new Map(), byPhone = new Map();
  for (const a of existing) {
    const n = norm(a.name);
    (byName.get(n) || byName.set(n, []).get(n)).push(a);
    for (const d of new Set([a.phone_digits, phoneDigits(a.parent_phone)].filter(Boolean))) (byPhone.get(d) || byPhone.set(d, []).get(d)).push(a);
  }
  const seen = new Map(), seenPhone = new Map();
  return rows.map((r) => {
    const n = norm(r.name);
    if (!n) return { ...r, action: 'error', why: 'No name', include: false };
    const key = `${n}|${r.digits}`;
    if (seen.has(key)) return { ...r, action: 'dup', why: `Same name and phone as row ${seen.get(key)}`, include: false };
    seen.set(key, r.line);
    const sameName = (byName.get(n) || []).filter((a) => !r.digits || !a.phone_digits && !phoneDigits(a.parent_phone) || a.phone_digits === r.digits || phoneDigits(a.parent_phone) === r.digits);
    if (sameName.length) return { ...r, action: 'update', id: sameName[0].id, why: `Already on the roster (#${sameName[0].id}): fills in the new info`, include: true };
    const shared = r.digits && [...(byPhone.get(r.digits) || []).map((a) => a.name), ...(seenPhone.get(r.digits) || [])].filter((x) => norm(x) !== n);
    if (r.digits) seenPhone.set(r.digits, [...(seenPhone.get(r.digits) || []), r.name]);
    if (shared && shared.length) return { ...r, action: 'shared', why: `Same phone as ${[...new Set(shared)].slice(0, 3).join(', ')}: sibling?`, include: true };
    return { ...r, action: 'new', why: '', include: true };
  });
}

// Saves the chosen rows with a handful of queries (not one per row), so 700 contacts fit in one request
export async function applyRows(db, rows) {
  const ins = rows.filter((r) => r.action === 'new' || r.action === 'shared');
  const upd = rows.filter((r) => r.action === 'update' && r.id);
  for (let i = 0; i < ins.length; i += 150) {
    await run(db, `INSERT INTO athletes (parent_id, name, status, reviewed, phone, phone_digits, facility, tier, membership, crm_sessions, crm_paused, crm_notes, source)
      SELECT 0, json_extract(value,'$.name'), 'Inactive', 1, NULLIF(json_extract(value,'$.phone'),''), NULLIF(json_extract(value,'$.digits'),''), json_extract(value,'$.facility'), json_extract(value,'$.tier'),
             COALESCE(json_extract(value,'$.membership'), 'Lead / Prospect'), json_extract(value,'$.sessions'), json_extract(value,'$.paused'), NULLIF(json_extract(value,'$.notes'),''), 'import'
      FROM json_each(?)`, JSON.stringify(ins.slice(i, i + 150)));
  }
  for (let i = 0; i < upd.length; i += 150) {
    await run(db, `UPDATE athletes SET
        phone = COALESCE(NULLIF(j.phone,''), athletes.phone), phone_digits = COALESCE(NULLIF(j.digits,''), athletes.phone_digits),
        facility = CASE WHEN j.facility = 1 THEN 1 ELSE athletes.facility END, tier = COALESCE(j.tier, athletes.tier),
        membership = COALESCE(j.membership, athletes.membership), crm_sessions = COALESCE(j.sessions, athletes.crm_sessions),
        crm_paused = CASE WHEN j.paused = 1 THEN 1 ELSE athletes.crm_paused END, crm_notes = COALESCE(NULLIF(j.notes,''), athletes.crm_notes)
      FROM (SELECT json_extract(value,'$.id') AS id, json_extract(value,'$.phone') AS phone, json_extract(value,'$.digits') AS digits, json_extract(value,'$.facility') AS facility,
                   json_extract(value,'$.tier') AS tier, json_extract(value,'$.membership') AS membership, json_extract(value,'$.sessions') AS sessions,
                   json_extract(value,'$.paused') AS paused, json_extract(value,'$.notes') AS notes FROM json_each(?)) AS j
      WHERE athletes.id = j.id`, JSON.stringify(upd.slice(i, i + 150)));
  }
  return { added: ins.length, updated: upd.length };
}

// ---------- pages ----------
const CSS = `<style>
.crm-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.crm td,.crm th{white-space:nowrap;vertical-align:top}.crm td.nt{white-space:normal;min-width:180px;max-width:320px;color:#c9d1d9;font-size:14px}
.crm .ball{font-size:18px;background:none;border:0;cursor:pointer;padding:0 4px;opacity:.25}.crm .ball.on{opacity:1}
.tier{display:inline-block;border:1px solid #2a323b;border-radius:999px;padding:2px 9px;font-size:13px;color:#c9d1d9}
.t-active{border-color:#2f6f4f;color:#6fd39b}.t-slow{border-color:#7a5a1c;color:#e0a03a}.t-stop{border-color:#6b2a2a;color:#e57373}.t-paused{border-color:#3b4a6b;color:#9fb6e8}.t-new{border-color:#2b5f73;color:#60C9E7}
.imp td{font-size:14px}.imp tr.off td{opacity:.45}.act{display:inline-block;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:700;letter-spacing:.3px}
.a-new{background:#123826;color:#6fd39b}.a-update{background:#10303c;color:#60C9E7}.a-shared{background:#3a2c0e;color:#e0a03a}.a-dup,.a-error{background:#3a1414;color:#e57373}
dialog.ce{background:#0f1419;color:#fff;border:1px solid #2a323b;border-radius:12px;width:min(520px,94vw);padding:18px}dialog.ce::backdrop{background:rgba(0,0,0,.6)}
.chk{display:flex;align-items:center;gap:8px;margin-top:12px}.chk input{width:auto}
</style>`;
const tierCls = (t) => (t === 'Active' ? 't-active' : t === 'Slowing Down' ? 't-slow' : t === 'Paused' ? 't-paused' : /^Stopped/.test(t || '') ? 't-stop' : /^(New|Nov)/.test(t || '') ? 't-new' : '');
const tierPill = (t) => (t ? `<span class="tier ${tierCls(t)}">${esc(t)}</span>` : '<span class="muted">—</span>');
const opts = (list, v, blank) => `${blank ? `<option value="">${blank}</option>` : ''}${list.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;

function filters(q) {
  const f = { term: (q.get('q') || '').trim(), fac: q.get('fac') || '', tier: q.get('tier') || '', mem: q.get('mem') || '' };
  let sql = `SELECT a.*, u.name AS parent, u.phone AS parent_phone, u.email FROM athletes a LEFT JOIN users u ON u.id = a.parent_id WHERE 1=1`;
  const args = [];
  if (f.fac === '1') sql += ' AND a.facility = 1';
  if (f.fac === '0') sql += ' AND a.facility = 0';
  if (TIERS.includes(f.tier)) { sql += ' AND a.tier = ?'; args.push(f.tier); } else if (f.tier === 'none') sql += ' AND a.tier IS NULL';
  if (MEMBERSHIPS.includes(f.mem)) { sql += " AND (a.membership = ? OR (a.membership IS NULL AND a.parent_id <> 0 AND a.status = ?))"; args.push(f.mem, f.mem); }
  if (f.term) {
    const d = f.term.replace(/\D/g, '');
    if (d.length >= 3) { sql += " AND (a.phone_digits LIKE ? OR replace(replace(replace(replace(replace(u.phone,' ',''),'-',''),'(',''),')',''),'+','') LIKE ? OR a.name LIKE ?)"; args.push(`%${d.slice(-10)}%`, `%${d.slice(-10)}%`, `%${f.term}%`); }
    else { sql += ' AND (a.name LIKE ? OR u.name LIKE ? OR a.crm_notes LIKE ?)'; args.push(`%${f.term}%`, `%${f.term}%`, `%${f.term}%`); }
  }
  return { f, sql, args };
}
const qs = (f, extra = {}) => { const o = { q: f.term, fac: f.fac, tier: f.tier, mem: f.mem, ...extra }; return Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${enc(v)}`).join('&'); };

export async function contactsPage(db, P, q) {
  const { f, sql, args } = filters(q);
  const page = Math.max(1, +q.get('p') || 1);
  const [rows, tot, counts] = await Promise.all([
    all(db, `${sql} ORDER BY a.name COLLATE NOCASE LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}`, ...args),
    one(db, `SELECT COUNT(*) AS n FROM (${sql})`, ...args),
    one(db, "SELECT COUNT(*) AS n, SUM(facility) AS fac, SUM(parent_id = 0) AS crm FROM athletes"),
  ]);
  const more = rows.length > PAGE; if (more) rows.pop();
  const back = `/coach/athletes?view=contacts${qs(f) ? '&' + qs(f) : ''}${page > 1 ? `&p=${page}` : ''}`;
  const sel = (name, list, v, all) => `<select name="${name}" onchange="this.form.submit()" style="width:auto">${`<option value="">${all}</option>`}${list.map((x) => `<option value="${esc(x[0] ?? x)}" ${String(x[0] ?? x) === v ? 'selected' : ''}>${esc(x[1] ?? x)}</option>`).join('')}</select>`;
  const body = `${CSS}
<div class="crm-top"><h1 style="margin:0;flex:1">Athletes</h1><a class="btn small" href="/coach/athletes/new">+ Add athlete</a><a class="btn small ghost" href="/coach/athletes/import">Import CSV</a><a class="btn small ghost" href="/coach/athletes/export.csv${qs(f) ? '?' + qs(f) : ''}">Export CSV</a></div>
<div class="row" style="margin-bottom:12px"><a class="btn small ghost" href="/coach/athletes">Roster</a><a class="btn small" href="/coach/athletes?view=contacts">Contacts</a></div>
<form method="get" class="row" style="margin-bottom:10px;gap:8px;flex-wrap:wrap"><input type="hidden" name="view" value="contacts">
<input name="q" value="${esc(f.term)}" placeholder="Search name, phone or notes" style="flex:1;min-width:200px">
${sel('fac', [['1', '⚾ Facility'], ['0', 'Not facility']], f.fac, 'All contacts')}
${sel('tier', [...TIERS.map((t) => [t, t]), ['none', 'No tier']], f.tier, 'Any tier')}
${sel('mem', MEMBERSHIPS.map((m) => [m, m]), f.mem, 'Any membership')}
<button class="btn small">Search</button>${f.term || f.fac || f.tier || f.mem ? '<a class="btn small ghost" href="/coach/athletes?view=contacts">Clear</a>' : ''}</form>
<p class="muted" style="margin:0 0 10px;font-size:14px">${tot.n} shown · ${counts.n} on the roster · ${counts.fac || 0} ⚾ facility · ${counts.crm || 0} without a portal account</p>
<div class="card scroll"><table class="crm"><thead><tr><th>Name</th><th>⚾</th><th>Phone</th><th>Membership</th><th>Retention tier</th><th>Notes</th><th></th></tr></thead><tbody>
${rows.map((a) => { const ph = phoneOf(a), mem = membershipOf(a); return `<tr data-id="${a.id}" data-name="${esc(a.name)}" data-phone="${esc(a.phone || '')}" data-fac="${a.facility ? 1 : 0}" data-tier="${esc(a.tier || '')}" data-mem="${esc(a.membership || '')}" data-ses="${a.crm_sessions ?? ''}" data-paused="${a.crm_paused ? 1 : 0}" data-notes="${esc(a.crm_notes || '')}">
<td><a href="/coach/athletes/${a.id}">${esc(a.name)}</a>${a.parent_id ? '' : ' <span class="muted" style="font-size:12px">· no portal</span>'}${a.crm_paused ? ' <span class="tier t-paused">Paused</span>' : ''}</td>
<td><form method="post" action="/coach/athletes/${a.id}/crm" class="inline"><input type="hidden" name="only" value="facility"><input type="hidden" name="facility" value="${a.facility ? 0 : 1}"><input type="hidden" name="back" value="${esc(back)}"><button class="ball${a.facility ? ' on' : ''}" title="${a.facility ? 'Facility client: tap to remove' : 'Tap to mark as facility client'}" aria-label="${a.facility ? 'Facility client' : 'Not a facility client'}">⚾</button></form></td>
<td>${ph ? `<a href="tel:${esc(phoneDigits(ph))}">${esc(phoneShow(ph) || ph)}</a>` : '<span class="muted">—</span>'}</td>
<td>${mem ? esc(mem) : '<span class="muted">—</span>'}</td><td>${tierPill(a.tier)}</td>
<td class="nt">${esc((a.crm_notes || '').slice(0, 140))}${(a.crm_notes || '').length > 140 ? '…' : ''}${a.crm_sessions != null ? `<div class="muted" style="font-size:12px">${a.crm_sessions} sessions</div>` : ''}</td>
<td><button type="button" class="btn small ghost" data-edit>Edit</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">No contacts match.</td></tr>'}
</tbody></table></div>
<div class="row" style="justify-content:space-between">${page > 1 ? `<a class="btn small ghost" href="/coach/athletes?view=contacts&${qs(f, { p: page - 1 })}">← Previous</a>` : '<span></span>'}${more ? `<a class="btn small ghost" href="/coach/athletes?view=contacts&${qs(f, { p: page + 1 })}">Next ${PAGE} →</a>` : ''}</div>
<dialog class="ce" id="ce"><form method="post" id="ce-f"><h2 style="margin-top:0" id="ce-h">Edit</h2><input type="hidden" name="back" value="${esc(back)}">
<label>Phone</label><input name="phone" inputmode="tel" placeholder="(305) 555-0142">
<label class="chk"><input type="checkbox" name="facility" value="1"> ⚾ Facility client</label>
<label>Membership status</label><select name="membership">${opts(MEMBERSHIPS, null, '—')}</select>
<label>Retention tier</label><select name="tier">${opts(TIERS, null, '—')}</select>
<label>Sessions</label><input name="sessions" inputmode="numeric" pattern="[0-9]*">
<label class="chk"><input type="checkbox" name="paused" value="1"> Paused</label>
<label>Notes</label><textarea name="notes" rows="3"></textarea>
<div class="row" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn small ghost" onclick="document.getElementById('ce').close()">Cancel</button><button class="btn small">Save</button></div></form></dialog>
<script>(function(){var d=document.getElementById('ce'),f=document.getElementById('ce-f');document.querySelectorAll('[data-edit]').forEach(function(b){b.onclick=function(){var r=b.closest('tr'),g=function(k){return r.getAttribute('data-'+k)};f.action='/coach/athletes/'+g('id')+'/crm';document.getElementById('ce-h').textContent=g('name');f.phone.value=g('phone');f.facility.checked=g('fac')==='1';f.membership.value=g('mem');f.tier.value=g('tier');f.sessions.value=g('ses');f.paused.checked=g('paused')==='1';f.notes.value=g('notes');d.showModal()}})})();</script>`;
  return P({ title: 'Contacts', active: '/coach/athletes', body });
}

// Owner card on the athlete page
export function crmCard(a, back) {
  return `${CSS}<div class="card"><h2>Contact &amp; retention</h2><form method="post" action="/coach/athletes/${a.id}/crm"><input type="hidden" name="back" value="${esc(back)}">
<label>Phone${a.parent_id ? ' <span class="muted" style="font-weight:400">(parent account: ' + esc(a.parent_phone || 'none') + ')</span>' : ''}</label><input name="phone" inputmode="tel" value="${esc(a.phone || '')}" placeholder="(305) 555-0142">
<label class="chk"><input type="checkbox" name="facility" value="1" ${a.facility ? 'checked' : ''}> ⚾ Facility client</label>
<label>Membership status</label><select name="membership">${opts(MEMBERSHIPS, a.membership, a.parent_id && MEMBERSHIPS.includes(a.status) ? `— (from billing: ${esc(a.status)})` : '—')}</select>
<label>Retention tier</label><select name="tier">${opts(TIERS, a.tier, '—')}</select>
<label>Sessions</label><input name="sessions" inputmode="numeric" pattern="[0-9]*" value="${a.crm_sessions ?? ''}">
<label class="chk"><input type="checkbox" name="paused" value="1" ${a.crm_paused ? 'checked' : ''}> Paused</label>
<label>Notes</label><textarea name="notes" rows="3">${esc(a.crm_notes || '')}</textarea>
<div style="margin-top:12px"><button class="btn small">Save</button></div></form>
<p class="muted" style="font-size:13px;margin-bottom:0">For your records only: these fields never change billing and never message anyone.</p></div>`;
}

const safeBack = (b, id) => (/^\/coach\/athletes(\/|\?|$)/.test(String(b || '')) ? b : `/coach/athletes/${id}`);
export async function saveCrm(db, id, f) {
  const a = await one(db, 'SELECT id FROM athletes WHERE id = ?', id);
  if (!a) return redirect('/coach/athletes?view=contacts');
  const back = safeBack(f.get('back'), id);
  if (f.get('only') === 'facility') { await run(db, 'UPDATE athletes SET facility = ? WHERE id = ?', f.get('facility') === '1' ? 1 : 0, id); return redirect(back); }
  const phone = String(f.get('phone') || '').trim(), d = phoneDigits(phone);
  if (phone && !d) return redirect(`${back}${back.includes('?') ? '&' : '?'}err=${enc("That phone number doesn't look right.")}`);
  const s = String(f.get('sessions') || '').trim();
  await run(db, 'UPDATE athletes SET phone = ?, phone_digits = ?, facility = ?, membership = ?, tier = ?, crm_sessions = ?, crm_paused = ?, crm_notes = ? WHERE id = ?',
    d ? phoneShow(d) : null, d || null, f.get('facility') === '1' ? 1 : 0, pick(MEMBERSHIPS, f.get('membership')), pick(TIERS, f.get('tier')),
    s === '' || !Number.isFinite(+s) ? null : Math.max(0, Math.round(+s)), f.get('paused') === '1' ? 1 : 0, String(f.get('notes') || '').trim().slice(0, 2000) || null, id);
  return redirect(`${back}${back.includes('?') ? '&' : '?'}msg=${enc('Saved.')}`);
}

// Add athlete (one at a time)
export function addPage(P, v = {}, warn = '') {
  return P({ title: 'Add athlete', active: '/coach/athletes', body: `${CSS}<p><a href="/coach/athletes?view=contacts">← Contacts</a></p><h1>Add athlete</h1>
<p class="muted">Adds them to your roster only. Nobody gets a message, and the family can still make their own portal account later.</p>
${warn ? `<div class="alert">${warn}</div>` : ''}
<form method="post" action="/coach/athletes/new" class="card">
<label>Name</label><input name="name" required value="${esc(v.name || '')}" autocomplete="off">
<label>Phone</label><input name="phone" inputmode="tel" value="${esc(v.phone || '')}" placeholder="(305) 555-0142">
<label class="chk"><input type="checkbox" name="facility" value="1" ${v.facility === undefined || v.facility ? 'checked' : ''}> ⚾ Facility client</label>
<label>Membership status</label><select name="membership">${opts(MEMBERSHIPS, v.membership || 'Lead / Prospect')}</select>
<label>Retention tier</label><select name="tier">${opts(TIERS, v.tier, '—')}</select>
<label>Sessions</label><input name="sessions" inputmode="numeric" pattern="[0-9]*" value="${esc(v.sessions ?? '')}">
<label class="chk"><input type="checkbox" name="paused" value="1" ${v.paused ? 'checked' : ''}> Paused</label>
<label>Notes</label><textarea name="notes" rows="3">${esc(v.notes || '')}</textarea>
${warn ? '<input type="hidden" name="confirm" value="1">' : ''}
<div style="margin-top:14px"><button class="btn">${warn ? 'Save anyway' : 'Save athlete'}</button></div></form>` });
}
export async function saveNew(db, P, f) {
  const v = { name: String(f.get('name') || '').trim().replace(/\s+/g, ' ').slice(0, 120), phone: String(f.get('phone') || '').trim(), facility: f.get('facility') === '1', membership: pick(MEMBERSHIPS, f.get('membership')) || 'Lead / Prospect', tier: pick(TIERS, f.get('tier')), sessions: String(f.get('sessions') || '').trim(), paused: f.get('paused') === '1', notes: String(f.get('notes') || '').trim().slice(0, 2000) };
  if (!v.name) return addPage(P, v, 'Type the athlete\'s name.');
  const d = phoneDigits(v.phone);
  if (v.phone && !d) return addPage(P, v, "That phone number doesn't look right.");
  if (!f.get('confirm')) {
    const [c] = await classify(db, [{ line: 1, name: v.name, digits: d }]);
    if (c.action === 'update' || c.action === 'shared') return addPage(P, v, c.action === 'update' ? `<b>${esc(v.name)}</b> is already on the roster. <a href="/coach/athletes/${c.id}">Open them</a>, or save to add a second record.` : `This phone is already used by ${esc(c.why.replace(/^Same phone as /, '').replace(/: sibling\?$/, ''))}. If it's a sibling, save anyway.`);
  }
  const r = await run(db, `INSERT INTO athletes (parent_id, name, status, reviewed, phone, phone_digits, facility, tier, membership, crm_sessions, crm_paused, crm_notes, source) VALUES (0, ?, 'Inactive', 1, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')`,
    v.name, d ? phoneShow(d) : null, d || null, v.facility ? 1 : 0, v.tier, v.membership, v.sessions === '' || !Number.isFinite(+v.sessions) ? null : Math.round(+v.sessions), v.paused ? 1 : 0, v.notes || null);
  return redirect(`/coach/athletes/${r.meta?.last_row_id}?msg=${enc(`${v.name} added.`)}`);
}

// Import: step 1 upload
export function importPage(P, err = '') {
  return P({ title: 'Import CSV', active: '/coach/athletes', body: `${CSS}<p><a href="/coach/athletes?view=contacts">← Contacts</a></p><h1>Import CSV</h1>
${err ? `<div class="alert">${esc(err)}</div>` : ''}
<div class="card"><p style="margin-top:0">Columns (first row): <b>${CSV_COLS.join(', ')}</b>. Only Name is required; columns can be in any order.</p>
<ul class="muted" style="font-size:14px;padding-left:18px"><li><b>Tag:</b> ⚾, yes or 1 = facility client. With no Tag column, everyone is marked ⚾.</li><li><b>Retention Tier:</b> ${TIERS.join(' · ')}</li><li><b>Membership Status:</b> ${MEMBERSHIPS.join(' · ')} (blank = Lead / Prospect)</li><li><b>Paused:</b> yes or 1</li></ul>
<form method="post" action="/coach/athletes/import" enctype="multipart/form-data"><label>CSV file</label><input type="file" name="file" accept=".csv,text/csv,text/plain">
<details style="margin-top:10px"><summary class="muted" style="cursor:pointer">Or paste the rows</summary><textarea name="text" rows="6" placeholder="Name,Tag,Phone,Retention Tier,Membership Status,Sessions,Paused,Notes"></textarea></details>
<div style="margin-top:14px"><button class="btn">Preview</button></div></form>
<p class="muted" style="font-size:13px;margin-bottom:0">Nothing is saved until you check the preview and tap Import. No messages are sent.</p></div>` });
}
export async function startImport(db, P, request, who) {
  const f = await request.formData();
  const file = f.get('file');
  let text = String(f.get('text') || '');
  let fname = 'pasted rows';
  if (file && typeof file === 'object' && file.size) {
    if (file.size > MAX_BYTES) return importPage(P, 'That file is too big (2 MB max).');
    text = await file.text(); fname = String(file.name || 'file.csv').slice(0, 120);
  }
  if (!text.trim()) return importPage(P, 'Choose a CSV file or paste the rows.');
  const r = readRows(text);
  if (r.error) return importPage(P, r.error);
  const res = await run(db, 'INSERT INTO crm_imports (file, rows, created_by) VALUES (?, ?, ?)', fname, JSON.stringify(r.rows), who);
  await run(db, "DELETE FROM crm_imports WHERE created_at < datetime('now', '-2 days')");
  return redirect(`/coach/athletes/import/${res.meta?.last_row_id}`);
}
const ACT = { new: 'New', update: 'Update', shared: 'Shared phone', dup: 'Duplicate', error: 'Error' };
// Step 2: preview with the duplicate-phone check
export async function previewImport(db, P, id) {
  const imp = await one(db, 'SELECT * FROM crm_imports WHERE id = ?', id);
  if (!imp) return redirect('/coach/athletes/import?err=' + enc('That import expired. Upload the file again.'));
  const rows = await classify(db, JSON.parse(imp.rows));
  const c = (k) => rows.filter((r) => r.action === k).length;
  const warns = rows.filter((r) => r.warn.length).length;
  return P({ title: 'Check the import', active: '/coach/athletes', body: `${CSS}<p><a href="/coach/athletes/import">← Upload another file</a></p><h1>Check the import</h1>
<p class="muted">${esc(imp.file)} · ${rows.length} rows</p>
<div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><span class="act a-new">${c('new')} new</span><span class="act a-update">${c('update')} already on roster (update)</span><span class="act a-shared">${c('shared')} shared phone</span><span class="act a-dup">${c('dup')} duplicates</span>${c('error') ? `<span class="act a-error">${c('error')} errors</span>` : ''}${warns ? `<span class="act a-shared">${warns} with warnings</span>` : ''}</div>
<p class="muted" style="font-size:14px;margin-bottom:0"><b>Shared phone</b> = same number as someone else (often siblings): checked, uncheck it if it's the same kid. <b>Update</b> only fills in what the file has; it never erases. <b>Duplicates</b> and errors are left out.</p></div>
<form method="post" action="/coach/athletes/import/${id}">
<div class="card scroll"><table class="imp"><thead><tr><th><input type="checkbox" checked aria-label="Select all" onclick="document.querySelectorAll('input[name=r]').forEach(function(x){if(!x.disabled){x.checked=this.checked;x.closest('tr').classList.toggle('off',!x.checked)}},this)"></th><th>Row</th><th></th><th>Name</th><th>⚾</th><th>Phone</th><th>Membership</th><th>Tier</th><th>Sessions</th><th>Paused</th><th>Notes</th></tr></thead><tbody>
${rows.map((r, i) => `<tr class="${r.include ? '' : 'off'}"><td><input type="checkbox" name="r" value="${i}" ${r.include ? 'checked' : ''} ${r.action === 'error' || r.action === 'dup' ? 'disabled' : ''} onchange="this.closest('tr').classList.toggle('off',!this.checked)"></td><td class="muted">${r.line}</td>
<td><span class="act a-${r.action}">${ACT[r.action]}</span>${r.why || r.warn.length ? `<div class="muted" style="font-size:12px;white-space:normal;max-width:240px">${esc([r.why, ...r.warn].filter(Boolean).join(' · '))}</div>` : ''}</td>
<td>${esc(r.name) || '<span class="muted">—</span>'}</td><td>${r.facility ? '⚾' : ''}</td><td>${esc(r.phone)}</td><td>${esc(r.membership || (r.action === 'update' ? '' : 'Lead / Prospect'))}</td><td>${r.tier ? tierPill(r.tier) : ''}</td><td>${r.sessions ?? ''}</td><td>${r.paused ? 'Yes' : ''}</td><td class="muted" style="white-space:normal;min-width:160px">${esc(r.notes.slice(0, 100))}</td></tr>`).join('')}
</tbody></table></div>
<div class="row" style="position:sticky;bottom:0;background:#0a0e12;padding:12px 0;gap:10px"><button class="btn">Import checked rows</button><a class="btn ghost" href="/coach/athletes?view=contacts">Cancel</a></div></form>` });
}
// Step 3: save
export async function finishImport(db, id, f) {
  const imp = await one(db, 'SELECT * FROM crm_imports WHERE id = ?', id);
  if (!imp) return redirect('/coach/athletes/import?err=' + enc('That import expired. Upload the file again.'));
  const want = new Set(f.getAll('r').map(Number));
  const rows = (await classify(db, JSON.parse(imp.rows))).filter((r, i) => want.has(i) && r.action !== 'dup' && r.action !== 'error');
  const { added, updated } = await applyRows(db, rows);
  await run(db, 'DELETE FROM crm_imports WHERE id = ?', id);
  return redirect(`/coach/athletes?view=contacts&msg=${enc(`Imported: ${added} added, ${updated} updated. No messages were sent.`)}`);
}

// Export what the table shows (same columns as the import, so it can go back in)
const cell = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export async function exportCsv(db, q) {
  const { sql, args } = filters(q);
  const rows = await all(db, `${sql} ORDER BY a.name COLLATE NOCASE`, ...args);
  const lines = [[...CSV_COLS, 'Portal account', 'Parent', 'Email'].join(',')];
  for (const a of rows) lines.push([a.name, a.facility ? '⚾' : '', phoneShow(phoneOf(a)) || phoneOf(a), a.tier || '', membershipOf(a) || '', a.crm_sessions ?? '', a.crm_paused ? 'Yes' : '', a.crm_notes || '', a.parent_id ? 'Yes' : 'No', a.parent || '', a.email || ''].map(cell).join(','));
  return new Response('\uFEFF' + lines.join('\r\n') + '\r\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="jc-hitting-contacts.csv"`, 'Cache-Control': 'no-store' } });
}
