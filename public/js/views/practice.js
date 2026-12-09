import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock } from '../ui.js';
import { t } from '../i18n.js';
import { state, localized, go } from '../store.js';
import * as voice from '../voice.js';
import { recButton, recAudio, wireRecorders } from '../record.js';
import { listen, sttSupported, speak, stopListening, stopSpeaking, ttsSupported } from '../speech.js';
import { similarity } from './course.js';

const MODES = [
  { key: 'listen', label: 'Listen & Understand', icon: 'headphones', instruction: 'listenOnlyInstruction' },
  { key: 'read-listen', label: 'Read & Listen', icon: 'book', instruction: 'listenInstruction' },
  { key: 'repeat', label: 'Listen & Repeat', icon: 'repeat', instruction: 'repeatInstruction' },
  { key: 'speak', label: 'Speak & Record', icon: 'mic', instruction: 'speakInstruction' },
  { key: 'sentence', label: 'Sentence Practice', icon: 'pen', instruction: 'sentenceInstruction' },
  { key: 'conversation', label: 'Conversation Practice', icon: 'message', instruction: 'conversationInstruction' },
  { key: 'pronunciation', label: 'Pronunciation', icon: 'volume', instruction: 'pronunciationInstruction' },
  { key: 'ask', label: 'Ask & Answer', icon: 'message', instruction: 'askInstruction' },
  { key: 'tutor', label: 'AI Tutor', icon: 'user', instruction: 'tutorInstruction' }
];

function hashQuery() {
  const raw = location.hash.split('?')[1] || '';
  return new URLSearchParams(raw);
}

