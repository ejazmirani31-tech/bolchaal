// AI tutor: a patient English teacher the learner can talk to.
//
// Like the practice agent, this runs entirely on this server. There is no cloud
// model and no cost: the teaching comes from hand-written mini-lessons, a
// correction rulebook, a small word glossary and a conversational bank. It never
// invents facts and never pretends to be a live human — the UI says so.
//
// A reply always carries:
//   reply      the teacher's spoken line (English + Urdu + Saraiki)
//   heard      the English of an Urdu/Saraiki message, when there is one
//   correction what the learner said, the natural version, and why
//   lesson     a mini-lesson card (goal, three points, examples, task)
//   quiz       one question with options and an explanation
//   drill      a sentence to say aloud
//   question   the teacher's follow-up, so the conversation keeps moving
//   chips      quick replies the learner can tap

import { translate, normalize } from './translate.js';

export const TUTOR = {
  name: 'Miss Sana',
  title: { en: 'Your English teacher', ur: 'آپ کی انگریزی ٹیچر', sk: 'تُہاݙی انگریزی ٹیچر' },
  intro: {
    en: "Hi, I'm Sana. I'll teach you the English people actually speak — short, simple, no textbook. Tell me anything: what you did today, a sentence you want to say, or just say hello. If I don't know something, I'll tell you straight.",
    ur: 'السلام علیکم، میں ثنا ہوں۔ میں آپ کو وہ انگریزی سکھاؤں گی جو لوگ واقعی بولتے ہیں — چھوٹی، سیدھی، بغیر کتابی انداز۔ کچھ بھی بتائیں: آج کیا کیا، کون سا جملہ کہنا ہے، یا صرف سلام۔ اگر مجھے کوئی بات نہ آئے تو صاف بتا دوں گی۔',
    sk: 'السلام علیکم، میں ثناء ہاں۔ میں تُساں کوں اوہ انگریزی سِکھاواں جیہڑی لوک سچی مُچی ٻولدے ہِن — نِکّی، سدھی، کتابی انداز تُوں بغیر۔ کُجھ وی ݙسو: اڄ کیا کیتا، کُݨسا جملہ آکھݨا اے، یا صرف سلام۔ جے میکوں کوئی ڳالھ نہ آوے تاں صاف آکھ ݙیساں۔'
  }
};

