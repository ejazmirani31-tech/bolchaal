import { icon, esc, toast } from './ui.js';
import * as speech from './speech.js';
import { t } from './i18n.js';
import { state } from './store.js';

let active = null; // { id, handle }

export function recordingAvailable() {
  return speech.recordingSupported();
}

export function recButton(id, label = '') {
  if (!speech.recordingSupported()) return '';
  return `<button class="btn sm" data-rec="${esc(id)}" data-label="${esc(label || t('record'))}">
    ${icon('mic')} <span>${esc(label || t('record'))}</span>
  </button>`;
}

export function recAudio(id) {
  return `<audio id="rec-audio-${esc(id)}" controls class="hidden" style="height:34px"></audio>`;
}

export function wireRecorders(root = document) {
  root.querySelectorAll('[data-rec]').forEach((btn) => {
    if (btn.dataset.wired) return;
    btn.dataset.wired = '1';
    if (!speech.recordingSupported()) {
      btn.disabled = true;
      btn.title = t('noRecording');
      return;
    }
    btn.addEventListener('click', async () => {
      const id = btn.dataset.rec;
      const label = btn.dataset.label || t('record');
      if (active && active.id === id) {
        const url = await active.handle.stop();
        active = null;
        btn.classList.remove('rec');
        btn.innerHTML = `${icon('mic')} <span>${esc(label)}</span>`;
        const audio = document.getElementById(`rec-audio-${id}`);
        if (audio && url) {
          audio.src = url;
          audio.classList.remove('hidden');
          audio.play().catch(() => {});
        }
        return;
      }
      if (active) {
        try {
          active.handle.cancel();
        } catch {
          /* ignore */
        }
        active = null;
        document.querySelectorAll('[data-rec].rec').forEach((b) => {
          b.classList.remove('rec');
          b.innerHTML = `${icon('mic')} <span>${esc(b.dataset.label || t('record'))}</span>`;
        });
      }
      try {
        const handle = await speech.startRecording();
        active = { id, handle };
        btn.classList.add('rec');
        btn.innerHTML = `${icon('pause')} <span>${esc(t('stopRecording'))}</span>`;
      } catch (err) {
        toast(err.message === 'unsupported' ? t('noRecording') : 'Microphone permission was refused. You can still practise aloud.', 'error');
      }
    });
  });
}

// Voice dictation: fills a text input/textarea using browser speech recognition.
export function dictateButton(target, lang = null) {
  if (!speech.sttSupported()) return '';
  return `<button type="button" class="btn sm ghost" data-dictate="${esc(target)}" data-dlang="${esc(lang || state.lang)}">
    ${icon('mic')} <span>${esc(t('record'))}</span>
  </button>`;
}

export function wireDictation(root = document) {
  root.querySelectorAll('[data-dictate]').forEach((btn) => {
    if (btn.dataset.wired) return;
    btn.dataset.wired = '1';
    if (!speech.sttSupported()) {
      btn.disabled = true;
      btn.title = t('noMic');
      return;
    }
    btn.addEventListener('click', () => {
      const input = document.querySelector(btn.dataset.dictate);
      if (!input) return;
      const lang = btn.dataset.dlang || state.lang;
      btn.disabled = true;
      btn.classList.add('rec');
      const previous = input.placeholder;
      input.placeholder = t('micListening');
      speech.listen({
        lang,
        onResult: ({ final, interim }) => {
          if (final) input.value = (input.value ? input.value + ' ' : '') + final;
          else if (interim) input.dataset.interim = interim;
        },
        onEnd: () => {
          btn.disabled = false;
          btn.classList.remove('rec');
          input.placeholder = previous;
          toast(lang === state.lang ? 'Voice captured. Check the text before translating.' : 'Voice captured.');
        },
        onError: (err) => {
          btn.disabled = false;
          btn.classList.remove('rec');
          input.placeholder = previous;
          toast(err === 'not-allowed' ? 'Microphone permission was refused.' : t('noMic'), 'error');
        }
      });
    });
  });
}

export function stopAllRecording() {
  if (active) {
    try {
      active.handle.cancel();
    } catch {
      /* ignore */
    }
    active = null;
  }
}