export async function renderPractice(view, mode = 'listen') {
  const active = MODES.some((m) => m.key === mode) ? mode : 'listen';
  const meta = MODES.find((m) => m.key === active);
  const query = hashQuery();
  const level = query.get('level') || '';
  const day = query.get('day') || '';
  const context = query.get('context') || '';
  const qs = new URLSearchParams({ level, day, context, limit: '10' });

  const levelOptions = (state.boot?.levels || [])
    .map((l) => `<option value="${esc(l.key)}" ${level === l.key ? 'selected' : ''}>${esc(localized(l.label))}</option>`)
    .join('');
  const contextOptions = (state.boot?.contexts || [])
    .map((c) => `<option value="${esc(c.key)}" ${context === c.key ? 'selected' : ''}>${esc(localized(c.label))}</option>`)
    .join('');
  const filterHtml =
    active === 'ask' || active === 'tutor'
      ? ''
      : active === 'conversation'
        ? `<select class="select" id="context-filter" style="min-width:170px">
            <option value="">All contexts</option>${contextOptions}</select>`
        : `<select class="select" id="level-filter" style="min-width:150px">
            <option value="">All levels</option>${levelOptions}</select>`;

  view.innerHTML = `
    <div class="tabs">
      ${MODES.map((m) => `<a class="tab ${m.key === active ? 'active' : ''}" href="#/practice/${m.key}">${icon(m.icon)}${esc(m.label)}</a>`).join('')}
    </div>
    <div class="card">
      <div class="card-head">
        <div><h2>${icon(meta.icon)} ${esc(meta.label)}</h2><p>${esc(t(meta.instruction))}</p></div>
        <div class="btn-row">${filterHtml}</div>
      </div>
      <div id="practice-body">${loadingBlock()}</div>
    </div>`;

  // With eight modes the tab strip scrolls; keep the current one in view.
  view.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  document.getElementById('level-filter')?.addEventListener('change', (e) => {
    go(`practice/${active}?level=${encodeURIComponent(e.target.value)}`);
  });
  document.getElementById('context-filter')?.addEventListener('change', (e) => {
    go(`practice/${active}?context=${encodeURIComponent(e.target.value)}`);
  });

  const body = document.getElementById('practice-body');
  if (active === 'tutor') {
    await renderTutor(body);
    return;
  }
  let data;
  try {
    data = await api(`/api/practice/${active}?${qs.toString()}`);
  } catch (err) {
    body.innerHTML = `<div class="empty">${icon('wifiOff')}<p>${errorHtml(err, state.lang, state.user?.email)}</p><button class="btn" id="practice-retry">Try again</button></div>`;
    document.getElementById('practice-retry')?.addEventListener('click', () => go(`practice/${active}`));
    return;
  }

  if (active === 'ask') {
    renderAskAgent(body, data.starters || []);
    return;
  }

  if (active === 'conversation') {
    const dialogues = data.dialogues || [];
    if (!dialogues.length) {
      body.innerHTML = `<div class="empty">No dialogues in this context yet.</div>`;
      return;
    }
    body.innerHTML = dialogues
      .map(
        (d, di) => `<div class="card" style="margin-bottom:14px;background:var(--glass-soft)">
        <div class="card-head"><div><h3>${esc(localized(d.title))}</h3><p>${esc(d.lines?.length || 0)} lines · listen, then answer out loud</p></div>
          <span class="badge soft">${esc(localized((state.boot?.contexts || []).find((c) => c.key === d.context)?.label) || d.context)}</span>
        </div>
        <div class="list">
          ${(d.lines || [])
            .map(
              (l, li) => `<div class="sentence" style="width:100%;margin-bottom:8px" data-line="${di}-${li}">
              <div class="flex-between" style="gap:10px;align-items:flex-start">
                <div class="grow">
                  <div class="label-mini">Speaker ${esc(l.who)}</div>
                  <div class="en" style="font-size:0.9375rem;margin-top:4px">${esc(l.en)}</div>
                  <div class="ur">${esc(l.ur || '')}</div>
                  <div class="sk">${esc(l.sk || '')}</div>
                </div>
                <div class="voice-line">${voice.voiceControls(l.en, '', { compact: true, label: 'Line' })}</div>
              </div>
            </div>`
            )
            .join('')}
        </div>
        <div class="btn-row mt-1">
          <button class="btn sm" data-play-dialogue="${di}">${icon('play')} Play all lines</button>
          <button class="btn sm ghost" data-slow-dialogue="${di}">Line by line, slow</button>
          <button class="btn sm ghost" data-stop-dialogue>${icon('pause')} Stop</button>
          ${recButton(`dlg-${d.id}`)}
          ${recAudio(`dlg-${d.id}`)}
          <span class="badge soft">Read the B lines yourself</span>
        </div>
      </div>`
      )
      .join('');
    wireRecorders(body);
    voice.refreshVoiceBoxes(body);

    const playDialogue = async (dialogue, rate) => {
      // A whole-dialogue recording wins over line-by-line playback when the admin uploaded one.
      const whole = voice.clipFor(dialogue.title?.en || '', `dialogue:${dialogue.id}`);
      if (whole) {
        await voice.playClip(whole, { rate });
        return;
      }
      const lines = (dialogue.lines || []).map((line, li) => ({ text: line.en, target: `dialogue:${dialogue.id}:${li}` }));
      const result = await voice.playSequence(lines, { rate });
      if (!result.played) toast('No human recording for this dialogue yet. Read each line aloud instead.', '');
      else if (result.missing) toast(`${result.played} of ${lines.length} lines have a human recording.`, '');
    };
    body.querySelectorAll('[data-play-dialogue]').forEach((btn) =>
      btn.addEventListener('click', () => playDialogue(dialogues[Number(btn.dataset.playDialogue)], 1))
    );
    body.querySelectorAll('[data-slow-dialogue]').forEach((btn) =>
      btn.addEventListener('click', () => playDialogue(dialogues[Number(btn.dataset.slowDialogue)], 0.72))
    );
    body.querySelectorAll('[data-stop-dialogue]').forEach((btn) => btn.addEventListener('click', () => voice.stopVoice()));
    return;
  }

  const items = data.items || [];
  if (!items.length) {
    body.innerHTML = `<div class="empty">No sentences for this filter yet.</div>`;
    return;
  }

  body.innerHTML = items.map((item, i) => itemCard(active, item, i)).join('');
  wireRecorders(body);
  voice.refreshVoiceBoxes(body);
  wireItems(body, active, items);
}