export const TUTOR_LESSONS = [
  {
    id: 'greetings',
    title: { en: 'Saying hello', ur: 'سلام کرنا', sk: 'سلام کرݨ' },
    goal: {
      en: 'Say hello and ask how someone is, the way people really talk.',
      ur: 'لوگوں کی طرح سلام کریں اور حال پوچھیں۔',
      sk: 'لوکیں وانگوں سلام کرو تے حال پُچھو۔'
    },
    points: [
      {
        en: 'People say “Hi” or “Hey” far more than “Good morning”. Keep the formal one for offices and elders.',
        ur: 'لوگ “Good morning” سے زیادہ “Hi” یا “Hey” بولتے ہیں۔ رسمی انداز دفتر اور بڑوں کے لیے رکھیں۔',
        sk: 'لوک “Good morning” تُوں زیادہ “Hi” یا “Hey” آہدے ہِن۔ رسمی انداز دفتر تے وݙیں کیتے رکھو۔'
      },
      {
        en: 'One question is enough. “How’s it going?” means the same as “How are you?” — pick whichever feels easy.',
        ur: 'ایک سوال کافی ہے۔ “How’s it going?” کا مطلب وہی ہے جو “How are you?” کا — جو آسان لگے وہی بولیں۔',
        sk: 'ہک سوال کافی اے۔ “How’s it going?” دا مطلب اوہو ای اے جیہڑا “How are you?” دا — جیہڑا سوکھا لڳے اوہو ٻولو۔'
      },
      {
        en: 'Answer short, then ask back: “Good, thanks. You?” That one word keeps the talk alive.',
        ur: 'مختصر جواب دیں، پھر واپس پوچھیں: “Good, thanks. You?” ایک لفظ سے بات چلتی رہتی ہے۔',
        sk: 'مختصر جواب ݙیوو، ول واپس پُچھو: “Good, thanks. You?” ہک لفظ نال ڳالھ چلدی رہندی اے۔'
      }
    ],
    examples: [
      { en: "Hey, how's it going?", ur: 'ارے، کیسے چل رہا ہے؟', sk: 'اوئے، کیویں چلدا پئے؟' },
      { en: "Not bad, thanks. You?", ur: 'برا نہیں، شکریہ۔ آپ؟', sk: 'ماندا کائنی، شکریہ۔ تُساں؟' },
      { en: "Long time no see!", ur: 'بہت دن بعد ملے!', sk: 'ٻہوں ݙینہیں بعد مِلّے!' }
    ],
    task: {
      en: 'Now you try: say hello to me and ask how I’m doing.',
      ur: 'اب آپ کوشش کریں: مجھے سلام کریں اور حال پوچھیں۔',
      sk: 'ہُݨ تُساں کوشش کرو: میکوں سلام کرو تے حال پُچھو۔'
    },
    quiz: {
      prompt: { en: 'Which one sounds most natural to a friend?', ur: 'دوست سے کون سا جملہ زیادہ قدرتی لگتا ہے؟', sk: 'سنگتی نال کُݨسا جملہ زیادہ قدرتی لڳدا اے؟' },
      options: ['How do you do?', "Hey, how's it going?", 'I am fine and you are fine?'],
      answer: 1,
      why: {
        en: '“How do you do?” is very formal and old-fashioned. “Hey, how’s it going?” is what friends actually say.',
        ur: '“How do you do?” بہت رسمی اور پرانا انداز ہے۔ دوست اصل میں “Hey, how’s it going?” بولتے ہیں۔',
        sk: '“How do you do?” ٻہوں رسمی تے پرانا انداز اے۔ سنگتی اصل اِچ “Hey, how’s it going?” آہدے ہِن۔'
      }
    }
  },
  {
    id: 'introduce',
    title: { en: 'Introducing yourself', ur: 'اپنا تعارف', sk: 'آپݨا تعارف' },
    goal: {
      en: 'Give your name, your city and your work in three short sentences.',
      ur: 'تین چھوٹے جملوں میں اپنا نام، شہر اور کام بتائیں۔',
      sk: 'ترے نِکّے جملےآں اِچ آپݨا ناں، شہر تے کم ݙسو۔'
    },
    points: [
      {
        en: 'In speech, “I’m Ali” is normal. “My name is Ali” is fine too, just a little formal.',
        ur: 'بول چال میں “I’m Ali” عام ہے۔ “My name is Ali” بھی درست ہے، بس تھوڑا رسمی۔',
        sk: 'ڳالھ ٻول اِچ “I’m Ali” عام اے۔ “My name is Ali” وی درست اے، بس تھوڑا رسمی۔'
      },
      {
        en: 'Use “I’m from …” for your city: “I’m from Multan.” No “belong” needed.',
        ur: 'شہر کے لیے “I’m from …” بولیں: “I’m from Multan.” “Belong” کی ضرورت نہیں۔',
        sk: 'شہر کیتے “I’m from …” ٻولو: “I’m from Multan.” “Belong” دی لوڑ کائنی۔'
      },
      {
        en: 'For work, “I’m a teacher” or “I work at a shop” both sound natural. Say the job, not the duty.',
        ur: 'کام کے لیے “I’m a teacher” یا “I work at a shop” دونوں قدرتی ہیں۔ کام بتائیں، ڈیوٹی نہیں۔',
        sk: 'کم کیتے “I’m a teacher” یا “I work at a shop” ݙوہیں قدرتی ہِن۔ کم ݙسو، ڈیوٹی کائنی۔'
      }
    ],
    examples: [
      { en: "I'm Ali. I'm from Multan.", ur: 'میں علی ہوں۔ میں ملتان سے ہوں۔', sk: 'میں علی ہاں۔ میں ملتان تُوں ہاں۔' },
      { en: 'I work at a shop near the market.', ur: 'میں بازار کے قریب ایک دکان پر کام کرتا ہوں۔', sk: 'میں بزار دے نیڑے ہک دکان تے کم کرینداں۔' },
      { en: 'Nice to meet you.', ur: 'آپ سے مل کر خوشی ہوئی۔', sk: 'تُساں نال مِل کے خوشی تھئی۔' }
    ],
    task: {
      en: 'Tell me your name, your city and what you do — in English.',
      ur: 'مجھے اپنا نام، شہر اور کام انگریزی میں بتائیں۔',
      sk: 'میکوں آپݨا ناں، شہر تے کم انگریزی اِچ ݙسو۔'
    },
    quiz: {
      prompt: { en: 'How do you say it naturally?', ur: 'قدرتی انداز میں کیسے کہیں گے؟', sk: 'قدرتی انداز اِچ کیویں آکھسو؟' },
      options: ['I am belong to Multan.', "I'm from Multan.", 'My city is Multan in Pakistan country.'],
      answer: 1,
      why: {
        en: '“Belong” is not used like that, and “Pakistan country” is extra. “I’m from Multan” is enough.',
        ur: '“Belong” اس طرح نہیں بولا جاتا، اور “Pakistan country” زائد ہے۔ “I’m from Multan” کافی ہے۔',
        sk: '“Belong” ایویں نئیں ٻولیا ویندا، تے “Pakistan country” ودھیک اے۔ “I’m from Multan” کافی اے۔'
      }
    }
  },
  {
    id: 'questions',
    title: { en: 'Asking questions', ur: 'سوال پوچھنا', sk: 'سوال پُچھݨ' },
    goal: {
      en: 'Pick the right helper word: do / does for actions, am / is / are for states.',
      ur: 'صحیح مددگار لفظ چنیں: کام کے لیے do / does، حالت کے لیے am / is / are۔',
      sk: 'صحیح مددگار لفظ چُݨو: کم کیتے do / does، حالت کیتے am / is / are۔'
    },
    points: [
      {
        en: 'Action verb in the question? Use “do” or “does”: “Do you work here?” “Does he live nearby?”',
        ur: 'سوال میں کام والا فعل ہو؟ “do” یا “does” لگائیں: “Do you work here?” “Does he live nearby?”',
        sk: 'سوال اِچ کم آلا فعل ہووے؟ “do” یا “does” لاؤ: “Do you work here?” “Does he live nearby?”'
      },
      {
        en: 'State or feeling? Use “am / is / are”: “Are you tired?” “Is she your sister?”',
        ur: 'حالت یا احساس ہو؟ “am / is / are” لگائیں: “Are you tired?” “Is she your sister?”',
        sk: 'حالت یا احساس ہووے؟ “am / is / are” لاؤ: “Are you tired?” “Is she your sister?”'
      },
      {
        en: 'Never use both: “Do you are tired?” is wrong. Pick one helper, then the plain verb or word.',
        ur: 'دونوں کبھی نہ لگائیں: “Do you are tired?” غلط ہے۔ ایک مددگار چنیں، پھر سادہ فعل یا لفظ۔',
        sk: 'ݙوہیں کݙانہیں نہ لاؤ: “Do you are tired?” غلط اے۔ ہک مددگار چُݨو، ول سادہ فعل یا لفظ۔'
      }
    ],
    examples: [
      { en: 'Do you have a minute?', ur: 'کیا آپ کے پاس ایک منٹ ہے؟', sk: 'کیا تُہاݙے کول ہک منٹ اے؟' },
      { en: 'Are you coming with us?', ur: 'کیا آپ ہمارے ساتھ آ رہے ہیں؟', sk: 'کیا تُساں ساݙے نال آندے پئے او؟' },
      { en: "Where does he work?", ur: 'وہ کہاں کام کرتا ہے؟', sk: 'اوہ کُݨیں کم کریندا اے؟' }
    ],
    task: {
      en: 'Ask me two questions: one with “do”, one with “are”.',
      ur: 'مجھ سے دو سوال پوچھیں: ایک “do” کے ساتھ، ایک “are” کے ساتھ۔',
      sk: 'میکوں ݙو سوال پُچھو: ہک “do” نال، ہک “are” نال۔'
    },
    quiz: {
      prompt: { en: 'Which question is correct?', ur: 'کون سا سوال درست ہے؟', sk: 'کُݨسا سوال درست اے؟' },
      options: ['Do you are hungry?', 'Are you hungry?', 'You are hungry?'],
      answer: 1,
      why: {
        en: '“Hungry” is a state, so the helper is “are”. “Do you are” doubles the verb.',
        ur: '“Hungry” حالت ہے، اس لیے مددگار “are” ہے۔ “Do you are” میں فعل دو بار آ جاتا ہے۔',
        sk: '“Hungry” حالت اے، ایں سانگے مددگار “are” اے۔ “Do you are” اِچ فعل ݙو واری آ ویندا اے۔'
      }
    }
  },
  {
    id: 'past',
    title: { en: 'Talking about yesterday', ur: 'کل کا ذکر', sk: 'کل دی ڳالھ' },
    goal: {
      en: 'Tell someone what you did, using the simple past.',
      ur: 'سادہ ماضی میں بتائیں کہ آپ نے کیا کیا۔',
      sk: 'سادہ ماضی اِچ ݙسو جو تُساں کیا کیتا۔'
    },
    points: [
      {
        en: 'Most past verbs add “-ed”: worked, played, watched. Learn the common ones by ear: went, ate, saw, came, took.',
        ur: 'زیادہ تر فعل میں “-ed” لگتا ہے: worked, played, watched۔ عام والے کان سے یاد کریں: went, ate, saw, came, took۔',
        sk: 'زیادہ تر فعل اِچ “-ed” لڳدا اے: worked, played, watched۔ عام آلے کن نال یاد کرو: went, ate, saw, came, took۔'
      },
      {
        en: 'After “did” or “didn’t”, use the plain verb: “I didn’t go”, never “I didn’t went”.',
        ur: '“did” یا “didn’t” کے بعد سادہ فعل آتا ہے: “I didn’t go”، کبھی “I didn’t went” نہیں۔',
        sk: '“did” یا “didn’t” دے بعد سادہ فعل آندا اے: “I didn’t go”، کݙانہیں “I didn’t went” نئیں۔'
      },
      {
        en: 'Time words help: yesterday, last night, this morning, two days ago. Put them at the start or the end.',
        ur: 'وقت کے الفاظ مدد دیتے ہیں: yesterday, last night, this morning, two days ago۔ شروع یا آخر میں رکھیں۔',
        sk: 'ویلھے آلے لفظ مدد ݙیندے ہِن: yesterday, last night, this morning, two days ago۔ شروع یا اخیر اِچ رکھو۔'
      }
    ],
    examples: [
      { en: 'I went to the market yesterday.', ur: 'میں کل بازار گیا تھا۔', sk: 'میں کل بزار ڳیا ہم۔' },
      { en: 'We ate dinner at eight.', ur: 'ہم نے آٹھ بجے رات کا کھانا کھایا۔', sk: 'اساں اٹھ وڄے رات دا کھاݨاں کھادا۔' },
      { en: "I didn't sleep well last night.", ur: 'میں کل رات ٹھیک سے نہیں سو سکا۔', sk: 'میں کل رات ٹھیک نئیں سمہ سڳیاں۔' }
    ],
    task: {
      en: 'Tell me one thing you did yesterday.',
      ur: 'بتائیں کل آپ نے ایک کام کیا کیا۔',
      sk: 'ݙسو کل تُساں ہک کم کیا کیتا۔'
    },
    quiz: {
      prompt: { en: 'Which sentence is correct?', ur: 'کون سا جملہ درست ہے؟', sk: 'کُݨسا جملہ درست اے؟' },
      options: ["I didn't went to work.", "I didn't go to work.", "I not went to work."],
      answer: 1,
      why: {
        en: '“Didn’t” already shows the past, so the verb stays plain: “go”.',
        ur: '“Didn’t” خود ماضی بتا دیتا ہے، اس لیے فعل سادہ رہتا ہے: “go”۔',
        sk: '“Didn’t” آپ ماضی ݙس ݙیندا اے، ایں سانگے فعل سادہ رہندا اے: “go”۔'
      }
    }
  },
  {
    id: 'now',
    title: { en: 'Right now and next', ur: 'ابھی اور آگے', sk: 'ہُݨ تے اڳوں' },
    goal: {
      en: 'Say what is happening now, and what you are going to do next.',
      ur: 'بتائیں ابھی کیا ہو رہا ہے اور آگے کیا کرنے والے ہیں۔',
      sk: 'ݙسو ہُݨ کیا تھیندا پئے تے اڳوں کیا کرݨ آلے او۔'
    },
    points: [
      {
        en: 'Happening now: “am / is / are + verb-ing”. “I’m working.” “She’s waiting outside.”',
        ur: 'ابھی ہو رہا ہو: “am / is / are + verb-ing”۔ “I’m working.” “She’s waiting outside.”',
        sk: 'ہُݨ تھیندا پئے ہووے: “am / is / are + verb-ing”۔ “I’m working.” “She’s waiting outside.”'
      },
      {
        en: 'Plan for later: “going to”. “I’m going to visit my uncle tomorrow.”',
        ur: 'آگے کا ارادہ: “going to”۔ “I’m going to visit my uncle tomorrow.”',
        sk: 'اڳوں دا ارادہ: “going to”۔ “I’m going to visit my uncle tomorrow.”'
      },
      {
        en: 'Don’t say “I am go”. The “-ing” is what makes it “now”.',
        ur: '“I am go” نہ کہیں۔ “-ing” ہی “ابھی” کا مطلب دیتا ہے۔',
        sk: '“I am go” نہ آکھو۔ “-ing” ای “ہُݨ” دا مطلب ݙیندا اے۔'
      }
    ],
    examples: [
      { en: "I'm waiting for the bus.", ur: 'میں بس کا انتظار کر رہا ہوں۔', sk: 'میں بس دا انتظار کریندا پیاں۔' },
      { en: "She's cooking dinner.", ur: 'وہ رات کا کھانا پکا رہی ہے۔', sk: 'اوہ رات دا کھاݨاں پکا رہی اے۔' },
      { en: "We're going to meet at six.", ur: 'ہم چھ بجے ملنے والے ہیں۔', sk: 'اساں چھیں وڄے مِلݨ آلے ہِیں۔' }
    ],
    task: {
      en: 'Tell me what you are doing right now, then one plan for tomorrow.',
      ur: 'بتائیں ابھی کیا کر رہے ہیں، پھر کل کا ایک ارادہ۔',
      sk: 'ݙسو ہُݨ کیا کریندے پئے او، ول کل دا ہک ارادہ۔'
    },
    quiz: {
      prompt: { en: 'Pick the natural sentence.', ur: 'قدرتی جملہ چنیں۔', sk: 'قدرتی جملہ چُݨو۔' },
      options: ['I am go to office now.', "I'm going to the office now.", 'I going office now.'],
      answer: 1,
      why: {
        en: '“Going” needs “am”: “I’m going”. “I am go” is missing the “-ing”.',
        ur: '“Going” کے ساتھ “am” آتا ہے: “I’m going”۔ “I am go” میں “-ing” نہیں۔',
        sk: '“Going” نال “am” آندا اے: “I’m going”۔ “I am go” اِچ “-ing” کائنی۔'
      }
    }
  },
  {
    id: 'shopping',
    title: { en: 'Shopping and asking for things', ur: 'خریداری اور مانگنا', sk: 'خریداری تے منگݨ' },
    goal: {
      en: 'Ask a price, ask for something politely, and say no without being rude.',
      ur: 'قیمت پوچھیں، نرمی سے چیز مانگیں، اور شائستگی سے انکار کریں۔',
      sk: 'قیمت پُچھو، نرمی نال شے منگو، تے شائستگی نال انکار کرو۔'
    },
    points: [
      {
        en: '“How much is this?” is enough. “What’s the price?” also works.',
        ur: '“How much is this?” کافی ہے۔ “What’s the price?” بھی چل جاتا ہے۔',
        sk: '“How much is this?” کافی اے۔ “What’s the price?” وی چل ویندا اے۔'
      },
      {
        en: 'Asking for something: “Can I get two kilos of rice?” The “can I get” sounds friendly, not demanding.',
        ur: 'کچھ مانگنے کے لیے: “Can I get two kilos of rice?” “Can I get” دوستانہ لگتا ہے، حکم نہیں۔',
        sk: 'کُجھ منگݨ کیتے: “Can I get two kilos of rice?” “Can I get” دوستانہ لڳدا اے، حکم نئیں۔'
      },
      {
        en: 'Saying no: “No, thanks” or “I’ll think about it.” Never just “No” — it sounds cold.',
        ur: 'انکار: “No, thanks” یا “I’ll think about it.” صرف “No” نہ کہیں — سخت لگتا ہے۔',
        sk: 'انکار: “No, thanks” یا “I’ll think about it.” صرف “No” نہ آکھو — سخت لڳدا اے۔'
      }
    ],
    examples: [
      { en: 'How much is this shirt?', ur: 'یہ قمیض کتنی کی ہے؟', sk: 'ایہہ قمیض کِنّی دی اے؟' },
      { en: 'Can I get half a kilo?', ur: 'کیا مجھے آدھا کلو مل سکتا ہے؟', sk: 'کیا میکوں ادھا کلو مِل سڳدا اے؟' },
      { en: "That's too much. I'll think about it.", ur: 'یہ بہت زیادہ ہے۔ میں سوچ کر بتاؤں گا۔', sk: 'ایہہ ٻہوں زیادہ اے۔ میں سوچ کے ݙسساں۔' }
    ],
    task: {
      en: 'You are at my shop. Ask me the price of something, then say it is too expensive.',
      ur: 'آپ میری دکان پر ہیں۔ کسی چیز کی قیمت پوچھیں، پھر کہیں کہ بہت مہنگی ہے۔',
      sk: 'تُساں میݙی دکان تے او۔ کُجھ شے دی قیمت پُچھو، ول آکھو جو ٻہوں مہنگی اے۔'
    },
    quiz: {
      prompt: { en: 'Which one is polite?', ur: 'کون سا انداز شائستہ ہے؟', sk: 'کُݨسا انداز شائستہ اے؟' },
      options: ['Give me one kilo.', 'Can I get one kilo, please?', 'I want one kilo now.'],
      answer: 1,
      why: {
        en: '“Can I get … please?” is the friendly shop version. “Give me” sounds like an order.',
        ur: '“Can I get … please?” دکان کا دوستانہ انداز ہے۔ “Give me” حکم لگتا ہے۔',
        sk: '“Can I get … please?” دکان دا دوستانہ انداز اے۔ “Give me” حکم لڳدا اے۔'
      }
    }
  }
];

