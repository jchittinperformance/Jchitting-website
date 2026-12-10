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
];

let ready = false;
export async function ensureSchema(db) {
  if (ready) return;
  for (const sql of SCHEMA) await db.prepare(sql).run();
  for (const sql of MIGRATIONS) {
    try { await db.prepare(sql).run(); } catch (e) { /* column already exists */ }
  }
  ready = true;
}

export const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results || [];
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

export async function getSetting(db, key) {
  const row = await one(db, 'SELECT value FROM settings WHERE key = ?', key);
  return row ? row.value : null;
}
export async function setSetting(db, key, value) {
  await run(db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}
