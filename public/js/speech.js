// Browser-native voice helpers. Everything here is free and device-provided.
// Saraiki has no standard browser voice, so Saraiki learners hear Urdu voices for
// Saraiki text and English voices for English text. The UI states this honestly.

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

export const ttsSupported = () => Boolean(synth && window.SpeechSynthesisUtterance);

export const LANG_CODES = { en: 'en-US', ur: 'ur-PK', sk: 'ur-PK' };

let cachedVoices = [];
export function loadVoices() {
  if (!synth) return Promise.resolve([]);
  return new Promise((resolve) => {
    const read = () => {
      cachedVoices = synth.getVoices() || [];
      if (cachedVoices.length) resolve(cachedVoices);
    };
    read();
    if (!cachedVoices.length) {
      const timer = setTimeout(() => resolve(cachedVoices), 1200);
      synth.addEventListener('voiceschanged', () => {
        clearTimeout(timer);
        read();
        resolve(cachedVoices);
      }, { once: true });
    }
  });
}

export function voiceList() {
  return cachedVoices.length ? cachedVoices : synth ? synth.getVoices() || [] : [];
}

function pickVoice(langCode, preferredName) {
  const voices = voiceList();
  if (!voices.length) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const base = langCode.split('-')[0];
  const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === langCode.toLowerCase());
  if (exact) return exact;
  const family = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(base));
  if (family) return family;
  const english = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
  return english || voices[0];
}

export function hasVoiceFor(lang) {
  const base = (LANG_CODES[lang] || 'en-US').split('-')[0];
  return voiceList().some((v) => v.lang && v.lang.toLowerCase().startsWith(base));
}

export function stopSpeaking() {
  if (synth) synth.cancel();
}

export function speak(text, { lang = 'en', rate = 1, voiceName = '', pitch = 1 } = {}) {
  if (!ttsSupported()) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(String(text));
      const code = LANG_CODES[lang] || 'en-US';
      utterance.lang = code;
      const voice = pickVoice(code, voiceName);
      if (voice) utterance.voice = voice;
      utterance.rate = Math.min(1.5, Math.max(0.5, rate));
      utterance.pitch = pitch;
      utterance.onend = () => resolve(true);
      utterance.onerror = () => resolve(false);
      setTimeout(() => {
        synth.speak(utterance);
      }, 30);
    } catch {
      resolve(false);
    }
  });
}

// ---------------------------------------------------------------- device voice
// Free voice that ships with the device — no paid API, no download. It is used
// only as a clearly labelled stand-in while a line has no human recording, and
// the UI always says so instead of passing it off as a real recording.
const MALE_HINT = /(george|daniel|ryan|guy|david|alex|arthur|brian|mark|james|oliver|thomas|male)/i;

let ensureTried = false;
export function ensureVoices() {
  if (ensureTried) return;
  ensureTried = true;
  loadVoices();
}

export function bestEnglishVoice() {
  const voices = voiceList().filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
  if (!voices.length) return null;
  return (
    voices.find((v) => /^en-gb/i.test(v.lang) && MALE_HINT.test(v.name)) ||
    voices.find((v) => MALE_HINT.test(v.name)) ||
    voices.find((v) => /^en-gb/i.test(v.lang)) ||
    voices[0] ||
    null
  );
}

// Speaks one English line without cancelling anything already queued.
export function speakDevice(text, { rate = 1 } = {}) {
  if (!ttsSupported()) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const utterance = new SpeechSynthesisUtterance(String(text));
      const voice = bestEnglishVoice();
      utterance.lang = voice?.lang || 'en-GB';
      if (voice) utterance.voice = voice;
      utterance.rate = Math.min(1.5, Math.max(0.5, Number(rate) || 1));
      utterance.pitch = 1;
      utterance.onend = () => resolve(true);
      utterance.onerror = () => resolve(false);
      synth.speak(utterance);
    } catch {
      resolve(false);
    }
  });
}

export function cancelSpeech() {
  if (synth) synth.cancel();
}

