import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock } from '../ui.js';
import { t } from '../i18n.js';
import { state, localized, go } from '../store.js';
import * as voice from '../voice.js';
import { recButton, recAudio, wireRecorders } from '../record.js';
import { similarity } from './course.js';

const MODES = [
  { key: 'listen', label: 'Listen & Understand', icon: 'headphones', instruction: 'listenOnlyInstruction' },
  { key: 'read-listen', label: 'Read & Listen', icon: 'book', instruction: 'listenInstruction' },
  { key: 'repeat', label: 'Listen & Repeat', icon: 'repeat', instruction: 'repeatInstruction' },
  { key: 'speak', label: 'Speak & Record', icon: 'mic', instruction: 'speakInstruction' },
  { key: 'sentence', label: 'Sentence Practice', icon: 'pen', instruction: 'sentenceInstruction' },
  { key: 'conversation', label: 'Conversation Practice', icon: 'message', instruction: 'conversationInstruction' },
  { key: 'pronunciation', label: 'Pronunciation', icon: 'volume', instruction: 'pronunciationInstruction' },
  { key: 'ask', label: 'Ask & Answer', icon: 'message', instruction: 'askInstruction' }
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
    active === 'ask'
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