// ---------------------------------------------------------------- correction rulebook
// Each rule catches a mistake learners from Urdu/Saraiki make again and again.
const CORRECTIONS = [
  {
    re: /\bi\s+am\s+agree\b/i,
    fix: 'I agree',
    why: {
      en: '“Agree” is already a verb, so it does not take “am”.',
      ur: '“Agree” خود فعل ہے، اس کے ساتھ “am” نہیں آتا۔',
      sk: '“Agree” آپ فعل اے، ایندے نال “am” نئیں آندا۔'
    }
  },
  {
    re: /\bi\s+is\b/i,
    fix: 'I am',
    why: {
      en: 'With “I”, the verb is always “am”.',
      ur: '“I” کے ساتھ ہمیشہ “am” آتا ہے۔',
      sk: '“I” نال ہمیشہ “am” آندا اے۔'
    }
  },
  {
    re: /\b(he|she|it)\s+don'?t\b/i,
    fix: (m) => `${m[1]} doesn't`,
    why: {
      en: 'He, she and it take “doesn’t”, not “don’t”.',
      ur: 'he، she اور it کے ساتھ “doesn’t” آتا ہے، “don’t” نہیں۔',
      sk: 'he، she تے it نال “doesn’t” آندا اے، “don’t” نئیں۔'
    }
  },
  {
    re: /\bdidn'?t\s+(went|ate|saw|came|took|got|made|said|had|did|was|were)\b/i,
    fix: (m) => `didn't ${PAST_BASE(m[1])}`,
    why: {
      en: 'After “didn’t” the verb goes back to its plain form.',
      ur: '“didn’t” کے بعد فعل سادہ شکل میں آتا ہے۔',
      sk: '“didn’t” دے بعد فعل سادہ شکل اِچ آندا اے۔'
    }
  },
  {
    re: /\bdid\s+(\w+)\s+(went|ate|saw|came|took|got|made|said|had)\b/i,
    fix: (m) => `did ${m[1]} ${PAST_BASE(m[2])}`,
    why: {
      en: '“Did” carries the past, so the main verb stays plain: “did you go”.',
      ur: '“Did” ماضی بتا دیتا ہے، اس لیے اصل فعل سادہ رہتا ہے: “did you go”۔',
      sk: '“Did” ماضی ݙس ݙیندا اے، ایں سانگے اصل فعل سادہ رہندا اے: “did you go”۔'
    }
  },
  {
    re: /\bmore\s+(better|easier|faster|bigger|cheaper)\b/i,
    fix: (m) => m[1],
    why: {
      en: 'Words like “better” are already comparative — “more” is extra.',
      ur: '“better” جیسے الفاظ پہلے ہی موازنہ بتاتے ہیں — “more” زائد ہے۔',
      sk: '“better” جیہے لفظ پہلے ای موازنہ ݙیندے ہِن — “more” ودھیک اے۔'
    }
  },
  {
    re: /\bpeoples\b/i,
    fix: 'people',
    why: {
      en: '“People” is already plural. “Peoples” only means whole nations.',
      ur: '“People” خود جمع ہے۔ “Peoples” صرف پوری قوموں کے لیے آتا ہے۔',
      sk: '“People” آپ جمع اے۔ “Peoples” صرف پوریاں قوماں کیتے آندا اے۔'
    }
  },
  {
    re: /\bi\s+am\s+go\b/i,
    fix: "I'm going",
    why: {
      en: 'For something happening now, the verb needs “-ing”: “I’m going”.',
      ur: 'ابھی کے لیے فعل میں “-ing” لگتا ہے: “I’m going”۔',
      sk: 'ہُݨ کیتے فعل اِچ “-ing” لڳدا اے: “I’m going”۔'
    }
  },
  {
    re: /\bi\s+have\s+went\b/i,
    fix: 'I have gone',
    why: {
      en: 'After “have”, use the third form: gone, eaten, seen.',
      ur: '“have” کے بعد تیسری شکل آتی ہے: gone، eaten، seen۔',
      sk: '“have” دے بعد تریجھی شکل آندی اے: gone، eaten، seen۔'
    }
  },
  {
    re: /\bcan\s+able\s+to\b/i,
    fix: 'can',
    why: {
      en: '“Can” and “able to” mean the same thing. Use one.',
      ur: '“Can” اور “able to” کا مطلب ایک ہے۔ ایک ہی استعمال کریں۔',
      sk: '“Can” تے “able to” دا مطلب ہک اے۔ ہک ای ورتو۔'
    }
  },
  {
    re: /\bdiscuss\s+about\b/i,
    fix: 'discuss',
    why: {
      en: '“Discuss” already includes “about”: “discuss the plan”.',
      ur: '“Discuss” میں “about” شامل ہے: “discuss the plan”۔',
      sk: '“Discuss” اِچ “about” شامل اے: “discuss the plan”۔'
    }
  },
  {
    re: /\bi\s+am\s+having\s+(\d+)\s+years?\b/i,
    fix: (m) => `I'm ${m[1]} years old`,
    why: {
      en: 'Age uses “I am … years old”, not “having”.',
      ur: 'عمر کے لیے “I am … years old” آتا ہے، “having” نہیں۔',
      sk: 'عمر کیتے “I am … years old” آندا اے، “having” نئیں۔'
    }
  },
  {
    re: /\b(yesterday|last night|last week)\s+i\s+(go|eat|see|come|take|get|make|say|have)\b/i,
    fix: (m) => `${m[1]} I ${PAST_BASE(m[2], true)}`,
    why: {
      en: 'A past time word needs the past verb: “yesterday I went”.',
      ur: 'ماضی کے وقت کے ساتھ ماضی کا فعل آتا ہے: “yesterday I went”۔',
      sk: 'ماضی دے ویلھے نال ماضی دا فعل آندا اے: “yesterday I went”۔'
    }
  },
  {
    re: /\bhow\s+much\s+(rupees|years|time)\b/i,
    fix: (m) => (m[1] === 'time' ? 'what time' : m[1] === 'years' ? 'how old' : 'how much'),
    why: {
      en: '“How much rupees” is not used — just “how much” or “how much does it cost”.',
      ur: '“How much rupees” نہیں بولا جاتا — صرف “how much” یا “how much does it cost”۔',
      sk: '“How much rupees” نئیں ٻولیا ویندا — صرف “how much” یا “how much does it cost”۔'
    }
  }
];

