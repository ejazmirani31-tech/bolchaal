// Meaning-based translation engine (Urdu / Saraiki -> natural English).
//
// This is a deterministic phrase + pattern engine, not an LLM. It works in three layers:
//   1. Phrase bank: curated idiomatic pairs (taught lessons, dialogues, everyday phrases).
//      These return fully natural English.
//   2. Grammar patterns: productive rules (I have to..., I'm ...ing, Where is..., I need...)
//      built from a verb dictionary, so new sentences still come out as real English.
//   3. Word gloss: last resort with an honesty flag, so the user knows it is not polished.
// The UI shows the confidence honestly instead of pretending a gloss is natural speech.

import { CORE_LESSONS } from './lessons.js';
import { DIALOGUES } from './dialogues.js';

const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200c\u200d]/g;

export function normalize(input) {
  return String(input || '')
    .normalize('NFC')
    .replace(DIACRITICS, '')
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u06C1/g, 'ہ')
    .replace(/[\u06D2\u06D3]/g, 'ے')
    .replace(/[\u0622\u0623\u0625]/g, 'ا')
    .replace(/\u0629/g, 'ہ')
    .replace(/[۔.!?؟]+/g, ' ')
    .replace(/[،,؛;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const STYLES = [
  { key: 'daily', label: { en: 'Daily Conversation', ur: 'روزمرہ گفتگو', sk: 'روزمرہ ڳالھ' } },
  { key: 'friends', label: { en: 'Friends and Social', ur: 'دوست اور میل جول', sk: 'سنگتی تے میل جول' } },
  { key: 'hotel', label: { en: 'Hotel / Customer Service', ur: 'ہوٹل / کسٹمر سروس', sk: 'ہوٹل / کسٹمر سروس' } },
  { key: 'restaurant', label: { en: 'Restaurant', ur: 'ریسٹورنٹ', sk: 'ریسٹورنٹ' } },
  { key: 'office', label: { en: 'Office and Business', ur: 'دفتر اور کاروبار', sk: 'دفتر تے کاروبار' } },
  { key: 'shopping', label: { en: 'Shopping', ur: 'خریداری', sk: 'خریداری' } },
  { key: 'travel', label: { en: 'Travel', ur: 'سفر', sk: 'سفر' } },
  { key: 'professional', label: { en: 'Professional', ur: 'پیشہ ورانہ', sk: 'پیشہ ورانہ' } },
  { key: 'movie', label: { en: 'Movie Style', ur: 'فلمی انداز', sk: 'فلمی انداز' } }
];

// ---------------------------------------------------------------- verb dictionary
// Urdu stem -> English base form. Used by the productive patterns.
const VERB_UR = {
  سیکھ: 'learn', کر: 'do', جا: 'go', کھا: 'eat', پڑھ: 'read', لکھ: 'write', بول: 'speak',
  سن: 'listen', دیکھ: 'look', کام: 'work', انتظار: 'wait', سوچ: 'think', سو: 'sleep',
  آ: 'come', بنا: 'make', دھو: 'wash', خرید: 'buy', بیچ: 'sell', سمجھ: 'understand',
  یاد: 'remember', بھول: 'forget', ڈھونڈ: 'find', مل: 'meet', لے: 'take', دے: 'give',
  پی: 'drink', رکھ: 'keep', بھیج: 'send', بلا: 'call', پکا: 'cook', صاف: 'clean',
  ٹھیک: 'fix', سنبھال: 'handle', بچا: 'save', خرچ: 'spend', شروع: 'start', ختم: 'finish',
  بدل: 'change', چل: 'walk', دوڑ: 'run', ہن٘س: 'laugh', رو: 'cry', سیکھا: 'teach'
};

const VERB_SK = {
  سکھ: 'learn', کر: 'do', ونڄ: 'go', کھا: 'eat', پڑھ: 'read', لکھ: 'write', ٻول: 'speak',
  سݨ: 'listen', ݙیکھ: 'look', کم: 'work', انتظار: 'wait', سوچ: 'think', سمہ: 'sleep',
  آ: 'come', بݨا: 'make', دھو: 'wash', گھن: 'take', ݙے: 'give', پی: 'drink', رکھ: 'keep',
  بھیڄ: 'send', سݙ: 'call', پکا: 'cook', صاف: 'clean', ٹھیک: 'fix', سنبھال: 'handle'
};

const IRREGULAR_GERUND = {
  go: 'going', do: 'doing', come: 'coming', take: 'taking', give: 'giving', make: 'making',
  have: 'having', run: 'running', sit: 'sitting', get: 'getting', begin: 'beginning',
  lie: 'lying', die: 'dying', see: 'seeing', be: 'being', put: 'putting'
};

function gerund(verb) {
  if (!verb) return null;
  if (IRREGULAR_GERUND[verb]) return IRREGULAR_GERUND[verb];
  if (/e$/.test(verb)) return verb.slice(0, -1) + 'ing';
  return verb + 'ing';
}

function past(verb) {
  const irregular = { go: 'went', eat: 'ate', come: 'came', buy: 'bought', meet: 'met', see: 'saw', take: 'took', give: 'gave', make: 'made', do: 'did', have: 'had', say: 'said', get: 'got', find: 'found', drink: 'drank', speak: 'spoke', write: 'wrote', read: 'read', sleep: 'slept', think: 'thought', send: 'sent', keep: 'kept', sit: 'sat', run: 'ran', pay: 'paid', tell: 'told' };
  if (irregular[verb]) return irregular[verb];
  if (/e$/.test(verb)) return verb + 'd';
  return verb + 'ed';
}

// ---------------------------------------------------------------- word dictionary
// Common nouns / adjectives / adverbs used by patterns and the gloss fallback.
const WORDS_UR = {
  گھر: 'home', دفتر: 'the office', بازار: 'the market', دکان: 'the shop', اسکول: 'school', سکول: 'school',
  کالج: 'college', ہسپتال: 'the hospital', بینک: 'the bank', مسجد: 'the mosque', سٹاپ: 'the stop',
  پانی: 'water', چائے: 'tea', چاء: 'tea', کھانا: 'food', چاول: 'rice', روٹی: 'bread', دودھ: 'milk',
  چینی: 'sugar', نمک: 'salt', چکن: 'chicken', گوشت: 'meat', پھل: 'fruit', سبزی: 'vegetables',
  کام: 'work', وقت: 'time', دن: 'day', رات: 'night', صبح: 'morning', شام: 'evening',
  دوپہر: 'afternoon', ہفتہ: 'week', مہینہ: 'month', سال: 'year', منٹ: 'minute', گھنٹہ: 'hour',
  بھائی: 'brother', بہن: 'sister', ماں: 'mother', والد: 'father', ابو: 'father', بیٹا: 'son',
  بیٹی: 'daughter', دوست: 'friend', استاد: 'teacher', ڈاکٹر: 'doctor', گاڑی: 'car', بس: 'bus',
  بائیک: 'bike', ٹکٹ: 'ticket', فون: 'phone', پیسے: 'money', روپے: 'rupees', قیمت: 'price',
  کتاب: 'book', قلم: 'pen', کاغذ: 'paper', کمرہ: 'room', دروازہ: 'the door', کھڑکی: 'the window',
  میز: 'the table', کرسی: 'the chair', تولیہ: 'towel', شیشہ: 'glass', کپڑے: 'clothes',
  قمیض: 'shirt', جوتے: 'shoes', دوا: 'medicine', بخار: 'fever', درد: 'pain', سر: 'head',
  گلا: 'throat', آنکھ: 'eye', ہاتھ: 'hand', پاؤں: 'foot', کام: 'work', میٹنگ: 'meeting',
  آرڈر: 'order', بل: 'bill', مینو: 'menu', نمبر: 'number', نام: 'name', شہر: 'city',
  ملتان: 'Multan', لاہور: 'Lahore', کراچی: 'Karachi', بہاولپور: 'Bahawalpur',
  انگریزی: 'English', اردو: 'Urdu', سرائیکی: 'Saraiki', پاکستان: 'Pakistan'
};

const WORDS_SK = {
  گھر: 'home', دفتر: 'the office', بزار: 'the market', دکان: 'the shop', سکول: 'school',
  ہسپتال: 'the hospital', بینک: 'the bank', مسیت: 'the mosque', سٹاپ: 'the stop',
  پاݨی: 'water', چاء: 'tea', کھاݨاں: 'food', چاول: 'rice', مانی: 'bread', کھیر: 'milk',
  کھنڈ: 'sugar', لوݨ: 'salt', چکن: 'chicken', گوشت: 'meat', پھل: 'fruit', سبزی: 'vegetables',
  کم: 'work', ویلھا: 'time', ݙینہ: 'day', رات: 'night', سویر: 'morning', شام: 'evening',
  ڈیہاݨاں: 'afternoon', ہفتہ: 'week', مہینہ: 'month', ورہا: 'year', منٹ: 'minute', گھنٹہ: 'hour',
  بھرا: 'brother', بھیݨ: 'sister', اماں: 'mother', اَبا: 'father', پُتر: 'son', دھی: 'daughter',
  سنگتی: 'friend', استاد: 'teacher', ڈاکٹر: 'doctor', گݙی: 'car', بس: 'bus', بائیک: 'bike',
  ٹکٹ: 'ticket', فون: 'phone', پیسے: 'money', روپے: 'rupees', مُل: 'price', کتاب: 'book',
  قلم: 'pen', کاغذ: 'paper', کمرہ: 'room', دروازہ: 'the door', کھڑکی: 'the window',
  میز: 'the table', کرسی: 'the chair', تولیہ: 'towel', شیشہ: 'glass', کپڑے: 'clothes',
  قمیض: 'shirt', جوتے: 'shoes', دوا: 'medicine', بخار: 'fever', ݙکھ: 'pain', سِر: 'head',
  گلا: 'throat', ہتھ: 'hand', پیر: 'foot', میٹنگ: 'meeting', آرڈر: 'order', بل: 'bill',
  مینو: 'menu', نمبر: 'number', ناں: 'name', شہر: 'city', ملتان: 'Multan', لاہور: 'Lahore'
};

const ADJ_UR = {
  اچھا: 'good', برا: 'bad', بڑا: 'big', چھوٹا: 'small', نیا: 'new', پرانا: 'old',
  مہنگا: 'expensive', سستا: 'cheap', گرم: 'hot', ٹھنڈا: 'cold', تیز: 'fast', آہستہ: 'slow',
  مشکل: 'difficult', آسان: 'easy', خوش: 'happy', تھکا: 'tired', بھوکا: 'hungry', پیاسا: 'thirsty',
  مصروف: 'busy', فارغ: 'free', ضروری: 'important', لمبا: 'long', کم: 'less', زیادہ: 'more'
};

const ADJ_SK = {
  چنگا: 'good', مندا: 'bad', وݙا: 'big', نکا: 'small', نواں: 'new', پراݨا: 'old',
  مہنگا: 'expensive', سستا: 'cheap', تپیا: 'hot', ٹھڈا: 'cold', تیز: 'fast', ہولا: 'slow',
  اوکھا: 'difficult', سوکھا: 'easy', خوش: 'happy', تھکیا: 'tired', بُکھا: 'hungry',
  رُجھیا: 'busy', فارغ: 'free', ضروری: 'important'
};

// ---------------------------------------------------------------- phrase bank
// Curated idiomatic pairs. Values may carry register variants.
const EXTRA_PHRASES = [
  {
    ur: 'میکوں اج دفتر جانا اے',
    sk: 'میکوں اج دفتر جانا اے',
    en: 'I have to go to work today.',
    alt: ['I need to go to the office today.']
  },
  {
    ur: 'بھائی تھوڑا قریب ہو جاؤ، مجھے بھی بیٹھنا ہے',
    sk: 'بھرا ذرا نیڑے تھی ونڄ، میکوں وی ٻہݨاں اے',
    en: 'Bro, move over a little. I need to sit too.',
    alt: ['Could you shift a bit? I need to sit as well.']
  },
  {
    ur: 'وے، کتھاں ویندا پئے',
    sk: 'اوئے، کتھاں ویندا پئے',
    en: 'Hey, where are you going?'
  },
  {
    ur: 'میرے پاس یہ تولیے ہیں، آپ کے کام آ سکتے ہیں، لینا چاہیں گے',
    sk: 'میݙے کول ایہ تولیے ہِن، تُہاݙے کم آ سڳدن، گھنسو',
    en: 'I have these towels. Would you like some? They might come in handy.'
  },
  {
    ur: 'جانی، یہ شیشے پر خراش نہیں ڈالیں گے',
    sk: 'جانی، ایہ شیشے تے خراش نئیں چاڑیسن',
    en: "These won't scratch the glass."
  },
  { ur: 'کتھاں ویندا پئے', sk: 'کتھاں ویندا پئے', en: 'Where are you going?' },
  { ur: 'میں گھر جا رہا ہوں', sk: 'میں گھر ویندا پیاں', en: "I'm going home." },
  { ur: 'آپ کا نام کیا ہے', sk: 'تُہاݙا ناں کیا اے', en: 'What is your name?' },
  { ur: 'میرا نام علی ہے', sk: 'میݙا ناں علی اے', en: 'My name is Ali.' },
  { ur: 'آپ کہاں سے ہیں', sk: 'تُساں کتھوں دے ہِیوے', en: 'Where are you from?' },
  { ur: 'مجھے انگریزی سیکھنی ہے', sk: 'میکوں انگریزی سِکھݨی اے', en: 'I want to learn English.' },
  { ur: 'مجھے سمجھ نہیں آیا', sk: 'میکوں سمجھ نئیں آیا', en: "I didn't get that." },
  { ur: 'دوبارہ کہیں گے', sk: 'ولا ݙسوو گے', en: 'Could you say that again?' },
  { ur: 'تھوڑا آہستہ بولیں', sk: 'ذرا ہولے ٻولو', en: 'Please speak a little slower.' },
  { ur: 'کیا آپ میری مدد کر سکتے ہیں', sk: 'کیا تُساں میݙی مدد کر سڳدے ہِیوے', en: 'Could you help me, please?' },
  { ur: 'بہت شکریہ', sk: 'ٻہوں شکریہ', en: 'Thank you so much.' },
  { ur: 'کوئی بات نہیں', sk: 'کوئی ڳالھ نئیں', en: "No worries." },
  { ur: 'معاف کیجیے', sk: 'معاف کرو', en: 'Sorry about that.' },
  { ur: 'کیا وقت ہے', sk: 'کیا ویلھا اے', en: 'What time is it?' },
  { ur: 'میں کل آؤں گا', sk: 'میں کل آساں', en: "I'll come tomorrow." },
  { ur: 'یہ کتنے کا ہے', sk: 'ایہ کینیں دا اے', en: 'How much is this?' },
  { ur: 'تھوڑا سستا کریں', sk: 'ذرا سستا کرو', en: 'Could you make it a bit cheaper?' },
  { ur: 'مجھے یہ پسند ہے', sk: 'میکوں ایہ پسند اے', en: 'I like this one.' },
  { ur: 'مجھے یہ پسند نہیں', sk: 'میکوں ایہ پسند کائنی', en: "I don't really like this." },
  { ur: 'میں بھوکا ہوں', sk: 'میں بُکھا ہاں', en: "I'm hungry." },
  { ur: 'مجھے پیاس لگی ہے', sk: 'میکوں تریہہ لڳی اے', en: "I'm thirsty." },
  { ur: 'مجھے گھر جانا ہے', sk: 'میکوں گھر ونڄݨا اے', en: 'I have to go home.' },
  { ur: 'میں مصروف ہوں', sk: 'میں رُجھیا ہویا ہاں', en: "I'm busy right now." },
  { ur: 'میں فارغ ہوں', sk: 'میں فارغ ہاں', en: "I'm free." },
  { ur: 'آپ کا شکریہ، میں ٹھیک ہوں', sk: 'تُہاݙا شکریہ، میں ٹھیک ہاں', en: "Thanks, I'm good." },
  { ur: 'کیا آپ چائے لیں گے', sk: 'کیا تُساں چاء گھنسو', en: 'Would you like some tea?' },
  { ur: 'میں نے کھانا کھا لیا ہے', sk: 'میں کھاݨاں کھا گھدا اے', en: "I've already eaten." },
  { ur: 'مجھے دیر ہو رہی ہے', sk: 'میکوں دیر تھیندی پئی اے', en: "I'm running late." },
  { ur: 'کل ملتے ہیں', sk: 'کل مِلسوں', en: 'See you tomorrow.' },
  { ur: 'اپنا خیال رکھیں', sk: 'اپݨا خیال رکھو', en: 'Take care.' },
  { ur: 'اللہ حافظ', sk: 'اللہ حافظ', en: 'Goodbye, take care.' },
  { ur: 'میں سمجھ گیا', sk: 'میں سمجھ ڳیاں', en: "I've got it." },
  { ur: 'کیا میں اندر آ سکتا ہوں', sk: 'کیا میں اندر آ سڳداں', en: 'May I come in?' },
  { ur: 'ایک منٹ رکیں', sk: 'ہک منٹ رُکو', en: 'Just a moment, please.' },
  { ur: 'مجھے فون کریں', sk: 'میکوں فون کرو', en: 'Give me a call.' },
  { ur: 'میں راستے میں ہوں', sk: 'میں رستے اِچ ہاں', en: "I'm on my way." },
  { ur: 'یہ کہاں ہے', sk: 'ایہ کتھاں اے', en: 'Where is this?' },
  { ur: 'مجھے مدد چاہیے', sk: 'میکوں مدد چاہیدی اے', en: 'I need some help.' },
  { ur: 'کوئی مسئلہ نہیں', sk: 'کوئی مسئلہ کائنی', en: 'That is not a problem.' },
  { ur: 'آپ کیسے ہیں', sk: 'تُساں کیویں ہِیں', en: 'How are you doing?' },
  { ur: 'کیسے ہیں آپ', sk: 'کیویں ہِیں تُساں', en: 'How are you?' },
  { ur: 'کیسے ہو تم', sk: 'کیویں ہِیوے تُساں', en: 'How are you?' },
  { ur: 'السلام علیکم', sk: 'السلام علیکم', en: 'Hello! How are you?' },
  { ur: 'اسلام علیکم', sk: 'اسلام علیکم', en: 'Hello! How are you?' },
  { ur: 'سلام علیکم', sk: 'سلام علیکم', en: 'Hello! How are you?' },
  { ur: 'السلام علیکم ورحمۃ اللہ', sk: 'السلام علیکم', en: 'Hello! How are you?' },
  { ur: 'میں ٹھیک ہوں شکریہ', sk: 'میں ٹھیک ہاں شکریہ', en: "I'm good, thanks." },
  // Everyday sentences people actually say, kept natural rather than literal.
  { ur: 'میں نے آج صبح ناشتہ کیا', sk: 'میں اڄ سویرے ناشتہ کیتا', en: 'I had breakfast this morning.' },
  { ur: 'میں ناشتہ کر رہا ہوں', sk: 'میں ناشتہ کریندا پیاں', en: "I'm having breakfast." },
  { ur: 'میں نے دوپہر میں کھانا کھایا', sk: 'میں ڈیہاݨے کھاݨاں کھادا', en: 'I had lunch today.' },
  { ur: 'میں نے کل بازار سے سبزیاں خریدیں', sk: 'میں کل بزار تُوں سبزیاں خریدیاں', en: 'I bought vegetables from the market yesterday.' },
  { ur: 'میرا بھائی گھر پر ہے', sk: 'میݙا بھرا گھر تے اے', en: 'My brother is at home.' },
  { ur: 'میرا بھائی گھر پر نہیں ہے', sk: 'میݙا بھرا گھر تے کائنی', en: "My brother isn't at home." },
  { ur: 'وہ کہاں گیا ہے', sk: 'اوہ کُݨیں ڳیا اے', en: 'Where did he go?' },
  { ur: 'وہ ابھی گیا ہے', sk: 'اوہ ہلے ڳیا اے', en: 'He just left.' },
  { ur: 'میں ابھی آ رہا ہوں', sk: 'میں ہلے آندا پیاں', en: "I'm on my way." },
  { ur: 'مجھے چائے چاہیے', sk: 'میکوں چاء چاہیدی اے', en: "I'd like some tea." },
  { ur: 'مجھے کھانا چاہیے', sk: 'میکوں کھاݨاں چاہیدا اے', en: 'I want some food.' },
  { ur: 'میں دفتر میں ہوں', sk: 'میں دفتر اِچ ہاں', en: "I'm at the office." },
  { ur: 'میں گھر پر ہوں', sk: 'میں گھر تے ہاں', en: "I'm at home." },
  { ur: 'تم کہاں ہو', sk: 'تُساں کُݨیں ہِیوے', en: 'Where are you?' },
  { ur: 'میں ٹھیک ہوں', sk: 'میں ٹھیک ہاں', en: "I'm fine." },
  { ur: 'میں بہت مصروف ہوں', sk: 'میں ٻہوں رُجھیا ہویا ہاں', en: "I'm very busy." },
  { ur: 'کل میں دفتر نہیں گیا', sk: 'کل میں دفتر نئیں ڳیا', en: "I didn't go to the office yesterday." },
  { ur: 'میرے پاس وقت نہیں ہے', sk: 'میݙے کول ویلھا کائنی', en: "I don't have time." },
  { ur: 'کیا آپ نے کھانا کھایا', sk: 'کیا تُساں کھاݨاں کھادا', en: 'Have you eaten?' },
  { ur: 'میری مدد کریں', sk: 'میݙی مدد کرو', en: 'Please help me.' },
  { ur: 'میں سمجھ نہیں سکتا', sk: 'میں سمجھ نئیں سڳدا', en: "I don't understand." },
  { ur: 'مجھے دیر ہو گئی', sk: 'میکوں دیر تھی ڳئی', en: "I'm running late." },
  { ur: 'یہ کتنا ہے', sk: 'ایہ کینیں دا اے', en: 'How much is this?' },
  { ur: 'دوبارہ بتائیں', sk: 'ولا ݙسو', en: 'Could you tell me again?' },
  { ur: 'مجھے اردو نہیں آتی', sk: 'میکوں اردو نئیں آندی', en: "I don't speak Urdu." },
  { ur: 'کتنی دیر لگے گی', sk: 'کِنّی دیر لڳسی', en: 'How long will it take?' },
  { ur: 'یہ کہاں ملے گا', sk: 'ایہ کُݨیں مِلسی', en: 'Where can I get this?' },
  { ur: 'میں آج فارغ ہوں', sk: 'میں اڄ فارغ آں', en: "I'm free today." },
  { ur: 'ذرا دیر میں آؤں گا', sk: 'ذرا دیر نال آساں', en: "I'll come a bit later." },
  { ur: 'آپ کا دن کیسا گزرا', sk: 'تُہاݙا ݙینہ کیویں لنگھیا', en: 'How was your day?' },
  { ur: 'مجھے نیند آ رہی ہے', sk: 'میکوں نیند آندی پئی اے', en: "I'm feeling sleepy." },
  { ur: 'میں تھکا ہوا ہوں', sk: 'میں تھکیا ہویا ہاں', en: "I'm tired." },
  { ur: 'میں بہت تھکا ہوا ہوں', sk: 'میں ٻہوں تھکیا ہویا ہاں', en: "I'm really tired." },
  { ur: 'میں بھوکا ہوں', sk: 'میں بُکھا ہاں', en: "I'm hungry." },
  { ur: 'میں پیاسا ہوں', sk: 'میں تریہایا ہاں', en: "I'm thirsty." },
  { ur: 'میں خوش ہوں', sk: 'میں خوش ہاں', en: "I'm happy." },
  { ur: 'میں اداس ہوں', sk: 'میں اداس ہاں', en: "I'm sad." },
  { ur: 'آپ کا شکریہ', sk: 'تُہاݙا شکریہ', en: 'Thank you.' },
  { ur: 'تم کیسے ہو', sk: 'تُساں کیویں ہِیوے', en: 'How are you?' },
  { ur: 'میں آپ سے ملنا چاہتا ہوں', sk: 'میں تُساں نال مِلݨ چاہنداں', en: "I'd like to meet you." },
  { ur: 'میں نے یہ کتاب پڑھی', sk: 'میں ایہ کتاب پڑھی', en: 'I read this book.' },
  { ur: 'میں نے کھانا کھایا', sk: 'میں کھاݨاں کھادا', en: 'I ate.' },
  { ur: 'میں نے چائے پی', sk: 'میں چاء پیتی', en: 'I had tea.' },
  { ur: 'آپ کہاں رہتے ہیں', sk: 'تُساں کُݨیں رہندے ہِیوے', en: 'Where do you live?' },
  { ur: 'میں لاہور میں رہتا ہوں', sk: 'میں لہور اِچ رہنداں', en: 'I live in Lahore.' },
  { ur: 'میں آج مصروف ہوں', sk: 'میں اڄ رُجھیا ہویا ہاں', en: "I'm busy today." },
  { ur: 'یہ میرا گھر ہے', sk: 'ایہ میݙا گھر اے', en: 'This is my home.' },
  { ur: 'وہ میرے دوست ہیں', sk: 'اوہ میݙے سنگتی ہِن', en: 'He is my friend.' },
  { ur: 'وہ کتھاں ویندا پئے', sk: 'اوہ کُݨیں ویندا پئے', en: "Where's he going?" }
];

function freshBank() {
  return { ur: new Map(), sk: new Map() };
}

const BANK = (() => {
  const bank = freshBank();
  const add = (lang, key, value) => {
    const k = normalize(key);
    if (!k || !value || !value.en) return;
    if (!bank[lang].has(k)) bank[lang].set(k, value);
  };
  for (const p of EXTRA_PHRASES) {
    add('ur', p.ur, { en: p.en, alt: p.alt || [], tag: 'everyday' });
    if (p.sk) add('sk', p.sk, { en: p.en, alt: p.alt || [], tag: 'everyday' });
  }
  for (const lesson of CORE_LESSONS) {
    for (const s of lesson.sentences) {
      add('ur', s.ur, { en: s.en, alt: [], tag: 'course' });
      add('sk', s.sk, { en: s.en, alt: [], tag: 'course' });
    }
  }
  for (const d of DIALOGUES) {
    for (const line of d.lines) {
      add('ur', line.ur, { en: line.en, alt: [], tag: 'dialogue' });
      add('sk', line.sk, { en: line.en, alt: [], tag: 'dialogue' });
    }
  }
  return bank;
})();

export function bankSize() {
  return { ur: BANK.ur.size, sk: BANK.sk.size };
}

// Unique English sentences in the phrase bank, used to offer a human recording
// for every everyday phrase the translator can produce.
export function bankEnglish() {
  const seen = new Set();
  const out = [];
  for (const bank of [BANK.ur, BANK.sk]) {
    for (const value of bank.values()) {
      const en = String(value?.en || '').trim();
      if (!en || seen.has(en)) continue;
      seen.add(en);
      out.push({ en, tag: value.tag || 'everyday' });
    }
  }
  return out;
}

// ---------------------------------------------------------------- productive patterns
function splitObj(words, map) {
  // Greedy longest-match lookup of an object phrase against a dictionary + verb map.
  const out = [];
  let i = 0;
  while (i < words.length) {
    let matched = false;
    for (let len = Math.min(4, words.length - i); len >= 1; len--) {
      const chunk = words.slice(i, i + len).join(' ');
      if (map[chunk]) {
        out.push(map[chunk]);
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out.push(null);
      i += 1;
    }
  }
  return out;
}

function objectPhrase(words, lang) {
  const dict = lang === 'sk' ? WORDS_SK : WORDS_UR;
  const pieces = splitObj(words, dict).filter(Boolean);
  if (!pieces.length) return null;
  return pieces.join(' ').replace(/\bthe the\b/g, 'the');
}

// Past-tense verbs, so "میں نے چائے پی" becomes "I drank tea." not a word list.
const PAST_UR = {
  کھایا: 'ate', کھائی: 'ate', پی: 'drank', پیا: 'drank', پڑھا: 'read', پڑھی: 'read',
  دیکھا: 'saw', دیکھی: 'saw', کیا: 'did', کی: 'did', لکھا: 'wrote', لکھی: 'wrote',
  خریدا: 'bought', خریدی: 'bought', سنا: 'heard', سنی: 'heard', بولا: 'said', بولی: 'said',
  بنایا: 'made', لایا: 'brought', رکھا: 'kept', دھویا: 'washed', سویا: 'slept',
  گیا: 'went', گئی: 'went', آیا: 'came', آئی: 'came', دیا: 'gave', لیا: 'took', بیچا: 'sold'
};

const PAST_SK = {
  کھادا: 'ate', کھادی: 'ate', پیتا: 'drank', پی: 'drank', پڑھیا: 'read', ݙٹھا: 'saw',
  کیتا: 'did', کیتی: 'did', لکھیا: 'wrote', خریدیا: 'bought', سُݨیا: 'heard', آکھیا: 'said',
  بݨایا: 'made', آندا: 'brought', رکھیا: 'kept', دھوتا: 'washed', سمہیا: 'slept',
  ڳیا: 'went', ڳئی: 'went', آیا: 'came', ݙتا: 'gave', گھدا: 'took', ویچیا: 'sold'
};

const TIME_WORDS = {
  آج: 'today', اڄ: 'today', کل: 'yesterday', صبح: 'this morning', سویر: 'this morning',
  شام: 'this evening', رات: 'last night', دوپہر: 'this afternoon', ڈیہاݨاں: 'this afternoon',
  ابھی: 'just now', ہلے: 'just now'
};

const CITIES_UR = {
  لاہور: 'Lahore', کراچی: 'Karachi', ملتان: 'Multan', اسلام_آباد: 'Islamabad',
  فیصل_آباد: 'Faisalabad', پشاور: 'Peshawar', کوئٹہ: 'Quetta', بہاولپور: 'Bahawalpur',
  سکھر: 'Sukkur', حیدرآباد: 'Hyderabad', راولپنڈی: 'Rawalpindi', گوجرانوالہ: 'Gujranwala'
};

const CITIES_SK = {
  لہور: 'Lahore', کراچی: 'Karachi', ملتان: 'Multan', اسلام_آباد: 'Islamabad',
  فیصل_آباد: 'Faisalabad', پشاور: 'Peshawar', کوئٹہ: 'Quetta', بہاولپور: 'Bahawalpur',
  سکھر: 'Sukkur', حیدرآباد: 'Hyderabad', راولپنڈی: 'Rawalpindi', گوجرانوالہ: 'Gujranwala'
};

function timePhrase(list) {
  if (!list.length) return '';
  const set = new Set(list);
  if (set.has('today') && set.has('this morning')) return 'this morning';
  if (set.has('yesterday') && set.has('this morning')) return 'yesterday morning';
  if (set.has('today') && set.has('this evening')) return 'this evening';
  if (set.has('today') && set.has('this afternoon')) return 'this afternoon';
  return list.join(' ');
}

const PATTERNS = {
  ur: [
    {
      re: /^میں (.*) جا رہا ہوں$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `I'm going to ${obj}.` : null;
      }
    },
    {
      re: /^میں (.*) رہا ہوں$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[1].endsWith(v)) || null;
        if (!verb) return null;
        const obj = objectPhrase(normalize(m[1].slice(0, m[1].length - verb.length)).split(' ').filter(Boolean), 'ur');
        const g = gerund(VERB_UR[verb]);
        return obj ? `I'm ${g} ${obj}.` : `I'm ${g}.`;
      }
    },
    {
      re: /^میں (.*) رہی ہوں$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[1].endsWith(v)) || null;
        if (!verb) return null;
        return `I'm ${gerund(VERB_UR[verb])}.`;
      }
    },
    {
      re: /^ہم (.*) رہے ہیں$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[1].endsWith(v)) || null;
        return verb ? `We're ${gerund(VERB_UR[verb])}.` : null;
      }
    },
    {
      re: /^(وہ) (.*) رہا ہے$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[2].endsWith(v)) || null;
        return verb ? `He's ${gerund(VERB_UR[verb])}.` : null;
      }
    },
    {
      re: /^(وہ) (.*) رہی ہے$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[2].endsWith(v)) || null;
        return verb ? `She's ${gerund(VERB_UR[verb])}.` : null;
      }
    },
    {
      re: /^مجھے (.*) جانا ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `I have to go to ${obj.replace(/^the /, 'the ')}.` : null;
      }
    },
    {
      re: /^مجھے (.*) کرنا ہے$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[1].startsWith(v)) || null;
        if (!verb) return null;
        const rest = objectPhrase(m[1].slice(verb.length).split(' ').filter(Boolean), 'ur');
        const base = VERB_UR[verb];
        return rest ? `I have to ${base} ${rest}.` : `I have to ${base} it.`;
      }
    },
    {
      re: /^مجھے (.*) چاہیے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `I'd like ${obj}, please.` : null;
      }
    },
    {
      re: /^(.*) کہاں ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `Where is ${obj}?` : null;
      }
    },
    {
      re: /^(.*) کتنا ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `How much is ${obj}?` : null;
      }
    },
    {
      re: /^کیا آپ (.*) سکتے ہیں$/,
      build: (m) => {
        const verb = Object.keys(VERB_UR).find((v) => m[1].startsWith(v)) || null;
        if (!verb) return null;
        const rest = objectPhrase(m[1].slice(verb.length).split(' ').filter(Boolean), 'ur');
        return rest ? `Could you ${VERB_UR[verb]} ${rest}?` : `Could you ${VERB_UR[verb]}?`;
      }
    },
    {
      re: /^میں نے (.*) (کھایا|کھائی|پی|پیا|پڑھا|پڑھی|دیکھا|دیکھی|کیا|کی|لکھا|لکھی|خریدا|خریدی|سنا|سنی|بولا|بولی|بنایا|لایا|رکھا|دھویا|سویا|گیا|گئی|آیا|آئی|دیا|لیا|بیچا)$/,
      build: (m) => {
        const parts = m[1].split(' ').filter(Boolean);
        const when = [];
        const objWords = [];
        for (const w of parts) {
          if (TIME_WORDS[w]) when.push(TIME_WORDS[w]);
          else objWords.push(w);
        }
        if (objWords.some((w) => !WORDS_UR[w])) return null;
        const verb = PAST_UR[m[2]];
        const obj = objWords.length ? objectPhrase(objWords, 'ur') : null;
        const tail = timePhrase(when) ? ` ${timePhrase(when)}` : '';
        if (!obj) return `I ${verb}${tail}.`;
        if (verb === 'ate' && obj === 'food') return `I ate${tail}.`;
        return `I ${verb} ${obj}${tail}.`;
      }
    },
    {
      re: /^(آپ|تم) کہاں رہتے (ہیں|ہو)$/,
      build: () => 'Where do you live?'
    },
    {
      re: /^میں ([^\s]+) میں رہتا ہوں$/,
      build: (m) => (CITIES_UR[m[1]] ? `I live in ${CITIES_UR[m[1]]}.` : null)
    },
    {
      re: /^میں ([^\s]+) سے ہوں$/,
      build: (m) => (CITIES_UR[m[1]] ? `I'm from ${CITIES_UR[m[1]]}.` : null)
    },
    {
      re: /^میں (آج|کل|ابھی) مصروف ہوں$/,
      build: (m) => `I'm busy ${TIME_WORDS[m[1]]}.`
    },
    {
      re: /^(یہ|وہ) (میرا|میری|میرے) (.*) ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[3].split(' ').filter(Boolean), 'ur');
        if (!obj) return null;
        return m[1] === 'یہ' ? `This is my ${obj}.` : `That is my ${obj}.`;
      }
    },
    {
      re: /^(.*) کیسے (ہیں|ہو)$/,
      build: (m) => (m[1].trim() ? `How is ${objectPhrase(m[1].split(' ').filter(Boolean), 'ur') || m[1]} doing?` : 'How are you?')
    },
    {
      // "میں کل بازار گیا" — went somewhere, with an optional time word.
      re: /^(میں|ہم) (کل |آج |پرسوں )?(.*) (گیا|گئی|گئے)$/,
      build: (m) => {
        const obj = objectPhrase(m[3].split(' ').filter(Boolean), 'ur');
        if (!obj) return null;
        const place = CITIES_UR[obj] || obj;
        const verb = m[1] === 'ہم' || m[4] === 'گئے' ? 'We went' : 'I went';
        const to = place === 'home' ? '' : ' to ';
        const when = m[2] === 'کل ' ? ' yesterday' : m[2] === 'آج ' ? ' today' : m[2] === 'پرسوں ' ? ' the day before yesterday' : '';
        return `${verb}${to}${place}${when}.`;
      }
    },
    {
      // "میں بازار جاتا ہوں" — the everyday habit.
      re: /^میں (.*) (جاتا|جاتی) ہوں$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        if (!obj) return null;
        return obj === 'home' ? 'I go home.' : `I go to ${CITIES_UR[obj] || obj}.`;
      }
    },
    {
      re: /^یہ کیا ہے$/,
      build: () => 'What is this?'
    },
    {
      re: /^وہ کیا ہے$/,
      build: () => 'What is that?'
    },
    {
      re: /^یہ کون ہے$/,
      build: () => 'Who is this?'
    },
    {
      re: /^وہ کون ہے$/,
      build: () => 'Who is that?'
    },
    {
      re: /^یہ (.*) (میرا|میری|میرے) ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `This ${obj} is mine.` : null;
      }
    },
    {
      re: /^وہ (.*) (میرا|میری|میرے) ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `That ${obj} is mine.` : null;
      }
    },
    {
      re: /^کیا (.*) ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `Is ${obj} there?` : null;
      }
    },
    {
      re: /^(.*) نہیں ہے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'ur');
        return obj ? `${obj} isn't there.` : null;
      }
    }
  ],
  sk: [
    {
      re: /^میں (.*) ویندا پیاں$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `I'm going to ${obj}.` : null;
      }
    },
    {
      re: /^میں (.*) پیاں$/,
      build: (m) => {
        const verb = Object.keys(VERB_SK).find((v) => m[1].endsWith(v)) || null;
        return verb ? `I'm ${gerund(VERB_SK[verb])}.` : null;
      }
    },
    {
      re: /^میکوں (.*) ونڄݨا اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `I have to go to ${obj}.` : null;
      }
    },
    {
      re: /^میکوں (.*) کرݨا اے$/,
      build: (m) => {
        const verb = Object.keys(VERB_SK).find((v) => m[1].startsWith(v)) || null;
        if (!verb) return null;
        const rest = objectPhrase(m[1].slice(verb.length).split(' ').filter(Boolean), 'sk');
        return rest ? `I have to ${VERB_SK[verb]} ${rest}.` : `I have to ${VERB_SK[verb]} it.`;
      }
    },
    {
      re: /^میکوں (.*) چاہیدا اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `I'd like ${obj}, please.` : null;
      }
    },
    {
      re: /^میکوں (.*) چاہیدی اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `I'd like ${obj}, please.` : null;
      }
    },
    {
      re: /^(.*) کتھاں اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `Where is ${obj}?` : null;
      }
    },
    {
      re: /^(.*) کینیں دا اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `How much is ${obj}?` : null;
      }
    },
    {
      re: /^کیا تُساں (.*) سڳدے ہِیوے$/,
      build: (m) => {
        const verb = Object.keys(VERB_SK).find((v) => m[1].startsWith(v)) || null;
        if (!verb) return null;
        const rest = objectPhrase(m[1].slice(verb.length).split(' ').filter(Boolean), 'sk');
        return rest ? `Could you ${VERB_SK[verb]} ${rest}?` : `Could you ${VERB_SK[verb]}?`;
      }
    },
    {
      re: /^میں (.*) (کھادا|کھادی|پیتا|پی|پڑھیا|ݙٹھا|کیتا|کیتی|لکھیا|خریدیا|سُݨیا|آکھیا|بݨایا|آندا|رکھیا|دھوتا|سمہیا|ڳیا|ڳئی|آیا|ݙتا|گھدا|ویچیا)$/,
      build: (m) => {
        const parts = m[1].split(' ').filter(Boolean);
        const when = [];
        const objWords = [];
        for (const w of parts) {
          if (TIME_WORDS[w]) when.push(TIME_WORDS[w]);
          else objWords.push(w);
        }
        if (objWords.some((w) => !WORDS_SK[w])) return null;
        const verb = PAST_SK[m[2]];
        const obj = objWords.length ? objectPhrase(objWords, 'sk') : null;
        const tail = timePhrase(when) ? ` ${timePhrase(when)}` : '';
        if (!obj) return `I ${verb}${tail}.`;
        if (verb === 'ate' && obj === 'food') return `I ate${tail}.`;
        return `I ${verb} ${obj}${tail}.`;
      }
    },
    {
      re: /^(تُساں|تساں) کُݨیں رہندے (ہِیوے|او)$/,
      build: () => 'Where do you live?'
    },
    {
      re: /^میں ([^\s]+) اِچ رہنداں$/,
      build: (m) => (CITIES_SK[m[1]] ? `I live in ${CITIES_SK[m[1]]}.` : null)
    },
    {
      re: /^(ایہ|اوہ) (میݙا|میݙی|میݙے) (.*) اے$/,
      build: (m) => {
        const obj = objectPhrase(m[3].split(' ').filter(Boolean), 'sk');
        if (!obj) return null;
        return m[1] === 'ایہ' ? `This is my ${obj}.` : `That is my ${obj}.`;
      }
    },
    {
      re: /^ایہ کیا اے$/,
      build: () => 'What is this?'
    },
    {
      re: /^اوہ کیا اے$/,
      build: () => 'What is that?'
    },
    {
      re: /^ایہ کون اے$/,
      build: () => 'Who is this?'
    },
    {
      re: /^ایہ (.*) (میݙا|میݙی|میݙے) اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `This ${obj} is mine.` : null;
      }
    },
    {
      re: /^(.*) نئیں اے$/,
      build: (m) => {
        const obj = objectPhrase(m[1].split(' ').filter(Boolean), 'sk');
        return obj ? `${obj} isn't there.` : null;
      }
    }
  ]
};

