import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock, fmtDateTime } from '../ui.js';
import { t } from '../i18n.js';
import { state, localized, go } from '../store.js';
import * as voice from '../voice.js';

export async function renderTest(view) {
  view.innerHTML = loadingBlock();
  let questions = [];
  let results = [];
  try {
    const [testData, statsData] = await Promise.all([api('/api/test?size=10'), api('/api/stats')]);
    questions = testData.questions || [];
    results = (statsData.results || []).filter((r) => r.kind === 'custom');
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div><button class="btn" id="retry">Try again</button></div>`;
    document.getElementById('retry')?.addEventListener('click', () => go('test'));
    return;
  }

  view.innerHTML = `
  <div class="card pad-lg">
    <div class="card-head"><div><h2>Mixed test</h2>
      <p>${questions.length} questions from the days you can access. Your score is saved to your account.</p></div>
      <span class="badge primary">${questions.length} Q</span></div>
    <div class="note info">No timer, no pressure. Listen to each sentence if you want, then choose the meaning.</div>
  </div>

  <div id="test-body" class="mt-2">
    ${questions
      .map(
        (q, qi) => `<div class="card" style="margin-bottom:14px">
        <div class="flex-between" style="margin-bottom:10px">
          <span class="badge soft">Question ${qi + 1}</span>
          <div class="voice-answer">${voice.voiceControls(q.options[q.answer], '', { compact: true, label: 'Answer' })}</div>
        </div>
        <div class="small muted" style="margin-bottom:8px">${esc(localized(q.prompt))}</div>
        <div class="sentence" style="padding:12px;margin-bottom:10px"><div class="ur">${esc(q.from?.[state.lang] || q.from?.ur || '')}</div></div>
        ${q.options
          .map(
            (opt, oi) => `<button class="quiz-option" data-q="${qi}" data-o="${oi}">
            <span class="k">${String.fromCharCode(65 + oi)}</span><span>${esc(opt)}</span>
          </button>`
          )
          .join('')}
      </div>`
      )
      .join('')}
    <div class="card">
      <div class="flex-between wrap">
        <div><b id="progress-label">0 / ${questions.length} answered</b></div>
        <div class="btn-row">
          <button class="btn primary" id="submit-test" disabled>${icon('check')} ${esc(t('finish'))}</button>
          <button class="btn ghost" id="new-test">New test</button>
        </div>
      </div>
      <div id="test-result" class="mt-2"></div>
    </div>
  </div>

  <div class="card mt-3">
    <div class="card-head"><div><h3>Previous scores</h3><p>Saved test results</p></div></div>
    <div class="table-wrap">
      <table class="tbl"><thead><tr><th>Date</th><th>Score</th><th>Percent</th></tr></thead>
      <tbody>
        ${results.length
          ? results
              .map((r) => `<tr><td>${esc(fmtDateTime(r.created_at))}</td><td>${r.score}/${r.total}</td><td>${r.total ? Math.round((r.score / r.total) * 100) : 0}%</td></tr>`)
              .join('')
          : `<tr><td colspan="3" class="muted">No tests yet.</td></tr>`}
      </tbody></table>
    </div>
  </div>`;

  const answers = new Map();
  const label = document.getElementById('progress-label');
  const submit = document.getElementById('submit-test');

  view.querySelectorAll('.quiz-option').forEach((btn) =>
    btn.addEventListener('click', () => {
      const qi = Number(btn.dataset.q);
      const oi = Number(btn.dataset.o);
      if (answers.has(qi)) return;
      answers.set(qi, oi);
      const card = btn.closest('.card');
      card.querySelectorAll('.quiz-option').forEach((b) => {
        b.disabled = true;
        if (Number(b.dataset.o) === questions[qi].answer) b.classList.add('correct');
        else if (b === btn) b.classList.add('wrong');
      });
      label.textContent = `${answers.size} / ${questions.length} answered`;
      submit.disabled = answers.size !== questions.length;
    })
  );

  voice.refreshVoiceBoxes(view);

  document.getElementById('new-test')?.addEventListener('click', () => go('test'));

  submit.addEventListener('click', async () => {
    const score = [...answers.entries()].filter(([i, o]) => questions[i].answer === o).length;
    const total = questions.length;
    submit.disabled = true;
    document.getElementById('test-result').innerHTML = loadingBlock('Saving…');
    try {
      await api('/api/progress', {
        method: 'POST',
        body: { kind: 'custom', itemId: `test-${Date.now()}`, status: 'completed', score, total }
      });
      const percent = Math.round((score / total) * 100);
      document.getElementById('test-result').innerHTML = `<div class="result">
        <div class="small muted">${esc(t('score'))}</div>
        <div class="en">${score}/${total} · ${percent}%</div>
        <div class="meta">
          <span class="badge ${percent >= 80 ? 'success' : percent >= 50 ? 'primary' : 'danger'}">${percent >= 80 ? 'Strong' : percent >= 50 ? 'Getting there' : 'Needs review'}</span>
          <span class="badge soft">${esc(t('saved'))}</span>
        </div>
        <div class="btn-row mt-2">
          <a class="btn sm" href="#/course">Back to course</a>
          <a class="btn sm ghost" href="#/practice/sentence">Practise these</a>
        </div>
      </div>`;
      toast(`${t('saved')} · ${score}/${total}`, 'success');
    } catch (err) {
      document.getElementById('test-result').innerHTML = `<div class="note danger">${errorHtml(err, state.lang, state.user?.email)}</div>`;
      submit.disabled = false;
    }
  });
}