const PAST_IRREGULAR = {
  go: 'went', eat: 'ate', see: 'saw', come: 'came', take: 'took', get: 'got',
  make: 'made', say: 'said', have: 'had', do: 'did', buy: 'bought', drink: 'drank',
  speak: 'spoke', sit: 'sat', run: 'ran', write: 'wrote', read: 'read', sleep: 'slept'
};
const BASE_OF = Object.fromEntries(Object.entries(PAST_IRREGULAR).map(([base, past]) => [past, base]));

function PAST_BASE(word, toPast = false) {
  const w = String(word || '').toLowerCase();
  if (toPast) return PAST_IRREGULAR[w] || `${w}ed`;
  return BASE_OF[w] || w;
}

// ---------------------------------------------------------------- word glossary
const GLOSSARY = [
  { en: 'water', ur: 'پانی', sk: 'پاݨی', example: 'Can I get some water?' },
  { en: 'food', ur: 'کھانا', sk: 'کھاݨاں', example: 'The food here is good.' },
  { en: 'money', ur: 'پیسے', sk: 'پیسے', example: "I don't have much money today." },
  { en: 'work', ur: 'کام', sk: 'کم', example: 'I have work in the morning.' },
  { en: 'time', ur: 'وقت', sk: 'ویلھا', example: "I don't have time right now." },
  { en: 'friend', ur: 'دوست', sk: 'سنگتی', example: "He's my friend from school." },
  { en: 'teacher', ur: 'استاد', sk: 'استاد', example: 'My teacher speaks slowly.' },
  { en: 'market', ur: 'بازار', sk: 'بزار', example: 'The market is close to my house.' },
  { en: 'doctor', ur: 'ڈاکٹر', sk: 'ڈاکٹر', example: 'I need to see a doctor.' },
  { en: 'help', ur: 'مدد', sk: 'مدد', example: 'Can you help me for a minute?' },
  { en: 'morning', ur: 'صبح', sk: 'سویر', example: 'I wake up early in the morning.' },
  { en: 'family', ur: 'خاندان', sk: 'خاندان', example: 'My family lives in Multan.' },
  { en: 'tea', ur: 'چائے', sk: 'چاء', example: 'Do you want tea or coffee?' },
  { en: 'bus', ur: 'بس', sk: 'بس', example: 'I take the bus to work.' },
  { en: 'happy', ur: 'خوش', sk: 'خوش', example: "I'm happy to hear that." },
  { en: 'tired', ur: 'تھکا ہوا', sk: 'تھکیا', example: "I'm tired after work." }
];