// ---------------------------------------------------------------- gloss fallback
const GLOSS_EXTRA_UR = {
  میں: 'I', ہم: 'we', آپ: 'you', تم: 'you', وہ: 'he', یہ: 'this', نے: '', کو: 'to',
  کا: 'of', کی: 'of', کے: 'of', ہے: 'is', ہیں: 'are', تھا: 'was', تھی: 'was', تھے: 'were',
  اور: 'and', لیکن: 'but', بہت: 'very', تھوڑا: 'a little', نہیں: 'not', کیا: 'what',
  کیوں: 'why', کب: 'when', کہاں: 'where', کون: 'who', سب: 'all', بھی: 'also', تو: 'so',
  پر: 'on', میں_میں: 'in', سے: 'from', تک: 'until', ساتھ: 'with', لیے: 'for', ہو: 'be'
};

const GLOSS_EXTRA_SK = {
  میں: 'I', اساں: 'we', تُساں: 'you', اوہ: 'he', ایہ: 'this', کوں: 'to', دا: 'of',
  دی: 'of', دے: 'of', اے: 'is', ہِن: 'are', ہئی: 'was', ہا: 'was', تے: 'and', پر: 'but',
  ٻہوں: 'very', ذرا: 'a little', نئیں: 'not', کیا: 'what', کیوں: 'why', کݙاں: 'when',
  کتھاں: 'where', کون: 'who', سب: 'all', وی: 'also', نال: 'with', کیتے: 'for', تُوں: 'from'
};

