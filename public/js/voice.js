// Human voice player.
// A line plays the real recording uploaded by the admin. When a line has no
// recording yet, the free device voice can speak it as a clearly labelled
// stand-in — the badge always says it is not a human recording, and an uploaded
// recording replaces it immediately.
import { icon, esc, toast } from './ui.js';
import {
  loadVoices,
  ttsSupported,
  bestEnglishVoice,
  speakDevice,
  cancelSpeech,
  pauseSpeech,
  resumeSpeech,
  speechPaused
} from './speech.js';

loadVoices();

const manifest = {
  clips: [],
  byTarget: new Map(),
  byText: new Map(),
  stats: { total: 0, recorded: 0 },
  loaded: false,
  failed: false
};

let loading = null;
let audio = null;
let currentClip = null;
let sequence = null;
let paused = false;
let deviceToken = null;
let deviceBox = null;

const norm = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------- manifest
function indexClips() {
  manifest.byTarget = new Map();
  manifest.byText = new Map();
  for (const clip of manifest.clips) {
    manifest.byTarget.set(clip.target, clip);
    const key = norm(clip.label);
    if (key && !manifest.byText.has(key)) manifest.byText.set(key, clip);
  }
}

export function ensureManifest(force = false) {
  if (loading && !force) return loading;
  loading = fetch('/api/voice/manifest', { headers: { Accept: 'application/json' } })
    .then((res) => {
      if (!res.ok) throw new Error(`voice manifest ${res.status}`);
      return res.json();
    })
    .then((data) => {
      manifest.clips = Array.isArray(data.clips) ? data.clips : [];
      manifest.stats = data.stats || { total: 0, recorded: manifest.clips.length };
      manifest.loaded = true;
      manifest.failed = false;
      indexClips();
      refreshVoiceBoxes(document);
      window.dispatchEvent(new CustomEvent('voice:manifest'));
      return manifest;
    })
    .catch(() => {
      manifest.failed = true;
      refreshVoiceBoxes(document);
      return manifest;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function reloadManifest() {
  manifest.loaded = false;
  return ensureManifest(true);
}

export const voiceStats = () => ({ ...manifest.stats, clips: manifest.clips.length });

export function sampleClip() {
  return manifest.clips[0] || null;
}

export function clipFor(text, target = '') {
  if (!manifest.loaded) return null;
  if (target) {
    const byTarget = manifest.byTarget.get(target);
    // Guard against stale assignments after an admin reorders sentences.
    if (byTarget && (!text || norm(byTarget.label) === norm(text))) return byTarget;
  }
  if (!text) return null;
  return manifest.byText.get(norm(text)) || null;
}

export function hasVoice(text, target = '') {
  return Boolean(clipFor(text, target));
}

export function defaultRate() {
  try {
    return Number(localStorage.getItem('bc_voice_speed')) === 0.72 ? 0.72 : 1;
  } catch {
    return 1;
  }
}

export function setDefaultRate(rate) {
  try {
    localStorage.setItem('bc_voice_speed', Number(rate) === 0.72 ? '0.72' : '1');
  } catch {
    /* private mode */
  }
}

// ------------------------------------------------------- device voice (labelled)
// Off by choice, on by default: without it a learner with no recordings hears
// nothing at all. It is never presented as a human recording.
export function deviceVoiceEnabled() {
  try {
    const saved = localStorage.getItem('bc_device_voice');
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

export function setDeviceVoiceEnabled(on) {
  try {
    localStorage.setItem('bc_device_voice', on ? '1' : '0');
  } catch {
    /* private mode */
  }
  refreshVoiceBoxes(document);
  window.dispatchEvent(new CustomEvent('voice:manifest'));
}

export function deviceVoiceName() {
  const voice = bestEnglishVoice();
  return voice ? voice.name : '';
}

export function deviceVoiceReady(text = 'text') {
  return Boolean(text) && deviceVoiceEnabled() && ttsSupported() && Boolean(bestEnglishVoice());
}

// ---------------------------------------------------------------- markup
export function voiceControls(text, target = '', { compact = false, label = 'Play' } = {}) {
  return `<div class="voice-controls" data-voice-box data-voice-text="${esc(text || '')}" data-voice-target="${esc(target || '')}" data-voice-compact="${compact ? '1' : '0'}" data-voice-label="${esc(label)}"></div>`;
}

function paintBox(el) {
  const text = el.dataset.voiceText || '';
  const target = el.dataset.voiceTarget || '';
  const compact = el.dataset.voiceCompact === '1';
  const label = el.dataset.voiceLabel || 'Play';
  el.classList.remove('playing', 'voice-box-empty');

  if (!manifest.loaded && !manifest.failed) {
    el.innerHTML = `<span class="voice-checking">${icon('volume')}<span>Checking human audio…</span></span>`;
    return;
  }

  const clip = clipFor(text, target);
  if (!clip) {
    if (deviceVoiceReady(text)) {
      el.dataset.voiceClip = 'device';
      el.classList.add('voice-box-device');
      el.innerHTML = `<div class="voice-row">
        <button class="btn sm voice-play" data-voice-act="play" data-voice-device="1" title="Play with the device voice">${icon('play')}<span>${esc(label)}</span></button>
        <button class="btn sm icon ghost" data-voice-act="pause" data-voice-device="1" title="Pause / resume" aria-label="Pause or resume">${icon('pause')}</button>
        <button class="btn sm icon ghost" data-voice-act="replay" data-voice-device="1" title="Replay from the start" aria-label="Replay">${icon('repeat')}</button>
        <button class="btn sm ghost" data-voice-act="speed" data-voice-rate="0.72" data-voice-device="1" title="Slow playback">0.7×</button>
        <button class="btn sm ghost" data-voice-act="speed" data-voice-rate="1" data-voice-device="1" title="Normal playback">1×</button>
        <button class="btn sm ghost" data-voice-act="repeat3" data-voice-device="1" title="Repeat this line three times">${icon('repeat')}<span class="voice-3">3×</span></button>
        <span class="voice-badge synthetic" title="Free device voice — no human recording for this line yet">${icon('alert')}${compact ? 'Device voice' : 'Device voice · not a human recording'}</span>
      </div>`;
      return;
    }
    el.classList.add('voice-box-empty');
    el.innerHTML = compact
      ? `<span class="voice-missing compact" title="No human recording for this line yet">${icon('alert')}<span>Human audio not available yet</span></span>`
      : `<span class="voice-missing">${icon('alert')}<span><b>Human audio not available yet</b><small>No male recording has been uploaded for this line, and the device voice is turned off in Settings. Read it aloud and record yourself — your admin can add the recording later.</small></span></span>`;
    return;
  }

  el.dataset.voiceClip = String(clip.id);
  const speaker = clip.speaker ? `Human · ${clip.speaker}` : 'Human voice';
  el.innerHTML = `<div class="voice-row">
    <button class="btn sm voice-play" data-voice-act="play" data-voice-id="${clip.id}" title="Play the human recording">${icon('play')}<span>${esc(label)}</span></button>
    <button class="btn sm icon ghost" data-voice-act="pause" data-voice-id="${clip.id}" title="Pause / resume" aria-label="Pause or resume">${icon('pause')}</button>
    <button class="btn sm icon ghost" data-voice-act="replay" data-voice-id="${clip.id}" title="Replay from the start" aria-label="Replay">${icon('repeat')}</button>
    <button class="btn sm ghost" data-voice-act="speed" data-voice-rate="0.72" data-voice-id="${clip.id}" title="Slow playback keeps the human voice natural">0.7×</button>
    <button class="btn sm ghost" data-voice-act="speed" data-voice-rate="1" data-voice-id="${clip.id}" title="Normal playback">1×</button>
    <button class="btn sm ghost" data-voice-act="repeat3" data-voice-id="${clip.id}" title="Repeat this sentence three times">${icon('repeat')}<span class="voice-3">3×</span></button>
    <span class="voice-badge" title="Recorded human voice, not synthetic">${icon('user')}${esc(speaker)}</span>
  </div>`;
}

export function refreshVoiceBoxes(root = document) {
  if (!root || !root.querySelectorAll) return;
  const boxes = [...root.querySelectorAll('[data-voice-box]')];
  if (!boxes.length) return;
  boxes.forEach(paintBox);
  if (!manifest.loaded && !manifest.failed) ensureManifest();
}

function markPlaying(clipId, box = null) {
  document.querySelectorAll('[data-voice-box]').forEach((el) => {
    const on = Boolean(clipId) && (clipId === 'device' ? el === box : el.dataset.voiceClip === String(clipId));
    el.classList.toggle('playing', on);
    const pauseBtn = el.querySelector('[data-voice-act="pause"]');
    if (pauseBtn) pauseBtn.classList.toggle('active', on && !paused);
  });
}

// ---------------------------------------------------------------- playback
function stopAudioOnly() {
  if (audio) {
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    } catch {
      /* ignore */
    }
  }
  audio = null;
  currentClip = null;
  paused = false;
  markPlaying(null);
}

export function stopVoice() {
  if (sequence) sequence.cancelled = true;
  sequence = null;
  if (deviceToken) deviceToken.cancelled = true;
  deviceToken = null;
  deviceBox = null;
  cancelSpeech();
  paused = false;
  stopAudioOnly();
}

// Device voice for one line. Clearly labelled in the UI, replaced the moment a
// real recording for the same line is published.
function devicePlay(text, box = null, { rate = 1, repeat = 1 } = {}) {
  if (!deviceVoiceReady(text)) return false;
  if (deviceToken) deviceToken.cancelled = true;
  const token = { cancelled: false };
  deviceToken = token;
  deviceBox = box;
  cancelSpeech();
  paused = false;
  markPlaying('device', box);
  (async () => {
    for (let i = 0; i < Math.max(1, repeat); i += 1) {
      if (token.cancelled) return;
      const ok = await speakDevice(text, { rate });
      if (!ok || token.cancelled) break;
    }
    if (deviceToken === token) {
      deviceToken = null;
      deviceBox = null;
      paused = false;
      markPlaying(null);
    }
  })();
  return true;
}

function devicePauseToggle() {
  if (!deviceToken) return false;
  if (speechPaused()) {
    resumeSpeech();
    paused = false;
  } else {
    pauseSpeech();
    paused = true;
  }
  markPlaying('device', deviceBox);
  return true;
}

function playClipInternal(clip, { rate = 1, repeat = 1 } = {}) {
  return new Promise((resolve) => {
    stopAudioOnly();
    if (!clip?.url) return resolve(false);
    const el = new Audio(clip.url);
    el.preload = 'auto';
    el.playbackRate = Math.min(1.5, Math.max(0.5, Number(rate) || 1));
    audio = el;
    currentClip = clip;
    paused = false;
    markPlaying(clip.id);

    const finish = (ok) => {
      if (audio === el) {
        audio = null;
        currentClip = null;
        markPlaying(null);
        paused = false;
      }
      resolve(ok);
    };

    el.onended = () => {
      if (audio !== el) return finish(false);
      if (repeat > 1) {
        repeat -= 1;
        try {
          el.currentTime = 0;
          el.playbackRate = Math.min(1.5, Math.max(0.5, Number(rate) || 1));
          el.play().catch(() => finish(false));
          return;
        } catch {
          return finish(false);
        }
      }
      finish(true);
    };
    el.onerror = () => {
      if (audio === el) toast('That recording could not be played. Ask the admin to check the file.', 'error');
      finish(false);
    };
    el.play().catch(() => finish(false));
  });
}

export function playClip(clip, opts = {}) {
  stopVoice();
  return playClipInternal(clip, opts);
}

export async function playText(text, target = '', opts = {}) {
  const clip = clipFor(text, target);
  if (clip) return playClip(clip, { rate: opts.rate ?? defaultRate() });
  if (deviceVoiceReady(text)) return devicePlay(text, null, { rate: opts.rate ?? defaultRate() });
  toast('No human recording for this line yet. Read it aloud and record yourself.', '');
  return false;
}

export function pauseVoice() {
  if (deviceToken) return devicePauseToggle();
  if (!audio) return false;
  if (audio.paused) {
    audio.play().catch(() => {});
    paused = false;
  } else {
    audio.pause();
    paused = true;
  }
  if (currentClip) markPlaying(currentClip.id);
  return true;
}

export function resumeVoice() {
  if (!audio || !audio.paused) return false;
  audio.play().catch(() => {});
  paused = false;
  if (currentClip) markPlaying(currentClip.id);
  return true;
}

// Plays a list of lines one after another. This is the sentence-by-sentence mode
// used by lessons and dialogues; missing lines are skipped, never synthesised.
export async function playSequence(items, { rate = 1, gap = 520, onStep } = {}) {
  stopVoice();
  const token = { cancelled: false };
  sequence = token;
  const resolved = items.map((item) => ({ ...item, clip: clipFor(item.text, item.target) }));
  const device = deviceVoiceEnabled() && ttsSupported() && Boolean(bestEnglishVoice());
  const playable = resolved.filter((item) => item.clip || (device && item.text));
  const missing = resolved.length - playable.length;
  if (!playable.length) {
    if (sequence === token) sequence = null;
    return { played: 0, missing };
  }
  let played = 0;
  for (const item of playable) {
    if (token.cancelled) break;
    if (onStep) onStep(item, played);
    const ok = item.clip ? await playClipInternal(item.clip, { rate }) : await speakDevice(item.text, { rate });
    if (!ok || token.cancelled) break;
    played += 1;
    if (token.cancelled) break;
    await delay(gap);
  }
  if (sequence === token) sequence = null;
  return { played, missing };
}

export function coverage(items) {
  const list = Array.isArray(items) ? items : [];
  const recorded = list.filter((item) => clipFor(item.text, item.target)).length;
  return { recorded, total: list.length, missing: list.length - recorded };
}

// Fills a summary element with plain-language coverage after the manifest loads.
export function fillCoverage(el, items, { lessonWord = 'lesson' } = {}) {
  if (!el) return;
  const paint = () => {
    if (!manifest.loaded && !manifest.failed) {
      el.textContent = 'Checking human recordings…';
      return;
    }
    const { recorded, total } = coverage(items);
    if (!total) {
      el.textContent = '';
      return;
    }
    const device = deviceVoiceEnabled() && ttsSupported() && Boolean(bestEnglishVoice());
    if (!recorded) {
      el.textContent = device
        ? `No human recordings for this ${lessonWord} yet. Lines play with the device voice (synthetic, not a recording) until the admin uploads the male voice.`
        : `No human recordings for this ${lessonWord} yet. Read each line aloud and record yourself; the admin can upload the male voice recordings.`;
    } else if (recorded === total) {
      el.textContent = `All ${total} lines use recorded human male voice audio.`;
    } else {
      el.textContent = device
        ? `${recorded} of ${total} lines have a human male recording; the rest use the device voice for now.`
        : `${recorded} of ${total} lines have a human male recording. Lines without one are marked.`;
    }
  };
  paint();
  ensureManifest().then(() => {
    if (el.isConnected) paint();
  });
}

// ---------------------------------------------------------------- wiring
function onVoiceClick(event) {
  const btn = event.target.closest('[data-voice-act]');
  if (!btn) return;
  const box = btn.closest('[data-voice-box]');
  const act = btn.dataset.voiceAct;
  // A line with no human recording can still be heard with the device voice.
  if (btn.dataset.voiceDevice === '1' || (box && box.dataset.voiceClip === 'device')) {
    const text = box ? box.dataset.voiceText || '' : '';
    if (!text) return;
    if (act === 'pause') {
      devicePauseToggle();
      return;
    }
    const rate = act === 'speed' ? Number(btn.dataset.voiceRate) || 1 : defaultRate();
    devicePlay(text, box, { rate, repeat: act === 'repeat3' ? 3 : 1 });
    return;
  }
  const id = Number(btn.dataset.voiceId);
  const clip =
    manifest.clips.find((c) => Number(c.id) === id) ||
    (box ? clipFor(box.dataset.voiceText || '', box.dataset.voiceTarget || '') : null);
  if (!clip) {
    toast('No human recording for this line yet.', '');
    return;
  }
  if (act === 'play') {
    playClip(clip, { rate: defaultRate() });
  } else if (act === 'replay') {
    playClip(clip, { rate: defaultRate() });
  } else if (act === 'pause') {
    if (currentClip && Number(currentClip.id) === Number(clip.id)) {
      if (!pauseVoice()) playClip(clip, { rate: defaultRate() });
    } else {
      playClip(clip, { rate: defaultRate() });
    }
  } else if (act === 'speed') {
    const rate = Number(btn.dataset.voiceRate) || 1;
    playClip(clip, { rate });
  } else if (act === 'repeat3') {
    playClip(clip, { rate: defaultRate(), repeat: 3 });
  }
}

document.addEventListener('click', onVoiceClick);

// Re-paint whenever a view replaces its markup.
export function wire(root = document) {
  refreshVoiceBoxes(root);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => ensureManifest(true));
}