// ---------------------------------------------------------------- conversation bank
const CHAT = [
  {
    id: 'greeting',
    keys: ['hello', 'hi', 'hey', 'salam', 'assalam', 'good morning', 'good evening', 'how are you', "how's it going", 'how are you doing', 'how do you do', 'سلام', 'السلام علیکم', 'ہیلو', 'کیسے ہیں', 'کیسے ہو'],
    reply: {
      en: "Hello! Good to see you. Let's talk a little English today — no pressure.",
      ur: 'السلام علیکم! آپ کو دیکھ کر خوشی ہوئی۔ آج تھوڑی انگریزی بات کریں — کوئی دباؤ نہیں۔',
      sk: 'السلام علیکم! تُساں کوں ݙیکھ کے خوشی تھئی۔ اڄ تھوڑی انگریزی ڳالھ کریئے — کوئی دباؤ کائنی۔'
    },
    question: { en: 'How was your day so far?', ur: 'اب تک آپ کا دن کیسا رہا؟', sk: 'ہُݨ تئیں تُہاݙا ݙینہ کیویں رہیا؟' }
  },
  {
    id: 'name',
    keys: ['your name', 'who are you', "what's your name", 'آپ کا نام', 'تمہارا نام'],
    reply: {
      en: "I'm Sana. I teach spoken English here — I'm the tutor in this app, not a person on the internet.",
      ur: 'میں ثنا ہوں۔ میں یہاں بول چال کی انگریزی سکھاتی ہوں — میں اس ایپ کی ٹیچر ہوں، انٹرنیٹ پر کوئی انسان نہیں۔',
      sk: 'میں ثناء ہاں۔ میں اِتھاں ٻول چال دی انگریزی سِکھاواں — میں ایں ایپ دی ٹیچر ہاں، انٹرنیٹ تے کوئی انسان نئیں۔'
    },
    question: { en: 'What should I call you?', ur: 'میں آپ کو کیا کہوں؟', sk: 'میں تُساں کوں کیا آکھاں؟' }
  },
  {
    id: 'self-intro',
    keys: ['my name is', "i'm", 'i am', 'mera naam', 'mera nam', 'میرا نام'],
    reply: {
      en: 'Nice to meet you. That introduction worked — a name is the easiest first win.',
      ur: 'آپ سے مل کر خوشی ہوئی۔ تعارف کامیاب رہا — نام سب سے آسان پہلی کامیابی ہے۔',
      sk: 'تُساں نال مِل کے خوشی تھئی۔ تعارف کامیاب رہیا — ناں سبھ تُوں سوکھی پہلی کامیابی اے۔'
    },
    question: { en: 'Where are you from?', ur: 'آپ کہاں سے ہیں؟', sk: 'تُساں کُݨیں دے او؟' }
  },
  {
    id: 'fine',
    keys: ['i am fine', "i'm fine", 'i am good', "i'm good", 'i am ok', 'fine', 'ٹھیک ہوں', 'ٹھیک ہاں'],
    reply: {
      en: "Good to hear. And thank you for answering in English — that's the whole practice.",
      ur: 'سن کر اچھا لگا۔ اور انگریزی میں جواب دینے کا شکریہ — یہی تو مشق ہے۔',
      sk: 'سُݨ کے چنگا لڳا۔ تے انگریزی اِچ جواب ݙیوݨ دا شکریہ — ایہہ ای تاں مشق اے۔'
    },
    question: { en: 'What did you do today?', ur: 'آج آپ نے کیا کیا؟', sk: 'اڄ تُساں کیا کیتا؟' }
  },
  {
    id: 'work',
    keys: ['work', 'job', 'office', 'business', 'کام', 'نوکری', 'دفتر'],
    reply: {
      en: "Work talk is easy once you have three sentences ready: what you do, where you work, and how long you've been there.",
      ur: 'کام کی بات آسان ہے اگر تین جملے تیار ہوں: کیا کرتے ہیں، کہاں کام کرتے ہیں، اور کتنے عرصے سے۔',
      sk: 'کم دی ڳالھ سوکھی اے جے ترے جملے تیار ہووِن: کیا کریندے او، کُݨیں کم کریندے او، تے کِنّی دیر تُوں۔'
    },
    question: { en: 'So — what do you do?', ur: 'تو بتائیں — آپ کیا کرتے ہیں؟', sk: 'تاں ݙسو — تُساں کیا کریندے او؟' }
  },
  {
    id: 'study',
    keys: ['study', 'student', 'school', 'college', 'class', 'پڑھائی', 'سکول', 'کالج'],
    reply: {
      en: "Nice. For study talk, say your subject and your year: “I'm studying commerce, second year.”",
      ur: 'اچھا۔ پڑھائی کے لیے اپنا مضمون اور سال بتائیں: “I’m studying commerce, second year.”',
      sk: 'چنگا۔ پڑھائی کیتے آپݨا مضمون تے سال ݙسو: “I’m studying commerce, second year.”'
    },
    question: { en: 'What are you studying?', ur: 'آپ کیا پڑھ رہے ہیں؟', sk: 'تُساں کیا پڑھدے پئے او؟' }
  },
  {
    id: 'family',
    keys: ['family', 'mother', 'father', 'brother', 'sister', 'married', 'خاندان', 'والد', 'بھائی', 'بہن'],
    reply: {
      en: "Family questions are common in interviews and small talk. Keep it short: how many people, and one detail.",
      ur: 'خاندان کے سوال انٹرویو اور گپ شپ میں عام ہیں۔ مختصر رکھیں: کتنے لوگ، اور ایک بات۔',
      sk: 'خاندان دے سوال انٹرویو تے گپ شپ اِچ عام ہِن۔ مختصر رکھو: کِنّے لوک، تے ہک ڳالھ۔'
    },
    question: { en: 'How many people are in your family?', ur: 'آپ کے خاندان میں کتنے لوگ ہیں؟', sk: 'تُہاݙے خاندان اِچ کِنّے لوک ہِن؟' }
  },
  {
    id: 'food',
    keys: ['food', 'eat', 'lunch', 'dinner', 'breakfast', 'hungry', 'کھانا', 'کھایا', 'روٹی', 'چاول'],
    reply: {
      en: "Food is the easiest topic to practise. Just name the dish, then say if you liked it.",
      ur: 'کھانا مشق کے لیے سب سے آسان موضوع ہے۔ پکوان کا نام لیں، پھر بتائیں پسند آیا یا نہیں۔',
      sk: 'کھاݨاں مشق کیتے سبھ تُوں سوکھا موضوع اے۔ پکوان دا ناں گھنو، ول ݙسو پسند آیا یا نئیں۔'
    },
    question: { en: 'What did you eat today?', ur: 'آج آپ نے کیا کھایا؟', sk: 'اڄ تُساں کیا کھادا؟' }
  },
  {
    id: 'weather',
    keys: ['weather', 'hot', 'cold', 'rain', 'موسم', 'گرمی', 'سردی', 'بارش'],
    reply: {
      en: 'Weather is small talk gold. “It’s really hot today” is enough — no need for long sentences.',
      ur: 'موسم گپ شپ کے لیے بہترین ہے۔ “It’s really hot today” کافی ہے — لمبے جملوں کی ضرورت نہیں۔',
      sk: 'موسم گپ شپ کیتے بہترین اے۔ “It’s really hot today” کافی اے — لمبے جملیاں دی لوڑ کائنی۔'
    },
    question: { en: "How's the weather there right now?", ur: 'ابھی وہاں موسم کیسا ہے؟', sk: 'ہُݨ اُتھ موسم کیویں اے؟' }
  },
  {
    id: 'hobby',
    keys: ['hobby', 'free time', 'enjoy', 'cricket', 'music', 'movie', 'شوق', 'کرکٹ', 'گانے', 'فلم'],
    reply: {
      en: "When someone asks about your free time, give one thing and one reason: “I like cricket — it's the only time I sit still.”",
      ur: 'جب کوئی فارغ وقت پوچھے، ایک چیز اور ایک وجہ بتائیں: “I like cricket — it’s the only time I sit still.”',
      sk: 'جڈاں کوئی ویلھا ویلھا پُچھے، ہک شے تے ہک وجہ ݙسو: “I like cricket — it’s the only time I sit still.”'
    },
    question: { en: 'What do you do for fun?', ur: 'شوق سے آپ کیا کرتے ہیں؟', sk: 'شوق نال تُساں کیا کریندے او؟' }
  },
  {
    id: 'improve',
    keys: ['improve', 'practice english', 'learn english', 'speak english', 'انگریزی', 'سیکھ'],
    reply: {
      en: 'Three things, that’s all: speak one sentence out loud every day, copy a line you hear, and never wait until it’s perfect.',
      ur: 'تین باتیں، بس: روز ایک جملہ بلند آواز میں بولیں، جو سنیں اس کی نقل کریں، اور مکمل ہونے کا انتظار کبھی نہ کریں۔',
      sk: 'ترے ڳالھیں، بس: روز ہک جملہ اُچی آواز اِچ ٻولو، جیہڑا سُݨو اوہدی نقل کرو، تے مکمل تھیوݨ دا انتظار کݙانہیں نہ کرو۔'
    },
    question: { en: 'What feels hardest for you — speaking, listening, or remembering words?', ur: 'آپ کو کیا مشکل لگتا ہے — بولنا، سننا، یا الفاظ یاد رکھنا؟', sk: 'تُساں کوں کیا اوکھا لڳدا اے — ٻولݨ، سُݨݨ، یا لفظ یاد رکھݨ؟' }
  },
  {
    id: 'help',
    keys: ['help', 'can you help', 'guide me', 'مدد'],
    reply: {
      en: 'Of course. I can explain a word, teach a small lesson, fix a sentence, or ask you questions to practise. What do you want to start with?',
      ur: 'ضرور۔ میں کوئی لفظ سمجھا سکتی ہوں، چھوٹا سبق سکھا سکتی ہوں، جملہ درست کر سکتی ہوں، یا مشق کے لیے سوال پوچھ سکتی ہوں۔ کس چیز سے شروع کریں؟',
      sk: 'ضرور۔ میں کوئی لفظ سمجھا سڳدی آں، نِکّا سبق سِکھا سڳدی آں، جملہ درست کر سڳدی آں، یا مشق کیتے سوال پُچھ سڳدی آں۔ کُݨسی ڳالھ تُوں شروع کریئے؟'
    },
    question: { en: 'Say “teach me” and I will start a lesson.', ur: '“teach me” کہیں تو میں سبق شروع کر دوں گی۔', sk: '“teach me” آکھو تاں میں سبق شروع کر ݙیساں۔' }
  },
  {
    id: 'thanks',
    keys: ['thank you', 'thanks', 'شکریہ', 'مہربانی'],
    reply: {
      en: "You're welcome. You're picking this up faster than you think.",
      ur: 'کوئی بات نہیں۔ آپ سوچ سے تیز سیکھ رہے ہیں۔',
      sk: 'کوئی ڳالھ کائنی۔ تُساں سوچ تُوں تیز سِکھدے پئے او۔'
    },
    question: { en: 'Want to try one more sentence?', ur: 'ایک اور جملہ آزمائیں؟', sk: 'ہک ہور جملہ آزماؤ؟' }
  },
  {
    id: 'bye',
    keys: ['bye', 'goodbye', 'see you', 'good night', 'خدا حافظ', 'الوداع'],
    reply: {
      en: 'Goodbye for now. Say one English sentence to someone today — that’s your homework.',
      ur: 'اب خدا حافظ۔ آج کسی سے ایک انگریزی جملہ بولیں — یہی آپ کا ہوم ورک ہے۔',
      sk: 'ہُݨ خدا حافظ۔ اڄ کہیں نال ہک انگریزی جملہ ٻولو — ایہہ ای تُہاݙا ہوم ورک اے۔'
    },
    question: { en: 'See you tomorrow?', ur: 'کل ملیں گے؟', sk: 'کل مِلسوں؟' }
  }
];

