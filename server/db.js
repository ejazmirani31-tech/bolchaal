import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildCourseDays } from './data/course.js';
import { CORE_LESSONS } from './data/lessons.js';
import { GRAMMAR_TOPICS } from './data/grammar.js';
import { DIALOGUES } from './data/dialogues.js';

const DB_PATH = process.env.DB_PATH || join(process.cwd(), 'data', 'bolchaal.db');
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH, { create: true });
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  avatar TEXT,
  lang TEXT NOT NULL DEFAULT 'ur',
  level TEXT NOT NULL DEFAULT 'beginner',
  status TEXT NOT NULL DEFAULT 'active',
  tier TEXT NOT NULL DEFAULT 'free',
  access_expires TEXT,
  voice TEXT NOT NULL DEFAULT '',
  rate REAL NOT NULL DEFAULT 1,
  theme TEXT NOT NULL DEFAULT 'dark',
  tutor_photo TEXT,
  bg_color TEXT,
  text_color TEXT,
  created_at TEXT NOT NULL,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ip TEXT
);

CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in-progress',
  score INTEGER,
  total INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, item_id)
);

CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS course_days (
  day INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  custom INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS grammar (
  slug TEXT PRIMARY KEY,
  level TEXT,
  data TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dialogues (
  id TEXT PRIMARY KEY,
  context TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'topic',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS voice_clips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'sentence',
  lesson TEXT NOT NULL DEFAULT '',
  speaker TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en',
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  data BLOB NOT NULL,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_voice_published ON voice_clips(published);

CREATE TABLE IF NOT EXISTS custom_courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'ur',
  data TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_progress_user ON progress(user_id, kind);
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_results_user ON results(user_id, created_at);
`);

// Databases created before the tutor photo existed get the column added in place,
// so no existing account or record is lost.
const userColumns = db.query('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('tutor_photo')) db.exec('ALTER TABLE users ADD COLUMN tutor_photo TEXT');
if (!userColumns.includes('bg_color')) db.exec('ALTER TABLE users ADD COLUMN bg_color TEXT');
if (!userColumns.includes('text_color')) db.exec('ALTER TABLE users ADD COLUMN text_color TEXT');

export const now = () => new Date().toISOString();

export function getSetting(key, fallback = null) {
  const row = db.query('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return row.value;
  }
}

export function setSetting(key, value) {
  db.query('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function defaults() {
  return {
    branding: {
      appName: 'BOL CHAAL',
      appNameUrdu: 'بول چال',
      tagline: 'Speak Urdu or Saraiki. Get natural English.',
      logo: '',
      colors: { primary: '#1fb6b0', accent: '#4fd6c8', surface: '#0a2e33' }
    },
    features: {
      script_course: 'free',
      advanced_levels: 'free',
      conversation_labs: 'free',
      grammar: 'free'
    },
    registration_open: true
  };
}

let seeded = false;

export function seedDatabase({ force = false } = {}) {
  const d = defaults();
  for (const [key, value] of Object.entries(d)) {
    if (getSetting(key, null) === null) setSetting(key, value);
  }

  const meta = getSetting('seed_version', 0);
  const dayCount = db.query('SELECT COUNT(*) AS n FROM course_days').get().n;
  if (force && dayCount === 0) {
    db.query('DELETE FROM course_days').run();
  }
  if (dayCount === 0 || force) {
    const days = buildCourseDays(CORE_LESSONS);
    const insert = db.query('INSERT OR REPLACE INTO course_days (day, data, custom, updated_at) VALUES (?, ?, 0, ?)');
    const tx = db.transaction((rows) => {
      for (const day of rows) insert.run(day.day, JSON.stringify(day), now());
    });
    tx(days);
    setSetting('seed_version', (meta || 0) + 1);
  }

  const grammarCount = db.query('SELECT COUNT(*) AS n FROM grammar').get().n;
  if (grammarCount === 0) {
    const insert = db.query('INSERT OR REPLACE INTO grammar (slug, level, data, sort) VALUES (?, ?, ?, ?)');
    const tx = db.transaction((rows) => {
      rows.forEach((topic, i) => insert.run(topic.slug, topic.level, JSON.stringify(topic), i));
    });
    tx(GRAMMAR_TOPICS);
  }

  db.query(`INSERT OR IGNORE INTO dialogues (id, context, data) VALUES (?, ?, ?)`).run('placeholder', 'daily', '{}');
  db.query(`DELETE FROM dialogues WHERE id = 'placeholder'`).run();
  const dialogueCount = db.query('SELECT COUNT(*) AS n FROM dialogues').get().n;
  if (dialogueCount === 0) {
    const insert = db.query('INSERT OR REPLACE INTO dialogues (id, context, data) VALUES (?, ?, ?)');
    const tx = db.transaction((rows) => {
      for (const dlg of rows) insert.run(dlg.id, dlg.context, JSON.stringify(dlg));
    });
    tx(DIALOGUES);
  }

  const catCount = db.query('SELECT COUNT(*) AS n FROM categories').get().n;
  if (catCount === 0) {
    const insert = db.query('INSERT OR IGNORE INTO categories (name, type, sort) VALUES (?, ?, ?)');
    const tx = db.transaction((names) => {
      names.forEach((n, i) => insert.run(n, 'topic', i));
    });
    tx(['Greetings', 'Family', 'Food', 'Shopping', 'Travel', 'Work', 'Customer Service', 'Fluency']);
  }

  if (!getSetting('admin_setup_complete', false)) {
    setSetting('admin_setup_complete', false);
  }
  seeded = true;
}

export function logActivity(userId, type, detail = '') {
  try {
    db.query('INSERT INTO activity (user_id, type, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(userId ?? null, type, typeof detail === 'string' ? detail.slice(0, 500) : JSON.stringify(detail).slice(0, 500), now());
    db.query('DELETE FROM activity WHERE id IN (SELECT id FROM activity ORDER BY id DESC LIMIT -1 OFFSET 20000)').run();
  } catch (err) {
    console.error('[activity]', err.message);
  }
}

export function listDays() {
  return db.query('SELECT day, data FROM course_days ORDER BY day ASC').all().map((row) => ({
    ...JSON.parse(row.data),
    day: row.day
  }));
}

export function getDay(day) {
  const row = db.query('SELECT data FROM course_days WHERE day = ?').get(Number(day));
  return row ? JSON.parse(row.data) : null;
}

export function getGrammarList() {
  return db.query('SELECT data FROM grammar ORDER BY sort ASC').all().map((r) => JSON.parse(r.data));
}

export function getGrammar(slug) {
  const row = db.query('SELECT data FROM grammar WHERE slug = ?').get(slug);
  return row ? JSON.parse(row.data) : null;
}

export function getDialogues() {
  return db.query('SELECT data FROM dialogues ORDER BY id ASC').all().map((r) => JSON.parse(r.data));
}

export function isSeeded() {
  return seeded;
}

export { DB_PATH };