function itemCard(mode, item, i) {
  const id = `p-${mode}-${i}`;
  const learnerLine = state.lang === 'sk' ? item.sk || item.ur : item.ur || item.sk;
  const head = `
    <div class="flex-between" style="gap:12px;align-items:flex-start">
      <span class="badge soft nowrap">${String(i + 1).padStart(2, '0')} · Day ${item.day}</span>
      <span class="badge soft">${esc(localized(item.level ? (state.boot?.levels || []).find((l) => l.key === item.level)?.label : ''))}</span>
    </div>`;

  if (mode === 'listen') {
    return `<div class="sentence" data-item="${i}">
      ${head}
      <div class="row" style="margin-top:10px">
        ${voice.voiceControls(item.en)}
        <button class="btn ghost sm" data-reveal="${i}">${esc(t('reveal'))}</button>
      </div>
      <div class="mt-2 hidden" id="reveal-${i}">
        <div class="en">${esc(item.en)}</div>
        <div class="ur">${esc(item.ur || '')}</div>
        <div class="sk">${esc(item.sk || '')}</div>
        <div class="row mt-1">${voice.voiceControls(item.en)}</div>
      </div>
    </div>`;
  }

  if (mode === 'speak') {
    return `<div class="sentence" data-item="${i}">
      ${head}
      <div class="ur mt-1" style="font-size:1.125rem;color:var(--text)">${esc(learnerLine || '')}</div>
      <div class="row">
        ${recButton(id)}
        <button class="btn ghost sm" data-reveal="${i}">${esc(t('reveal'))}</button>
        <button class="btn ghost sm" data-self-check="${i}">${esc(t('check'))}</button>
      </div>
      ${recAudio(id)}
      <div class="hidden mt-2" id="reveal-${i}">
        <div class="en">${esc(item.en)}</div>
        <div class="ur">${esc(item.ur || '')}</div>
        <div class="sk">${esc(item.sk || '')}</div>
        <div class="row mt-1">${voice.voiceControls(item.en, '', { compact: true, label: 'Listen' })}</div>
      </div>
    </div>`;
  }

  if (mode === 'sentence') {
    return `<div class="sentence" data-item="${i}">
      ${head}
      <div class="ur mt-1" style="font-size:1.0625rem;color:var(--text)">${esc(learnerLine || '')}</div>
      <div class="row" style="margin-top:10px">
        <input class="input grow" id="input-${i}" placeholder="Write the English sentence" />
        <button class="btn primary sm" data-check="${i}">${esc(t('check'))}</button>
      </div>
      <div id="feedback-${i}" class="mt-1"></div>
      <button class="btn ghost sm mt-1" data-reveal="${i}">${esc(t('reveal'))}</button>
      <div class="hidden mt-1" id="reveal-${i}">
        <div class="en">${esc(item.en)}</div>
        <div class="row mt-1">${voice.voiceControls(item.en, '', { compact: true, label: 'Listen' })}</div>
      </div>
    </div>`;
  }

  if (mode === 'pronunciation') {
    return `<div class="sentence" data-item="${i}">
      ${head}
      <div class="en mt-1">${esc(item.en)}</div>
      <div class="ur">${esc(item.ur || '')}</div>
      <div class="row">
        ${voice.voiceControls(item.en)}
        ${recButton(id)}
      </div>
      ${recAudio(id)}
    </div>`;
  }

  if (mode === 'repeat') {
    return `<div class="sentence" data-item="${i}">
      ${head}
      <div class="en mt-1">${esc(item.en)}</div>
      <div class="ur">${esc(item.ur || '')}</div>
      <div class="sk">${esc(item.sk || '')}</div>
      <div class="row">
        ${voice.voiceControls(item.en)}
        ${recButton(id)}
      </div>
      ${recAudio(id)}
    </div>`;
  }

  // read-listen
  return `<div class="sentence" data-item="${i}">
    ${head}
    <div class="en mt-1">${esc(item.en)}</div>
    <div class="ur">${esc(item.ur || '')}</div>
    <div class="sk">${esc(item.sk || '')}</div>
    <div class="row">
      ${voice.voiceControls(item.en)}
      ${recButton(id)}
    </div>
    ${recAudio(id)}
  </div>`;
}

function wireItems(root, mode, items) {
  root.querySelectorAll('[data-reveal]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const el = document.getElementById(`reveal-${btn.dataset.reveal}`);
      if (!el) return;
      el.classList.toggle('hidden');
      if (!el.classList.contains('hidden')) voice.refreshVoiceBoxes(el);
    })
  );
  root.querySelectorAll('[data-self-check]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const i = btn.dataset.selfCheck;
      const item = items[Number(i)];
      const el = document.getElementById(`reveal-${i}`);
      if (el) el.classList.remove('hidden');
      toast('Compare your recording with the model. Say it again if the stress was different.', 'success');
    })
  );
  root.querySelectorAll('[data-check]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const i = btn.dataset.check;
      const item = items[Number(i)];
      const input = document.getElementById(`input-${i}`);
      const fb = document.getElementById(`feedback-${i}`);
      if (!input || !fb) return;
      const value = input.value.trim();
      if (!value) {
        fb.innerHTML = `<div class="field-error">Please write something first.</div>`;
        return;
      }
      const score = similarity(value, item.en);
      const exact = value.toLowerCase().replace(/[^a-z0-9\s]/g, '') === item.en.toLowerCase().replace(/[^a-z0-9\s]/g, '');
      fb.innerHTML = exact
        ? `<div class="note info">${esc(t('correct'))} — ${esc(item.en)}</div>`
        : `<div class="note ${score > 0.6 ? 'info' : ''}">${esc(t('notQuite'))}. ${esc(t('yourAnswer'))}: “${esc(value)}”.<br/><b>${esc(item.en)}</b></div>`;
      if (exact) toast(t('correct'), 'success');
    })
  );
}