function gloss(words, lang) {
  const dict = lang === 'sk'
    ? { ...WORDS_SK, ...ADJ_SK, ...GLOSS_EXTRA_SK }
    : { ...WORDS_UR, ...ADJ_UR, ...GLOSS_EXTRA_UR };
  const nouns = lang === 'sk' ? WORDS_SK : WORDS_UR;
  const adjs = lang === 'sk' ? ADJ_SK : ADJ_UR;

  let unknown = 0;
  const mapped = words.map((w, idx) => {
    // "میں" is "I" as the first word and "in" after a noun ("وہ دفتر میں ہے").
    if (lang !== 'sk' && w === 'میں' && idx > 0) return { word: 'in', known: true, type: 'other' };
    if (dict[w]) return { word: dict[w], known: true, type: nouns[w] ? 'noun' : adjs[w] ? 'adj' : 'other' };
    const verbKey = Object.keys(lang === 'sk' ? VERB_SK : VERB_UR).find((v) => w === v || w === v + 'ا' || w === v + 'ݨا');
    if (verbKey) {
      const base = (lang === 'sk' ? VERB_SK : VERB_UR)[verbKey];
      return { word: base, known: true, type: 'verb' };
    }
    unknown += 1;
    return { word: null, known: false, type: 'unknown' };
  });

  const knownRatio = mapped.length ? (mapped.length - unknown) / mapped.length : 0;
  return { mapped, unknown, knownRatio };
}

