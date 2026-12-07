import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock, fmtDate, confirmDialog } from '../ui.js';
import { t } from '../i18n.js';
import { state, localized, go } from '../store.js';
import * as voice from '../voice.js';
import { recButton, recAudio, wireRecorders } from '../record.js';

export async function renderScript(view) {
  view.innerHTML = `
  <div class="grid cols-2" style="align-items:start">
    <div class="card pad-lg">
      <div class="card-head"><div><h2>Turn your script into a course</h2>
        <p>Paste Urdu or Saraiki lines. They are split into lessons of six sentences, with meanings, audio and a quiz.</p></div>
        <span class="badge primary">Free</span></div>
      <div class="field"><label for="sc-title">Course title</label>
        <input class="input" id="sc-title" placeholder="e.g. My shop conversations" maxlength="80" /></div>
      <div class="field"><label for="sc-lang">Script language</label>
        <select class="select" id="sc-lang">
          <option value="ur" ${state.lang === 'ur' ? 'selected' : ''}>Urdu</option>
          <option value="sk" ${state.lang === 'sk' ? 'selected' : ''}>Saraiki</option>
        </select></div>
      <div class="field"><label for="sc-text">Your script</label>
        <textarea class="textarea ur" id="sc-text" rows="9" placeholder="ہر جملہ نئی لائن پر لکھیں۔&#10;مثال: مجھے کل بازار جانا ہے۔"></textarea>
        <span class="field-hint">One sentence per line works best. Lines the engine cannot phrase naturally are reported, not faked.</span></div>
      <div class="btn-row">
        <button class="btn primary" id="generate">${icon('sparkles')} Build my course</button>
        <button class="btn ghost" id="sample">Load a sample</button>
      </div>
      <div id="gen-status" class="mt-2"></div>
    </div>

    <div class="card">
      <div class="card-head"><div><h2>My generated courses</h2><p>Saved to your account</p></div><button class="btn sm ghost" id="reload-list">Refresh</button></div>
      <div id="course-list">${loadingBlock()}</div>
    </div>
  </div>

  <div id="gen-result" class="mt-3"></div>`;

  const textArea = document.getElementById('sc-text');
  document.getElementById('sample')?.addEventListener('click', () => {
    const lang = document.getElementById('sc-lang').value;
    textArea.value = lang === 'sk'
      ? 'میکوں اج دفتر جانا اے\nمیکوں چاء چاہیدی اے\nایہ کینیں دا اے\nتُساں کیویں ہِیں\nمیں گھر ویندا پیاں'
      : 'مجھے آج دفتر جانا ہے\nمجھے ایک کپ چائے چاہیے\nیہ کتنے کا ہے\nآپ کیسے ہیں\nمیں گھر جا رہا ہوں';
  });

  document.getElementById('generate')?.addEventListener('click', async () => {
    const script = textArea.value.trim();
    const status = document.getElementById('gen-status');
    if (script.length < 6) {
      textArea.focus();
      status.innerHTML = `<div class="field-error">Paste at least one sentence.</div>`;
      return;
    }
    const btn = document.getElementById('generate');
    btn.disabled = true;
    btn.innerHTML = `<div class="spinner"></div>`;
    status.innerHTML = '';
    try {
      const data = await api('/api/script-course', {
        method: 'POST',
        body: {
          title: document.getElementById('sc-title').value.trim(),
          lang: document.getElementById('sc-lang').value,
          script
        }
      });
      renderGenerated(data);
      await loadList();
      toast(`${data.lessons.length} lessons created`, 'success');
    } catch (err) {
      status.innerHTML = `<div class="note danger">${errorHtml(err, state.lang, state.user?.email)}</div>`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon('sparkles')} Build my course`;
    }
  });

  document.getElementById('reload-list')?.addEventListener('click', loadList);

  async function loadList() {
    const box = document.getElementById('course-list');
    try {
      const data = await api('/api/script-courses');
      if (!data.courses.length) {
        box.innerHTML = `<div class="empty">No generated courses yet. Build one on the left.</div>`;
        return;
      }
      box.innerHTML = `<div class="list">${data.courses
        .map(
          (c) => `<div class="list-row">
          <span class="icon-badge">${icon('file')}</span>
          <span class="grow"><span class="title">${esc(c.title)}</span><span class="sub">${c.lessonCount} lessons · ${esc(c.lang === 'sk' ? 'Saraiki' : 'Urdu')} · ${esc(fmtDate(c.createdAt))}</span></span>
          <a class="btn sm ghost" href="#/script/${c.id}">Open</a>
          <button class="btn sm ghost" data-del="${c.id}" title="Delete">${icon('trash')}</button>
        </div>`
        )
        .join('')}</div>`;
      box.querySelectorAll('[data-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog('Delete this generated course? This cannot be undone.', { confirmLabel: 'Delete' });
          if (!ok) return;
          try {
            await api(`/api/script-courses/${btn.dataset.del}`, { method: 'DELETE' });
            toast('Deleted', 'success');
            loadList();
          } catch (err) {
            toast(errorText(err, state.lang), 'error');
          }
        })
      );
    } catch (err) {
      box.innerHTML = `<div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div>`;
    }
  }

  loadList();
}

function renderGenerated(data) {
  const box = document.getElementById('gen-result');
  const stats = data.stats || {};
  box.innerHTML = `
  <div class="card pad-lg">
    <div class="card-head"><div><h2>${esc(data.title)}</h2>
      <p>${data.lessons.length} lessons · ${stats.accepted || 0} sentences used · ${stats.skipped || 0} skipped</p></div>
      <a class="btn sm" href="#/script/${data.id}">Open saved course</a></div>
    ${stats.skipped
      ? `<div class="note">Some lines were skipped because the offline engine could not phrase them naturally: ${(stats.skippedSamples || [])
          .map((s) => esc(s))
          .join(' · ')}<br/>Rewrite them as shorter everyday sentences and generate again.</div>`
      : `<div class="note info">Every line was converted. Listen to each one and repeat it aloud.</div>`}
  </div>
  ${data.lessons
    .map(
      (lesson) => `<div class="card mt-2">
      <div class="card-head"><div><h3>${esc(localized(lesson.title))}</h3><p>${lesson.sentences.length} sentences</p></div></div>
      <div class="list">
        ${lesson.sentences
          .map(
            (s, i) => `<div class="sentence" style="width:100%">
            <div class="flex-between" style="gap:10px;align-items:flex-start">
              <div class="grow">
                <div class="en" style="font-size:0.9375rem">${esc(s.en)}</div>
                <div class="ur">${esc(s.ur || '')}</div>
                <div class="sk">${esc(s.sk || '')}</div>
                ${s.needsReview ? `<span class="badge gold" style="margin-top:6px">Draft — check wording</span>` : ''}
              </div>
              ${voice.voiceControls(s.en, '', { compact: true })}
            </div>
            ${recButton(`gen-${lesson.id}-${i}`)}
            ${recAudio(`gen-${lesson.id}-${i}`)}
          </div>`
          )
          .join('')}
      </div>
    </div>`
    )
    .join('')}`;
  wireRecorders(box);
  voice.refreshVoiceBoxes(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export async function renderScriptCourse(view, id) {
  view.innerHTML = loadingBlock();
  let data;
  try {
    data = await api(`/api/script-courses/${id}`);
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div><a class="btn" href="#/script">Back</a></div>`;
    return;
  }
  const course = data.course;
  view.innerHTML = `
  <div class="day-head">
    <a class="btn sm ghost" href="#/script">${icon('arrowLeft')} My courses</a>
    <span class="badge">${esc(course.lang === 'sk' ? 'Saraiki' : 'Urdu')}</span>
    <span class="badge soft">${course.lessons?.length || 0} lessons</span>
  </div>
  <div class="card pad-lg">
    <h1 style="margin:0 0 6px;font-size:1.5rem">${esc(course.title)}</h1>
    <p class="muted" style="margin:0">Generated on ${esc(fmtDate(course.createdAt))} from your own script. Listen, repeat and record each line.</p>
  </div>
  ${(course.lessons || [])
    .map(
      (lesson) => `<div class="card mt-2">
      <div class="card-head"><div><h3>${esc(localized(lesson.title))}</h3><p>${lesson.sentences.length} sentences</p></div>
        <button class="btn sm" data-play-lesson="${lesson.id}">${icon('play')} Play lesson</button></div>
      <div class="list">
        ${lesson.sentences
          .map(
            (s, i) => `<div class="sentence" style="width:100%">
            <div class="en" style="font-size:0.9375rem">${esc(s.en)}</div>
            <div class="ur">${esc(s.ur || '')}</div>
            <div class="sk">${esc(s.sk || '')}</div>
            <div class="row">
              ${voice.voiceControls(s.en)}
              ${recButton(`saved-${lesson.id}-${i}`)}
            </div>
            ${recAudio(`saved-${lesson.id}-${i}`)}
          </div>`
          )
          .join('')}
      </div>
    </div>`
    )
    .join('')}`;

  wireRecorders(view);
  voice.refreshVoiceBoxes(view);
  view.querySelectorAll('[data-play-lesson]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const lesson = (course.lessons || []).find((l) => String(l.id) === btn.dataset.playLesson);
      if (!lesson) return;
      const result = await voice.playSequence(lesson.sentences.map((s) => ({ text: s.en })));
      if (!result.played) toast('These lines have no human recordings yet.', '');
      else if (result.missing) toast(`${result.played} of ${lesson.sentences.length} lines have a human recording.`, '');
    })
  );
  void go;
}