// ---------------------------------------------------------------- AI tutor
// A teacher the learner can talk to. Every answer comes from the server-side
// teaching engine (lessons, corrections, quizzes) — hand-written content, no
// cloud AI, no cost. The learner may put their own photo on her face.
function tutorFace(size = '') {
  const photo = state.user?.tutorPhoto;
  if (photo) return `<div class="tutor-face ${size}"><img src="${esc(photo)}" alt="Teacher" /></div>`;
  return `<div class="tutor-face ${size}"><span>MS</span></div>`;
}

function tutorLessonHtml(lesson) {
  if (!lesson) return '';
  return `<div class="tutor-lesson">
    <div class="tutor-lesson-head"><span class="badge primary">Lesson</span><b>${esc(localized(lesson.title))}</b></div>
    <p class="small muted">${esc(localized(lesson.goal))}</p>
    <ol class="tutor-points">${(lesson.points || []).map((p) => `<li>${esc(localized(p))}</li>`).join('')}</ol>
    <div class="tutor-examples">${(lesson.examples || [])
      .map(
        (ex) => `<div class="tutor-example">
          <div class="en">${esc(ex.en)}</div>
          <div class="ur">${esc(ex.ur || '')}</div>
          <div class="sk">${esc(ex.sk || '')}</div>
          <div class="mt-1">${voice.voiceControls(ex.en, '', { compact: true, label: 'Listen' })}</div>
        </div>`
      )
      .join('')}</div>
    <div class="tutor-task"><span class="label-mini">Your turn</span><div>${esc(localized(lesson.task))}</div></div>
  </div>`;
}

function tutorQuizHtml(quiz) {
  if (!quiz) return '';
  return `<div class="tutor-quiz" data-answer="${quiz.answer}">
    <div class="tutor-quiz-q">${esc(localized(quiz.prompt))}</div>
    <div class="tutor-options">${quiz.options
      .map((o, i) => `<button class="tutor-option" type="button" data-quiz-option="${i}">${esc(o)}</button>`)
      .join('')}</div>
    <div class="tutor-why hidden">${esc(localized(quiz.why))}</div>
  </div>`;
}

function tutorReplyHtml(res) {
  const parts = [];
  if (res.heard) parts.push(`<div class="ask-heard">You said it in English as: “${esc(res.heard)}”</div>`);
  if (res.correction) {
    parts.push(`<div class="tutor-fix">
      <div class="tutor-fix-row"><span class="label-mini">You said</span><span class="tutor-said">${esc(res.correction.said)}</span></div>
      <div class="tutor-fix-row"><span class="label-mini">Say this</span><span class="tutor-better">${esc(res.correction.better)}</span></div>
      <p class="small muted">Why: ${esc(localized(res.correction.why))}</p>
    </div>`);
  }
  if (res.reply?.en) {
    parts.push(`<div class="en">${esc(res.reply.en)}</div>`);
    parts.push(`<div class="ur">${esc(res.reply.ur || '')}</div>`);
    parts.push(`<div class="sk">${esc(res.reply.sk || '')}</div>`);
  }
  if (res.drill?.en) {
    parts.push(`<div class="tutor-drill"><span class="label-mini">Say it with me</span><div class="en">${esc(res.drill.en)}</div>
      <div class="mt-1">${voice.voiceControls(res.drill.en, '', { compact: true, label: 'Listen' })}</div></div>`);
  }
  if (res.lesson) parts.push(tutorLessonHtml(res.lesson));
  if (res.quiz) parts.push(tutorQuizHtml(res.quiz));
  if (res.question?.en) parts.push(`<div class="tutor-q">${esc(localized(res.question))}</div>`);
  return parts.join('');
}

