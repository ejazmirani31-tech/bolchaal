import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock } from '../ui.js';
import { t } from '../i18n.js';
import { state, localized } from '../store.js';
import * as voice from '../voice.js';

export async function renderGrammar(view) {
  view.innerHTML = loadingBlock();
  let data;
  try {
    data = await api('/api/grammar');
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div></div>`;
    return;
  }
  const done = data.topics.filter((tp) => tp.progress?.status === 'completed').length;

  view.innerHTML = `
  <div class="card pad-lg">
    <div class="card-head"><div><h2>Grammar through real sentences</h2>
      <p>${data.topics.length} short topics. Each one uses the same everyday English from the course, not textbook rules.</p></div>
      <span class="badge">${done}/${data.topics.length}</span></div>
    <div class="progress"><span style="width:${data.topics.length ? (done / data.topics.length) * 100 : 0}%"></span></div>
    <div class="note info mt-2">Spoken English stays the main focus. Grammar is here to fix the mistakes that block fluency.</div>
  </div>

  <div class="grid auto mt-3">
    ${data.topics
      .map(
        (tp) => `<a class="card hover" href="#/grammar/${esc(tp.slug)}" style="text-decoration:none;color:inherit">
        <div class="flex-between"><span class="badge soft">${esc(localized((state.boot?.levels || []).find((l) => l.key === tp.level)?.label))}</span>
          ${tp.progress?.status === 'completed' ? `<span class="badge success">Done</span>` : `<span class="badge">${icon('arrowRight')}</span>`}</div>
        <h3 style="margin:12px 0 6px;font-size:0.9375rem">${esc(localized(tp.title))}</h3>
        <p class="small muted" style="margin:0;line-height:1.5">${esc(localized(tp.summary))}</p>
      </a>`
      )
      .join('')}
  </div>`;
}

export async function renderGrammarTopic(view, slug) {
  view.innerHTML = loadingBlock();
  let data;
  try {
    data = await api(`/api/grammar/${slug}`);
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div><a class="btn" href="#/grammar">Back to grammar</a></div>`;
    return;
  }
  const topic = data.topic;
  const sections = topic.sections || [];
  const quiz = topic.quiz || [];

  view.innerHTML = `
  <div class="day-head">
    <a class="btn sm ghost" href="#/grammar">${icon('arrowLeft')} Grammar</a>
    <span class="badge soft">${esc(topic.level)}</span>
    ${data.progress?.status === 'completed' ? `<span class="badge success">${esc(t('completed'))}</span>` : ''}
  </div>
  <div class="card pad-lg">
    <h1 style="margin:0 0 6px;font-size:1.5rem">${esc(localized(topic.title))}</h1>
    <p class="muted" style="margin:0">${esc(localized(topic.summary))}</p>
  </div>

  ${sections
    .map(
      (sec, si) => `<div class="card mt-2">
      <div class="card-head"><div><h3>${esc(localized(sec.heading))}</h3></div><span class="badge soft">${String(si + 1).padStart(2, '0')}</span></div>
      <p class="small" style="color:var(--muted);line-height:1.7;margin:0 0 14px">${esc(localized(sec.body))}</p>
      <div class="list">
        ${(sec.examples || [])
          .map(
            (ex, ei) => `<div class="sentence" style="width:100%">
            <div class="flex-between" style="gap:10px;align-items:flex-start">
              <div class="grow">
                <div class="en" style="font-size:0.9375rem">${esc(ex.en)}</div>
                <div class="ur">${esc(ex.ur || '')}</div>
                <div class="sk">${esc(ex.sk || '')}</div>
              </div>
              ${voice.voiceControls(ex.en, `grammar:${topic.slug}:${si}:${ei}`, { compact: true })}
            </div>
          </div>`
          )
          .join('')}
      </div>
    </div>`
    )
    .join('')}

  <div class="card mt-3" id="grammar-quiz">
    <div class="card-head"><div><h2>${esc(t('quiz'))}</h2><p>Answer to mark this topic complete</p></div></div>
    ${quiz.length ? '' : `<div class="empty">No quiz for this topic.</div>`}
    ${quiz
      .map(
        (q, qi) => `<div class="quiz-block" data-q="${qi}" style="margin-bottom:16px">
        <div class="small muted" style="margin-bottom:8px">${esc(localized(q.q))}</div>
        ${(q.options || [])
          .map(
            (opt, oi) => `<button class="quiz-option" data-gq="${qi}" data-go="${oi}">
            <span class="k">${String.fromCharCode(65 + oi)}</span><span>${esc(opt)}</span>
          </button>`
          )
          .join('')}
      </div>`
      )
      .join('')}
    <div id="grammar-result" class="mt-2"></div>
  </div>

  <div class="btn-row mt-3">
    <a class="btn ghost" href="#/practice/read-listen">${icon('headphones')} Practise these sentences</a>
    <a class="btn ghost" href="#/grammar">All topics</a>
  </div>`;

  voice.refreshVoiceBoxes(view);

  const answered = new Map();
  view.querySelectorAll('[data-gq]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const qi = Number(btn.dataset.gq);
      const oi = Number(btn.dataset.go);
      const q = quiz[qi];
      if (!q || answered.has(qi)) return;
      answered.set(qi, oi);
      const block = view.querySelector(`.quiz-block[data-q="${qi}"]`);
      block.querySelectorAll('.quiz-option').forEach((b) => {
        b.disabled = true;
        if (Number(b.dataset.go) === q.answer) b.classList.add('correct');
        else if (b === btn) b.classList.add('wrong');
      });
      if (answered.size === quiz.length) {
        const score = [...answered.entries()].filter(([i, o]) => quiz[i].answer === o).length;
        document.getElementById('grammar-result').innerHTML = `<div class="note info"><b>${esc(t('score'))}: ${score}/${quiz.length}</b></div>`;
        try {
          await api('/api/progress', {
            method: 'POST',
            body: { kind: 'grammar', itemId: topic.slug, status: 'completed', score, total: quiz.length }
          });
          toast(t('saved'), 'success');
        } catch (err) {
          toast(errorText(err, state.lang), 'error');
        }
      }
    })
  );
}
