# BOL CHAAL — بول چال

A spoken-English learning application for Urdu and Saraiki speakers. Meaning-based
translation, a 90-day guided course, listening/speaking drills, grammar, tests, a
script-to-course generator, profiles, and a secure super-admin panel.

Everything runs free and offline-first: no paid APIs, no subscriptions, no payment
gateway, no fake placeholders.

---

## Stack (zero-cost, zero dependencies)

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime | [Bun](https://bun.sh) | Runs TypeScript/JS and ships SQLite + Argon2 built in |
| Database | SQLite via `bun:sqlite` | Single file, persistent, no server to pay for |
| Backend | `Bun.serve` + hand-written router | No framework dependency |
| Frontend | Vanilla ES modules + CSS | No build step, loads fast, works offline |
| Speech | Admin-uploaded human male recordings + labelled device voice + SpeechRecognition / MediaRecorder | Real audio first, zero-cost, no voice API |
| PWA | Web manifest + service worker | Installable, offline shell |

There is nothing to `npm install`. Bun 1.1+ is the only requirement.

```bash
bun run start      # http://127.0.0.1:4173
bun run dev        # auto-reload
bun run test       # end-to-end API suite (uses its own throwaway database)
```

Font size, text colours and both theme palettes live in one file:
`public/css/theme.css`. Change `--font-scale` there to resize the whole
interface (`1` = default, `1.2` = 20% larger); every font size in the app is in
`rem`, so they all follow it. The `:root` block is the dark theme and
`[data-theme="light"]` is the light one.

Environment variables:

| Name | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` only when you intend to expose it on your network |
| `DB_PATH` | `./data/bolchaal.db` | SQLite file location |
| `ADMIN_SETUP_KEY` | generated | Optional fixed key for super-admin setup |

---

## First run: create the super admin

1. Start the server.
2. Open `http://127.0.0.1:4173/#/admin-setup`.
3. Paste the setup key. It is printed in the server console and saved to
   `admin-setup-key.txt` in the project folder (git-ignored).
4. Choose the owner's name, email and password. That account is the **only** super admin.

The setup endpoint refuses to run once an admin exists. The key is stored only as a
SHA-256 hash, and it is deleted after successful setup. Nobody can promote themselves
through the API: `role` is never writable by a normal user.

## Data and backup

- All accounts, progress, content edits and settings live in `data/bolchaal.db`.
- **Admin → Activity & Backup → Download backup** exports users (without password
  hashes), progress, content, settings and activity as JSON.
- To restore: keep the `.db` file, or re-import content through the admin screens.
- Passwords are hashed with Argon2id (`Bun.password`), never stored or exported in plain text.

---

## Features

### Learning

- **Urdu → English** and **Saraiki → English** pathways, chosen at first launch and
  changeable in Settings. Instructions, buttons and objectives follow the choice.
- **Meaning-based translation**: type or speak a sentence and get natural spoken English.
  Nine speaking styles (daily, friends, hotel, restaurant, office, shopping, travel,
  professional, movie).
- **90-day course**: days 1–40 teach a lesson, 41–70 are review labs, 71–90 are
  conversation labs. Every day has an objective, sentences with Urdu and Saraiki,
  human male voice recordings (play, pause, replay, repeat, slow, sentence by
  sentence), read-aloud, repeat-and-record practice and a quiz. Progress is saved.
- **Practice**: Listen & Understand, Read & Listen, Listen & Repeat, Speak & Record,
  Sentence Practice, Conversation Practice, Pronunciation (slow and normal playback
  of the recorded human voice).
- **Grammar**: 13 topics with plain-language explanations, examples and a quiz.
- **Tests**: 10-question mixed tests with saved scores.
- **Script to Course**: paste your own Urdu/Saraiki lines and get lessons with meanings,
  audio and quizzes. Lines the engine cannot phrase are reported, never invented.
- **Profile**: picture (resized in-browser), name, language, level, password, history.

### Admin (single super admin, enforced server-side)

- Users: search, view details/activity, activate, deactivate, block, grant paid access,
  set an expiry date.
- Content: create/edit/delete/reorder course days, rebuild quizzes, manage grammar
  topics, dialogues and categories.
- **Human Voice studio**: record each line directly with the device microphone (start,
  stop, preview, re-record) or upload a file; replace, publish/unpublish and delete real
  male voice recordings; assign each one to a sentence, a dialogue line or a whole
  dialogue; filter by course day, dialogue or grammar topic. Files are stored in SQLite
  and streamed from `/api/voice/:id`. There is also a general audio library.
- Branding: app name, Urdu name, tagline, logo, primary/accent colours.
- Access control: each feature group (script-to-course, advanced levels, conversation
  labs, grammar) can be set **free** or **paid**. Registration can be closed.
- Statistics, activity log, JSON backup export.

### PWA

- Installable (`manifest.webmanifest` + generated PNG icons).
- Service worker caches the app shell, and lessons you open are cached for offline use.
- `Save for offline` on a lesson stores that day explicitly.

---

## How translation works (and its honest limits)

The translator is a deterministic engine, not an AI model:

1. **Phrase bank** — ~285 Urdu pairs and ~285 Saraiki pairs (taught sentences,
   dialogues, everyday phrases). These return fully natural English.
2. **Grammar patterns** — productive rules built from a verb dictionary
   (`I have to…`, `I'm …ing`, `Where is…?`, `How much is…?`, `Could you…?`).
   Confidence is labelled *Grammar pattern*.
3. **Word gloss** — a last-resort draft, labelled *Word-by-word draft* so nobody mistakes
   it for natural speech.

Long, literary or out-of-scope sentences are returned with an explanation and the
closest phrases the engine *can* say. Nothing is silently faked. If you later want
LLM-quality translation, plug a free/local model into `server/data/translate.js` —
the interface is one function: `translate(text, lang, style)`.

## Human voice recordings (no paid TTS)

Every line plays a real recording that the super admin uploads in **Admin → Human Voice**
as soon as one exists. Until then the line is read by the device's own free voice, clearly
marked as synthetic — so listening practice is never silent, and nothing is ever claimed to
be a human recording when it is not.

- **What can be recorded**: every course-day sentence, every dialogue line, a whole
  dialogue, each grammar example, and every everyday phrase in the translator. Each line
  has a stable target id, so a recording stays attached to that sentence.
- **Admin workflow**: filter by “Missing recordings”, choose a line, upload or replace the
  file, add a speaker label, listen to the preview, then publish. Recordings can be
  unpublished (draft) before learners see them, and deleted at any time.
- **File rules**: mp3, wav, ogg, webm or m4a, up to 3 MB. Record one sentence at a time
  with a real male speaker, neutral British or American pronunciation, in a quiet room.
  Only upload recordings you have the speaker's permission to use.
- **Labelled device voice instead of silence**: while a line has no published recording,
  the browser's own free voice reads it and the row carries the badge *“Device voice ·
  not a human recording”*. It is never passed off as a recording. Learners can switch it
  off in **Settings → Human voice audio**, and then those lines show “Human audio not
  available yet” and are read aloud by the learner instead. A published recording always
  replaces the device voice for that line.
- **Controls**: play, pause/resume, replay, 0.7× slow, 1× normal, repeat three times, and
  step-by-step playback of a whole lesson or dialogue.
- Recordings live in SQLite (`voice_clips`) and stream from `/api/voice/:id`, so playback
  is free and works offline once the recording has been cached.

Recognition and self-recording notes:

- Speech recognition (mic input) needs Chrome/Edge, a network connection and support for
  `ur-PK`. Saraiki recognition falls back to Urdu. Not available in Firefox.
- Recording your own voice needs microphone permission and a secure context (`localhost`
  or HTTPS). Comparison is by listening, not automated scoring.
- Offline: the shell, opened lessons and cached human recordings work; recognition does not.

---

## Free deployment options

The app needs a **persistent disk** for SQLite, so serverless/edge free tiers are not a
match. Realistic free choices:

1. **Your own computer + Cloudflare Tunnel (free)** — best for a personal deployment.
   ```bash
   PORT=8080 HOST=127.0.0.1 bun run start
   cloudflared tunnel --url http://127.0.0.1:8080
   ```
   You get an HTTPS URL that works on Android, and Chrome will offer *Install app*.
   Keep the computer awake; the database stays local.
2. **A free-tier VPS/container with a volume** (Fly.io free allowance, Koyeb, Railway
   trial, Oracle Cloud Always Free). Run `bun run start` with `DB_PATH` on the mounted
   volume and restrict `HOST` to the platform's interface.
3. **Local network only** — `HOST=0.0.0.0` and open `http://<your-ip>:3000` from a phone
   on the same Wi-Fi. Android install/PWA needs HTTPS, so use the tunnel for that.

After deploying, set the admin up once (`/#/admin-setup`), then download a backup.

---

## Project layout

```
server/
  index.js          HTTP server, routes, auth, access control, admin API
  db.js             SQLite schema, seeding, settings, activity log
  scriptCourse.js   Script → lessons generator
  data/
    lessons.js      40 taught lessons (English + Urdu + Saraiki)
    course.js       Expands lessons into the 90-day course and builds quizzes
    grammar.js      13 grammar topics with examples and quizzes
    dialogues.js    9 context dialogues
    translate.js    Phrase bank, grammar patterns, word gloss
public/
  index.html        App shell
  css/app.css       Dark-teal glassmorphism theme + light mode
  js/app.js         Router, auth screens, dashboard, settings
  js/views/*.js     Course, lesson, translate, practice, grammar, script, test, profile, admin
  js/speech.js      TTS, recognition and recorder wrappers
  js/record.js      Shared recording/dictation buttons
  js/store.js       Client state and theme/branding helpers
  sw.js, manifest.webmanifest, icons/
tests/api.test.js   104 end-to-end API checks
scripts/make-icons.js  Dependency-free PNG icon generator
```

## Testing

```bash
bun run test
```

The suite starts its own server on port 4199 with a throwaway database, then checks
registration, login, sessions, profile edits, both languages, translation modes,
course access, progress and persistence across a restart, grammar, dialogues, all seven
practice modes, tests, script-to-course, admin setup rules, user management, content CRUD,
audio upload/playback, branding, free/paid enforcement, registration switch, blocking,
backup export and password changes.

UI was smoke-tested in Chromium at desktop and 390×844: welcome, registration,
dashboard, lesson + quiz save, translator, listening practice and the admin overview.

## Security notes

- Sessions are random 32-byte tokens in `HttpOnly`, `SameSite=Lax` cookies.
- Mutations reject foreign `Origin` headers.
- Login, registration, translation, script generation and setup are rate-limited per IP.
- Every admin route re-checks `role === 'admin'` on the server.
- Feature gates (`free`/`paid`) are evaluated server-side, including per-day access.
- Blocked or inactive accounts lose their sessions immediately.
- No payment provider is integrated and none is required.