// Urdu and Saraiki put the verb last, so a word-by-word gloss ends as
// "he very happy is". When the sentence ends in a copula, rebuild it in normal
// English order: "He is very happy."
const COPULAS = new Set(['is', 'are', 'was', 'were']);
const PRONOUNS = new Set(['I', 'we', 'you', 'he', 'she', 'it', 'this', 'that', 'they']);
const PLACE_PREP = { on: 'at', in: 'in', from: 'from', to: 'to', with: 'with' };
const PLACE_NOUNS = new Set(['home', 'the office', 'the market', 'the shop', 'school', 'college', 'the hospital', 'the bank', 'the mosque', 'the stop']);
const FILLERS = new Set(['very', 'a little', 'also', 'not', 'all']);

// Only reorder shapes we are sure read correctly; anything else keeps the honest
// word-by-word draft instead of inventing a sentence.
function reorderCopula(mapped) {
  const words = mapped.filter((x) => x.word !== '');
  if (words.length < 3) return null;
  const copula = words[words.length - 1];
  if (!COPULAS.has(copula.word)) return null;
  const body = words.slice(0, -1);
  const subjLen = PRONOUNS.has(body[0].word) ? 1 : Math.min(2, body.length - 1);
  const subject = body.slice(0, subjLen).map((x) => x.word);
  const rest = body.slice(subjLen);
  const tail = [];
  for (let i = 0; i < rest.length; i += 1) {
    const cur = rest[i];
    const next = rest[i + 1];
    // "home on" (Urdu order) becomes "at home" (English order).
    if (next && PLACE_PREP[next.word] && PLACE_NOUNS.has(cur.word)) {
      const prep = cur.word === 'home' || cur.word === 'the office' ? 'at' : PLACE_PREP[next.word];
      tail.push(prep, cur.word);
      i += 1;
      continue;
    }
    if (cur.type === 'adj' || FILLERS.has(cur.word)) {
      tail.push(cur.word);
      continue;
    }
    return null;
  }
  if (!tail.length) return null;
  const sentence = [...subject, copula.word, ...tail].join(' ').replace(/\s+/g, ' ').trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
}