export function pauseSpeech() {
  if (synth && synth.speaking && !synth.paused) {
    synth.pause();
    return true;
  }
  return false;
}

export function resumeSpeech() {
  if (synth && synth.paused) {
    synth.resume();
    return true;
  }
  return false;
}

export const speechPaused = () => Boolean(synth && synth.paused);

// ---------------------------------------------------------------- recognition
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export const sttSupported = () => Boolean(Recognition);

let activeRecognition = null;

export function listen({ lang = 'ur', onResult, onEnd, onError, interim = true } = {}) {
  if (!Recognition) {
    if (onError) onError('unsupported');
    return null;
  }
  try {
    if (activeRecognition) activeRecognition.stop();
  } catch {
    /* ignore */
  }
  const rec = new Recognition();
  rec.lang = LANG_CODES[lang] || 'en-US';
  rec.continuous = false;
  rec.interimResults = interim;
  rec.maxAlternatives = 1;
  rec.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      if (res.isFinal) finalText += res[0].transcript;
      else interimText += res[0].transcript;
    }
    if (onResult) onResult({ final: finalText.trim(), interim: interimText.trim() });
  };
  rec.onerror = (event) => {
    if (onError) onError(event.error || 'error');
  };
  rec.onend = () => {
    activeRecognition = null;
    if (onEnd) onEnd();
  };
  try {
    rec.start();
    activeRecognition = rec;
  } catch {
    if (onError) onError('start_failed');
    return null;
  }
  return rec;
}

export function stopListening() {
  if (activeRecognition) {
    try {
      activeRecognition.stop();
    } catch {
      /* ignore */
    }
    activeRecognition = null;
  }
}

// ---------------------------------------------------------------- recorder
export const recordingSupported = () =>
  Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

export async function startRecording() {
  if (!recordingSupported()) throw new Error('unsupported');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chunks = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  const stopped = new Promise((resolve) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      stream.getTracks().forEach((t) => t.stop());
      resolve(URL.createObjectURL(blob));
    };
  });
  recorder.start();
  return {
    stop: () => {
      if (recorder.state !== 'inactive') recorder.stop();
      return stopped;
    },
    cancel: () => {
      try {
        recorder.stop();
      } catch {
        /* ignore */
      }
      stream.getTracks().forEach((t) => t.stop());
    }
  };
}

// Microphone capture that keeps the Blob, so the admin studio can preview it and
// upload it as the human recording for a line. Nothing here synthesises speech.
export async function startAudioCapture({ maxSeconds = 60 } = {}) {
  if (!recordingSupported()) throw new Error('unsupported');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  });
  const chunks = [];
  const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  let mimeType = '';
  for (const type of preferred) {
    try {
      if (MediaRecorder.isTypeSupported(type)) {
        mimeType = type;
        break;
      }
    } catch {
      /* older browser */
    }
  }
  let recorder;
  try {
    recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 96000 } : {});
  } catch {
    recorder = new MediaRecorder(stream);
  }
  const startedAt = Date.now();
  let guard = null;
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise((resolve) => {
    recorder.onstop = () => {
      if (guard) clearTimeout(guard);
      stream.getTracks().forEach((track) => track.stop());
      const type = String(recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
      const blob = new Blob(chunks, { type });
      resolve({ blob, url: URL.createObjectURL(blob), durationMs: Date.now() - startedAt, mimeType: type });
    };
  });
  recorder.start();
  guard = setTimeout(() => {
    if (recorder.state !== 'inactive') recorder.stop();
  }, Math.max(5, maxSeconds) * 1000);
  return {
    stop: () => {
      if (recorder.state !== 'inactive') recorder.stop();
      return stopped;
    },
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        /* ignore */
      }
      stream.getTracks().forEach((track) => track.stop());
    },
    get recording() {
      return recorder.state === 'recording';
    }
  };
}

export function playUrl(url) {
  const audio = new Audio(url);
  audio.play().catch(() => {});
  return audio;
}
