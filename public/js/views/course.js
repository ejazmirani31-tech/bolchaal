import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock } from '../ui.js';
import { t } from '../i18n.js';
import { state, localized, go } from '../store.js';
import * as speech from '../speech.js';
import * as voice from '../voice.js';
import { recButton, recAudio, wireRecorders } from '../record.js';

const KIND_MARK = { lesson: 'L', review: 'R', conversation: 'C' };

export async function renderCourse(view) {
  view.innerHTML = loadingBlock();
  let data;
  try {
    data = await api('/api/course');
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div></div>`;
    return;
  }
  const levels = state.boot?.levels || [];
  const done = Object.values(data.progress || {}).filter((p) => p.status === 'completed').length;

  view.innerHTML = `
  <div class="card pad-lg">
    <div class="flex-between wrap">
      <div>
        <h2 style="margin:0 0 4px">90-day spoken English course</h2>
        <p class="small muted" style="margin:0">40 teaching days · 30 review labs · 20 conversation labs. Each day takes 8–15 minutes.</p>
      </div>
      <div class="btn-row">
        <a class="btn primary" href="#/course/${data.currentDay}">${icon('play')} ${esc(t('continueLearning'))}</a>
      </div>
    </div>
    <div class="flex-between mt-3">
      <span class="small muted">${done} of ${data.total} completed</span>
      <span class="small" style="color:var(--accent)">${data.total ? Math.round((done / data.total) * 100) : 0}%</span>
    </div>
    <div class="progress mt-1"><span style="width:${data.total ? (done / data.total) * 100 : 0}%"></span></div>
    <div class="chip-row mt-2">
      <span class="badge soft">L = Lesson</span>
      <span class="badge soft">R = Review lab</span>
      <span class="badge soft">C = Conversation lab</span>
    </div>
  </div>

  ${levels
    .map((lvl) => {
      const days = data.days.filter((d) => d.level === lvl.key);
      if (!days.length) return '';
      return `<div class="card mt-2">
        <div class="card-head"><div><h3>${esc(localized(lvl.label))}</h3><p>${days.length} days · ${esc(lvl.key)}</p></div></div>
        <div class="day-grid">
          ${days
            .map((d) => {
              const st = data.progress?.[String(d.day)]?.status;
              const cls = [st === 'completed' ? 'done' : '', d.day === data.currentDay ? 'current' : '', d.locked ? 'locked' : ''].join(' ');
              return `<a class="day ${cls} ${d.kind}" href="#/course/${d.day}" title="${esc(localized(d.title))}">
                <span>${d.day}</span><small>${KIND_MARK[d.kind] || ''}</small>
              </a>`;
            })
            .join('')}
        </div>
      </div>`;
    })
    .join('')}

  <div class="grid cols-2 mt-3">
    <div class="card"><div class="card-head"><div><h3>How to use a day</h3></div></div>
      <div class="list">
        <div class="list-row"><span class="icon-badge">1</span><span class="grow"><span class="title">Listen</span><span class="sub">Play each English line, then read it aloud.</span></span></div>
        <div class="list-row"><span class="icon-badge">2</span><span class="grow"><span class="title">Repeat and record</span><span class="sub">Hear your own voice next to the model.</span></span></div>
        <div class="list-row"><span class="icon-badge">3</span><span class="grow"><span class="title">Quiz</span><span class="sub">Three to four meaning questions. The score is saved.</span></span></div>
      </div>
    </div>
    <div class="card"><div class="card-head"><div><h3>Offline</h3></div></div>
      <p class="small muted">Opening a day stores it in your browser cache, so it still opens without internet. Every English line plays a recorded human male voice uploaded by the admin — never a generated voice.</p>
      <div class="btn-row mt-2"><a class="btn ghost" href="#/settings">Voice settings</a><a class="btn ghost" href="#/practice/listen">Listening practice</a></div>
    </div>
  </div>`;
}

export async function renderLesson(view, dayNum) {
  view.innerHTML = loadingBlock();
  let data;
  try {
    data = await api(`/api/course/${dayNum}`);
  } catch (err) {
    if (err.code === 'upgrade') {
      view.innerHTML = `<div class="card"><div class="empty">${icon('lock')}<h3>This day needs paid access</h3>
        <p>The super admin has marked this content as paid. Ask the admin to grant access, or continue with the free days.</p>
        <a class="btn primary" href="#/course">Back to the course</a></div></div>`;
      return;
    }
    view.innerHTML = `<div class="card"><div class="empty">${icon('alert')}<p>${errorHtml(err, state.lang, state.user?.email)}</p><a class="btn" href="#/course">Back to course</a></div></div>`;
    return;
  }
  const day = data.day;
  const sentences = day.sentences || [];
  const quiz = day.quiz || [];
  const totalDays = 90;
  const isDone = data.progress?.status === 'completed';

  view.innerHTML = `
  <div class="day-head">
    <a class="btn sm ghost" href="#/course">${icon('arrowLeft')} Course</a>
    <span class="badge soft">${esc(t('day'))} ${day.day}</span>
    <span class="badge">${esc(localized(day.levelLabel))}</span>
    <span class="badge soft">${esc(localized(day.kindLabel))}</span>
    <span class="badge soft">${icon('clock')} ${day.minutes} min</span>
    <span id="day-done-badge" class="${isDone ? 'badge success' : 'hidden'}">${isDone ? `${esc(t('completed'))} · ${data.progress.score}/${data.progress.total}` : ''}</span>
    <div class="day-nav">
      ${day.day > 1 ? `<a class="btn sm ghost" href="#/course/${day.day - 1}">${icon('arrowLeft')} ${esc(t('prev'))}</a>` : ''}
      ${day.day < totalDays ? `<a class="btn sm ghost" href="#/course/${day.day + 1}">${esc(t('next'))} ${icon('arrowRight')}</a>` : ''}
    </div>
  </div>

  <div class="card pad-lg">
    <h1 style="margin:0 0 6px;font-size:1.5rem;letter-spacing:-.02em">${esc(localized(day.title))}</h1>
    <p class="muted" style="margin:0 0 14px">${esc(localized(day.objective))}</p>
    <div class="btn-row">
      <button class="btn primary" id="play-all">${icon('play')} Play all ${sentences.length} lines</button>
      <button class="btn" id="play-all-slow">Slow, line by line</button>
      <button class="btn ghost" id="stop-all">${icon('pause')} Stop</button>
      <button class="btn ghost" id="offline-btn">${icon('download')} ${esc(t('downloadOffline'))}</button>
    </div>
    <div class="voice-coverage" id="voice-coverage"></div>
    <div class="steps mt-2">
      <span class="step-pill">1 · Listen</span>
      <span class="step-pill">2 · Read aloud</span>
      <span class="step-pill">3 · Repeat &amp; record</span>
      <span class="step-pill">4 · Quiz</span>
    </div>
    <div class="note info" style="margin-top:4px">${esc(t('listenInstruction'))}</div>
  </div>

  <div class="section-title"><h2>Sentences</h2><span class="hint">${sentences.length} lines · tap play, then repeat</span></div>
  <div id="sentences">
    ${sentences
      .map(
        (s, i) => `<div class="sentence" data-sentence="${i}">
        <div class="flex-between" style="align-items:flex-start;gap:14px">
          <div class="en grow">${esc(s.en)}</div>
          <span class="badge soft nowrap">${String(i + 1).padStart(2, '0')}</span>
        </div>
        <div class="ur">${esc(s.ur || '')}</div>
        <div class="sk">${esc(s.sk || '')}</div>
        <div class="row">
          ${voice.voiceControls(s.en, `course:${day.day}:${i}`)}
          ${recButton(`s-${day.day}-${i}`)}
          <button class="btn sm ghost" data-dictate-en="${esc(s.en)}" title="Practice saying it with the browser microphone">${icon('mic')} Say it</button>
          <span class="label-mini">${esc(s.who ? `Speaker ${s.who}` : '')}</span>
        </div>
        ${recAudio(`s-${day.day}-${i}`)}
      </div>`
      )
      .join('')}
  </div>

  <div class="section-title"><h2>${esc(t('quiz'))}</h2><span class="hint">Answers are saved to your account</span></div>
  <div class="card" id="quiz-card">
    <div id="quiz-body">${renderQuiz(quiz)}</div>
    <div id="quiz-result" class="mt-2"></div>
  </div>

  <div class="flex-between mt-3 wrap">
    <a class="btn ghost" href="#/practice/speak?day=${day.day}">${icon('mic')} Speaking practice for this day</a>
    <div class="btn-row">
      ${day.day > 1 ? `<a class="btn ghost" href="#/course/${day.day - 1}">${esc(t('prev'))}</a>` : ''}
      ${day.day < totalDays ? `<a class="btn primary" href="#/course/${day.day + 1}">${esc(t('next'))} ${icon('arrowRight')}</a>` : ''}
    </div>
  </div>
  `;

  wireRecorders(view);
  voice.refreshVoiceBoxes(view);

  const lines = sentences.map((s, i) => ({ text: s.en, target: `course:${day.day}:${i}` }));
  voice.fillCoverage(document.getElementById('voice-coverage'), lines);

  // dictation practice per sentence: listen to the learner say it, show captured text
  view.querySelectorAll('[data-dictate-en]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-dictate-en');
      if (!speech.sttSupported()) {
        toast(t('noMic'), 'error');
        return;
      }
      btn.disabled = true;
      speech.listen({
        lang: 'en',
        onResult: ({ final }) => {
          if (!final) return;
          const score = similarity(final, target);
          toast(score > 0.7 ? `Good: “${final}”` : `Heard: “${final}” — listen once more and repeat.`, score > 0.7 ? 'success' : '');
        },
        onEnd: () => (btn.disabled = false),
        onError: () => {
          btn.disabled = false;
          toast(t('noMic'), 'error');
        }
      });
    });
  });

  const playAll = async (rate) => {
    const result = await voice.playSequence(lines, { rate });
    if (!result.played) {
      toast('No human recordings for this day yet. Read each line aloud and record yourself.', '');
    } else if (result.missing) {
      toast(`${result.played} of ${lines.length} lines have a human recording. The rest are marked.`, '');
    }
  };
  document.getElementById('play-all')?.addEventListener('click', () => playAll(1));
  document.getElementById('play-all-slow')?.addEventListener('click', () => playAll(0.72));
  document.getElementById('stop-all')?.addEventListener('click', () => voice.stopVoice());

  document.getElementById('offline-btn')?.addEventListener('click', async () => {
    try {
      const reg = await navigator.serviceWorker?.ready;
      if (!reg?.active) throw new Error('no-sw');
      reg.active.postMessage({ type: 'CACHE_URLS', urls: [`/api/course/${day.day}`] });
      toast(t('offlineReady'), 'success');
    } catch {
      toast('Offline saving needs the installed app or a browser with service worker support.', 'error');
    }
  });

  wireQuiz(day, quiz, data);
}

function renderQuiz(quiz) {
  if (!quiz.length) return `<div class="empty">No quiz for this day.</div>`;
  return quiz
    .map(
      (q, qi) => `<div class="quiz-block" data-q="${qi}" style="margin-bottom:18px">
      <div class="small muted" style="margin-bottom:6px">${esc(localized(q.prompt))}</div>
      <div class="sentence" style="padding:12px;margin-bottom:10px">
        <div class="ur">${esc(q.from?.[state.lang] || q.from?.ur || '')}</div>
        ${state.lang !== 'ur' ? `<div class="ur">${esc(q.from?.ur || '')}</div>` : ''}
      </div>
      ${q.options
        .map(
          (opt, oi) => `<button class="quiz-option" data-q="${qi}" data-o="${oi}">
          <span class="k">${String.fromCharCode(65 + oi)}</span><span>${esc(opt)}</span>
        </button>`
        )
        .join('')}
    </div>`
    )
    .join('');
}

function wireQuiz(day, quiz, data) {
  const answered = new Map();
  document.querySelectorAll('.quiz-option').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const qi = Number(btn.dataset.q);
      const oi = Number(btn.dataset.o);
      const q = quiz[qi];
      if (!q || answered.has(qi)) return;
      answered.set(qi, oi);
      const block = document.querySelector(`.quiz-block[data-q="${qi}"]`);
      block.querySelectorAll('.quiz-option').forEach((b) => {
        b.disabled = true;
        if (Number(b.dataset.o) === q.answer) b.classList.add('correct');
        else if (b === btn) b.classList.add('wrong');
      });
      if (answered.size === quiz.length) {
        const score = [...answered.entries()].filter(([i, o]) => quiz[i].answer === o).length;
        const total = quiz.length;
        const resBox = document.getElementById('quiz-result');
        resBox.innerHTML = `<div class="note ${score === total ? 'info' : ''}">
          <div><b>${esc(t('score'))}: ${score}/${total}</b><br/>${score === total ? 'All correct. This day is marked complete.' : 'Review the highlighted answers, then continue.'}</div>
        </div>`;
        try {
          const res = await api('/api/progress', {
            method: 'POST',
            body: { kind: 'course', itemId: String(day.day), status: 'completed', score, total }
          });
          toast(`${t('saved')} · ${score}/${total}`, 'success');
          const badge = document.getElementById('day-done-badge');
          if (badge) {
            badge.className = 'badge success';
            badge.textContent = `${t('completed')} · ${score}/${total}`;
          }
          if (res.stats) state.lastStats = res.stats;
        } catch (err) {
          toast(errorText(err, state.lang), 'error');
        }
      }
    });
  });
}

function similarity(a, b) {
  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  const words = y.split(' ');
  const hit = words.filter((w) => x.includes(w)).length;
  return hit / words.length;
}

export { similarity };