async function renderTutor(body) {
  let start;
  try {
    start = await api(`/api/tutor?lang=${state.lang}`);
  } catch (err) {
    body.innerHTML = `<div class="empty">${icon('wifiOff')}<p>${errorHtml(err, state.lang, state.user?.email)}</p></div>`;
    return;
  }

  body.innerHTML = `
    <div class="tutor-shell">
      <div class="tutor-head">
        <div id="tutor-face-slot">${tutorFace('lg')}</div>
        <div class="grow">
          <div class="tutor-name">${esc(start.tutor?.name || 'Miss Sana')}</div>
          <div class="small muted">${esc(localized(start.tutor?.title))}</div>
          <div class="tutor-status"><span class="dot"></span> online · talks with you, corrects you, sets practice</div>
        </div>
        <div class="btn-row">
          <button class="btn sm ghost" id="tutor-photo-btn" type="button">${icon('image')} Change photo</button>
          <button class="btn sm ghost ${state.user?.tutorPhoto ? '' : 'hidden'}" id="tutor-photo-clear" type="button">Remove</button>
        </div>
        <input type="file" id="tutor-photo-file" accept="image/png,image/jpeg,image/webp" class="hidden" />
      </div>
      <div class="ask-note">
        <p class="small muted">She teaches from lessons written for this course and runs on this server — no cloud AI, no cost. She is an app tutor, not a live person. Put your own photo on her face any time.</p>
      </div>
      <div class="tutor-thread" id="tutor-thread" role="log" aria-live="polite" aria-label="Lesson conversation"></div>
      <div class="tutor-call" id="tutor-call" data-state="idle">
        <button class="tutor-mic" id="tutor-mic" type="button" aria-pressed="false" aria-label="Talk to your teacher">
          ${icon('mic')}
        </button>
        <div class="grow">
          <div class="tutor-call-state" id="tutor-call-state">Tap the mic and talk, the way you would to a person. She answers out loud, then listens again.</div>
          <div class="tutor-heard" id="tutor-heard" aria-live="polite"></div>
        </div>
        <button class="btn sm ghost" id="tutor-type-toggle" type="button" aria-expanded="false">${icon('pen')} Type instead</button>
      </div>
      <form class="ask-form hidden" id="tutor-form">
        <label class="ask-label" for="tutor-input">Write what you want to say</label>
        <div class="ask-input-row">
          <input class="input grow" id="tutor-input" maxlength="300" autocomplete="off" enterkeyhint="send"
            placeholder="Only if the microphone is not available — she will still answer out loud" />
          <button class="btn primary" type="submit" id="tutor-send">${icon('message')} Send</button>
        </div>
        <span class="field-hint">English or Urdu. Talking is the main way here; typing is the fallback.</span>
      </form>
    </div>`;

  const thread = document.getElementById('tutor-thread');
  const form = document.getElementById('tutor-form');
  const input = document.getElementById('tutor-input');
  const send = document.getElementById('tutor-send');
  const micBtn = document.getElementById('tutor-mic');
  const callEl = document.getElementById('tutor-call');
  const callStateEl = document.getElementById('tutor-call-state');
  const heardEl = document.getElementById('tutor-heard');
  const typeToggle = document.getElementById('tutor-type-toggle');
  const sttOk = sttSupported();
  let busy = false;
  let lessonId = start.lesson?.id || null;
  let hearing = false;
  let talking = false;
  let heardFinal = '';
  // Some browsers have no Urdu recogniser; the first refusal switches to English
  // instead of leaving the learner with a mic that silently says nothing.
  let listenEnglishOnly = state.lang === 'en';

  const setCall = (kind, line) => {
    if (!callEl || !micBtn) return;
    callEl.dataset.state = kind;
    if (line) callStateEl.textContent = line;
    micBtn.setAttribute('aria-pressed', kind === 'listening' ? 'true' : 'false');
  };

  // Speaking and listening use the browser's own engines, so the learner talks
  // to her and hears her — no written prompt to read out.
  function startListening() {
    if (!sttOk || busy || hearing || talking || !micBtn?.isConnected) return;
    stopListening();
    heardFinal = '';
    heardEl.textContent = '';
    hearing = true;
    setCall('listening', 'Listening… just talk. Tap the mic again when you are done.');
    listen({
      lang: listenEnglishOnly ? 'en' : 'ur',
      onResult: (r) => {
        if (r.final) {
          heardFinal = r.final;
          heardEl.textContent = r.final;
        } else if (r.interim) {
          heardEl.textContent = r.interim;
        }
      },
      onError: (code) => {
        hearing = false;
        if (code === 'language-not-supported' && !listenEnglishOnly) {
          listenEnglishOnly = true;
          setCall('idle', 'Urdu listening is not available in this browser — tap the mic and speak English.');
          return;
        }
        if (code === 'no-speech' || code === 'aborted') {
          setCall('idle', 'Tap the mic when you want to talk.');
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          form.classList.remove('hidden');
          setCall('off', 'The microphone is blocked in this browser. Allow it, or type instead.');
          return;
        }
        setCall('idle', 'I could not hear that. Tap the mic and try again.');
      },
      onEnd: () => {
        hearing = false;
        const said = heardFinal.trim();
        heardFinal = '';
        if (!said) {
          if (callEl.dataset.state === 'listening') setCall('idle', 'I did not catch any words. Tap the mic and speak again.');
          return;
        }
        say(said, { spoken: true });
      }
    });
  }

  micBtn?.addEventListener('click', () => {
    // One button for everything, so the talk never needs a written instruction:
    // tap to speak, tap to stop listening, tap to cut her off.
    if (talking) {
      talking = false;
      stopSpeaking();
      setCall('idle', 'Stopped. Tap the mic when you want to talk.');
      return;
    }
    if (hearing) {
      stopListening();
      return;
    }
    if (busy) return;
    startListening();
  });

  typeToggle?.addEventListener('click', () => {
    const open = form.classList.toggle('hidden') === false;
    typeToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    typeToggle.textContent = open ? 'Hide typing' : 'Type instead';
    if (open) input.focus();
  });

  if (!sttOk) {
    // No speech recognition here: show the typed fallback instead of a mic that
    // cannot work, and say so plainly.
    form.classList.remove('hidden');
    typeToggle?.classList.add('hidden');
    setCall('off', 'This browser cannot listen to your voice. Type instead — she still answers out loud.');
  }

  // Leaving the screen must not leave the microphone or a voice running. The
  // router swaps the view just after the hash changes, so look again on the
  // next task — the old mic is still in the page during the event itself.
  const stopOnLeave = () => {
    setTimeout(() => {
      if (document.getElementById('tutor-mic')) return;
      window.removeEventListener('hashchange', stopOnLeave);
      hearing = false;
      talking = false;
      stopListening();
      stopSpeaking();
    }, 0);
  };
  window.addEventListener('hashchange', stopOnLeave);

  const scrollDown = () => {
    thread.scrollTop = thread.scrollHeight;
  };

  const addTeacher = (res) => {
    thread.insertAdjacentHTML(
      'beforeend',
      `<div class="tutor-turn">
        ${tutorFace('sm')}
        <div class="tutor-a">${tutorReplyHtml(res)}</div>
      </div>`
    );
    const turn = thread.lastElementChild;
    wireQuiz(turn);
    voice.refreshVoiceBoxes(turn);
    if (res.lesson?.id) lessonId = res.lesson.id;
    scrollDown();
  };

  const addLearner = (text) => {
    thread.insertAdjacentHTML('beforeend', `<div class="tutor-turn learner"><div class="tutor-you">${esc(text)}</div></div>`);
    scrollDown();
  };

  function wireQuiz(root) {
    const quiz = root.querySelector('.tutor-quiz');
    if (!quiz) return;
    const answer = Number(quiz.dataset.answer);
    const options = quiz.querySelectorAll('[data-quiz-option]');
    options.forEach((btn) =>
      btn.addEventListener('click', () => {
        if (quiz.dataset.done) return;
        quiz.dataset.done = '1';
        const picked = Number(btn.dataset.quizOption);
        options.forEach((b, i) => {
          b.disabled = true;
          if (i === answer) b.classList.add('correct');
          else if (i === picked) b.classList.add('wrong');
        });
        quiz.querySelector('.tutor-why')?.classList.remove('hidden');
        quiz.insertAdjacentHTML(
          'beforeend',
          `<div class="tutor-quiz-say ${picked === answer ? 'good' : ''}">${esc(
            picked === answer ? 'That is right. Say the full sentence out loud once.' : 'Close — the highlighted one is the natural choice. Say it out loud now.'
          )}</div>`
        );
        scrollDown();
      })
    );
  }

  // Spoken turns: she says the corrected sentence, her answer and her question,
  // in that order, in the device voice. It is labelled as machine speech wherever
  // it is announced, never passed off as a human recording.
  async function speakReply(res) {
    if (!ttsSupported()) return false;
    const lines = [];
    if (res.correction?.better) lines.push(`You said, ${res.correction.said}. Say it this way: ${res.correction.better}.`);
    if (res.reply?.en) lines.push(res.reply.en);
    if (res.drill?.en) lines.push(`Say it with me: ${res.drill.en}`);
    if (res.question?.en) lines.push(res.question.en);
    if (!lines.length) return false;
    talking = true;
    setCall('speaking', 'She is answering out loud in her device voice — not a human recording. Tap the mic to interrupt.');
    for (const line of lines) {
      if (!talking || !micBtn.isConnected) break;
      await speak(line, { lang: 'en', rate: 0.95 });
    }
    const finished = talking;
    talking = false;
    if (micBtn.isConnected) setCall('idle', 'Your turn — tap the mic and answer her.');
    return finished && micBtn.isConnected;
  }

  const say = async (message, { spoken = false } = {}) => {
    const text = String(message || '').trim();
    if (!text || busy) return;
    busy = true;
    send.disabled = true;
    addLearner(text);
    thread.insertAdjacentHTML(
      'beforeend',
      `<div class="tutor-turn" id="tutor-pending">${tutorFace('sm')}<div class="tutor-a pending" aria-label="Teacher is replying">…</div></div>`
    );
    scrollDown();
    setCall('busy', 'She is thinking…');
    const pending = document.getElementById('tutor-pending');
    let res = null;
    try {
      res = await api('/api/tutor', { method: 'POST', body: { message: text, lang: state.lang, lessonId } });
      pending.remove();
      addTeacher(res);
    } catch (err) {
      pending.remove();
      thread.insertAdjacentHTML('beforeend', `<div class="tutor-turn"><div class="tutor-a"><div class="field-error">${errorHtml(err, state.lang, state.user?.email)}</div></div></div>`);
      // Do not leave the call line saying "She is thinking" after a failed turn.
      setCall('idle', 'She could not answer that time. Tap the mic and try again.');
    } finally {
      busy = false;
      send.disabled = false;
      if (!spoken) {
        input.value = '';
        input.focus();
      }
      scrollDown();
    }
    if (!micBtn.isConnected || !res) return;
    // She answers out loud every time, including when the learner had to type.
    const finished = await speakReply(res);
    if (!micBtn.isConnected) return;
    if (spoken) {
      // Hands-free turn taking: once she has finished, the microphone comes back
      // on by itself, so the talk flows like sitting across from someone.
      if (finished) startListening();
    } else {
      setCall('idle', 'Tap the mic if you want to answer her out loud.');
    }
  };

  addTeacher({
    reply: start.intro,
    lesson: start.lesson,
    question: { en: 'Say hello, or say “teach me” and we start the first lesson.' }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    say(input.value);
  });

  // Teacher photo — resized in the browser, stored with the account.
  const photoBtn = document.getElementById('tutor-photo-btn');
  const photoFile = document.getElementById('tutor-photo-file');
  const photoClear = document.getElementById('tutor-photo-clear');
  const paintFace = () => {
    const slot = document.getElementById('tutor-face-slot');
    if (slot) slot.innerHTML = tutorFace('lg');
    photoClear?.classList.toggle('hidden', !state.user?.tutorPhoto);
  };
  photoBtn?.addEventListener('click', () => photoFile.click());
  photoFile?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Please choose an image file.', 'error');
    try {
      const photo = await resizeTutorPhoto(file, 400);
      const res = await api('/api/tutor/photo', { method: 'PATCH', body: { photo } });
      state.user = res.user;
      paintFace();
      thread.querySelectorAll('.tutor-turn .tutor-face').forEach((el) => {
        el.outerHTML = tutorFace('sm');
      });
      toast('Teacher photo saved', 'success');
    } catch (err) {
      toast(errorText(err, state.lang), 'error');
    } finally {
      photoFile.value = '';
    }
  });
  photoClear?.addEventListener('click', async () => {
    try {
      const res = await api('/api/tutor/photo', { method: 'PATCH', body: { photo: '' } });
      state.user = res.user;
      paintFace();
      toast('Teacher photo removed', 'success');
    } catch (err) {
      toast(errorText(err, state.lang), 'error');
    }
  });

  if (!sttOk) input.focus();
}