const START_CHIPS = [
  'Hello, teacher',
  'Teach me something',
  'Quiz me',
  'How do I say: میں کل بازار گیا',
  'What does “tired” mean?'
];

const TEACHING_LEADS = {
  en: 'Let’s do a small lesson. Read the three points, then say the task out loud — I’ll correct you.',
  ur: 'چھوٹا سبق کریں۔ تین باتیں پڑھیں، پھر کام بلند آواز میں کریں — میں اصلاح دوں گی۔',
  sk: 'نِکّا سبق کریئے۔ ترے ڳالھیں پڑھو، ول کم اُچی آواز اِچ کرو — میں اصلاح ݙیساں۔'
};

const NO_LESSON_LEFT = {
  en: "That's all the lessons I have written so far. Say “quiz me” or just talk to me — that's practice too.",
  ur: 'ابھی میرے پاس اتنے ہی سبق ہیں۔ “quiz me” کہیں یا بس بات کریں — یہ بھی مشق ہے۔',
  sk: 'ہُݨ میݙے کول اِتنے ای سبق ہِن۔ “quiz me” آکھو یا بس ڳالھ کرو — ایہہ وی مشق اے۔'
};

const FALLBACK = {
  en: "I'm not sure I followed that. Tell me in Urdu if it's easier — or say “teach me” and we'll do a short lesson together.",
  ur: 'مجھے سمجھ نہیں آیا۔ آسان ہو تو اردو میں بتائیں — یا “teach me” کہیں، ہم مل کر چھوٹا سبق کریں گے۔',
  sk: 'میکوں سمجھ نئیں آیا۔ سوکھا ہووے تاں اردو اِچ ݙسو — یا “teach me” آکھو، اساں رَل کے نِکّا سبق کریں۔'
};

