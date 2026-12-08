// Learning-facing strings. English is the app language; Urdu and Saraiki are the
// learner languages, so every instruction that matters has all three.
const T = {
  play: { en: 'Play', ur: 'سنیں', sk: 'سُݨو' },
  playSlow: { en: 'Slow', ur: 'آہستہ', sk: 'ہولے' },
  stop: { en: 'Stop', ur: 'بند کریں', sk: 'بند کرو' },
  repeat: { en: 'Repeat', ur: 'دہرائیں', sk: 'ولا آکھو' },
  record: { en: 'Record', ur: 'ریکارڈ کریں', sk: 'ریکارڈ کرو' },
  stopRecording: { en: 'Stop', ur: 'روکیں', sk: 'رُکو' },
  playMine: { en: 'My voice', ur: 'میری آواز', sk: 'میݙی آواز' },
  reveal: { en: 'Show answer', ur: 'جواب دکھائیں', sk: 'جواب ݙکھاؤ' },
  check: { en: 'Check', ur: 'جانچیں', sk: 'جانچو' },
  next: { en: 'Next', ur: 'اگلا', sk: 'اڳلا' },
  prev: { en: 'Back', ur: 'پیچھے', sk: 'پچھے' },
  finish: { en: 'Finish', ur: 'مکمل کریں', sk: 'مکمل کرو' },
  tryAgain: { en: 'Try again', ur: 'دوبارہ کوشش', sk: 'ولا کوشش' },
  startPractice: { en: 'Start practice', ur: 'مشق شروع کریں', sk: 'مشق شروع کرو' },
  listenInstruction: {
    en: 'Listen carefully, then read the English line aloud.',
    ur: 'غور سے سنیں، پھر انگریزی جملہ بلند آواز میں پڑھیں۔',
    sk: 'دھیان نال سُݨو، ولا انگریزی جملہ اُچی آواز اِچ پڑھو۔'
  },
  listenOnlyInstruction: {
    en: 'Play the audio and guess the meaning before you look at it.',
    ur: 'آڈیو چلائیں اور معنی دیکھنے سے پہلے اندازہ لگائیں۔',
    sk: 'آڈیو چلاؤ تے معنی ݙیکھݨ تُوں پہلے اندازہ لاؤ۔'
  },
  repeatInstruction: {
    en: 'Play the sentence, then record yourself saying it. Compare both.',
    ur: 'جملہ سنیں، پھر خود بول کر ریکارڈ کریں۔ دونوں کا موازنہ کریں۔',
    sk: 'جملہ سُݨو، ولا آپ ٻول کے ریکارڈ کرو۔ ݙوہیں دا موازنہ کرو۔'
  },
  speakInstruction: {
    en: 'Read the Urdu or Saraiki line, say it in English, then reveal the answer.',
    ur: 'اردو یا سرائیکی جملہ پڑھیں، انگریزی میں بولیں، پھر جواب دیکھیں۔',
    sk: 'اردو یا سرائیکی جملہ پڑھو، انگریزی اِچ ٻولو، ولا جواب ݙیکھو۔'
  },
  conversationInstruction: {
    en: 'Play each line and answer in the other role. Take turns out loud.',
    ur: 'ہر جملہ سنیں اور دوسرے کردار میں جواب دیں۔ باری باری بلند آواز میں بولیں۔',
    sk: 'ہر جملہ سُݨو تے ݙوجھے کردار اِچ جواب ݙیوو۔ واری واری اُچی آواز اِچ ٻولو۔'
  },
  pronunciationInstruction: {
    en: 'Listen at slow speed, copy the rhythm, then record yourself.',
    ur: 'آہستہ رفتار میں سنیں، لے نقل کریں، پھر اپنی آواز ریکارڈ کریں۔',
    sk: 'ہولے رفتار اِچ سُݨو، لے نقل کرو، ولا آپݨی آواز ریکارڈ کرو۔'
  },
  askInstruction: {
    en: 'Ask anything you would ask a friend. The agent answers in everyday spoken English — short, casual, the way people actually talk.',
    ur: 'جو کچھ آپ دوست سے پوچھتے ہیں، وہی پوچھیں۔ ایجنٹ عام بول چال کی انگریزی میں جواب دیتا ہے — چھوٹے، سیدھے جملے، جیسے لوگ بولتے ہیں۔',
    sk: 'جو کُجھ تُساں سنگتی تُوں پُچھدے او، اوہو پُچھو۔ ایجنٹ عام ٻول چال دی انگریزی اِچ جواب ݙیندا اے — نِکّے، سدھے جملے، جیویں لوک ٻولدے ہِن۔'
  },
  tutorInstruction: {
    en: 'Talk to your teacher by voice, like sitting across from her. Tap the mic, say anything in English or Urdu, and she answers out loud, corrects you and then listens again. Nothing to read out — just talk.',
    ur: 'اپنی ٹیچر سے آواز میں بات کریں، جیسے سامنے بیٹھے ہوں۔ مائیک دبائیں، انگریزی یا اردو میں کچھ بھی کہیں، وہ آواز میں جواب دے گی، اصلاح کرے گی اور پھر دوبارہ سنے گی۔ پڑھنے کو کچھ نہیں — صرف بولیں۔',
    sk: 'آپݨی ٹیچر نال آواز اِچ ڳالھ کرو، جیویں سامݨے ٻیٹھے ہووو۔ مائیک دٻاؤ، انگریزی یا اردو اِچ کُجھ وی آکھو، اوہ آواز اِچ جواب ݙیسی، اصلاح کریسی تے ولا سُݨسی۔ پڑھݨ کیتے کُجھ کائنی — بس ٻولو۔'
  },
  sentenceInstruction: {
    en: 'Type the English for this sentence, then check it.',
    ur: 'اس جملے کا انگریزی ترجمہ لکھیں، پھر جانچیں۔',
    sk: 'ایں جملے دا انگریزی ترجمہ لکھو، ولا جانچو۔'
  },
  correct: { en: 'Correct', ur: 'درست', sk: 'درست' },
  notQuite: { en: 'Not quite', ur: 'بالکل نہیں', sk: 'بالکل نئیں' },
  yourAnswer: { en: 'Your answer', ur: 'آپ کا جواب', sk: 'تُہاݙا جواب' },
  hideAnswer: { en: 'Hide', ur: 'چھپائیں', sk: 'لُکاؤ' },
  meaning: { en: 'Meaning', ur: 'مطلب', sk: 'مطلب' },
  urduMeaning: { en: 'Urdu', ur: 'اردو', sk: 'اردو' },
  saraikiMeaning: { en: 'Saraiki', ur: 'سرائیکی', sk: 'سرائیکی' },
  noRecording: {
    en: 'Recording is not supported in this browser. You can still practise aloud.',
    ur: 'اس براؤزر میں ریکارڈنگ نہیں چلتی۔ آپ بلند آواز میں مشق کر سکتے ہیں۔',
    sk: 'ایں براؤزر اِچ ریکارڈنگ نئیں چلدی۔ تُساں اُچی آواز اِچ مشق کر سڳدے ہِیوے۔'
  },
  noMic: {
    en: 'Voice input is not available in this browser. Please type the sentence.',
    ur: 'اس براؤزر میں آواز سے لکھنا دستیاب نہیں۔ مہربانی سے جملہ لکھیں۔',
    sk: 'ایں براؤزر اِچ آواز نال لکھݨ دستیاب کائنی۔ مہربانی نال جملہ لکھو۔'
  },
  noVoice: {
    en: 'This device has no Urdu voice installed, so pronunciation audio uses English voices only.',
    ur: 'اس ڈیوائس میں اردو آواز نہیں، اسی لیے صرف انگریزی آواز دستیاب ہے۔',
    sk: 'ایں ڈیوائس اِچ اردو آواز کائنی، ایں سانگے صرف انگریزی آواز دستیاب اے۔'
  },
  micListening: { en: 'Listening… speak now', ur: 'سن رہے ہیں… اب بولیں', sk: 'سُݨدے پئے ہِیں… ہُݨ ٻولو' },
  saved: { en: 'Saved', ur: 'محفوظ ہو گیا', sk: 'محفوظ تھی ڳیا' },
  day: { en: 'Day', ur: 'دن', sk: 'ݙینہ' },
  lesson: { en: 'Lesson', ur: 'سبق', sk: 'سبق' },
  review: { en: 'Review', ur: 'دہرائی', sk: 'ولدا' },
  conversation: { en: 'Conversation', ur: 'گفتگو', sk: 'ڳالھ ٻول' },
  objective: { en: 'Objective', ur: 'مقصد', sk: 'مقصد' },
  quiz: { en: 'Short quiz', ur: 'مختصر ٹیسٹ', sk: 'چھوٹا ٹیسٹ' },
  score: { en: 'Score', ur: 'نتیجہ', sk: 'نتیجہ' },
  completed: { en: 'Completed', ur: 'مکمل', sk: 'مکمل' },
  continueLearning: { en: 'Continue learning', ur: 'سیکھنا جاری رکھیں', sk: 'سِکھݨ جاری رکھو' },
  offlineReady: { en: 'Available offline', ur: 'آف لائن دستیاب', sk: 'آف لائن دستیاب' },
  downloadOffline: { en: 'Save for offline', ur: 'آف لائن محفوظ کریں', sk: 'آف لائن محفوظ کرو' },
  voiceUnavailable: {
    en: 'Your browser has no speech synthesis for this language, so audio will not play here.',
    ur: 'آپ کے براؤزر میں اس زبان کی آواز نہیں، اس لیے آڈیو نہیں چلے گی۔',
    sk: 'تُہاݙے براؤزر اِچ ایں ٻولی دی آواز کائنی، ایں سانگے آڈیو نئیں چلسی۔'
  },
  level: { en: 'Level', ur: 'سطح', sk: 'پدھر' },
  translationOffline: {
    en: 'Translation runs on this app own phrase engine, fully offline. It is accurate for taught phrases and common patterns; long or very literary sentences may need rewording.',
    ur: 'ترجمہ اس ایپ کے اپنے فریز انجن سے ہوتا ہے، مکمل آف لائن۔ سیکھے ہوئے جملوں اور عام ڈھانچوں میں درست ہے؛ لمبے یا ادبی جملے بدلنے پڑ سکتے ہیں۔',
    sk: 'ترجمہ ایں ایپ دے اپݨے فریز انجن تُوں تھیندے، مکمل آف لائن۔ سِکھے ڳئے جملئیں تے عام ڈھانچیں اِچ درست اے؛ لمبے یا ادبی جملے بدلݨ پئے سڳدن۔'
  }
};

let current = 'ur';

export function setLang(lang) {
  current = lang === 'sk' ? 'sk' : 'ur';
  document.documentElement.lang = 'en';
  document.documentElement.dataset.learner = current;
}

export const getLang = () => current;

export function t(key) {
  const entry = T[key];
  if (!entry) return key;
  return entry[current] || entry.en;
}

export const LANGS = [
  { key: 'ur', name: 'Urdu', native: 'اردو', en: 'Urdu to English' },
  { key: 'sk', name: 'Saraiki', native: 'سرائیکی', en: 'Saraiki to English' }
];

export const pick = (obj, lang = current, fallback = 'en') => {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] || obj[fallback] || '';
};