function resizeTutorPhoto(file, max) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode_failed'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------- practice agent
// The learner asks an everyday question; the server-side agent answers it in
// conversational English from its intent bank, or quotes the closest course line.
function answerHtml(result) {
  const answer = result.answer || {};
  const heardLine =
    result.heard && result.heard.trim().toLowerCase() !== result.question.trim().toLowerCase()
      ? `<div class="ask-heard">${esc(t('meaning'))}: ${esc(result.heard)}</div>`
      : '';
  const framing = result.framing ? `<p class="ask-framing">${esc(localized(result.framing))}</p>` : '';
  return `
    ${heardLine}
    ${result.topic ? `<span class="badge soft">${esc(localized(result.topic))}</span>` : ''}
    ${framing}
    <div class="en">${esc(answer.en || '')}</div>
    <div class="ur">${esc(answer.ur || '')}</div>
    <div class="sk">${esc(answer.sk || '')}</div>
    <div class="ask-a-foot">${voice.voiceControls(answer.en || '', '', { compact: true, label: 'Answer' })}</div>`;
}

function renderAskAgent(body, starters) {
  body.innerHTML = `
    <div class="ask-shell">
      <div class="ask-note">
        <span class="badge primary">${icon('sparkles')} Practice agent</span>
        <p class="small muted">Ask the way you would ask a friend. The answer comes back in everyday spoken English, with the Urdu and Saraiki meaning so you know what you are saying. It searches this app's lessons and phrase bank on this server — no cloud AI, no cost.</p>
      </div>
      <div class="ask-thread" id="ask-thread" role="log" aria-live="polite" aria-label="Practice conversation"></div>
      <div class="chip-row" id="ask-starters">
        ${starters.map((q) => `<button class="chip" type="button" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}
      </div>
      <form class="ask-form" id="ask-form">
        <label class="ask-label" for="ask-input">Your question</label>
        <div class="ask-input-row">
          <input class="input grow" id="ask-input" maxlength="300" autocomplete="off" enterkeyhint="send"
            placeholder="How are you?  /  آپ کیسے ہیں؟  /  تُساں کیویں ہِیں؟" />
          <button class="btn primary" type="submit" id="ask-send">${icon('message')} Ask</button>
        </div>
        <span class="field-hint">English, Urdu or Saraiki. Casual is better than correct — write “how's it going”, not a textbook sentence.</span>
      </form>
    </div>`;

  const thread = document.getElementById('ask-thread');
  const form = document.getElementById('ask-form');
  const input = document.getElementById('ask-input');
  const send = document.getElementById('ask-send');
  let busy = false;

  const scrollDown = () => {
    thread.scrollTop = thread.scrollHeight;
  };

  const ask = async (question) => {
    const text = String(question || '').trim();
    if (!text || busy) return;
    busy = true;
    send.disabled = true;
    thread.insertAdjacentHTML(
      'beforeend',
      `<div class="ask-turn"><div class="ask-q">${esc(text)}</div><div class="ask-a pending" aria-label="Thinking">…</div></div>`
    );
    const turn = thread.lastElementChild;
    const slot = turn.querySelector('.ask-a');
    scrollDown();
    try {
      const result = await api('/api/practice/ask', { method: 'POST', body: { question: text, lang: state.lang } });
      slot.classList.remove('pending');
      slot.setAttribute('aria-label', 'Answer');
      slot.innerHTML = answerHtml(result);
      if (result.suggestions?.length) {
        slot.insertAdjacentHTML(
          'beforeend',
          `<div class="ask-follow"><span class="label-mini">Ask next</span>${result.suggestions
            .map((q) => `<button class="chip" type="button" data-ask="${esc(q)}">${esc(q)}</button>`)
            .join('')}</div>`
        );
      }
      voice.refreshVoiceBoxes(slot);
    } catch (err) {
      slot.classList.remove('pending');
      slot.innerHTML = `<div class="field-error">${errorHtml(err, state.lang, state.user?.email)}</div>`;
    } finally {
      busy = false;
      send.disabled = false;
      input.value = '';
      input.focus();
      scrollDown();
    }
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });
  body.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-ask]');
    if (!chip) return;
    ask(chip.dataset.ask);
  });

  input.focus();
}
