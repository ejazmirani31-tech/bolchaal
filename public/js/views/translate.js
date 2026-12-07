import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, openModal } from '../ui.js';
import { t, LANGS } from '../i18n.js';
import { state, localized } from '../store.js';
import * as speech from '../speech.js';
import * as voice from '../voice.js';
import { recButton, recAudio, wireRecorders, dictateButton, wireDictation } from '../record.js';

const CONFIDENCE = {
  exact: { label: 'Natural phrase', cls: 'success' },
  pattern: { label: 'Grammar pattern', cls: 'primary' },
  approximate: { label: 'Word-by-word draft', cls: 'gold' },
  none: { label: 'Not in the offline engine', cls: 'danger' }
};

export async function renderTranslate(view) {
  const styles = state.boot?.styles || [];
  view.innerHTML = `
  <div class="translate-grid">
    <div class="card pad-lg">
      <div class="card-head">
        <div><h2>Speak ${state.lang === 'sk' ? 'Saraiki' : 'Urdu'}, get natural English</h2>
          <p>${esc(t('translationOffline'))}</p></div>
        <span class="badge primary">${esc(state.lang === 'sk' ? 'سرائیکی' : 'اردو')} → EN</span>
      </div>

      <div class="mic-zone">
        <button class="mic-btn" id="mic-source" title="${esc(t('record'))}" aria-label="Speak your sentence">${icon('mic')}</button>
        <div class="mic-copy">
          <b>Tap and speak in ${esc(state.lang === 'sk' ? 'Saraiki' : 'Urdu')}</b>
          <span>Or type below. The English answer is built from the offline phrase engine on this server.</span>
        </div>
      </div>
      <div class="field">
        <label for="source">Your sentence</label>
        <textarea class="textarea ur" id="source" rows="4" placeholder="${state.lang === 'sk' ? 'میکوں اج دفتر جانا اے۔' : 'مجھے آج دفتر جانا ہے۔'}"></textarea>
      </div>
      <div class="btn-row" style="margin-bottom:14px">
        <button class="btn primary" id="translate-btn">${icon('sparkles')} Translate to English</button>
        <button class="btn ghost" id="clear-btn">Clear</button>
      </div>

      <div class="field">
        <label for="style">Speaking style / context</label>
        <select class="select" id="style">
          ${styles.map((s) => `<option value="${esc(s.key)}">${esc(localized(s.label))}</option>`).join('')}
        </select>
        <span class="field-hint">The style is attached to the result so you know which register to use.</span>
      </div>

      <div id="result-area"></div>

      <hr class="divider" />
      <div class="flex-between"><span class="small muted">Everyday examples</span><button class="btn sm ghost" id="load-day">From today's lesson</button></div>
      <div class="chip-row mt-1" id="phrase-chips"></div>
      <div class="field-hint mt-2" id="mic-note"></div>
    </div>

    <div class="flex-col gap-2">
      <div class="card">
        <div class="card-head"><div><h3>How this works</h3></div><span class="badge soft">100% free</span></div>
        <div class="list">
          <div class="list-row"><span class="icon-badge">${icon('check')}</span><span class="grow"><span class="title">Meaning first</span><span class="sub">Taught phrases return the way people actually speak, not word-for-word.</span></span></div>
          <div class="list-row"><span class="icon-badge">${icon('layers')}</span><span class="grow"><span class="title">Grammar patterns</span><span class="sub">New sentences are built from patterns like “I have to…”, “Where is…?”.</span></span></div>
          <div class="list-row"><span class="icon-badge">${icon('alert')}</span><span class="grow"><span class="title">Honest limits</span><span class="sub">Long or literary sentences may only get a draft. You will see that clearly.</span></span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Recent</h3></div><button class="btn sm ghost" id="clear-history">Clear</button></div>
        <div id="history"></div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Human voice</h3></div><span class="badge soft" id="voice-count">—</span></div>
        <p class="small muted" id="voice-note">English answers play recorded human male voice audio — never a machine voice.</p>
        <div class="btn-row">
          <button class="btn sm" id="voice-sample">${icon('volume')} Play a sample</button>
        </div>
      </div>
    </div>
  </div>`;

  const source = document.getElementById('source');
  const resultArea = document.getElementById('result-area');
  let lastResult = null;

  wireRecorders(view);
  wireDictation(view);

  // One path for every translation, so speaking can translate automatically.
  const runTranslate = async () => {
    const text = source.value.trim();
    if (!text) {
      toast('Write or say a sentence first.', 'error');
      source.focus();
      return;
    }
    const btn = document.getElementById('translate-btn');
    btn.disabled = true;
    btn.innerHTML = `<div class="spinner"></div>`;
    try {
      const data = await api('/api/translate', {
        method: 'POST',
        body: { text, lang: state.lang, style: document.getElementById('style').value }
      });
      lastResult = { ...data, input: text };
      resultArea.innerHTML = resultHtml(data, text);
      wireResult(resultArea, data);
      saveHistory(text, data.english || '', data.ok);
    } catch (err) {
      resultArea.innerHTML = `<div class="note danger">${errorHtml(err, state.lang, state.user?.email)}</div>`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon('sparkles')} Translate to English`;
    }
  };

  let dictated = false;
  document.getElementById('mic-source')?.addEventListener('click', () => {
    if (!speech.sttSupported()) {
      toast(t('noMic'), 'error');
      return;
    }
    const btn = document.getElementById('mic-source');
    btn.classList.add('rec');
    btn.disabled = true;
    speech.listen({
      lang: state.lang,
      onResult: ({ final, interim }) => {
        if (final) {
          source.value = (source.value ? source.value + ' ' : '') + final;
          dictated = true;
        } else if (interim) source.placeholder = interim;
      },
      onEnd: () => {
        btn.classList.remove('rec');
        btn.disabled = false;
        if (!speech.hasVoiceFor(state.lang)) {
          document.getElementById('mic-note').textContent = t('noVoice');
        }
        // Speaking already gave the Urdu; show the English without a second tap.
        if (dictated && source.value.trim()) {
          dictated = false;
          runTranslate();
        }
      },
      onError: (err) => {
        btn.classList.remove('rec');
        btn.disabled = false;
        toast(err === 'not-allowed' ? 'Microphone permission was refused.' : t('noMic'), 'error');
      }
    });
  });

  document.getElementById('translate-btn')?.addEventListener('click', runTranslate);
  source.addEventListener('keydown', (e) => {
    // Enter translates (Shift+Enter keeps a new line), like a chat box.
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runTranslate();
    }
  });

  document.getElementById('clear-btn')?.addEventListener('click', () => {
    source.value = '';
    resultArea.innerHTML = '';
    source.focus();
  });

  document.getElementById('clear-history')?.addEventListener('click', () => {
    localStorage.removeItem('bc_history');
    renderHistory();
  });

  document.getElementById('voice-sample')?.addEventListener('click', async () => {
    await voice.ensureManifest();
    const clip = voice.sampleClip();
    if (!clip) {
      toast('No human recordings have been uploaded yet.', '');
      return;
    }
    voice.playClip(clip, { rate: voice.defaultRate() });
  });

  voice.ensureManifest().then(() => {
    const stats = voice.voiceStats();
    const count = document.getElementById('voice-count');
    if (count) count.textContent = stats.recorded ? `${stats.recorded} human recording${stats.recorded === 1 ? '' : 's'}` : 'No recordings yet';
    const note = document.getElementById('voice-note');
    if (note) {
      note.textContent = stats.recorded
        ? 'Every line you hear is a recorded human male voice, uploaded by the admin. Nothing is generated on your device.'
        : 'No human recordings have been uploaded yet. Read each English line aloud and record yourself; the admin can add recordings in Admin → Human voice.';
    }
  });

  document.getElementById('load-day')?.addEventListener('click', async () => {
    try {
      const course = await api('/api/course');
      const dayData = await api(`/api/course/${course.currentDay}`);
      const chips = (dayData.day.sentences || [])
        .map((s) => `<button class="chip" data-fill="${esc(s[state.lang] || s.ur)}">${esc(s[state.lang] || s.ur)}</button>`)
        .join('');
      document.getElementById('phrase-chips').innerHTML = chips;
      wireChips();
    } catch (err) {
      toast(errorText(err, state.lang), 'error');
    }
  });

  function wireChips() {
    view.querySelectorAll('[data-fill]').forEach((chip) =>
      chip.addEventListener('click', () => {
        source.value = chip.dataset.fill;
        source.focus();
      })
    );
  }

  function renderHistory() {
    const box = document.getElementById('history');
    let history = [];
    try {
      history = JSON.parse(localStorage.getItem('bc_history') || '[]');
    } catch {
      history = [];
    }
    if (!history.length) {
      box.innerHTML = `<div class="empty" style="padding:18px">Nothing yet. Your last translations will appear here.</div>`;
      return;
    }
    box.innerHTML = `<div class="list">${history
      .map(
        (h) => `<button class="list-row" data-hist="${esc(h.source)}" style="width:100%;text-align:left;background:transparent;border:0;color:inherit;cursor:pointer">
        <span class="icon-badge">${icon('clock')}</span>
        <span class="grow"><span class="title">${esc(h.source)}</span><span class="sub">${esc(h.english || 'No English yet')}</span></span>
      </button>`
      )
      .join('')}</div>`;
    box.querySelectorAll('[data-hist]').forEach((b) =>
      b.addEventListener('click', () => {
        source.value = b.dataset.hist;
        source.focus();
      })
    );
  }

  function saveHistory(text, english, ok) {
    let history = [];
    try {
      history = JSON.parse(localStorage.getItem('bc_history') || '[]');
    } catch {
      history = [];
    }
    history.unshift({ source: text, english, ok, at: Date.now() });
    history = history.slice(0, 8);
    localStorage.setItem('bc_history', JSON.stringify(history));
    renderHistory();
  }

  renderHistory();

  const examples = state.lang === 'sk'
    ? ['میکوں اج دفتر جانا اے۔', 'وے، کتھاں ویندا پئے؟', 'میکوں چاء چاہیدی اے۔', 'ایہ کینیں دا اے؟']
    : ['مجھے آج دفتر جانا ہے۔', 'بھائی تھوڑا قریب ہو جاؤ، مجھے بھی بیٹھنا ہے۔', 'میرے پاس یہ تولیے ہیں، آپ کے کام آ سکتے ہیں، لینا چاہیں گے؟', 'یہ کتنے کا ہے؟'];
  document.getElementById('phrase-chips').innerHTML = examples.map((e) => `<button class="chip" data-fill="${esc(e)}">${esc(e)}</button>`).join('');
  wireChips();

  if (!speech.sttSupported()) document.getElementById('mic-note').textContent = t('noMic');
  else if (!speech.hasVoiceFor(state.lang)) document.getElementById('mic-note').textContent = t('noVoice');
}

function resultHtml(data, input) {
  if (!data.ok) {
    return `<div class="result" style="border-color:rgba(240,185,92,.4)">
      <div class="note">${esc(localized(data.message))}</div>
      ${(data.suggestions || []).length ? `<div class="mt-2"><div class="small muted" style="margin-bottom:8px">Closest phrases it can say naturally</div>
        ${data.suggestions.map((s) => `<button class="quiz-option" data-use-phrase="${esc(s.english)}"><span class="k">→</span><span>${esc(s.english)}</span></button>`).join('')}
      </div>` : ''}
      <div class="meta"><span class="badge danger">${esc(t('notQuite'))}</span></div>
    </div>`;
  }
  const conf = CONFIDENCE[data.confidence] || CONFIDENCE.pattern;
  return `<div class="result">
    <div class="small muted" style="margin-bottom:6px">Natural English · ${esc(data.style || '')}</div>
    <div class="en" id="english-out">${esc(data.english)}</div>
    <div class="meta">
      <span class="badge ${conf.cls}">${esc(conf.label)}</span>
      <span class="badge soft">${data.lessonMatch ? 'Matches taught content' : 'Built from patterns'}</span>
    </div>
    ${(data.alternatives || []).length ? `<div class="mt-2"><div class="label-mini">Also natural</div>${data.alternatives.map((a) => `<div class="small muted" style="margin-top:4px">• ${esc(a)}</div>`).join('')}</div>` : ''}
    ${(data.notes || []).map((n) => `<div class="note mt-2">${esc(localized(n))}</div>`).join('')}
    <div class="grid cols-2 mt-2" style="gap:10px">
      <div class="meaning-card"><div class="k">${esc(t('urduMeaning'))}</div><div class="v">${esc(input)}</div></div>
      <div class="meaning-card"><div class="k">English</div><div class="v en">${esc(data.english)}</div></div>
    </div>
    <div class="row mt-2">
      ${voice.voiceControls(data.english)}
    </div>
    <div class="btn-row mt-2">
      ${recButton('translate')}
      ${recAudio('translate')}
    </div>
    <div id="compare-box" class="mt-2"></div>
  </div>`;
}

function wireResult(root, data) {
  wireRecorders(root);
  voice.refreshVoiceBoxes(root);
  root.querySelectorAll('[data-use-phrase]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const box = document.getElementById('compare-box');
      if (box) box.innerHTML = `<div class="meaning-card"><div class="k">Use this instead</div><div class="v en">${esc(btn.dataset.usePhrase)}</div></div>`;
      voice.playText(btn.dataset.usePhrase);
    })
  );
  void openModal;
  void LANGS;
  void data;
}