function englishOf(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function chipsFor(seed = 0, exclude = []) {
  const pool = START_CHIPS.filter((c) => !exclude.includes(c));
  return [pool[seed % pool.length], pool[(seed + 2) % pool.length], pool[(seed + 4) % pool.length]];
}

function lessonSummary(lesson) {
  return {
    id: lesson.id,
    title: lesson.title,
    goal: lesson.goal,
    points: lesson.points,
    examples: lesson.examples,
    task: lesson.task
  };
}

function quizOf(lesson) {
  return {
    lessonId: lesson.id,
    prompt: lesson.quiz.prompt,
    options: lesson.quiz.options,
    answer: lesson.quiz.answer,
    why: lesson.quiz.why
  };
}

export function tutorLessons() {
  return TUTOR_LESSONS.map((l) => ({ id: l.id, title: l.title, goal: l.goal }));
}

export function tutorStart({ lang = 'ur' } = {}) {
  const lesson = TUTOR_LESSONS[0];
  return {
    tutor: TUTOR,
    intro: TUTOR.intro,
    lessons: tutorLessons(),
    lesson: lessonSummary(lesson),
    chips: START_CHIPS,
    lang
  };
}

function nextLessonId(lessonId) {
  const i = TUTOR_LESSONS.findIndex((l) => l.id === lessonId);
  if (i < 0) return TUTOR_LESSONS[0].id;
  return TUTOR_LESSONS[i + 1] ? TUTOR_LESSONS[i + 1].id : null;
}

function lessonReply(lesson, { lang, kind = 'lesson' }) {
  return {
    kind,
    reply: TEACHING_LEADS,
    lesson: lessonSummary(lesson),
    quiz: null,
    // The task is already inside the lesson card, so the follow-up line is a nudge.
    question: { en: 'Go ahead — type it here and I will correct you.', ur: 'آگے بڑھیں — یہاں لکھیں، میں اصلاح دوں گی۔', sk: 'اڳوں وَدھو — اِتھ لکھو، میں اصلاح ݙیساں۔' },
    chips: ['Quiz me', 'Next lesson', 'Give me an example'],
    lang
  };
}

function correctionFor(text) {
  for (const rule of CORRECTIONS) {
    const m = text.match(rule.re);
    if (!m) continue;
    const better = typeof rule.fix === 'function' ? rule.fix(m) : rule.fix;
    if (better.toLowerCase() === text.trim().toLowerCase()) continue;
    return {
      said: text.trim(),
      better,
      why: rule.why
    };
  }
  return null;
}

function glossaryFor(text) {
  const q = englishOf(text);
  const m = q.match(/(?:what (?:does|is)|meaning of|what's|whats)\s+([a-z]+)/);
  const word = m ? m[1] : q.replace(/^(the|a|an)\s+/, '').split(' ')[0];
  const hit = GLOSSARY.find((g) => g.en === word);
  if (!hit) return null;
  return hit;
}

function chatFor(text) {
  const padded = ` ${englishOf(text)} `;
  let best = null;
  let bestScore = 0;
  for (const item of CHAT) {
    let score = 0;
    for (const key of item.keys) {
      const k = /[\u0600-\u06FF]/.test(key) ? normalize(key) : key;
      if (/[\u0600-\u06FF]/.test(key) ? normalize(text).includes(k) : padded.includes(` ${k} `)) score += k.split(' ').length;
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return bestScore > 0 ? best : null;
}

export function tutorReply(message, { lang = 'ur', lessonId = null } = {}) {
  const raw = String(message || '').trim().slice(0, 300);
  if (!raw) {
    return {
      kind: 'empty',
      reply: FALLBACK,
      question: { en: 'Say hello, or ask me to teach you something.', ur: 'سلام کریں، یا مجھ سے کچھ سکھانے کو کہیں۔', sk: 'سلام کرو، یا میکوں کُجھ سِکھاوݨ کوں آکھو۔' },
      chips: START_CHIPS,
      lang
    };
  }

  // “how do I say …” needs to work whether the phrase is Urdu or English, so it
  // is read before the message is translated.
  const sayRaw = raw.match(/how (?:do|can|should) i say[:\s]+(.+)$/i) || raw.match(/^(?:انگریزی میں|کیسے کہیں)[:\s]+(.+)$/);
  if (sayRaw) {
    const phrase = String(sayRaw[1]).trim();
    const tr = /[\u0600-\u06FF]/.test(phrase) ? translate(phrase, lang === 'sk' ? 'sk' : 'ur', 'daily') : null;
    const englishLine = tr && tr.ok ? tr.english : phrase;
    return {
      kind: 'say',
      heard: tr && tr.ok ? tr.english : null,
      reply: {
        en: `You'd say: “${englishLine}”`,
        ur: `آپ کہیں گے: “${englishLine}”`,
        sk: `تُساں آکھسو: “${englishLine}”`
      },
      drill: { en: englishLine, ur: phrase, sk: phrase },
      question: { en: 'Now say it once, slowly — I’m listening.', ur: 'اب ایک بار آہستہ بولیں — میں سن رہی ہوں۔', sk: 'ہُݨ ہک واری ہولے ٻولو — میں سُݨدی پئی آں۔' },
      chips: ['Teach me something', 'Quiz me'],
      lang
    };
  }

  const isUrdu = /[\u0600-\u06FF]/.test(raw);
  let english = isUrdu ? '' : raw;
  let heard = null;

  if (isUrdu) {
    const tr = translate(raw, lang === 'sk' ? 'sk' : 'ur', 'daily');
    if (tr.ok && tr.english) {
      english = tr.english;
      heard = tr.english;
    }
  }

  const lower = english.toLowerCase();

  // “teach me”, “next lesson”, “lesson about shopping”
  if (/\b(teach me|teach|lesson|next lesson|start|let'?s learn)\b/.test(lower) || /سبق|سکھا|پڑھا/.test(raw)) {
    const wanted = TUTOR_LESSONS.find((l) => lower.includes(l.id) || lower.includes(l.title.en.toLowerCase()));
    const lesson = wanted || (lower.includes('next') ? TUTOR_LESSONS.find((l) => l.id === nextLessonId(lessonId)) : null) || TUTOR_LESSONS.find((l) => l.id === lessonId) || TUTOR_LESSONS[0];
    return lessonReply(lesson, { lang });
  }

  // “quiz me”
  if (/\b(quiz|test me|question)\b/.test(lower) || /ٹیسٹ|سوال/.test(raw)) {
    const lesson = TUTOR_LESSONS.find((l) => l.id === lessonId) || TUTOR_LESSONS[0];
    return {
      kind: 'quiz',
      reply: {
        en: 'Alright, one question. Take your time — nobody is marking this but you.',
        ur: 'ٹھیک ہے، ایک سوال۔ آرام سے سوچیں — یہاں نمبر کوئی نہیں دے رہا، صرف آپ ہیں۔',
        sk: 'ٹھیک اے، ہک سوال۔ آرام نال سوچو — اِتھ نمبر کوئی نئیں ݙیندا، صرف تُساں او۔'
      },
      quiz: quizOf(lesson),
      question: { en: 'Pick the one that sounds natural.', ur: 'جو قدرتی لگے وہ چنیں۔', sk: 'جیہڑا قدرتی لڳے اوہو چُݨو۔' },
      chips: ['Teach me something', 'Another question'],
      lang
    };
  }

  // A small word question: “what does tired mean?”
  const word = glossaryFor(raw);
  if (word && /\b(mean|meaning|what does|what is)\b/.test(lower)) {
    return {
      kind: 'word',
      reply: {
        en: `“${word.en}” — ${word.ur} / ${word.sk}. Here it is in a sentence: “${word.example}”`,
        ur: `“${word.en}” کا مطلب ${word.ur} ہے۔ جملے میں: “${word.example}”`,
        sk: `“${word.en}” دا مطلب ${word.sk} اے۔ جملے اِچ: “${word.example}”`
      },
      drill: { en: word.example, ur: '', sk: '' },
      question: { en: 'Try using it in your own sentence.', ur: 'اسے اپنے جملے میں استعمال کریں۔', sk: 'اینکوں آپݨے جملے اِچ ورتو۔' },
      chips: ['Teach me something', 'Quiz me'],
      lang
    };
  }

  // Correct the English, if there is a mistake the rulebook knows.
  if (!isUrdu) {
    const correction = correctionFor(raw);
    if (correction) {
      return {
        kind: 'correction',
        correction,
        reply: {
          en: `Close! One small fix: “${correction.better}”.`,
          ur: `قریب تھے! چھوٹی سی اصلاح: “${correction.better}”۔`,
          sk: `نیڑے ہئے! نِکّی جیہی اصلاح: “${correction.better}”۔`
        },
        drill: { en: correction.better, ur: '', sk: '' },
        question: { en: 'Say the fixed sentence once — nice and slow.', ur: 'درست جملہ ایک بار آہستہ بولیں۔', sk: 'درست جملہ ہک واری ہولے ٻولو۔' },
        chips: ['Teach me something', 'Quiz me'],
        lang
      };
    }
  }

  // Urdu input that translated: teach the English version and keep talking.
  if (isUrdu && heard) {
    const chat = chatFor(heard);
    return {
      kind: 'translate',
      heard,
      reply: {
        en: `In English you'd say: “${heard}”`,
        ur: `انگریزی میں آپ کہیں گے: “${heard}”`,
        sk: `انگریزی اِچ تُساں آکھسو: “${heard}”`
      },
      drill: { en: heard, ur: raw, sk: raw },
      question: chat ? chat.question : { en: 'Say it once out loud, then tell me more.', ur: 'ایک بار بلند آواز میں بولیں، پھر مزید بتائیں۔', sk: 'ہک واری اُچی آواز اِچ ٻولو، ول ہور ݙسو۔' },
      chips: ['Teach me something', 'Quiz me'],
      lang
    };
  }

  // Ordinary conversation.
  const chat = chatFor(raw);
  if (chat) {
    return {
      kind: 'chat',
      heard,
      reply: chat.reply,
      question: chat.question,
      chips: chipsFor(raw.length, [chat.question.en]),
      lang
    };
  }

  return {
    kind: 'none',
    heard,
    reply: FALLBACK,
    question: { en: 'Try: “teach me”, “quiz me”, or a sentence you want to say.', ur: 'کوشش کریں: “teach me”، “quiz me”، یا کوئی جملہ جو آپ کہنا چاہتے ہیں۔', sk: 'کوشش کرو: “teach me”، “quiz me”، یا کوئی جملہ جیہڑا تُساں آکھݨا چاہندے او۔' },
    chips: START_CHIPS,
    lang
  };
}

// Public list for tests and for the “New lesson” button.
export function tutorQuiz(lessonId) {
  const lesson = TUTOR_LESSONS.find((l) => l.id === lessonId) || TUTOR_LESSONS[0];
  return quizOf(lesson);
}

export function nextLessonAfter(lessonId) {
  return nextLessonId(lessonId);
}

export const TUTOR_CHIPS = START_CHIPS;
