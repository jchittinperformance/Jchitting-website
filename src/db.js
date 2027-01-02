// Database schema and small helpers (Cloudflare D1)

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    phone TEXT,
    pass_hash TEXT NOT NULL,
    pass_salt TEXT NOT NULL,
    is_coach INTEGER NOT NULL DEFAULT 0,
    stripe_customer_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS logins (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS athletes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    age INTEGER,
    level TEXT,
    reviewed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Inactive',
    plan INTEGER,
    plan_rate INTEGER,
    period TEXT,
    sessions_allowed INTEGER NOT NULL DEFAULT 0,
    extra_credits INTEGER NOT NULL DEFAULT 0,
    single_credits INTEGER NOT NULL DEFAULT 0,
    stripe_subscription_id TEXT,
    cancel_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    hour INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'booked',
    source TEXT NOT NULL,
    period TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    cancelled_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS bookings_slot ON bookings(date, hour)`,
  `CREATE INDEX IF NOT EXISTS bookings_athlete ON bookings(athlete_id)`,
  `CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    coach TEXT,
    worked_on TEXT,
    cues TEXT,
    homework TEXT,
    video_url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS closures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    hour INTEGER,
    reason TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER,
    kind TEXT NOT NULL,
    amount INTEGER NOT NULL,
    stripe_id TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS push_subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    video_url TEXT NOT NULL,
    note TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    from_coach INTEGER NOT NULL DEFAULT 0,
    author TEXT,
    body TEXT NOT NULL,
    read_by_coach INTEGER NOT NULL DEFAULT 0,
    read_by_parent INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS blueprints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    strengths TEXT, improve TEXT, learns TEXT, focus TEXT, coach TEXT,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    period TEXT NOT NULL,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    coach TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS grades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    period TEXT NOT NULL,
    timing INTEGER, hands INTEGER, approach INTEGER, confidence INTEGER,
    comment TEXT, coach TEXT, updated TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS flags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    note TEXT, coach TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS rapsodo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    exit_velo REAL, bat_speed REAL, coach TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS pay_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    item TEXT NOT NULL,
    amount INTEGER NOT NULL,
    method TEXT NOT NULL,
    confirmed_at TEXT,
    declined_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    date TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS home_spots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    period TEXT NOT NULL,
    dow INTEGER NOT NULL,
    hour INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS home_spots_athlete ON home_spots(athlete_id, period)`,
  `CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    hour INTEGER NOT NULL,
    notified_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS week_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER,
    athlete_key TEXT NOT NULL,
    week TEXT NOT NULL,
    goal TEXT, problem TEXT, execution TEXT, cue TEXT, steps TEXT, win TEXT,
    updated_by TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(athlete_key, week)
  )`,
  'CREATE INDEX IF NOT EXISTS week_plans_athlete ON week_plans(athlete_id, week)',
  `CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL,
    r2_key TEXT NOT NULL,
    title TEXT, size INTEGER, type TEXT, coach TEXT,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS videos_athlete ON videos(athlete_id, id)',
  'CREATE INDEX IF NOT EXISTS notes_athlete ON notes(athlete_id, date)',
  'CREATE INDEX IF NOT EXISTS notes_date ON notes(date)',
  'CREATE INDEX IF NOT EXISTS logs_athlete ON logs(athlete_id, date)',
  'CREATE INDEX IF NOT EXISTS messages_athlete ON messages(athlete_id, id)',
  'CREATE INDEX IF NOT EXISTS submissions_athlete ON submissions(athlete_id, id)',
  'CREATE INDEX IF NOT EXISTS goals_athlete ON goals(athlete_id, period)',
  'CREATE INDEX IF NOT EXISTS grades_athlete ON grades(athlete_id, period)',
  'CREATE INDEX IF NOT EXISTS payments_athlete ON payments(athlete_id)',
  'CREATE INDEX IF NOT EXISTS payments_created ON payments(created_at)',
  'CREATE INDEX IF NOT EXISTS rapsodo_athlete ON rapsodo(athlete_id, date)',
  'CREATE INDEX IF NOT EXISTS waitlist_slot ON waitlist(date, hour)',
  'CREATE INDEX IF NOT EXISTS athletes_parent ON athletes(parent_id)',
  'CREATE INDEX IF NOT EXISTS pay_requests_athlete ON pay_requests(athlete_id)',
  'CREATE INDEX IF NOT EXISTS blueprints_athlete ON blueprints(athlete_id)',
  'CREATE INDEX IF NOT EXISTS flags_athlete ON flags(athlete_id)',
  'CREATE INDEX IF NOT EXISTS logins_user ON logins(user_id)',
  'CREATE INDEX IF NOT EXISTS bookings_status_date ON bookings(status, date)',
  `CREATE TABLE IF NOT EXISTS perf_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT, ms INTEGER, db_ms INTEGER, queries INTEGER, colo TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    user_name TEXT,
    action TEXT NOT NULL,
    athlete_id INTEGER,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS audit_created ON audit_log(created_at)',
];

// Columns added after launch (safe to run again)
const MIGRATIONS = [
  'ALTER TABLE athletes ADD COLUMN dob TEXT',
  'ALTER TABLE athletes ADD COLUMN grad_year INTEGER',
  'ALTER TABLE athletes ADD COLUMN bats TEXT',
  'ALTER TABLE athletes ADD COLUMN media_consent INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN heard_from TEXT',
  'ALTER TABLE users ADD COLUMN agreed_at TEXT',
  'ALTER TABLE athletes ADD COLUMN online TEXT',
  'ALTER TABLE athletes ADD COLUMN online_sub_id TEXT',
  'ALTER TABLE athletes ADD COLUMN online_cancel_at TEXT',
  'ALTER TABLE athletes ADD COLUMN routine TEXT',
  'ALTER TABLE athletes ADD COLUMN routine_updated TEXT',
  'ALTER TABLE payments ADD COLUMN method TEXT',
  'ALTER TABLE payments ADD COLUMN note TEXT',
  'ALTER TABLE logs ADD COLUMN coach_comment TEXT',
  'ALTER TABLE logs ADD COLUMN comment_by TEXT',
  'ALTER TABLE logs ADD COLUMN comment_at TEXT',
  'ALTER TABLE rapsodo ADD COLUMN avg_ev REAL',
  'ALTER TABLE rapsodo ADD COLUMN launch_angle REAL',
  'ALTER TABLE rapsodo ADD COLUMN distance REAL',
  'ALTER TABLE rapsodo ADD COLUMN hard_hit REAL',
  'ALTER TABLE rapsodo ADD COLUMN spray TEXT',
  'ALTER TABLE rapsodo ADD COLUMN hand_speed REAL',
  'ALTER TABLE rapsodo ADD COLUMN rot_acc REAL',
  'ALTER TABLE rapsodo ADD COLUMN attack_angle REAL',
  'ALTER TABLE rapsodo ADD COLUMN ope REAL',
  'ALTER TABLE rapsodo ADD COLUMN ttc REAL',
  'ALTER TABLE rapsodo ADD COLUMN early_conn REAL',
  'ALTER TABLE rapsodo ADD COLUMN conn_impact REAL',
  'ALTER TABLE athletes ADD COLUMN rc_sub_id TEXT',
  'ALTER TABLE athletes ADD COLUMN rc_until TEXT',
  'ALTER TABLE athletes ADD COLUMN rc_cancel_at TEXT',
  'ALTER TABLE athletes ADD COLUMN perf_until TEXT',
  'ALTER TABLE bookings ADD COLUMN home INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE bookings ADD COLUMN home_key TEXT',
  'ALTER TABLE bookings ADD COLUMN moves INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE bookings ADD COLUMN moved_from TEXT',
  'ALTER TABLE bookings ADD COLUMN cancel_reason TEXT',
  'ALTER TABLE bookings ADD COLUMN makeup_of TEXT',
  'CREATE TABLE IF NOT EXISTS report_videos (athlete_id INTEGER NOT NULL, period TEXT NOT NULL, video_id INTEGER NOT NULL, PRIMARY KEY (athlete_id, period))',
  'ALTER TABLE bookings ADD COLUMN confirmed_at TEXT',
  'ALTER TABLE bookings ADD COLUMN confirmed_by TEXT',
  'ALTER TABLE athletes ADD COLUMN carry_n INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE athletes ADD COLUMN next_plan INTEGER',
  `CREATE TABLE IF NOT EXISTS drills (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, station TEXT NOT NULL DEFAULT 'Tee', fixes TEXT, steps TEXT, cue TEXT, mistake TEXT, reps TEXT, ages TEXT, video_key TEXT, video_type TEXT, video_url TEXT, created_by TEXT, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS routines (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, fixes TEXT, ages TEXT, minutes INTEGER, notes TEXT, created_by TEXT, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS routine_items (id INTEGER PRIMARY KEY AUTOINCREMENT, routine_id INTEGER NOT NULL, pos INTEGER NOT NULL, block TEXT, drill_id INTEGER NOT NULL, reps TEXT)`,
  'CREATE INDEX IF NOT EXISTS routine_items_r ON routine_items(routine_id, pos)',
  `CREATE TABLE IF NOT EXISTS drill_checks (id INTEGER PRIMARY KEY AUTOINCREMENT, athlete_id INTEGER NOT NULL, date TEXT NOT NULL, drill_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(athlete_id, date, drill_id))`,
  'ALTER TABLE week_plans ADD COLUMN routine_id INTEGER',
  'ALTER TABLE bookings ADD COLUMN routine_id INTEGER',
  'ALTER TABLE athletes ADD COLUMN compare_view TEXT',
  'ALTER TABLE athletes ADD COLUMN perms TEXT',
  'ALTER TABLE bookings ADD COLUMN coach TEXT',
  'ALTER TABLE athletes ADD COLUMN carry_period TEXT',
  'ALTER TABLE closures ADD COLUMN spots INTEGER',
  'ALTER TABLE users ADD COLUMN lang TEXT',
  // CRM fields (contacts imported from the facility list or added by hand have parent_id = 0 until a parent signs up)
  'ALTER TABLE athletes ADD COLUMN phone TEXT',
  'ALTER TABLE athletes ADD COLUMN phone_digits TEXT',
  'ALTER TABLE athletes ADD COLUMN facility INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE athletes ADD COLUMN tier TEXT',
  'ALTER TABLE athletes ADD COLUMN membership TEXT',
  'ALTER TABLE athletes ADD COLUMN crm_sessions INTEGER',
  'ALTER TABLE athletes ADD COLUMN crm_paused INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE athletes ADD COLUMN crm_notes TEXT',
  'ALTER TABLE athletes ADD COLUMN source TEXT',
  'CREATE INDEX IF NOT EXISTS athletes_phone ON athletes(phone_digits)',
  'CREATE INDEX IF NOT EXISTS athletes_crm ON athletes(facility, tier, membership)',
  'ALTER TABLE submissions ADD COLUMN r2_key TEXT',
  'ALTER TABLE submissions ADD COLUMN type TEXT',
  'ALTER TABLE submissions ADD COLUMN size INTEGER',
  'ALTER TABLE submissions ADD COLUMN reply_id INTEGER',
  'ALTER TABLE submissions ADD COLUMN reply_note TEXT',
  'ALTER TABLE submissions ADD COLUMN reply_by TEXT',
  `CREATE TABLE IF NOT EXISTS swing_checks (id INTEGER PRIMARY KEY AUTOINCREMENT, athlete TEXT NOT NULL, age INTEGER, level TEXT, name TEXT NOT NULL, phone TEXT, phone_digits TEXT, email TEXT,
    note TEXT, upload_token TEXT, video_key TEXT, video_type TEXT, athlete_id INTEGER, reply_key TEXT, reply_type TEXT, reply_note TEXT, reply_by TEXT, reply_token TEXT, replied_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  'ALTER TABLE users ADD COLUMN report_lang TEXT',
  'ALTER TABLE grades ADD COLUMN rhythm INTEGER',
  'ALTER TABLE grades ADD COLUMN balance INTEGER',
  'ALTER TABLE grades ADD COLUMN lower INTEGER',
  'ALTER TABLE grades ADD COLUMN rotation INTEGER',
  'ALTER TABLE grades ADD COLUMN bat_path INTEGER',
  'ALTER TABLE grades ADD COLUMN contact INTEGER',
  'ALTER TABLE grades ADD COLUMN quality INTEGER',
  'ALTER TABLE grades ADD COLUMN adjust INTEGER',
  'ALTER TABLE grades ADD COLUMN coachable INTEGER',
  'ALTER TABLE grades ADD COLUMN focus INTEGER',
  'ALTER TABLE grades ADD COLUMN strengths TEXT',
  'ALTER TABLE grades ADD COLUMN working_on TEXT',
  'ALTER TABLE grades ADD COLUMN next_focus TEXT',
  'ALTER TABLE swing_checks ADD COLUMN area TEXT',
  'ALTER TABLE swing_checks ADD COLUMN city TEXT',
  'CREATE INDEX IF NOT EXISTS swing_checks_phone ON swing_checks(phone_digits)',
  'CREATE UNIQUE INDEX IF NOT EXISTS swing_checks_token ON swing_checks(reply_token)',
  `CREATE TABLE IF NOT EXISTS signup_ips (ip TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')))`,
  'CREATE INDEX IF NOT EXISTS signup_ips_ip ON signup_ips(ip, at)',
  `CREATE TABLE IF NOT EXISTS crm_imports (id INTEGER PRIMARY KEY AUTOINCREMENT, file TEXT, rows TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  'ALTER TABLE athletes ADD COLUMN photo_key TEXT',
  'ALTER TABLE athletes ADD COLUMN photo_at TEXT',
  `CREATE TABLE IF NOT EXISTS password_resets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token_hash TEXT, expires_at INTEGER NOT NULL DEFAULT 0, requested_at INTEGER, handled_at INTEGER, used_at INTEGER)`,
  'CREATE INDEX IF NOT EXISTS password_resets_t ON password_resets(token_hash)',
  'ALTER TABLE bookings ADD COLUMN held INTEGER',
  'ALTER TABLE athletes ADD COLUMN held_period TEXT',
  'ALTER TABLE athletes ADD COLUMN first_time INTEGER',
  'ALTER TABLE athletes ADD COLUMN free_status TEXT',
  'ALTER TABLE athletes ADD COLUMN free_note TEXT',
  'ALTER TABLE athletes ADD COLUMN rec_plan INTEGER',
  `CREATE TABLE IF NOT EXISTS session_givebacks (id INTEGER PRIMARY KEY AUTOINCREMENT, athlete_id INTEGER NOT NULL, booking_id INTEGER NOT NULL, reason TEXT NOT NULL, note TEXT, by_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  'CREATE INDEX IF NOT EXISTS session_givebacks_a ON session_givebacks(athlete_id, created_at)',
  `CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT, label TEXT, url TEXT, key TEXT UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), read_at TEXT)`,
  'CREATE INDEX IF NOT EXISTS alerts_user ON alerts(user_id, read_at)',
];

// The setup below only runs when the tables change. A fingerprint of SCHEMA + MIGRATIONS
// is stored in settings, so a fresh Worker copy checks it with one query instead of ~50.
let ready = false;
function fingerprint() {
  const text = SCHEMA.join('\n') + '\n' + MIGRATIONS.join('\n');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `${SCHEMA.length}.${MIGRATIONS.length}.${h.toString(36)}`;
}
// Columns each table already has, read from one query (SQLite keeps each table's CREATE text up to date)
function columnsOf(sql) {
  const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
  const cols = new Set(); let depth = 0, cur = '';
  for (const ch of body + ',') {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { const w = cur.trim().split(/\s+/)[0].replace(/["`\[\]]/g, '').toLowerCase(); if (w && !/^(primary|unique|foreign|check|constraint)$/.test(w)) cols.add(w); cur = ''; } else cur += ch;
  }
  return cols;
}
// Runs a list of statements in as few database calls as possible (the free plan allows 50 per page load)
async function runAll(db, list, ignoreErrors) {
  if (!list.length) return;
  if (typeof db.batch === 'function') {
    try { await db.batch(list.map((q) => db.prepare(q))); return; } catch (e) { /* fall back to one at a time below */ }
  }
  for (const q of list) { try { await db.prepare(q).run(); } catch (e) { if (!ignoreErrors) throw e; } }
}
export async function ensureSchema(db) {
  if (ready) return;
  const fp = fingerprint();
  try {
    const row = await db.prepare("SELECT value FROM settings WHERE key = 'schema_fp'").first();
    if (row && row.value === fp) { ready = true; return; }
  } catch (e) { /* first run: settings table not created yet */ }
  await runAll(db, SCHEMA, false);
  await runAll(db, MIGRATIONS.filter((q) => /^\s*CREATE TABLE/i.test(q)), true); // new tables first
  const tables = new Map(((await db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL").all()).results || []).map((t) => [t.name.toLowerCase(), columnsOf(t.sql)]));
  const add = [], other = [];
  for (const q of MIGRATIONS) {
    const m = q.match(/^\s*ALTER TABLE (\w+) ADD COLUMN (\w+)/i);
    if (!m) { if (!/^\s*CREATE TABLE/i.test(q)) other.push(q); }
    else if (!(tables.get(m[1].toLowerCase()) || new Set()).has(m[2].toLowerCase())) add.push(q);
  }
  await runAll(db, add, true); // only the columns that are missing
  await runAll(db, other, true); // indexes and the rest (all "IF NOT EXISTS")
  await db.prepare("INSERT INTO settings (key, value) VALUES ('schema_fp', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(fp).run();
  ready = true;
}

export const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results || [];
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();
// Several reads in one trip to the database (counts as one query on the free plan): [[sql, ...args], ...] -> [rows, ...]
export async function many(db, list) { const res = await db.batch(list.map(([sql, ...a]) => db.prepare(sql).bind(...a))); return res.map((r) => (r && r.results) || []); }

// Settings are small: read them all in one trip, at most every 10 seconds
let SETTINGS = null, settingsAt = 0;
export async function getSetting(db, key) {
  if (!SETTINGS || Date.now() - settingsAt > 10000) {
    const rows = (await db.prepare('SELECT key, value FROM settings').all()).results || [];
    SETTINGS = new Map(rows.map((r) => [r.key, r.value])); settingsAt = Date.now();
  }
  return SETTINGS.has(key) ? SETTINGS.get(key) : null;
}
export async function setSetting(db, key, value) {
  await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  if (SETTINGS) SETTINGS.set(key, value);
}
