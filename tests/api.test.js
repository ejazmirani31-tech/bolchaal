// End-to-end API tests for BOL CHAAL.
// Runs against its own server instance and throwaway SQLite database so the real
// project database (and the real super admin setup) is never touched.
//
//   bun run tests/api.test.js

import { rmSync } from 'node:fs';
import { join } from 'node:path';

const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = join(process.cwd(), 'data', 'test-run.db');
const KEY = 'test-setup-key-123';
const email = `learner-${Date.now()}@example.com`;
const adminEmail = `owner-${Date.now()}@example.com`;
const password = 'secret-pass-123';

let pass = 0;
let fail = 0;
const failures = [];

function check(name, condition, extra = '') {
  if (condition) {
    pass += 1;
    console.log(`  ok   ${name}`);
  } else {
    fail += 1;
    failures.push(`${name}${extra ? ' — ' + extra : ''}`);
    console.log(`  FAIL ${name}${extra ? ' — ' + extra : ''}`);
  }
}

function cleanup() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      rmSync(DB + suffix, { force: true });
    } catch {
      /* ignore */
    }
  }
}

async function startServer() {
  const proc = Bun.spawn(['bun', 'run', 'server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT), DB_PATH: DB, ADMIN_SETUP_KEY: KEY },
    stdout: 'ignore',
    stderr: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return proc;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

const jar = { cookie: '' };

async function req(path, { method = 'GET', body, cookie = jar.cookie, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const useCookie = token !== undefined ? token : cookie;
  if (useCookie) headers.Cookie = useCookie;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie()[0] : res.headers.get('set-cookie');
  let data = null;
  const type = res.headers.get('content-type') || '';
  if (type.includes('application/json')) data = await res.json();
  else data = await res.text();
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : '' };
}

async function main() {
  cleanup();
  let server = await startServer();
  console.log(`\nBOL CHAAL API tests → ${BASE}\n`);

  // ---------------------------------------------------------------- basics
  const home = await fetch(`${BASE}/`);
  check('serves the app shell', home.status === 200 && (await home.text()).includes('BOL CHAAL'));

  const health = await req('/api/health');
  check('health endpoint', health.status === 200 && health.data.days === 90, JSON.stringify(health.data));

  let boot = await req('/api/bootstrap');
  check('bootstrap is public', boot.status === 200 && boot.data.registrationOpen === true);
  check('bootstrap advertises admin setup', boot.data.adminSetupPending === true);
  check('bootstrap exposes both languages', boot.data.languages.length === 2);
  check('practice modes exposed', boot.data.practiceModes.includes('ask') && boot.data.practiceModes.includes('tutor') && boot.data.practiceModes.length === 9);

  // ---------------------------------------------------------------- registration
  const weak = await req('/api/auth/register', { method: 'POST', body: { name: 'A', email: 'bad', password: '123' } });
  check('rejects invalid registration', weak.status === 400);
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test Learner', email, password, lang: 'ur', level: 'beginner' }
  });
  check('registers a user', reg.status === 201 && reg.data.user.email === email);
  jar.cookie = reg.cookie;
  check('registration sets a session cookie', Boolean(jar.cookie));

  const dup = await req('/api/auth/register', { method: 'POST', body: { name: 'Copy', email, password } });
  check('rejects duplicate email', dup.status === 409);

  const me = await req('/api/me');
  check('session returns the profile', me.status === 200 && me.data.user.name === 'Test Learner');
  const userId = me.data.user.id;

  // ---------------------------------------------------------------- login / logout
  const badLogin = await req('/api/auth/login', { method: 'POST', body: { email, password: 'wrong-pass' } });
  check('rejects wrong password', badLogin.status === 401);
  const login = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  check('logs in', login.status === 200 && login.cookie);
  jar.cookie = login.cookie;

  // ---------------------------------------------------------------- profile
  const patch = await req('/api/me', { method: 'PATCH', body: { name: 'Ali Learner', lang: 'sk', level: 'intermediate', theme: 'light' } });
  check('profile updates persist', patch.status === 200 && patch.data.user.lang === 'sk' && patch.data.user.name === 'Ali Learner');
  const badLang = await req('/api/me', { method: 'PATCH', body: { lang: 'fr' } });
  check('rejects unknown language', badLang.status === 400);

  const colors = await req('/api/me', { method: 'PATCH', body: { bgColor: '#F2A7D5', textColor: '#101828' } });
  check('saves a personal background and font colour', colors.status === 200 && colors.data.user.bgColor === '#F2A7D5' && colors.data.user.textColor === '#101828');
  const badUserColor = await req('/api/me', { method: 'PATCH', body: { bgColor: 'pink' } });
  check('rejects a non-hex colour', badUserColor.status === 400);
  const clearColors = await req('/api/me', { method: 'PATCH', body: { bgColor: '', textColor: '' } });
  check('clears personal colours back to the theme', clearColors.data.user.bgColor === '' && clearColors.data.user.textColor === '');

  // ---------------------------------------------------------------- translation
  const saraiki = await req('/api/translate', { method: 'POST', body: { text: 'میکوں اج دفتر جانا اے۔', lang: 'sk', style: 'daily' } });
  check('Saraiki prompt example → natural English', saraiki.data.english === 'I have to go to work today.', saraiki.data.english);
  check('phrase match is marked exact', saraiki.data.confidence === 'exact');

  const urduTowels = await req('/api/translate', {
    method: 'POST',
    body: { text: 'میرے پاس یہ تولیے ہیں، آپ کے کام آ سکتے ہیں، لینا چاہیں گے؟', lang: 'ur' }
  });
  check(
    'Urdu towel example keeps meaning',
    urduTowels.data.english === 'I have these towels. Would you like some? They might come in handy.',
    urduTowels.data.english
  );

  const polaPattern = await req('/api/translate', { method: 'POST', body: { text: 'میں کھانا کھا رہا ہوں', lang: 'ur' } });
  check('grammar pattern builds a new sentence', polaPattern.status === 200 && /^I'm eating/.test(polaPattern.data.english), polaPattern.data.english);

  const where = await req('/api/translate', { method: 'POST', body: { text: 'بینک کہاں ہے', lang: 'ur' } });
  check('pattern: where is', where.data.english === 'Where is the bank?', where.data.english);

  const saraikiWant = await req('/api/translate', { method: 'POST', body: { text: 'میکوں چاء چاہیدی اے', lang: 'sk' } });
  check('Saraiki "I want tea" translates', saraikiWant.data.ok === true && /tea/i.test(saraikiWant.data.english || ''), saraikiWant.data.english);

  const possessive = await req('/api/translate', { method: 'POST', body: { text: 'میرا بھائی گھر پر ہے', lang: 'ur' } });
  check('Urdu possessive sentence translates', possessive.data.english === 'My brother is at home.', possessive.data.english);

  const copula = await req('/api/translate', { method: 'POST', body: { text: 'وہ بہت خوش ہے', lang: 'ur' } });
  check('verb-last sentence is reordered into English', copula.data.ok === true && /^He is very happy\.$/.test(copula.data.english || ''), copula.data.english);

  const whatIsThis = await req('/api/translate', { method: 'POST', body: { text: 'یہ کیا ہے', lang: 'ur' } });
  check('question word sentence translates', whatIsThis.data.english === 'What is this?', whatIsThis.data.english);

  const past = await req('/api/translate', { method: 'POST', body: { text: 'میں نے چائے پی', lang: 'ur' } });
  check('past-tense sentence translates', past.data.ok === true && /^I had tea\.$/.test(past.data.english || ''), past.data.english);

  const going = await req('/api/translate', { method: 'POST', body: { text: 'میں سکول جا رہا ہوں', lang: 'ur' } });
  check('going-to sentence keeps the place', going.data.english === "I'm going to school.", going.data.english);

  const lives = await req('/api/translate', { method: 'POST', body: { text: 'میں لاہور میں رہتا ہوں', lang: 'ur' } });
  check('city sentence translates', lives.data.english === 'I live in Lahore.', lives.data.english);

  const greeting = await req('/api/translate', { method: 'POST', body: { text: 'السلام علیکم', lang: 'ur' } });
  check('greeting translates', greeting.data.ok === true && /hello/i.test(greeting.data.english || ''), greeting.data.english);

  const namedGreeting = await req('/api/translate', { method: 'POST', body: { text: 'بلو کیسے ہیں آپ', lang: 'ur' } });
  check('name at the start does not block translation', namedGreeting.data.ok === true && /how are you/i.test(namedGreeting.data.english || ''), namedGreeting.data.english);

  const reordered = await req('/api/translate', { method: 'POST', body: { text: 'کیسے ہیں آپ', lang: 'ur' } });
  check('reordered greeting translates', reordered.data.ok === true && /how are you/i.test(reordered.data.english || ''), reordered.data.english);

  const unsupported = await req('/api/translate', { method: 'POST', body: { text: 'ژژژ قققررر', lang: 'ur' } });
  check('unsupported input is reported honestly', unsupported.data.ok === false && Array.isArray(unsupported.data.suggestions));

  const empty = await req('/api/translate', { method: 'POST', body: { text: '   ', lang: 'ur' } });
  check('empty translation is rejected', empty.data.ok === false);

  // ---------------------------------------------------------------- course
  const course = await req('/api/course');
  check('course has 90 days', course.data.total === 90 && course.data.days.length === 90);
  const day1 = await req('/api/course/1');
  check('day 1 loads with sentences and quiz', day1.data.day.sentences.length === 5 && day1.data.day.quiz.length > 0);
  check('day has Urdu and Saraiki meanings', Boolean(day1.data.day.sentences[0].ur && day1.data.day.sentences[0].sk));
  const day90 = await req('/api/course/90');
  check('last day exists', day90.status === 200 && day90.data.day.day === 90);
  const missingDay = await req('/api/course/999');
  check('unknown day is 404', missingDay.status === 404);

  const prog = await req('/api/progress', { method: 'POST', body: { kind: 'course', itemId: '1', status: 'completed', score: 3, total: 3 } });
  check('lesson progress saves', prog.status === 200 && prog.data.stats.lessonsCompleted === 1);
  const afterProgress = await req('/api/me');
  check('stats reflect progress', afterProgress.data.stats.lessonsCompleted === 1);
  const courseAfter = await req('/api/course');
  check('course marks day 1 completed', courseAfter.data.progress['1']?.status === 'completed');

  const stats = await req('/api/stats');
  check('stats endpoint returns results and history', Array.isArray(stats.data.results) && stats.data.results.length >= 1);
  check('streak counted from activity', stats.data.stats.streak >= 1);

  // ---------------------------------------------------------------- grammar
  const grammar = await req('/api/grammar');
  check('grammar topics load', grammar.status === 200 && grammar.data.topics.length >= 13);
  const slug = grammar.data.topics[0].slug;
  const topic = await req(`/api/grammar/${slug}`);
  check('grammar topic detail', topic.status === 200 && topic.data.topic.sections.length > 0);
  const gp = await req('/api/progress', { method: 'POST', body: { kind: 'grammar', itemId: slug, status: 'completed', score: 1, total: 1 } });
  check('grammar progress saves', gp.status === 200);

  // ---------------------------------------------------------------- dialogues + practice
  const dialogues = await req('/api/dialogues');
  check('dialogues load', dialogues.status === 200 && dialogues.data.dialogues.length === 9);
  for (const mode of ['listen', 'read-listen', 'repeat', 'speak', 'sentence', 'pronunciation']) {
    const pr = await req(`/api/practice/${mode}`);
    check(`practice mode ${mode} returns items`, pr.status === 200 && pr.data.items.length > 0);
  }
  const convo = await req('/api/practice/conversation?context=hotel');
  check('conversation practice filters by context', convo.status === 200 && convo.data.dialogues.every((d) => d.context === 'hotel'));

  const starters = await req('/api/practice/ask');
  check('practice agent offers starters', starters.status === 200 && starters.data.starters.length >= 5);
  const asked = await req('/api/practice/ask', { method: 'POST', body: { question: 'How are you?', lang: 'ur' } });
  check('practice agent answers a small-talk question', asked.status === 200 && asked.data.kind === 'intent' && asked.data.answer.en.length > 0);
  const askedUrdu = await req('/api/practice/ask', { method: 'POST', body: { question: 'آپ کا نام کیا ہے؟', lang: 'ur' } });
  check('practice agent understands an Urdu question', askedUrdu.status === 200 && askedUrdu.data.answer.en.length > 0);
  const unknown = await req('/api/practice/ask', { method: 'POST', body: { question: 'What is the capital of France?', lang: 'ur' } });
  check('practice agent is honest when it does not know', unknown.status === 200 && unknown.data.kind === 'none');

  // ---------------------------------------------------------------- AI tutor
  const tutorIntro = await req('/api/tutor');
  check('tutor introduces herself', tutorIntro.status === 200 && tutorIntro.data.tutor.name === 'Miss Sana' && tutorIntro.data.lesson?.id === 'greetings');
  const taught = await req('/api/tutor', { method: 'POST', body: { message: 'teach me', lang: 'ur' } });
  check('tutor teaches a three-point lesson', taught.status === 200 && taught.data.kind === 'lesson' && taught.data.lesson.points.length === 3);
  const fixed = await req('/api/tutor', { method: 'POST', body: { message: 'I am agree with you', lang: 'ur' } });
  check('tutor corrects a grammar mistake', fixed.data.kind === 'correction' && fixed.data.correction.better === 'I agree');
  const tutorQuiz = await req('/api/tutor', { method: 'POST', body: { message: 'quiz me', lang: 'ur' } });
  check('tutor sets a quiz', tutorQuiz.data.kind === 'quiz' && tutorQuiz.data.quiz?.options?.length === 3);
  const urduTutor = await req('/api/tutor', { method: 'POST', body: { message: 'میں ٹھیک ہوں', lang: 'ur' } });
  check('tutor understands Urdu', urduTutor.data.kind === 'translate' && /fine/i.test(urduTutor.data.reply.en));
  const badPhoto = await req('/api/tutor/photo', { method: 'PATCH', body: { photo: 'not-an-image' } });
  check('rejects a non-image teacher photo', badPhoto.status === 400);
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(200);
  const savedPhoto = await req('/api/tutor/photo', { method: 'PATCH', body: { photo } });
  check('saves a custom teacher photo', savedPhoto.status === 200 && savedPhoto.data.user.tutorPhoto === photo);
  const clearedPhoto = await req('/api/tutor/photo', { method: 'PATCH', body: { photo: '' } });
  check('clears the teacher photo', clearedPhoto.status === 200 && clearedPhoto.data.user.tutorPhoto === '');

  const test = await req('/api/test?size=10');
  check('mixed test generates questions', test.status === 200 && test.data.questions.length === 10);
  check('test questions have a valid answer index', test.data.questions.every((q) => q.options[q.answer]));

  // ---------------------------------------------------------------- script to course
  const script = await req('/api/script-course', {
    method: 'POST',
    body: {
      title: 'My shop lines',
      lang: 'ur',
      script: 'مجھے آج دفتر جانا ہے۔\nمجھے ایک کپ چائے چاہیے۔\nیہ کتنے کا ہے؟\nآپ کیسے ہیں؟'
    }
  });
  check('script becomes lessons', script.status === 201 && script.data.lessons.length >= 1, JSON.stringify(script.data.stats));
  check('script lessons carry English', script.data.lessons[0].sentences.every((s) => s.en));
  const customId = script.data.id;
  const customList = await req('/api/script-courses');
  check('saved scripts list', customList.data.courses.some((c) => c.id === customId));
  const customGet = await req(`/api/script-courses/${customId}`);
  check('saved script opens', customGet.status === 200 && customGet.data.course.lessons.length >= 1);

  // ---------------------------------------------------------------- permissions
  const denied = await req('/api/admin/stats');
  check('regular users cannot read admin data', denied.status === 403);
  const deniedAction = await req('/api/admin/users', { method: 'PATCH', body: { tier: 'paid' } });
  check('regular users cannot mutate admin data', deniedAction.status === 403 || deniedAction.status === 404);

  const setupWrong = await req('/api/admin/setup', { method: 'POST', body: { key: 'nope', name: 'Owner', email: adminEmail, password } });
  check('admin setup rejects a wrong key', setupWrong.status === 403);

  const setup = await req('/api/admin/setup', { method: 'POST', body: { key: KEY, name: 'Owner Admin', email: adminEmail, password } });
  check('admin setup creates the single super admin', setup.status === 201 && setup.data.user.role === 'admin');
  const adminCookie = setup.cookie;
  check('admin receives a session', Boolean(adminCookie));

  const secondSetup = await req('/api/admin/setup', { method: 'POST', body: { key: KEY, name: 'Imposter', email: `x-${adminEmail}`, password } });
  check('a second admin cannot be self-created', secondSetup.status === 403);

  // ---------------------------------------------------------------- admin panel
  const aStats = await req('/api/admin/stats', { cookie: adminCookie });
  check('admin stats load', aStats.status === 200 && aStats.data.users >= 2);
  const aUsers = await req('/api/admin/users', { cookie: adminCookie });
  check('admin lists users', aUsers.status === 200 && aUsers.data.users.some((u) => u.id === userId));
  check('password hashes never leave the server', aUsers.data.users.every((u) => !('password_hash' in u) && !('passwordHash' in u)));

  const detail = await req(`/api/admin/users/${userId}`, { cookie: adminCookie });
  check('admin sees user detail with activity', detail.status === 200 && detail.data.activity.length > 0);

  const grant = await req(`/api/admin/users/${userId}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { tier: 'paid', accessExpires: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }
  });
  check('admin grants paid access with expiry', grant.status === 200 && grant.data.user.tier === 'paid' && grant.data.user.effectiveTier === 'paid');

  // lesson CRUD
  const newLesson = await req('/api/admin/lessons', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      level: 'beginner',
      minutes: 9,
      title: { en: 'Test lesson', ur: 'ٹیسٹ سبق', sk: 'ٹیسٹ سبق' },
      objective: { en: 'Test objective', ur: 'ٹیسٹ مقصد', sk: 'ٹیسٹ مقصد' },
      sentences: [
        { en: 'I am testing this lesson.', ur: 'میں یہ سبق جانچ رہا ہوں۔', sk: 'میں ایہ سبق جانچدا پیاں۔' },
        { en: 'Does it save properly?', ur: 'کیا یہ محفوظ ہوتا ہے؟', sk: 'کیا ایہ محفوظ تھیندے؟' }
      ]
    }
  });
  check('admin creates a lesson', newLesson.status === 201 && newLesson.data.lesson.day === 91);
  const dayNum = newLesson.data.lesson.day;
  const quizRebuild = await req(`/api/admin/lessons/${dayNum}/quiz`, { method: 'POST', cookie: adminCookie });
  check('admin rebuilds the quiz', quizRebuild.status === 200 && quizRebuild.data.lesson.quiz.length === 2);
  const editLesson = await req(`/api/admin/lessons/${dayNum}`, { method: 'PATCH', cookie: adminCookie, body: { title: { en: 'Edited lesson' }, minutes: 11 } });
  check('admin edits a lesson', editLesson.data.lesson.title.en === 'Edited lesson' && editLesson.data.lesson.minutes === 11);
  const learnerView = await req(`/api/course/${dayNum}`);
  check('learners see admin-created lessons', learnerView.status === 200 && learnerView.data.day.title.en === 'Edited lesson');
  const delLesson = await req(`/api/admin/lessons/${dayNum}`, { method: 'DELETE', cookie: adminCookie });
  const afterDelete = await req('/api/course');
  const deletedDay = await req(`/api/course/${dayNum}`);
  check('admin deletes a lesson and the course returns to 90 days', delLesson.status === 200 && afterDelete.data.total === 90 && deletedDay.status === 404);

  // grammar CRUD
  const gCreate = await req('/api/admin/grammar', {
    method: 'POST',
    cookie: adminCookie,
    body: { slug: 'test-topic', level: 'beginner', title: { en: 'Test grammar', ur: '', sk: '' }, summary: { en: 's', ur: '', sk: '' }, sections: [], quiz: [] }
  });
  check('admin creates grammar', gCreate.status === 201 && gCreate.data.topic.slug === 'test-topic');
  const gEdit = await req('/api/admin/grammar/test-topic', { method: 'PATCH', cookie: adminCookie, body: { summary: { en: 'edited' } } });
  check('admin edits grammar', gEdit.data.topic.summary.en === 'edited');
  const gDel = await req('/api/admin/grammar/test-topic', { method: 'DELETE', cookie: adminCookie });
  check('admin deletes grammar', gDel.status === 200);

  // dialogue CRUD
  const dCreate = await req('/api/admin/dialogues', {
    method: 'POST',
    cookie: adminCookie,
    body: { id: 'test-dlg', context: 'daily', title: { en: 'Test dialogue', ur: '', sk: '' }, lines: [{ who: 'A', en: 'Hello.', ur: '', sk: '' }] }
  });
  check('admin creates dialogue', dCreate.status === 201);
  const dEdit = await req('/api/admin/dialogues/test-dlg', { method: 'PATCH', cookie: adminCookie, body: { lines: [{ who: 'A', en: 'Hello there.', ur: '', sk: '' }] } });
  check('admin edits dialogue', dEdit.data.dialogue.lines[0].en === 'Hello there.');
  const dDel = await req('/api/admin/dialogues/test-dlg', { method: 'DELETE', cookie: adminCookie });
  check('admin deletes dialogue', dDel.status === 200);

  // audio
  const wav = Buffer.from('RIFF' + '\u0000'.repeat(40)).toString('base64');
  const audioUpload = await req('/api/admin/audio', {
    method: 'POST',
    cookie: adminCookie,
    body: { name: 'test.wav', dataUrl: `data:audio/wav;base64,${wav}` }
  });
  check('admin uploads audio', audioUpload.status === 201);
  const audioFetch = await fetch(`${BASE}/api/audio/${audioUpload.data.audio.id}`);
  check('uploaded audio plays back', audioFetch.status === 200 && (audioFetch.headers.get('content-type') || '').includes('audio/wav'));
  const audioDel = await req(`/api/admin/audio/${audioUpload.data.audio.id}`, { method: 'DELETE', cookie: adminCookie });
  check('admin deletes audio', audioDel.status === 200);

  // human voice recordings (real recordings only, no synthetic fallback)
  const voiceTargets = await req('/api/admin/voice/targets', { cookie: adminCookie });
  check('voice inventory lists learner lines', voiceTargets.status === 200 && (voiceTargets.data.targets || []).length > 100);
  const voiceTarget = (voiceTargets.data.targets || []).find((t) => t.kind === 'sentence' && t.target.startsWith('course:'));
  check('voice targets carry a stable sentence target', Boolean(voiceTarget && voiceTarget.target && voiceTarget.text));
  const voiceUp = await req('/api/admin/voice', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      target: voiceTarget.target,
      label: voiceTarget.text,
      kind: voiceTarget.kind,
      lesson: voiceTarget.lesson,
      speaker: 'Test male speaker',
      dataUrl: `data:audio/wav;base64,${wav}`
    }
  });
  check('admin uploads a human voice recording', voiceUp.status === 201 && voiceUp.data.clip.target === voiceTarget.target);
  const voiceManifest = await req('/api/voice/manifest');
  check('published human recording appears in the learner manifest', (voiceManifest.data.clips || []).some((c) => c.id === voiceUp.data.clip.id));
  const voiceFetch = await fetch(`${BASE}/api/voice/${voiceUp.data.clip.id}`);
  check('human voice recording streams as audio', voiceFetch.status === 200 && (voiceFetch.headers.get('content-type') || '').includes('audio/wav'));
  const voiceReplace = await req(`/api/admin/voice/${voiceUp.data.clip.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { speaker: 'Second male speaker', dataUrl: `data:audio/wav;base64,${wav}` }
  });
  check('admin replaces a recording', voiceReplace.status === 200 && voiceReplace.data.clip.speaker === 'Second male speaker');
  const voiceDraft = await req(`/api/admin/voice/${voiceUp.data.clip.id}`, { method: 'PATCH', cookie: adminCookie, body: { published: false } });
  check('admin can keep a recording unpublished', voiceDraft.status === 200 && voiceDraft.data.clip.published === false);
  const hiddenManifest = await req('/api/voice/manifest');
  check('unpublished recording is hidden from learners', !(hiddenManifest.data.clips || []).some((c) => c.id === voiceUp.data.clip.id));
  const voiceBad = await req('/api/admin/voice', { method: 'POST', cookie: adminCookie, body: { target: 'made-up', label: 'x', dataUrl: `data:audio/wav;base64,${wav}` } });
  check('voice upload rejects unknown targets', voiceBad.status === 400);
  const voiceLearner = await req('/api/admin/voice', { cookie: jar.cookie });
  check('voice studio is admin-only', voiceLearner.status === 403);
  const voiceDel = await req(`/api/admin/voice/${voiceUp.data.clip.id}`, { method: 'DELETE', cookie: adminCookie });
  check('admin deletes a recording', voiceDel.status === 200);

  // branding + access
  const branding = await req('/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { branding: { appName: 'BOL CHAAL TEST', colors: { primary: '#123456', accent: '#654321', surface: '#072b2f' } } }
  });
  check('branding saves', branding.status === 200 && branding.data.branding.appName === 'BOL CHAAL TEST');
  const bootAfterBrand = await req('/api/bootstrap');
  check('branding reaches all clients', bootAfterBrand.data.app.appName === 'BOL CHAAL TEST' && bootAfterBrand.data.app.colors.primary === '#123456');
  const badColor = await req('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { branding: { colors: { primary: 'red; drop table' } } } });
  check('branding rejects invalid colours', badColor.status === 400);

  const features = await req('/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { features: { script_course: 'paid' }, registrationOpen: true }
  });
  check('feature access rules save', features.data.features.script_course === 'paid');

  // free vs paid enforcement
  const freeScript = await req('/api/script-course', { method: 'POST', body: { title: 'x', lang: 'ur', script: 'مجھے گھر جانا ہے۔' } });
  check('paid-only feature is blocked for the paid user? no — paid users pass', freeScript.status === 201);
  await req(`/api/admin/users/${userId}`, { method: 'PATCH', cookie: adminCookie, body: { tier: 'free' } });
  const blockedScript = await req('/api/script-course', { method: 'POST', body: { title: 'x', lang: 'ur', script: 'مجھے گھر جانا ہے۔' } });
  check('free user is blocked from a paid feature', blockedScript.status === 403 && blockedScript.data.error === 'upgrade');
  const freeLearnerCourse = await req('/api/course');
  check('free user still reads the free course', freeLearnerCourse.status === 200);

  await req('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { features: { script_course: 'free', advanced_levels: 'paid' } } });
  const lockedDay = await req('/api/course/40');
  check('advanced day is locked under the paid rule', lockedDay.status === 403 && lockedDay.data.error === 'upgrade');
  await req(`/api/admin/users/${userId}`, { method: 'PATCH', cookie: adminCookie, body: { tier: 'paid' } });
  const unlockedDay = await req('/api/course/40');
  check('paid access unlocks the same day', unlockedDay.status === 200);
  await req('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { features: { advanced_levels: 'free' } } });

  // registration switch
  await req('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { registrationOpen: false } });
  const closed = await req('/api/auth/register', { method: 'POST', body: { name: 'Late User', email: `late-${Date.now()}@example.com`, password } });
  check('admin can close registration', closed.status === 403);
  await req('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { registrationOpen: true } });

  // block + deactivate
  const blockedUser = await req(`/api/admin/users/${userId}`, { method: 'PATCH', cookie: adminCookie, body: { status: 'blocked' } });
  check('admin blocks a user', blockedUser.status === 200 && blockedUser.data.user.status === 'blocked');
  const blockedLogin = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  check('blocked user cannot sign in', blockedLogin.status === 403);
  const blockedSession = await req('/api/me');
  check('blocked session is rejected', blockedSession.status === 401 || blockedSession.status === 403);
  const selfBlock = await req(`/api/admin/users/${detail.data.user.id === userId ? userId : userId}`, { method: 'PATCH', cookie: adminCookie, body: { status: 'active' } });
  check('admin can reactivate a user', selfBlock.status === 200 && selfBlock.data.user.status === 'active');

  const noSelfBlock = await req(`/api/admin/users/${setup.data.user.id}`, { method: 'PATCH', cookie: adminCookie, body: { status: 'blocked' } });
  check('admin cannot lock themselves out', noSelfBlock.status === 400);

  // export + activity
  const exp = await fetch(`${BASE}/api/admin/export`, { headers: { Cookie: adminCookie } });
  const expText = await exp.text();
  const expJson = JSON.parse(expText);
  check('backup export works', exp.status === 200 && Array.isArray(expJson.users) && expJson.courseDays.length === 90);
  check('backup never contains password hashes', !expText.includes('password_hash') && !expText.includes('$argon2'));
  const activity = await req('/api/admin/activity', { cookie: adminCookie });
  check('admin activity log', activity.status === 200 && activity.data.activity.length > 0);
  const cats = await req('/api/admin/categories', { cookie: adminCookie });
  check('categories load', cats.status === 200 && cats.data.categories.length > 0);

  // ---------------------------------------------------------------- persistence across restart
  server.kill();
  await new Promise((r) => setTimeout(r, 400));
  server = await startServer();
  const bootAfterRestart = await req('/api/bootstrap');
  check('branding survives a restart', bootAfterRestart.data.app.appName === 'BOL CHAAL TEST');
  const adminLogin = await req('/api/auth/login', { method: 'POST', body: { email: adminEmail, password } });
  check('admin account survives a restart', adminLogin.status === 200 && adminLogin.data.user.role === 'admin');
  const learnerLogin = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  check('learner can still sign in after restart', learnerLogin.status === 200);
  const courseAfterRestart = await req('/api/course', { cookie: learnerLogin.cookie });
  check('learner progress survives a restart', courseAfterRestart.data.progress['1']?.status === 'completed');
  const dialoguesAfterRestart = await req('/api/dialogues', { cookie: adminLogin.cookie });
  check('dialogue content intact after restart', dialoguesAfterRestart.data.dialogues.length === 9);

  // ---------------------------------------------------------------- password + logout
  const userLogin = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  const userCookie = userLogin.cookie;
  const badChange = await req('/api/me/password', { method: 'POST', cookie: userCookie, body: { current: 'nope', next: 'newpass-456' } });
  check('password change requires the current password', badChange.status === 400);
  const change = await req('/api/me/password', { method: 'POST', cookie: userCookie, body: { current: password, next: 'newpass-456' } });
  check('password change works', change.status === 200);
  const oldLogin = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  check('old password stops working', oldLogin.status === 401);
  const newLogin = await req('/api/auth/login', { method: 'POST', body: { email, password: 'newpass-456' } });
  check('new password works', newLogin.status === 200);

  const logout = await req('/api/auth/logout', { method: 'POST', cookie: newLogin.cookie });
  check('logout clears the session', logout.status === 200);
  const afterLogout = await req('/api/me', { cookie: newLogin.cookie });
  check('session is invalid after logout', afterLogout.status === 401);

  // ---------------------------------------------------------------- cleanup
  server.kill();
  await new Promise((r) => setTimeout(r, 300));
  cleanup();

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) {
    console.log('\nFailures:');
    failures.forEach((f) => console.log(` - ${f}`));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nTest run crashed:', err);
  try {
    cleanup();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