// Is this a word the dictionaries know? Used to spot a name at the edge of a sentence.
function isKnownWord(word, lang) {
  const dict = lang === 'sk'
    ? { ...WORDS_SK, ...ADJ_SK, ...GLOSS_EXTRA_SK }
    : { ...WORDS_UR, ...ADJ_UR, ...GLOSS_EXTRA_UR };
  if (dict[word]) return true;
  const verbs = lang === 'sk' ? VERB_SK : VERB_UR;
  return Boolean(Object.keys(verbs).find((v) => word === v || word === v + 'ا' || word === v + 'ݨا'));
}

const NAME_NOTE = {
  en: 'A name at the start was treated as a greeting, so it is not in the English line.',
  ur: 'شروع میں نام کو مخاطب سمجھا گیا، اس لیے وہ انگریزی جملے میں نہیں ہے۔',
  sk: 'شروع اِچ ناں کوں مخاطب سمجھیا ڳیا، ایں سانگے اوہ انگریزی جملے اِچ کائنی۔'
};

// ---------------------------------------------------------------- public API
export function translate(input, lang = 'ur', style = 'daily') {
  const text = normalize(input);
  if (!text) {
    return { ok: false, error: 'empty', message: { en: 'Please type or speak a sentence.', ur: 'مہربانی سے ایک جملہ لکھیں یا بولیں۔', sk: 'مہربانی نال ہک جملہ لکھو یا ٻولو۔' } };
  }
  const language = lang === 'sk' ? 'sk' : 'ur';
  const words = text.split(' ').filter(Boolean);

  const hit = BANK[language].get(text);
  if (hit) {
    return {
      ok: true,
      english: hit.en,
      alternatives: hit.alt || [],
      confidence: 'exact',
      source: hit.tag || 'phrase',
      lessonMatch: true,
      notes: []
    };
  }

  const clauses = text.split(/\s+(?:اور|تے)\s+/).filter((c) => c.trim().length > 1);
  if (clauses.length > 1) {
    const parts = [];
    for (const clause of clauses) {
      const sub = translate(clause, language, style);
      if (sub.ok) parts.push(sub.english.replace(/\.$/, ''));
    }
    if (parts.length === clauses.length) {
      return {
        ok: true,
        english: parts.join('. ') + '.',
        alternatives: [],
        confidence: 'exact',
        source: 'phrase',
        lessonMatch: true,
        notes: []
      };
    }
  }

  for (const pattern of PATTERNS[language]) {
    const m = text.match(pattern.re);
    if (!m) continue;
    const built = pattern.build(m);
    if (built) {
      return {
        ok: true,
        english: built,
        alternatives: [],
        confidence: 'pattern',
        source: 'grammar-pattern',
        lessonMatch: false,
        notes: [{
          en: 'Built from a grammar pattern. Adjust the wording if you need a different tone.',
          ur: 'یہ جملہ گرامر کے اصول پر بنا ہے۔ لہجہ بدلنا ہو تو الفاظ بدل لیں۔',
          sk: 'ایہ جملہ گرامر دے اصول تے بݨیا اے۔ لہجہ بدلݨا ہووے تاں لفظ بدل گھنو۔'
        }]
      };
    }
  }

  // "بلو، کیسے ہیں آپ؟" — a name at either edge should not block the sentence.
  // Only a taught phrase (exact bank hit) may take the name off, and never a verb
  // form: stripping "گیا" from "میں بازار گیا" would invent a broken sentence.
  const EDGE_NOT_NAME = new Set([
    'گیا', 'گئی', 'گئے', 'ہوں', 'ہیں', 'ہو', 'تھا', 'تھی', 'تھے', 'کر', 'کیا', 'رہا', 'رہی',
    'نے', 'کو', 'کا', 'کی', 'کے', 'سے', 'پر', 'جاتا', 'جاتی', 'آیا', 'آئی', 'دیا', 'دی', 'لیا', 'لی'
  ]);
  if (words.length > 2) {
    const edge = !isKnownWord(words[0], language) && !EDGE_NOT_NAME.has(words[0])
      ? 'start'
      : !isKnownWord(words[words.length - 1], language) && !EDGE_NOT_NAME.has(words[words.length - 1])
        ? 'end'
        : null;
    if (edge) {
      const rest = edge === 'start' ? words.slice(1).join(' ') : words.slice(0, -1).join(' ');
      const inner = translate(rest, language, style);
      if (inner.ok && inner.english && inner.confidence === 'exact') {
        const sentence = /^I(['’]|$)/.test(inner.english)
          ? inner.english
          : inner.english.charAt(0).toLowerCase() + inner.english.slice(1);
        return {
          ok: true,
          english: /^(hello|hey|hi)\b/i.test(sentence) ? inner.english : `Hey, ${sentence}`,
          alternatives: inner.alternatives || [],
          confidence: 'pattern',
          source: 'vocative',
          lessonMatch: false,
          notes: [NAME_NOTE]
        };
      }
    }
  }

  const g = gloss(words, language);
  const reordered = g.knownRatio >= 0.7 ? reorderCopula(g.mapped) : null;
  if (reordered) {
    return {
      ok: true,
      english: reordered,
      alternatives: [],
      confidence: 'approximate',
      source: 'word-order',
      lessonMatch: false,
      notes: [{
        en: 'Your words were put into normal English order. Read it once before you use it.',
        ur: 'آپ کے الفاظ کو عام انگریزی ترتیب میں رکھا گیا ہے۔ استعمال سے پہلے ایک بار پڑھ لیں۔',
        sk: 'تُہاݙے لفظ عام انگریزی ترتیب اِچ رکھے ڳئے ہِن۔ ورتݨ تُوں پہلے ہک واری پڑھ گھنو۔'
      }]
    };
  }
  if (g.knownRatio >= 0.7) {
    const englishWords = g.mapped.filter((x) => x.word !== '').map((x) => x.word);
    const draft = englishWords.join(' ').replace(/\s+/g, ' ').trim();
    return {
      ok: true,
      english: draft.charAt(0).toUpperCase() + draft.slice(1) + '.',
      alternatives: [],
      confidence: 'approximate',
      source: 'word-gloss',
      lessonMatch: false,
      notes: [{
        en: 'This is a word-by-word draft, not natural English. Use the suggested phrases below, or rebuild it from a taught pattern.',
        ur: 'یہ لفظ بہ لفظ خاکہ ہے، قدرتی انگریزی نہیں۔ نیچے دیے گئے جملے استعمال کریں یا سیکھے ہوئے ڈھانچے سے جملہ بنائیں۔',
        sk: 'ایہ لفظ بلفظ خاکہ اے، قدرتی انگریزی نئیں۔ تھلے ݙتے ڳئے جملے ورتو یا سِکھے ڈھانچے تُوں جملہ بݨاؤ۔'
      }]
    };
  }

  const suggestions = suggestPhrases(text, language);
  return {
    ok: false,
    error: 'unsupported',
    message: {
      en: 'This sentence is outside what the offline engine can phrase naturally. Try a shorter sentence, or pick a close phrase below.',
      ur: 'یہ جملہ آف لائن انجن قدرتی انداز میں نہیں بنا سکتا۔ چھوٹا جملہ لکھیں یا نیچے سے قریبی جملہ چنیں۔',
      sk: 'ایہ جملہ آف لائن انجن قدرتی انداز اِچ نئیں بݨا سڳدا۔ نکا جملہ لکھو یا تھلے تُوں نیڑلا جملہ چُݨو۔'
    },
    suggestions: suggestions.map((s) => ({ source: s.source, english: s.english })),
    confidence: 'none'
  };
}

export function suggestPhrases(input, lang = 'ur', limit = 5) {
  const text = normalize(input);
  if (!text) return [];
  const words = text.split(' ').filter((w) => w.length > 1);
  const bank = BANK[lang === 'sk' ? 'sk' : 'ur'];
  const scored = [];
  for (const [key, value] of bank.entries()) {
    let score = 0;
    for (const w of words) if (key.includes(w)) score += 1;
    if (score > 0) scored.push({ score, source: key, english: value.en, alt: value.alt || [] });
  }
  scored.sort((a, b) => b.score - a.score || a.source.length - b.source.length);
  return scored.slice(0, limit);
}
