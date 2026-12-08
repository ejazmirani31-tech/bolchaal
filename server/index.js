import { join, resolve, extname, sep } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import crypto from 'node:crypto';
import {
  db, now, getSetting, setSetting, defaults, seedDatabase, logActivity,
  listDays, getDay, getGrammarList, getGrammar, getDialogues, DB_PATH
} from './db.js';
import { translate, suggestPhrases, STYLES, bankSize } from './data/translate.js';
import { CONTEXTS } from './data/dialogues.js';
import { LEVELS, LEVEL_LABELS } from './data/lessons.js';
import { clipMeta, listVoiceTargets, voiceStats } from './voice.js';
import { parseScript } from './scriptCourse.js';
import { buildQuiz } from './data/course.js';
import { askAnswer, ASK_STARTERS } from './data/ask.js';
import { TUTOR, TUTOR_LESSONS, tutorReply, tutorStart } from './data/tutor.js';

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = resolve(process.cwd(), 'public');
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'"
};

seedDatabase();

// ------------------------------------------------------------------ setup key
const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

function bootstrapSetupKey() {
  const hasAdmin = db.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n > 0;
  if (!hasAdmin && !getSetting('admin_setup_key_hash', null)) {
    const fromEnv = Boolean(process.env.ADMIN_SETUP_KEY);
    const key = process.env.ADMIN_SETUP_KEY || crypto.randomBytes(6).toString('hex');
    setSetting('admin_setup_key_hash', sha256(key));
    if (!fromEnv) {
      try {
        writeFileSync(join(process.cwd(), 'admin-setup-key.txt'), `${key}\n`, { mode: 0o600 });
      } catch {
        /* file is a convenience only */
      }
    }
    console.log('\n  ┌─────────────────────────────────────────────────────┐');
    console.log('  │  BOL CHAAL — super admin setup                      │');
    console.log(`  │  Open /#/admin-setup and enter the key: ${key.padEnd(12)}│`);
    console.log(`  │  ${fromEnv ? '(from ADMIN_SETUP_KEY)' : '(also in admin-setup-key.txt)'}${' '.repeat(52 - (fromEnv ? 24 : 33))}│`);
    console.log('  └─────────────────────────────────────────────────────┘\n');
  }
}
bootstrapSetupKey();

// ------------------------------------------------------------------ helpers
class HttpError extends Error {
  constructor(status, code, message) {
    super(code);
    this.status = status;
    this.code = code;
    this.message = message;
  }
}

const MSG = {
  login: { en: 'Please sign in to continue.', ur: 'جاری رکھنے کے لیے سائن اِن کریں۔', sk: 'جاری رکھݨ کیتے سائن اِن کرو۔' },
  admin: { en: 'Only the super admin can do this.', ur: 'یہ صرف سپر ایڈمن کر سکتا ہے۔', sk: 'ایہ صرف سپر ایڈمن کر سڳدے۔' },
  blocked: { en: 'This account is blocked.', ur: 'یہ اکاؤنٹ بلاک ہے۔', sk: 'ایہ کھاتہ بلاک اے۔' },
  inactive: {
    en: 'This account is not active. To renew your subscription, contact 03360758833.',
    ur: 'یہ اکاؤنٹ فعال نہیں۔ سبسکرپشن کی تجدید کے لیے 03360758833 پر رابطہ کریں۔',
    sk: 'ایہ کھاتہ فعال کائنی۔ سبسکرپشن دی تجدید کیتے 03360758833 تے رابطہ کرو۔'
  },
  upgrade: { en: 'This part needs a paid access from the administrator.', ur: 'اس حصے کے لیے ایڈمن سے پینڈ ایکسس چاہیے۔', sk: 'ایں حصے کیتے ایڈمن تُوں پینڈ ایکسس چاہیدا اے۔' },
  notFound: { en: 'Not found.', ur: 'موجود نہیں۔', sk: 'موجود کائنی۔' },
  validation: { en: 'Please check the information you entered.', ur: 'مہربانی سے درج کردہ معلومات جانچیں۔', sk: 'مہربانی نال لکھی ہوئی معلومات جانچو۔' }
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY, ...extra }
  });
}

async function readJson(req, maxBytes = 6_000_000) {
  const raw = await req.text();
  if (raw.length > maxBytes) throw new HttpError(413, 'too_large', MSG.validation);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'bad_json', MSG.validation);
  }
}

// Human voice uploads: real recordings only, no generated audio anywhere.
const VOICE_MAX_BYTES = 3_000_000;
const VOICE_MIMES = new Map([
  ['audio/mpeg', 'audio/mpeg'],
  ['audio/mp3', 'audio/mpeg'],
  ['audio/wav', 'audio/wav'],
  ['audio/wave', 'audio/wav'],
  ['audio/x-wav', 'audio/wav'],
  ['audio/ogg', 'audio/ogg'],
  ['audio/webm', 'audio/webm'],
  ['audio/mp4', 'audio/mp4'],
  ['audio/x-m4a', 'audio/mp4'],
  ['audio/m4a', 'audio/mp4'],
  ['audio/aac', 'audio/aac']
]);
const VOICE_TARGET = /^(course:\d+:\d+|dialogue:[A-Za-z0-9-]+(?::\d+)?|grammar:[A-Za-z0-9-]+:\d+:\d+|phrase:[a-f0-9]{12})$/;

function parseVoiceUpload(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(audio\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new HttpError(400, 'validation', {
      en: 'Choose a recording (mp3, wav, ogg, webm or m4a).',
      ur: 'ریکارڈنگ منتخب کریں (mp3، wav، ogg، webm یا m4a)۔',
      sk: 'ریکارڈنگ چُݨو (mp3، wav، ogg، webm یا m4a)۔'
    });
  }
  const mime = VOICE_MIMES.get(match[1].toLowerCase());
  if (!mime) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['file'] });
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['file'] });
  if (buffer.length > VOICE_MAX_BYTES) throw new HttpError(413, 'too_large', MSG.validation);
  return { mime, buffer };
}

function voiceUploadFields(body) {
  const target = String(body.target || '').trim();
  if (!VOICE_TARGET.test(target)) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['target'] });
  const label = String(body.label || '').trim().slice(0, 400);
  if (!label) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['label'] });
  const kind = target.startsWith('dialogue:') && target.split(':').length === 2 ? 'dialogue' : 'sentence';
  return {
    target,
    label,
    kind,
    lesson: String(body.lesson || '').slice(0, 120),
    speaker: String(body.speaker || '').trim().slice(0, 60),
    published: body.published === false || body.published === 0 || body.published === '0' ? 0 : 1
  };
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function currentUser(req) {
  const token = parseCookies(req.headers.get('cookie')).bc_session;
  if (!token) return null;
  const row = db
    .query(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`)
    .get(token, now());
  return row || null;
}

function requireUser(req) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, 'auth_required', MSG.login);
  if (user.status === 'blocked') throw new HttpError(403, 'blocked', MSG.blocked);
  if (user.status === 'inactive') throw new HttpError(403, 'inactive', MSG.inactive);
  return user;
}

function requireAdmin(req) {
  const user = requireUser(req);
  if (user.role !== 'admin') throw new HttpError(403, 'admin_only', MSG.admin);
  return user;
}

function tierOf(user) {
  if (!user) return 'free';
  if (user.tier !== 'paid') return 'free';
  if (user.access_expires) {
    const end = new Date(user.access_expires).getTime();
    if (Number.isFinite(end) && end < Date.now()) return 'free';
  }
  return 'paid';
}

function featureEnabled(user, key) {
  if (user && user.role === 'admin') return true;
  const features = getSetting('features', defaults().features);
  const need = features[key] || 'free';
  if (need !== 'paid') return true;
  return tierOf(user) === 'paid';
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar || '',
    tutorPhoto: user.tutor_photo || '',
    bgColor: user.bg_color || '',
    textColor: user.text_color || '',
    lang: user.lang,
    level: user.level,
    status: user.status,
    tier: user.tier,
    accessExpires: user.access_expires || null,
    effectiveTier: tierOf(user),
    voice: user.voice,
    rate: user.rate,
    theme: user.theme,
    createdAt: user.created_at,
    lastLogin: user.last_login
  };
}

function setSessionCookie(token, secure) {
  return `bc_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${secure ? '; Secure' : ''}`;
}

function createSession(userId, req) {
  const token = crypto.randomBytes(32).toString('hex');
  db.query('INSERT INTO sessions (token, user_id, created_at, expires_at, ip) VALUES (?, ?, ?, ?, ?)').run(
    token,
    userId,
    now(),
    new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
    req.headers.get('x-forwarded-for') || 'local'
  );
  db.query('DELETE FROM sessions WHERE expires_at < ?').run(now());
  return token;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

function validateRegistration({ name, email, password }) {
  const errors = [];
  if (!name || String(name).trim().length < 2) errors.push('name');
  if (!email || !EMAIL_RE.test(String(email).trim())) errors.push('email');
  if (!password || String(password).length < 8) errors.push('password');
  return errors;
}

async function hashPassword(pw) {
  return Bun.password.hash(String(pw), { algorithm: 'argon2id' });
}

async function verifyPassword(pw, hash) {
  try {
    return await Bun.password.verify(String(pw), hash);
  } catch {
    return false;
  }
}

// Simple in-memory rate limiting (per IP + bucket).
const buckets = new Map();
function rateLimit(req, bucket, max, windowMs) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  const key = `${bucket}:${ip}`;
  const nowMs = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.reset < nowMs) {
    buckets.set(key, { count: 1, reset: nowMs + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= max;
}

function dayForUser(dayNum) {
  return getDay(dayNum);
}

function dayLocked(user, day) {
  if (!day) return false;
  if (day.kind === 'conversation' && !featureEnabled(user, 'conversation_labs')) return true;
  if (day.level === 'advanced' && !featureEnabled(user, 'advanced_levels')) return true;
  return false;
}

function progressMap(userId, kind) {
  const rows = db.query('SELECT item_id, status, score, total FROM progress WHERE user_id = ? AND kind = ?').all(userId, kind);
  const map = {};
  for (const r of rows) map[r.item_id] = { status: r.status, score: r.score, total: r.total };
  return map;
}

function streakFor(userId) {
  const rows = db
    .query("SELECT DISTINCT substr(created_at, 1, 10) AS d FROM activity WHERE user_id = ? ORDER BY d DESC LIMIT 400")
    .all(userId)
    .map((r) => r.d);
  if (!rows.length) return 0;
  const today = new Date();
  const iso = (dt) => dt.toISOString().slice(0, 10);
  const yesterday = new Date(today.getTime() - 86400000);
  let streak = 0;
  let cursor = rows[0] === iso(today) ? today : rows[0] === iso(yesterday) ? yesterday : null;
  if (!cursor) return 0;
  const set = new Set(rows);
  while (set.has(iso(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return streak;
}

function userStats(user) {
  const days = listDays();
  const done = progressMap(user.id, 'course');
  const grammarDone = progressMap(user.id, 'grammar');
  const completed = Object.keys(done).filter((k) => done[k].status === 'completed');
  const completedDays = days.filter((d) => done[d.day] && done[d.day].status === 'completed');
  const minutes = completedDays.reduce((sum, d) => sum + (d.minutes || 10), 0);
  const currentDay = days.find((d) => !(done[d.day] && done[d.day].status === 'completed'))?.day || days.length;
  const results = db.query('SELECT score, total FROM results WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(user.id);
  const avg = results.length
    ? Math.round(results.reduce((s, r) => s + (r.total ? (r.score / r.total) * 100 : 0), 0) / results.length)
    : 0;
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const count = db
      .query("SELECT COUNT(*) AS n FROM activity WHERE user_id = ? AND substr(created_at,1,10) = ?")
      .get(user.id, d).n;
    week.push({ date: d, count });
  }
  return {
    lessonsCompleted: completed.length,
    totalDays: days.length,
    currentDay,
    streak: streakFor(user.id),
    minutes,
    grammarCompleted: Object.keys(grammarDone).filter((k) => grammarDone[k].status === 'completed').length,
    grammarTotal: getGrammarList().length,
    tests: { count: results.length, average: avg },
    week,
    progressPercent: days.length ? Math.round((completed.length / days.length) * 100) : 0
  };
}

function originOk(req) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    const o = new URL(origin);
    // Behind a reverse proxy (Cloudflare tunnel, Vercel rewrite) the Host header is the
    // proxy's host, so the original host the browser asked for is compared as well.
    const forwardedHost = String(req.headers.get('x-forwarded-host') || '').split(',')[0].trim();
    return (
      o.host === req.headers.get('host') ||
      (forwardedHost !== '' && o.host === forwardedHost) ||
      o.hostname === 'localhost' ||
      o.hostname === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ static files
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function staticFile(pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = resolve(join(PUBLIC_DIR, rel));
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + sep)) return null;
  if (!existsSync(filePath)) return null;
  const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
  const ext = extname(filePath).toLowerCase();
  // Code and markup must revalidate so updates reach installed PWAs; images stay cached.
  const noCache = type.startsWith('text/html') || ['.js', '.css', '.webmanifest', '.json'].includes(ext) || pathname === '/sw.js';
  return new Response(readFileSync(filePath), {
    headers: {
      'Content-Type': type,
      'Cache-Control': noCache ? 'no-cache' : 'public, max-age=3600',
      ...SECURITY
    }
  });
}

// ------------------------------------------------------------------ practice
const PRACTICE_MODES = ['listen', 'read-listen', 'repeat', 'speak', 'sentence', 'conversation', 'pronunciation', 'ask', 'tutor'];

function practiceItems(mode, { level, day, context, limit = 12 }) {
  if (mode === 'ask') {
    return { starters: ASK_STARTERS };
  }
  if (mode === 'tutor') {
    // The tutor fetches its own opening from /api/tutor.
    return {};
  }
  if (mode === 'conversation') {
    const all = getDialogues();
    const filtered = context ? all.filter((d) => d.context === context) : all;
    return { dialogues: filtered.slice(0, 6) };
  }
  const days = listDays();
  let pool = days;
  if (day) pool = days.filter((d) => d.day === Number(day));
  else if (level) pool = days.filter((d) => d.level === level);
  if (!pool.length) pool = days;
  const items = [];
  for (const d of pool) {
    for (const s of d.sentences || []) {
      if (items.length >= limit) break;
      items.push({ en: s.en, ur: s.ur, sk: s.sk, day: d.day, level: d.level, title: d.title, kind: d.kind });
    }
    if (items.length >= limit) break;
  }
  return { items };
}

// ------------------------------------------------------------------ routes
async function handleApi(req, url) {
  const { pathname } = url;
  const method = req.method.toUpperCase();
  const seg = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  // seg[0] === 'api'

  if (method !== 'GET' && method !== 'HEAD' && !originOk(req)) {
    throw new HttpError(403, 'bad_origin', MSG.validation);
  }

  // ---- health + bootstrap
  if (pathname === '/api/health') return json({ ok: true, time: now(), days: listDays().length });

  if (pathname === '/api/bootstrap') {
    const user = currentUser(req);
    const branding = getSetting('branding', defaults().branding);
    const features = getSetting('features', defaults().features);
    const adminExists = db.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n > 0;
    return json({
      app: { ...branding, version: '1.0.0', bank: bankSize(), node: 'bun' },
      features,
      featureAccess: {
        script_course: featureEnabled(user, 'script_course'),
        advanced_levels: featureEnabled(user, 'advanced_levels'),
        conversation_labs: featureEnabled(user, 'conversation_labs'),
        grammar: featureEnabled(user, 'grammar')
      },
      registrationOpen: getSetting('registration_open', true),
      adminExists,
      adminSetupPending: !adminExists,
      user: publicUser(user),
      languages: [
        { key: 'ur', label: { en: 'Urdu to English', ur: 'اردو سے انگریزی', sk: 'اردو تُوں انگریزی' } },
        { key: 'sk', label: { en: 'Saraiki to English', ur: 'سرائیکی سے انگریزی', sk: 'سرائیکی تُوں انگریزی' } }
      ],
      levels: LEVELS.map((k) => ({ key: k, label: LEVEL_LABELS[k] })),
      styles: STYLES,
      contexts: CONTEXTS,
      practiceModes: PRACTICE_MODES
    });
  }

  // ---- auth
  if (pathname === '/api/auth/register' && method === 'POST') {
    if (!rateLimit(req, 'register', 12, 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    if (!getSetting('registration_open', true)) throw new HttpError(403, 'closed', MSG.validation);
    const body = await readJson(req);
    const errors = validateRegistration(body);
    if (errors.length) throw new HttpError(400, 'validation', { ...MSG.validation, fields: errors });
    const email = String(body.email).trim().toLowerCase();
    const exists = db.query('SELECT id FROM users WHERE email = ?').get(email);
    if (exists) throw new HttpError(409, 'email_taken', { ...MSG.validation, fields: ['email'] });
    const lang = body.lang === 'sk' ? 'sk' : 'ur';
    const level = LEVELS.includes(body.level) ? body.level : 'beginner';
    const hash = await hashPassword(body.password);
    const info = db
      .query('INSERT INTO users (name, email, password_hash, role, lang, level, status, tier, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(String(body.name).trim().slice(0, 60), email, hash, 'user', lang, level, 'active', 'free', now(), now());
    const user = db.query('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = createSession(user.id, req);
    logActivity(user.id, 'register', 'new account');
    return json({ user: publicUser(user) }, 201, { 'Set-Cookie': setSessionCookie(token, url.protocol === 'https:') });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    if (!rateLimit(req, 'login', 15, 5 * 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    const body = await readJson(req);
    const email = String(body.email || '').trim().toLowerCase();
    const user = db.query('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !(await verifyPassword(body.password || '', user.password_hash))) {
      throw new HttpError(401, 'bad_credentials', {
        en: 'Email or password is not correct.',
        ur: 'ای میل یا پاس ورڈ درست نہیں۔',
        sk: 'ای میل یا پاس ورڈ درست کائنی۔'
      });
    }
    if (user.status === 'blocked') throw new HttpError(403, 'blocked', MSG.blocked);
    if (user.status === 'inactive') throw new HttpError(403, 'inactive', MSG.inactive);
    db.query('UPDATE users SET last_login = ? WHERE id = ?').run(now(), user.id);
    const token = createSession(user.id, req);
    logActivity(user.id, 'login', 'signed in');
    return json({ user: publicUser(user) }, 200, { 'Set-Cookie': setSessionCookie(token, url.protocol === 'https:') });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = parseCookies(req.headers.get('cookie')).bc_session;
    if (token) db.query('DELETE FROM sessions WHERE token = ?').run(token);
    return json({ ok: true }, 200, { 'Set-Cookie': 'bc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
  }

  // ---- profile
  if (pathname === '/api/me' && method === 'GET') {
    const user = requireUser(req);
    const history = db
      .query('SELECT type, detail, created_at FROM activity WHERE user_id = ? ORDER BY id DESC LIMIT 10')
      .all(user.id);
    return json({ user: publicUser(user), stats: userStats(user), history });
  }

  if (pathname === '/api/me' && method === 'PATCH') {
    const user = requireUser(req);
    const body = await readJson(req);
    const updates = [];
    const params = [];
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2 || name.length > 60) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['name'] });
      updates.push('name = ?');
      params.push(name);
    }
    if (body.lang !== undefined) {
      if (!['ur', 'sk'].includes(body.lang)) throw new HttpError(400, 'validation', MSG.validation);
      updates.push('lang = ?');
      params.push(body.lang);
    }
    if (body.level !== undefined) {
      if (!LEVELS.includes(body.level)) throw new HttpError(400, 'validation', MSG.validation);
      updates.push('level = ?');
      params.push(body.level);
    }
    if (body.theme !== undefined) {
      if (!['dark', 'light'].includes(body.theme)) throw new HttpError(400, 'validation', MSG.validation);
      updates.push('theme = ?');
      params.push(body.theme);
    }
    if (body.voice !== undefined) {
      updates.push('voice = ?');
      params.push(String(body.voice).slice(0, 120));
    }
    if (body.rate !== undefined) {
      const rate = Number(body.rate);
      if (!Number.isFinite(rate) || rate < 0.5 || rate > 1.5) throw new HttpError(400, 'validation', MSG.validation);
      updates.push('rate = ?');
      params.push(rate);
    }
    const HEX = /^#[0-9a-fA-F]{6}$/;
    if (body.bgColor !== undefined) {
      const bg = String(body.bgColor || '').trim();
      if (bg && !HEX.test(bg)) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['bgColor'] });
      updates.push('bg_color = ?');
      params.push(bg || null);
    }
    if (body.textColor !== undefined) {
      const text = String(body.textColor || '').trim();
      if (text && !HEX.test(text)) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['textColor'] });
      updates.push('text_color = ?');
      params.push(text || null);
    }
    if (body.avatar !== undefined) {
      const avatar = String(body.avatar || '');
      if (avatar && !/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(avatar)) {
        throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['avatar'] });
      }
      if (avatar.length > 900_000) throw new HttpError(413, 'too_large', MSG.validation);
      updates.push('avatar = ?');
      params.push(avatar || null);
    }
    if (!updates.length) throw new HttpError(400, 'nothing', MSG.validation);
    params.push(user.id);
    db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const fresh = db.query('SELECT * FROM users WHERE id = ?').get(user.id);
    logActivity(user.id, 'profile_update', updates.map((u) => u.split(' ')[0]).join(','));
    return json({ user: publicUser(fresh) });
  }

  if (pathname === '/api/me/password' && method === 'POST') {
    const user = requireUser(req);
    const body = await readJson(req);
    if (!(await verifyPassword(body.current || '', user.password_hash))) {
      throw new HttpError(400, 'bad_password', { ...MSG.validation, fields: ['current'] });
    }
    if (!body.next || String(body.next).length < 8) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['next'] });
    const hash = await hashPassword(body.next);
    db.query('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
    logActivity(user.id, 'password_change', 'password updated');
    return json({ ok: true });
  }

  // ---- course
  if (pathname === '/api/course' && method === 'GET') {
    const user = requireUser(req);
    const days = listDays();
    const done = progressMap(user.id, 'course');
    const currentDay = days.find((d) => !(done[d.day] && done[d.day].status === 'completed'))?.day || days.length;
    return json({
      total: days.length,
      currentDay,
      progress: done,
      days: days.map((d) => ({
        day: d.day,
        kind: d.kind,
        kindLabel: d.kindLabel,
        level: d.level,
        levelLabel: d.levelLabel,
        title: d.title,
        minutes: d.minutes,
        locked: dayLocked(user, d)
      }))
    });
  }

  const dayMatch = pathname.match(/^\/api\/course\/(\d+)$/);
  if (dayMatch && method === 'GET') {
    const user = requireUser(req);
    const day = dayForUser(Number(dayMatch[1]));
    if (!day) throw new HttpError(404, 'not_found', MSG.notFound);
    if (dayLocked(user, day)) throw new HttpError(403, 'upgrade', MSG.upgrade);
    const prog = db
      .query('SELECT status, score, total FROM progress WHERE user_id = ? AND kind = ? AND item_id = ?')
      .get(user.id, 'course', String(day.day));
    return json({ day, progress: prog || null });
  }

  // ---- progress + results
  if (pathname === '/api/progress' && method === 'POST') {
    const user = requireUser(req);
    const body = await readJson(req);
    const kind = String(body.kind || '');
    if (!['course', 'grammar', 'custom'].includes(kind)) throw new HttpError(400, 'validation', MSG.validation);
    const itemId = String(body.itemId || '').slice(0, 60);
    if (!itemId) throw new HttpError(400, 'validation', MSG.validation);
    const status = ['in-progress', 'completed'].includes(body.status) ? body.status : 'in-progress';
    const score = Number.isFinite(Number(body.score)) ? Math.max(0, Math.min(999, Number(body.score))) : null;
    const total = Number.isFinite(Number(body.total)) ? Math.max(0, Math.min(999, Number(body.total))) : null;
    db.query(
      `INSERT INTO progress (user_id, kind, item_id, status, score, total, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, kind, item_id) DO UPDATE SET status = excluded.status, score = excluded.score, total = excluded.total, updated_at = excluded.updated_at`
    ).run(user.id, kind, itemId, status, score, total, now());
    if (status === 'completed' && score !== null && total !== null) {
      db.query('INSERT INTO results (user_id, kind, item_id, score, total, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        user.id,
        kind,
        itemId,
        score,
        total,
        now()
      );
      logActivity(user.id, `${kind}_complete`, `item ${itemId} — ${score}/${total}`);
    } else {
      logActivity(user.id, `${kind}_progress`, `item ${itemId}`);
    }
    return json({ ok: true, stats: userStats(db.query('SELECT * FROM users WHERE id = ?').get(user.id)) });
  }

  if (pathname === '/api/stats' && method === 'GET') {
    const user = requireUser(req);
    const results = db
      .query("SELECT kind, item_id, score, total, created_at FROM results WHERE user_id = ? ORDER BY id DESC LIMIT 15")
      .all(user.id);
    const history = db
      .query("SELECT type, detail, created_at FROM activity WHERE user_id = ? ORDER BY id DESC LIMIT 25")
      .all(user.id);
    return json({ stats: userStats(user), results, history });
  }

  // ---- grammar
  if (pathname === '/api/grammar' && method === 'GET') {
    const user = requireUser(req);
    if (!featureEnabled(user, 'grammar')) throw new HttpError(403, 'upgrade', MSG.upgrade);
    const done = progressMap(user.id, 'grammar');
    return json({
      topics: getGrammarList().map((t) => ({
        slug: t.slug,
        level: t.level,
        title: t.title,
        summary: t.summary,
        progress: done[t.slug] || null
      }))
    });
  }

  const grammarMatch = pathname.match(/^\/api\/grammar\/([a-z0-9-]+)$/);
  if (grammarMatch && method === 'GET') {
    const user = requireUser(req);
    if (!featureEnabled(user, 'grammar')) throw new HttpError(403, 'upgrade', MSG.upgrade);
    const topic = getGrammar(grammarMatch[1]);
    if (!topic) throw new HttpError(404, 'not_found', MSG.notFound);
    const prog = db.query('SELECT status, score, total FROM progress WHERE user_id = ? AND kind = ? AND item_id = ?').get(user.id, 'grammar', topic.slug);
    return json({ topic, progress: prog || null });
  }

  if (pathname === '/api/dialogues' && method === 'GET') {
    requireUser(req);
    const context = url.searchParams.get('context');
    const all = getDialogues();
    return json({ dialogues: context ? all.filter((d) => d.context === context) : all, contexts: CONTEXTS });
  }

  // ---- practice
  const practiceMatch = pathname.match(/^\/api\/practice\/([a-z-]+)$/);
  if (practiceMatch && method === 'GET') {
    const user = requireUser(req);
    const mode = practiceMatch[1];
    if (!PRACTICE_MODES.includes(mode)) throw new HttpError(404, 'not_found', MSG.notFound);
    const data = practiceItems(mode, {
      level: url.searchParams.get('level') || '',
      day: url.searchParams.get('day') || '',
      context: url.searchParams.get('context') || '',
      limit: Number(url.searchParams.get('limit') || 12)
    });
    const advancedLocked = !featureEnabled(user, 'advanced_levels');
    const filtered = (data.items || []).filter((i) => !(advancedLocked && i.level === 'advanced'));
    return json({ mode, ...data, ...(data.dialogues ? {} : { items: filtered }) });
  }

  // ---- practice agent: answer an everyday question in spoken English
  if (pathname === '/api/practice/ask' && method === 'POST') {
    const user = requireUser(req);
    if (!rateLimit(req, 'ask', 40, 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    const body = await readJson(req, 4000);
    const question = String(body.question || '').trim().slice(0, 300);
    if (question.length < 2) throw new HttpError(400, 'validation', MSG.validation);
    const lang = body.lang === 'sk' ? 'sk' : 'ur';
    const result = askAnswer(question, { lang });
    logActivity(user.id, 'practice_ask', `${result.kind}: ${question.slice(0, 60)}`);
    return json({ ...result, lang });
  }

  // ---- tutor: a teacher you can talk to. Local engine, no cloud AI, no cost.
  if (pathname === '/api/tutor' && method === 'GET') {
    requireUser(req);
    const lang = url.searchParams.get('lang') === 'sk' ? 'sk' : 'ur';
    return json({ ...tutorStart({ lang }), lang });
  }

  if (pathname === '/api/tutor' && method === 'POST') {
    const user = requireUser(req);
    if (!rateLimit(req, 'tutor', 60, 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    const body = await readJson(req, 4000);
    const message = String(body.message || '').trim().slice(0, 300);
    if (!message) throw new HttpError(400, 'validation', MSG.validation);
    const lang = body.lang === 'sk' ? 'sk' : 'ur';
    const lessonId = TUTOR_LESSONS.some((l) => l.id === body.lessonId) ? body.lessonId : null;
    const result = tutorReply(message, { lang, lessonId });
    logActivity(user.id, 'tutor', `${result.kind}: ${message.slice(0, 60)}`);
    return json({ ...result, tutor: TUTOR, lang });
  }

  // The learner can put their own photo on the teacher's face.
  if (pathname === '/api/tutor/photo' && method === 'PATCH') {
    const user = requireUser(req);
    const body = await readJson(req);
    const photo = String(body.photo || '');
    if (photo && !/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(photo)) {
      throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['photo'] });
    }
    if (photo.length > 900_000) throw new HttpError(413, 'too_large', MSG.validation);
    db.query('UPDATE users SET tutor_photo = ? WHERE id = ?').run(photo || null, user.id);
    const fresh = db.query('SELECT * FROM users WHERE id = ?').get(user.id);
    logActivity(user.id, 'tutor_photo', photo ? 'set' : 'removed');
    return json({ user: publicUser(fresh) });
  }

  // ---- mixed test
  if (pathname === '/api/test' && method === 'GET') {
    const user = requireUser(req);
    const size = Math.min(20, Math.max(5, Number(url.searchParams.get('size') || 10)));
    const pool = [];
    for (const d of listDays()) {
      if (dayLocked(user, d)) continue;
      for (const s of d.sentences || []) pool.push({ ...s, day: d.day });
    }
    if (!pool.length) throw new HttpError(404, 'not_found', MSG.notFound);
    const allEnglish = pool.map((p) => p.en);
    const picked = pool.slice().sort(() => Math.random() - 0.5).slice(0, size);
    const questions = picked.map((s) => {
      const distractors = allEnglish
        .filter((e) => e !== s.en)
        .sort(() => Math.random() - 0.5)
        .slice(0, 2);
      const options = [s.en, ...distractors].sort(() => Math.random() - 0.5);
      return {
        prompt: { en: 'Choose the most natural English.', ur: 'قدرتی انگریزی چنیں۔', sk: 'قدرتی انگریزی چُݨو۔' },
        from: { ur: s.ur, sk: s.sk },
        options,
        answer: options.indexOf(s.en),
        day: s.day
      };
    });
    return json({ questions, size: questions.length });
  }

  // ---- translation
  if (pathname === '/api/translate' && method === 'POST') {
    const user = requireUser(req);
    if (!rateLimit(req, 'translate', 60, 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    const body = await readJson(req, 20_000);
    const text = String(body.text || '').slice(0, 1000);
    const lang = body.lang === 'sk' ? 'sk' : 'ur';
    const style = STYLES.some((s) => s.key === body.style) ? body.style : 'daily';
    const result = translate(text, lang, style);
    if (result.ok) {
      logActivity(user.id, 'translate', `${lang} → en (${result.confidence})`);
    }
    return json({ ...result, lang, style, input: text });
  }

  if (pathname === '/api/phrases' && method === 'GET') {
    const user = requireUser(req);
    const lang = url.searchParams.get('lang') === 'sk' ? 'sk' : 'ur';
    const q = url.searchParams.get('q') || '';
    if (!q.trim()) {
      const day = url.searchParams.get('day');
      const items = [];
      if (day) {
        const d = getDay(day);
        if (d) items.push(...d.sentences);
      }
      return json({ phrases: items.slice(0, 40), lang });
    }
    return json({ phrases: suggestPhrases(q, lang, 8), lang, user: user.id });
  }

  // ---- script to course
  if (pathname === '/api/script-course' && method === 'POST') {
    const user = requireUser(req);
    if (!featureEnabled(user, 'script_course')) throw new HttpError(403, 'upgrade', MSG.upgrade);
    if (!rateLimit(req, 'script', 20, 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    const body = await readJson(req, 120_000);
    const script = String(body.script || '');
    if (script.trim().length < 6) throw new HttpError(400, 'validation', MSG.validation);
    if (script.length > 60_000) throw new HttpError(413, 'too_large', MSG.validation);
    const lang = body.lang === 'sk' ? 'sk' : 'ur';
    const parsed = parseScript(script, lang);
    if (!parsed.lessons.length) {
      throw new HttpError(422, 'unparsed', {
        en: 'No sentence in this script could be phrased by the offline engine. Try shorter, everyday sentences.',
        ur: 'اس تحریر کا کوئی جملہ آف لائن انجن نہیں بنا سکا۔ چھوٹے روزمرہ جملے لکھیں۔',
        sk: 'ایں تحریر دا کوئی جملہ آف لائن انجن نئیں بݨا سڳیا۔ نکے روزمرہ جملے لکھو۔'
      });
    }
    const title = String(body.title || '').trim().slice(0, 80) || (lang === 'sk' ? 'میرا سرائیکی کورس' : 'میرا اردو کورس');
    const info = db
      .query('INSERT INTO custom_courses (user_id, title, lang, data, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, title, lang, JSON.stringify({ lessons: parsed.lessons, stats: parsed.stats }), now());
    logActivity(user.id, 'script_course', `${parsed.lessons.length} lessons`);
    return json({ id: info.lastInsertRowid, title, lang, ...parsed }, 201);
  }

  if (pathname === '/api/script-courses' && method === 'GET') {
    const user = requireUser(req);
    const rows = db.query('SELECT id, title, lang, data, created_at FROM custom_courses WHERE user_id = ? ORDER BY id DESC').all(user.id);
    return json({
      courses: rows.map((r) => {
        const data = JSON.parse(r.data);
        return { id: r.id, title: r.title, lang: r.lang, createdAt: r.created_at, lessonCount: data.lessons?.length || 0, stats: data.stats || null };
      })
    });
  }

  const customMatch = pathname.match(/^\/api\/script-courses\/(\d+)$/);
  if (customMatch) {
    const user = requireUser(req);
    const row = db.query('SELECT * FROM custom_courses WHERE id = ? AND user_id = ?').get(Number(customMatch[1]), user.id);
    if (!row) throw new HttpError(404, 'not_found', MSG.notFound);
    if (method === 'GET') {
      return json({ course: { id: row.id, title: row.title, lang: row.lang, createdAt: row.created_at, ...JSON.parse(row.data) } });
    }
    if (method === 'DELETE') {
      db.query('DELETE FROM custom_courses WHERE id = ? AND user_id = ?').run(row.id, user.id);
      logActivity(user.id, 'script_course_delete', `id ${row.id}`);
      return json({ ok: true });
    }
  }

  // ---- human voice recordings (published metadata + audio stream)
  if (pathname === '/api/voice/manifest' && method === 'GET') {
    const rows = db
      .query('SELECT id, target, label, kind, lesson, speaker, lang, mime, bytes, published, created_at, updated_at FROM voice_clips WHERE published = 1 ORDER BY id ASC')
      .all();
    const stats = voiceStats();
    return json({ clips: rows.map(clipMeta), stats: { ...stats, recorded: rows.length } });
  }
  const voiceFileMatch = pathname.match(/^\/api\/voice\/(\d+)$/);
  if (voiceFileMatch && method === 'GET') {
    const clip = db.query('SELECT id, mime, data, updated_at FROM voice_clips WHERE id = ? AND published = 1').get(Number(voiceFileMatch[1]));
    if (!clip) throw new HttpError(404, 'not_found', MSG.notFound);
    return new Response(clip.data, {
      headers: {
        'Content-Type': clip.mime,
        'Content-Length': String(clip.data.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Accept-Ranges': 'bytes',
        ...SECURITY
      }
    });
  }

  // ---- public audio (uploaded by admin)
  const audioFileMatch = pathname.match(/^\/api\/audio\/(\d+)$/);
  if (audioFileMatch && method === 'GET') {
    const row = db.query('SELECT name, mime, data FROM audio WHERE id = ?').get(Number(audioFileMatch[1]));
    if (!row) throw new HttpError(404, 'not_found', MSG.notFound);
    return new Response(row.data, {
      headers: {
        'Content-Type': row.mime,
        'Content-Length': String(row.data.length),
        'Cache-Control': 'public, max-age=86400',
        'Content-Disposition': `inline; filename="${row.name.replace(/[^\w.-]/g, '_')}"`,
        ...SECURITY
      }
    });
  }

  // ---- admin setup
  if (pathname === '/api/admin/setup' && method === 'POST') {
    if (!rateLimit(req, 'setup', 10, 10 * 60_000)) throw new HttpError(429, 'rate_limited', MSG.validation);
    const adminCount = db.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
    if (adminCount > 0) throw new HttpError(403, 'already_setup', { en: 'A super admin already exists.', ur: 'سپر ایڈمن پہلے سے موجود ہے۔', sk: 'سپر ایڈمن پہلے تُوں موجود اے۔' });
    const body = await readJson(req);
    const keyHash = getSetting('admin_setup_key_hash', null);
    if (!keyHash || sha256(String(body.key || '').trim()) !== keyHash) {
      throw new HttpError(403, 'bad_key', { en: 'Setup key is not correct.', ur: 'سیٹ اپ کی درست نہیں۔', sk: 'سیٹ اپ دی درست کائنی۔' });
    }
    const errors = validateRegistration(body);
    if (errors.length) throw new HttpError(400, 'validation', { ...MSG.validation, fields: errors });
    const email = String(body.email).trim().toLowerCase();
    const hash = await hashPassword(body.password);
    const existing = db.query('SELECT id FROM users WHERE email = ?').get(email);
    let userId;
    if (existing) {
      db.query("UPDATE users SET password_hash = ?, role = 'admin', status = 'active', tier = 'paid' WHERE id = ?").run(hash, existing.id);
      userId = existing.id;
    } else {
      const info = db
        .query("INSERT INTO users (name, email, password_hash, role, lang, level, status, tier, created_at, last_login) VALUES (?, ?, ?, 'admin', 'ur', 'advanced', 'active', 'paid', ?, ?)")
        .run(String(body.name).trim().slice(0, 60), email, hash, now(), now());
      userId = info.lastInsertRowid;
    }
    setSetting('admin_setup_complete', true);
    setSetting('admin_setup_key_hash', null);
    logActivity(userId, 'admin_setup', 'super admin created');
    const token = createSession(userId, req);
    const user = db.query('SELECT * FROM users WHERE id = ?').get(userId);
    return json({ user: publicUser(user) }, 201, { 'Set-Cookie': setSessionCookie(token, url.protocol === 'https:') });
  }

  if (pathname === '/api/admin/setup-status' && method === 'GET') {
    const adminCount = db.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
    return json({ available: adminCount === 0, adminExists: adminCount > 0 });
  }

  // ---- admin
  if (pathname.startsWith('/api/admin/')) {
    const admin = requireAdmin(req);

    if (pathname === '/api/admin/stats' && method === 'GET') {
      const users = db.query('SELECT COUNT(*) AS n FROM users').get().n;
      const active = db.query("SELECT COUNT(*) AS n FROM users WHERE status = 'active'").get().n;
      const paid = db.query("SELECT COUNT(*) AS n FROM users WHERE tier = 'paid'").get().n;
      const resultsCount = db.query('SELECT COUNT(*) AS n FROM results').get().n;
      const completions = db.query("SELECT COUNT(*) AS n FROM progress WHERE status = 'completed'").get().n;
      const signups = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const n = db.query('SELECT COUNT(*) AS n FROM users WHERE substr(created_at,1,10) = ?').get(d).n;
        signups.push({ date: d, users: n });
      }
      const topLessons = db
        .query("SELECT item_id, COUNT(*) AS n FROM progress WHERE kind='course' AND status='completed' GROUP BY item_id ORDER BY n DESC LIMIT 8")
        .all();
      return json({
        users,
        active,
        paid,
        lessons: listDays().length,
        grammar: getGrammarList().length,
        dialogues: getDialogues().length,
        audio: db.query('SELECT COUNT(*) AS n FROM audio').get().n,
        voiceClips: db.query('SELECT COUNT(*) AS n FROM voice_clips').get().n,
        voicePublished: db.query('SELECT COUNT(*) AS n FROM voice_clips WHERE published = 1').get().n,
        voiceTargets: voiceStats().total,
        customCourses: db.query('SELECT COUNT(*) AS n FROM custom_courses').get().n,
        translations: bankSize(),
        completions,
        results: resultsCount,
        signups,
        topLessons
      });
    }

    if (pathname === '/api/admin/users' && method === 'GET') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const rows = db.query('SELECT * FROM users ORDER BY id DESC LIMIT 500').all();
      const filtered = q
        ? rows.filter((u) => u.name.toLowerCase().includes(q) || u.email.includes(q))
        : rows;
      return json({
        users: filtered.map((u) => ({
          ...publicUser(u),
          lessonsDone: db.query("SELECT COUNT(*) AS n FROM progress WHERE user_id = ? AND status = 'completed'").get(u.id).n
        }))
      });
    }

    const adminUserMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (adminUserMatch) {
      const target = db.query('SELECT * FROM users WHERE id = ?').get(Number(adminUserMatch[1]));
      if (!target) throw new HttpError(404, 'not_found', MSG.notFound);
      if (method === 'GET') {
        const results = db.query('SELECT kind, item_id, score, total, created_at FROM results WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(target.id);
        const activity = db.query('SELECT type, detail, created_at FROM activity WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(target.id);
        return json({ user: publicUser(target), results, activity, stats: userStats(target) });
      }
      if (method === 'PATCH') {
        const body = await readJson(req);
        const updates = [];
        const params = [];
        if (body.status !== undefined) {
          if (!['active', 'inactive', 'blocked'].includes(body.status)) throw new HttpError(400, 'validation', MSG.validation);
          if (target.id === admin.id && body.status !== 'active') {
            throw new HttpError(400, 'self_lock', { en: 'You cannot deactivate your own admin account.', ur: 'آپ اپنا ایڈمن اکاؤنٹ بند نہیں کر سکتے۔', sk: 'تُساں اپݨا ایڈمن کھاتہ بند نئیں کر سڳدے۔' });
          }
          updates.push('status = ?');
          params.push(body.status);
        }
        if (body.tier !== undefined) {
          if (!['free', 'paid'].includes(body.tier)) throw new HttpError(400, 'validation', MSG.validation);
          updates.push('tier = ?');
          params.push(body.tier);
        }
        if (body.accessExpires !== undefined) {
          if (body.accessExpires === null || body.accessExpires === '') {
            updates.push('access_expires = ?');
            params.push(null);
          } else {
            const d = new Date(body.accessExpires);
            if (Number.isNaN(d.getTime())) throw new HttpError(400, 'validation', MSG.validation);
            updates.push('access_expires = ?');
            params.push(d.toISOString());
          }
        }
        if (!updates.length) throw new HttpError(400, 'nothing', MSG.validation);
        params.push(target.id);
        db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
        if (body.status === 'blocked' || body.status === 'inactive') {
          db.query('DELETE FROM sessions WHERE user_id = ?').run(target.id);
        }
        logActivity(admin.id, 'admin_user_update', `user ${target.id}: ${updates.join(',')}`);
        const fresh = db.query('SELECT * FROM users WHERE id = ?').get(target.id);
        return json({ user: publicUser(fresh) });
      }
    }

    // lessons CRUD
    if (pathname === '/api/admin/lessons' && method === 'GET') {
      return json({ lessons: listDays() });
    }

    if (pathname === '/api/admin/lessons' && method === 'POST') {
      const body = await readJson(req);
      const days = listDays();
      const nextDay = days.length ? Math.max(...days.map((d) => d.day)) + 1 : 1;
      if (!body.title || !body.sentences || !Array.isArray(body.sentences) || !body.sentences.length) {
        throw new HttpError(400, 'validation', MSG.validation);
      }
      const day = {
        day: nextDay,
        kind: body.kind || 'lesson',
        kindLabel: { en: 'Lesson', ur: 'سبق', sk: 'سبق' },
        level: LEVELS.includes(body.level) ? body.level : 'beginner',
        levelLabel: LEVEL_LABELS[body.level] || LEVEL_LABELS.beginner,
        lessonIds: [],
        title: body.title,
        objective: body.objective || { en: '', ur: '', sk: '' },
        sentences: body.sentences.slice(0, 40),
        quiz: Array.isArray(body.quiz) ? body.quiz : [],
        minutes: Number(body.minutes) || 10,
        focus: body.focus || { en: 'Listen, repeat and speak', ur: 'سنیں، دہرائیں اور بولیں', sk: 'سُݨو، ولا آکھو تے ٻولو' }
      };
      db.query('INSERT INTO course_days (day, data, custom, updated_at) VALUES (?, ?, 1, ?)').run(nextDay, JSON.stringify(day), now());
      logActivity(admin.id, 'admin_lesson_create', `day ${nextDay}`);
      return json({ lesson: day }, 201);
    }

    const adminQuizMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)\/quiz$/);
    if (adminQuizMatch && method === 'POST') {
      const dayNum = Number(adminQuizMatch[1]);
      const existing = getDay(dayNum);
      if (!existing) throw new HttpError(404, 'not_found', MSG.notFound);
      const pool = listDays().flatMap((d) => (d.sentences || []).map((s) => s.en));
      const quiz = buildQuiz((existing.sentences || []).slice(0, 4), pool);
      const merged = { ...existing, quiz };
      db.query('UPDATE course_days SET data = ?, custom = 1, updated_at = ? WHERE day = ?').run(JSON.stringify(merged), now(), dayNum);
      logActivity(admin.id, 'admin_lesson_quiz', `day ${dayNum}`);
      return json({ lesson: merged });
    }

    const adminLessonMatch = pathname.match(/^\/api\/admin\/lessons\/(\d+)$/);
    if (adminLessonMatch) {
      const dayNum = Number(adminLessonMatch[1]);
      const existing = getDay(dayNum);
      if (!existing) throw new HttpError(404, 'not_found', MSG.notFound);
      if (method === 'PATCH') {
        const body = await readJson(req);
        const merged = {
          ...existing,
          ...(body.title ? { title: { ...existing.title, ...body.title } } : {}),
          ...(body.objective ? { objective: { ...existing.objective, ...body.objective } } : {}),
          ...(body.level && LEVELS.includes(body.level) ? { level: body.level, levelLabel: LEVEL_LABELS[body.level] } : {}),
          ...(Array.isArray(body.sentences) ? { sentences: body.sentences.slice(0, 40) } : {}),
          ...(Array.isArray(body.quiz) ? { quiz: body.quiz } : {}),
          ...(body.minutes ? { minutes: Number(body.minutes) } : {})
        };
        db.query('UPDATE course_days SET data = ?, custom = 1, updated_at = ? WHERE day = ?').run(JSON.stringify(merged), now(), dayNum);
        logActivity(admin.id, 'admin_lesson_update', `day ${dayNum}`);
        return json({ lesson: merged });
      }
      if (method === 'DELETE') {
        const tx = db.transaction(() => {
          db.query('DELETE FROM course_days WHERE day = ?').run(dayNum);
          db.query('UPDATE course_days SET day = -day WHERE day > ?').run(dayNum);
          db.query('UPDATE course_days SET day = -day - 1 WHERE day < 0').run();
        });
        tx();
        logActivity(admin.id, 'admin_lesson_delete', `day ${dayNum}`);
        return json({ ok: true });
      }
    }

    // grammar CRUD
    if (pathname === '/api/admin/grammar' && method === 'GET') {
      return json({ topics: getGrammarList() });
    }
    if (pathname === '/api/admin/grammar' && method === 'POST') {
      const body = await readJson(req);
      const title = body.title?.en || 'Untitled topic';
      let slug = String(body.slug || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!slug) slug = `topic-${Date.now()}`;
      if (getGrammar(slug)) slug = `${slug}-${Math.floor(Math.random() * 900 + 100)}`;
      const topic = {
        slug,
        level: LEVELS.includes(body.level) ? body.level : 'intermediate',
        title: body.title || { en: title, ur: title, sk: title },
        summary: body.summary || { en: '', ur: '', sk: '' },
        sections: Array.isArray(body.sections) ? body.sections : [],
        quiz: Array.isArray(body.quiz) ? body.quiz : []
      };
      const sort = db.query('SELECT COALESCE(MAX(sort), 0) AS m FROM grammar').get().m + 1;
      db.query('INSERT INTO grammar (slug, level, data, sort) VALUES (?, ?, ?, ?)').run(slug, topic.level, JSON.stringify(topic), sort);
      logActivity(admin.id, 'admin_grammar_create', slug);
      return json({ topic }, 201);
    }

    const adminGrammarMatch = pathname.match(/^\/api\/admin\/grammar\/([a-z0-9-]+)$/);
    if (adminGrammarMatch) {
      const slug = adminGrammarMatch[1];
      const existing = getGrammar(slug);
      if (!existing) throw new HttpError(404, 'not_found', MSG.notFound);
      if (method === 'PATCH') {
        const body = await readJson(req);
        const merged = {
          ...existing,
          ...(body.title ? { title: { ...existing.title, ...body.title } } : {}),
          ...(body.summary ? { summary: { ...existing.summary, ...body.summary } } : {}),
          ...(Array.isArray(body.sections) ? { sections: body.sections } : {}),
          ...(Array.isArray(body.quiz) ? { quiz: body.quiz } : {}),
          ...(body.level && LEVELS.includes(body.level) ? { level: body.level } : {})
        };
        db.query('UPDATE grammar SET data = ?, level = ? WHERE slug = ?').run(JSON.stringify(merged), merged.level, slug);
        logActivity(admin.id, 'admin_grammar_update', slug);
        return json({ topic: merged });
      }
      if (method === 'DELETE') {
        db.query('DELETE FROM grammar WHERE slug = ?').run(slug);
        logActivity(admin.id, 'admin_grammar_delete', slug);
        return json({ ok: true });
      }
    }

    // dialogues CRUD
    if (pathname === '/api/admin/dialogues' && method === 'GET') {
      return json({ dialogues: getDialogues(), contexts: CONTEXTS });
    }
    if (pathname === '/api/admin/dialogues' && method === 'POST') {
      const body = await readJson(req);
      if (!body.lines || !Array.isArray(body.lines) || !body.lines.length) throw new HttpError(400, 'validation', MSG.validation);
      const id = String(body.id || `dlg-${Date.now()}`).replace(/[^a-zA-Z0-9-]/g, '');
      const dlg = {
        id,
        context: CONTEXTS.some((c) => c.key === body.context) ? body.context : 'daily',
        title: body.title || { en: 'Dialogue', ur: 'گفتگو', sk: 'ڳالھ ٻول' },
        lines: body.lines.slice(0, 40)
      };
      db.query('INSERT OR REPLACE INTO dialogues (id, context, data) VALUES (?, ?, ?)').run(id, dlg.context, JSON.stringify(dlg));
      logActivity(admin.id, 'admin_dialogue_create', id);
      return json({ dialogue: dlg }, 201);
    }
    const adminDialogueMatch = pathname.match(/^\/api\/admin\/dialogues\/([a-zA-Z0-9-]+)$/);
    if (adminDialogueMatch) {
      const id = adminDialogueMatch[1];
      const row = db.query('SELECT data FROM dialogues WHERE id = ?').get(id);
      if (!row) throw new HttpError(404, 'not_found', MSG.notFound);
      if (method === 'PATCH') {
        const body = await readJson(req);
        const existing = JSON.parse(row.data);
        const merged = {
          ...existing,
          ...(body.title ? { title: { ...existing.title, ...body.title } } : {}),
          ...(Array.isArray(body.lines) ? { lines: body.lines } : {}),
          ...(body.context && CONTEXTS.some((c) => c.key === body.context) ? { context: body.context } : {})
        };
        db.query('UPDATE dialogues SET data = ?, context = ? WHERE id = ?').run(JSON.stringify(merged), merged.context, id);
        logActivity(admin.id, 'admin_dialogue_update', id);
        return json({ dialogue: merged });
      }
      if (method === 'DELETE') {
        db.query('DELETE FROM dialogues WHERE id = ?').run(id);
        logActivity(admin.id, 'admin_dialogue_delete', id);
        return json({ ok: true });
      }
    }

    // human voice studio: assign real recordings to exact sentences and dialogues
    if (pathname === '/api/admin/voice' && method === 'GET') {
      const rows = db
        .query('SELECT id, target, label, kind, lesson, speaker, lang, mime, bytes, published, created_at, updated_at FROM voice_clips ORDER BY updated_at DESC')
        .all();
      return json({ clips: rows.map(clipMeta), stats: voiceStats() });
    }
    if (pathname === '/api/admin/voice/targets' && method === 'GET') {
      const targets = listVoiceTargets();
      const rows = db
        .query('SELECT id, target, label, kind, lesson, speaker, lang, mime, bytes, published, created_at, updated_at FROM voice_clips')
        .all();
      const byTarget = new Map(rows.map((row) => [row.target, clipMeta(row)]));
      return json({ targets: targets.map((t) => ({ ...t, clip: byTarget.get(t.target) || null })), stats: voiceStats() });
    }
    if (pathname === '/api/admin/voice' && method === 'POST') {
      const body = await readJson(req, 5_500_000);
      const fields = voiceUploadFields(body);
      const { mime, buffer } = parseVoiceUpload(body.dataUrl);
      const stamp = now();
      const existing = db.query('SELECT id FROM voice_clips WHERE target = ?').get(fields.target);
      let id;
      if (existing) {
        db.query(
          'UPDATE voice_clips SET label = ?, kind = ?, lesson = ?, speaker = ?, lang = ?, mime = ?, bytes = ?, data = ?, published = ?, updated_at = ? WHERE id = ?'
        ).run(fields.label, fields.kind, fields.lesson, fields.speaker, 'en', mime, buffer.length, buffer, fields.published, stamp, existing.id);
        id = existing.id;
      } else {
        const info = db
          .query(
            'INSERT INTO voice_clips (target, label, kind, lesson, speaker, lang, mime, bytes, data, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(fields.target, fields.label, fields.kind, fields.lesson, fields.speaker, 'en', mime, buffer.length, buffer, fields.published, stamp, stamp);
        id = info.lastInsertRowid;
      }
      logActivity(admin.id, 'admin_voice_upload', `${existing ? 'replaced' : 'added'} ${fields.target} (${buffer.length}B)`);
      const row = db
        .query('SELECT id, target, label, kind, lesson, speaker, lang, mime, bytes, published, created_at, updated_at FROM voice_clips WHERE id = ?')
        .get(id);
      return json({ clip: clipMeta(row), replaced: Boolean(existing) }, existing ? 200 : 201);
    }
    const adminVoiceMatch = pathname.match(/^\/api\/admin\/voice\/(\d+)$/);
    if (adminVoiceMatch) {
      const id = Number(adminVoiceMatch[1]);
      const row = db.query('SELECT * FROM voice_clips WHERE id = ?').get(id);
      if (!row) throw new HttpError(404, 'not_found', MSG.notFound);
      if (method === 'PATCH') {
        const body = await readJson(req, 5_500_000);
        const next = {
          label: body.label === undefined ? row.label : String(body.label).trim().slice(0, 400),
          speaker: body.speaker === undefined ? row.speaker : String(body.speaker).trim().slice(0, 60),
          published:
            body.published === undefined ? row.published : body.published === false || body.published === 0 || body.published === '0' ? 0 : 1,
          lesson: body.lesson === undefined ? row.lesson : String(body.lesson).slice(0, 120),
          mime: row.mime,
          bytes: row.bytes,
          data: row.data,
          updated_at: row.updated_at
        };
        if (body.dataUrl) {
          const upload = parseVoiceUpload(body.dataUrl);
          next.mime = upload.mime;
          next.bytes = upload.buffer.length;
          next.data = upload.buffer;
          next.updated_at = now();
        }
        if (!next.label) throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['label'] });
        db.query('UPDATE voice_clips SET label = ?, speaker = ?, published = ?, lesson = ?, mime = ?, bytes = ?, data = ?, updated_at = ? WHERE id = ?')
          .run(next.label, next.speaker, next.published, next.lesson, next.mime, next.bytes, next.data, next.updated_at, id);
        logActivity(admin.id, 'admin_voice_update', `${row.target}${body.dataUrl ? ' (recording replaced)' : ''}`);
        const updated = db
          .query('SELECT id, target, label, kind, lesson, speaker, lang, mime, bytes, published, created_at, updated_at FROM voice_clips WHERE id = ?')
          .get(id);
        return json({ clip: clipMeta(updated) });
      }
      if (method === 'DELETE') {
        db.query('DELETE FROM voice_clips WHERE id = ?').run(id);
        logActivity(admin.id, 'admin_voice_delete', row.target);
        return json({ ok: true });
      }
    }

    // audio library
    if (pathname === '/api/admin/audio' && method === 'GET') {
      const rows = db.query('SELECT id, name, mime, bytes, created_at FROM audio ORDER BY id DESC').all();
      return json({ audio: rows });
    }
    if (pathname === '/api/admin/audio' && method === 'POST') {
      const body = await readJson(req, 5_000_000);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:(audio\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        throw new HttpError(400, 'validation', {
          en: 'Upload an audio file (mp3, wav, ogg or m4a).',
          ur: 'آڈیو فائل اپ لوڈ کریں (mp3، wav، ogg یا m4a)۔',
          sk: 'آڈیو فائل اپ لوڈ کرو (mp3، wav، ogg یا m4a)۔'
        });
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 3_000_000) throw new HttpError(413, 'too_large', MSG.validation);
      const name = String(body.name || 'audio').slice(0, 80).replace(/[^\w.\- ]/g, '_');
      const info = db
        .query('INSERT INTO audio (name, mime, bytes, data, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(name, match[1].toLowerCase(), buffer.length, buffer, now());
      logActivity(admin.id, 'admin_audio_upload', `${name} (${buffer.length}B)`);
      return json({ audio: { id: info.lastInsertRowid, name, mime: match[1], bytes: buffer.length, created_at: now() } }, 201);
    }
    const adminAudioMatch = pathname.match(/^\/api\/admin\/audio\/(\d+)$/);
    if (adminAudioMatch && method === 'DELETE') {
      db.query('DELETE FROM audio WHERE id = ?').run(Number(adminAudioMatch[1]));
      logActivity(admin.id, 'admin_audio_delete', adminAudioMatch[1]);
      return json({ ok: true });
    }

    // settings: branding + features + registration
    if (pathname === '/api/admin/settings' && method === 'GET') {
      return json({
        branding: getSetting('branding', defaults().branding),
        features: getSetting('features', defaults().features),
        registrationOpen: getSetting('registration_open', true)
      });
    }
    if (pathname === '/api/admin/settings' && method === 'PATCH') {
      const body = await readJson(req);
      if (body.branding) {
        const branding = { ...getSetting('branding', defaults().branding), ...body.branding };
        if (branding.appName && String(branding.appName).length > 40) throw new HttpError(400, 'validation', MSG.validation);
        if (branding.logo && !/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(branding.logo)) {
          throw new HttpError(400, 'validation', { ...MSG.validation, fields: ['logo'] });
        }
        if (branding.logo && branding.logo.length > 700_000) throw new HttpError(413, 'too_large', MSG.validation);
        const colors = branding.colors || {};
        for (const key of ['primary', 'accent', 'surface', 'text', 'bg']) {
          if (colors[key] && !/^#[0-9a-fA-F]{6}$/.test(colors[key])) {
            throw new HttpError(400, 'validation', { ...MSG.validation, fields: [`colors.${key}`] });
          }
        }
        setSetting('branding', branding);
        logActivity(admin.id, 'admin_branding', 'branding updated');
      }
      if (body.features) {
        const current = getSetting('features', defaults().features);
        const next = { ...current };
        for (const key of Object.keys(current)) {
          if (body.features[key] !== undefined) {
            if (!['free', 'paid'].includes(body.features[key])) throw new HttpError(400, 'validation', MSG.validation);
            next[key] = body.features[key];
          }
        }
        setSetting('features', next);
        logActivity(admin.id, 'admin_features', JSON.stringify(next));
      }
      if (body.registrationOpen !== undefined) {
        setSetting('registration_open', Boolean(body.registrationOpen));
        logActivity(admin.id, 'admin_registration', String(Boolean(body.registrationOpen)));
      }
      return json({
        branding: getSetting('branding', defaults().branding),
        features: getSetting('features', defaults().features),
        registrationOpen: getSetting('registration_open', true)
      });
    }

    // categories
    if (pathname === '/api/admin/categories' && method === 'GET') {
      return json({ categories: db.query('SELECT * FROM categories ORDER BY sort ASC').all() });
    }
    if (pathname === '/api/admin/categories' && method === 'POST') {
      const body = await readJson(req);
      const name = String(body.name || '').trim().slice(0, 40);
      if (name.length < 2) throw new HttpError(400, 'validation', MSG.validation);
      try {
        const info = db.query('INSERT INTO categories (name, type, sort) VALUES (?, ?, ?)').run(name, 'topic', Date.now());
        logActivity(admin.id, 'admin_category_create', name);
        return json({ category: { id: info.lastInsertRowid, name, type: 'topic' } }, 201);
      } catch {
        throw new HttpError(409, 'exists', MSG.validation);
      }
    }
    const categoryMatch = pathname.match(/^\/api\/admin\/categories\/(\d+)$/);
    if (categoryMatch && method === 'DELETE') {
      db.query('DELETE FROM categories WHERE id = ?').run(Number(categoryMatch[1]));
      return json({ ok: true });
    }

    // export + activity
    if (pathname === '/api/admin/export' && method === 'GET') {
      const content = {
        exportedAt: now(),
        app: 'BOL CHAAL',
        users: db.query('SELECT id, name, email, role, lang, level, status, tier, access_expires, created_at, last_login FROM users').all(),
        progress: db.query('SELECT * FROM progress').all(),
        results: db.query('SELECT * FROM results').all(),
        activity: db.query('SELECT * FROM activity ORDER BY id DESC LIMIT 2000').all(),
        courseDays: listDays(),
        grammar: getGrammarList(),
        dialogues: getDialogues(),
        categories: db.query('SELECT * FROM categories').all(),
        settings: db.query('SELECT key, value FROM settings').all(),
        customCourses: db.query('SELECT id, user_id, title, lang, created_at FROM custom_courses').all()
      };
      logActivity(admin.id, 'admin_export', 'data export');
      return new Response(JSON.stringify(content, null, 2), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="bol-chaal-backup-${now().slice(0, 10)}.json"`,
          'Cache-Control': 'no-store',
          ...SECURITY
        }
      });
    }

    if (pathname === '/api/admin/activity' && method === 'GET') {
      const rows = db
        .query(`SELECT a.type, a.detail, a.created_at, u.name, u.email FROM activity a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 200`)
        .all();
      return json({ activity: rows });
    }

    throw new HttpError(404, 'not_found', MSG.notFound);
  }

  throw new HttpError(404, 'not_found', MSG.notFound);
}

// ------------------------------------------------------------------ server
const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  maxRequestBodySize: 8 * 1024 * 1024,
  async fetch(req) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) {
        return await handleApi(req, url);
      }
      const file = staticFile(url.pathname);
      if (file) return file;
      // SPA fallback for client-side routes
      if (!extname(url.pathname)) {
        const index = staticFile('/index.html');
        if (index) return index;
      }
      return new Response('Not found', { status: 404, headers: SECURITY });
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: err.code, message: err.message }, err.status);
      }
      console.error('[error]', err);
      return json(
        { error: 'server_error', message: { en: 'Something went wrong. Please try again.', ur: 'کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔', sk: 'کُجھ غلط تھی ڳیا۔ ولا کوشش کرو۔' } },
        500
      );
    }
  }
});

console.log(`\n  BOL CHAAL running at http://${HOST}:${server.port}`);
console.log(`  Database: ${DB_PATH}\n`);
