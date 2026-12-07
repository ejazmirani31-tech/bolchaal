// Practice agent: answers the learner's everyday questions in conversational English.
//
// This is not a cloud LLM and it never invents facts. It works in two layers:
//   1. Intent bank: curated casual answers to the questions people actually ask in
//      small talk. Written the way people speak — contractions, short sentences.
//   2. Course search: if nothing in the bank fits, it searches the taught lessons and
//      dialogues for the closest real line and says so honestly.
// Urdu or Saraiki questions are first run through the existing translation engine, so
// the learner can ask in their own language and still get natural English back.

import { CORE_LESSONS } from './lessons.js';
import { DIALOGUES } from './dialogues.js';
import { translate, normalize } from './translate.js';

const INTENTS = [
  {
    id: 'greeting',
    sample: 'Hello! How are you?',
    topic: { en: 'Greeting', ur: 'سلام', sk: 'سلام' },
    keys: ['hello', 'hi', 'hey', 'salam', 'assalam', 'good morning', 'good afternoon', 'good evening', 'ہیلو', 'سلام', 'السلام علیکم', 'صبح بخیر'],
    answer: {
      en: "Hey! Good to see you. What's up?",
      ur: 'ارے! آپ کو دیکھ کر خوشی ہوئی۔ کیا حال ہے؟',
      sk: 'اوئے! تُساں کوں ݙیکھ کے خوشی تھئی۔ کیویں ہِیں؟'
    }
  },
  {
    id: 'how-are-you',
    sample: 'How are you?',
    topic: { en: 'Asking about you', ur: 'حال پوچھنا', sk: 'حال پُچھݨ' },
    keys: ['how are you', 'how are you doing', 'how do you do', 'how is it going', "how's it going", 'how have you been', 'whats up', "what's up", 'کیسے ہو', 'کیسے ہیں', 'کیا حال ہے', 'کیویں ہِیں'],
    answer: {
      en: "I'm doing good, thanks. Bit tired, but fine. How about you?",
      ur: 'میں ٹھیک ہوں، شکریہ۔ تھوڑا تھکا ہوا ہوں، باقی سب بڑھیا۔ آپ سنائیں؟',
      sk: 'میں ٹھیک ہاں، شکریہ۔ تھوڑا تھکا ہویا ہاں، باقی سب چنگا۔ تُساں ݙسو؟'
    }
  },
  {
    id: 'i-am-fine',
    sample: "I'm fine, thanks.",
    topic: { en: 'Feeling fine', ur: 'ٹھیک ہونا', sk: 'ٹھیک ہووݨ' },
    keys: ['i am fine', 'im fine', "i'm fine", 'i am good', "i'm good", 'i am ok', "i'm ok", 'میں ٹھیک ہوں', 'میں ٹھیک ہاں'],
    answer: {
      en: 'Nice, good to hear. Same here — busy, but okay.',
      ur: 'اچھا ہے، سن کر خوشی ہوئی۔ میں بھی ویسا ہی — مصروف، لیکن ٹھیک۔',
      sk: 'چنگا اے، سُݨ کے خوشی تھئی۔ میں وی اوہو ای ہاں — رُجھیا، پر ٹھیک۔'
    }
  },
  {
    id: 'your-name',
    sample: "What's your name?",
    topic: { en: 'Names', ur: 'نام', sk: 'ناں' },
    keys: ['your name', 'whats your name', "what's your name", 'who are you', 'your good name', 'آپ کا نام', 'تمہارا نام', 'تہاݙا ناں', 'تُہاݙا ناں'],
    answer: {
      en: "I'm Ali. Just Ali — no need for the 'sir' stuff. What should I call you?",
      ur: 'میں علی ہوں۔ بس علی — جناب کہنے کی ضرورت نہیں۔ آپ کو کیا کہوں؟',
      sk: 'میں علی ہاں۔ بس علی — جناب آکھݨ دی لوڑ کائنی۔ تُساں کوں کیا آکھاں؟'
    }
  },
  {
    id: 'my-name',
    sample: 'My name is...',
    topic: { en: 'Introducing yourself', ur: 'تعارف', sk: 'تعارف' },
    keys: ['my name is', 'mera naam', 'میرا نام', 'میݙا ناں'],
    answer: {
      en: "Nice to meet you! I'm Ali. So, how's your day going?",
      ur: 'مل کر اچھا لگا! میں علی ہوں۔ تو آپ کا دن کیسا گزر رہا ہے؟',
      sk: 'مِل کے چنگا لڳا! میں علی ہاں۔ تاں تُہاݙا ݙینہ کیویں لنگھدا پئے؟'
    }
  },
  {
    id: 'where-from',
    sample: 'Where are you from?',
    topic: { en: 'Where you are from', ur: 'تعلق', sk: 'تعلق' },
    keys: ['where are you from', 'where do you belong', 'which city', 'where were you born', 'کہاں سے ہیں', 'کہاں سے ہو', 'کُݨیں دے ہِیوے'],
    answer: {
      en: "I'm from a small town near Multan. Nothing fancy, but the food's great. Where are you from?",
      ur: 'میں ملتان کے قریب ایک چھوٹے قصبے سے ہوں۔ کوئی خاص بات نہیں، لیکن کھانا لاجواب ہے۔ آپ کہاں سے ہیں؟',
      sk: 'میں ملتان دے نیڑے ہک نِکّے شہر تُوں ہاں۔ کوئی خاص ڳالھ کائنی، پر کھاݨاں لاجواب اے۔ تُساں کُݨیں دے ہِیوے؟'
    }
  },
  {
    id: 'where-live',
    sample: 'Where do you live?',
    topic: { en: 'Home', ur: 'رہائش', sk: 'رہوݨ' },
    keys: ['where do you live', 'where do you stay', 'your house', 'your home', 'کہاں رہتے', 'کہاں رہندے', 'کُݨیں رہندے ہِیوے'],
    answer: {
      en: "I live on the edge of town, close to the main road. Rent's okay and the shops are nearby. Where do you live?",
      ur: 'میں شہر کے کنارے رہتا ہوں، مین روڈ کے قریب۔ کرایہ ٹھیک ہے اور دکانیں قریب ہیں۔ آپ کہاں رہتے ہیں؟',
      sk: 'میں شہر دے کنارے رہنداں، مین روڈ دے نیڑے۔ کرایہ ٹھیک اے تے دکانیں نیڑے ہِن۔ تُساں کُݨیں رہندے ہِیوے؟'
    }
  },
  {
    id: 'family',
    sample: 'Tell me about your family.',
    topic: { en: 'Family', ur: 'خاندان', sk: 'خاندان' },
    keys: ['family', 'brothers', 'sisters', 'children', 'kids', 'parents', 'married', 'خاندان', 'گھر والے', 'بھائی', 'بہن', 'شادی'],
    answer: {
      en: "There are six of us at home — my parents, two brothers and a sister. It's noisy, but I like it. How big is your family?",
      ur: 'گھر میں ہم چھ لوگ ہیں — والدین، دو بھائی اور ایک بہن۔ شور شرابا ہے، لیکن مجھے پسند ہے۔ آپ کا خاندان کتنا بڑا ہے؟',
      sk: 'گھر اِچ اساں چھی جنے ہِیں — امیں ابو، ݙو بھرا تے ہک بھیݨ۔ رولا رپا ہے، پر میکوں پسند اے۔ تُہاݙا خاندان کِنّا وݙا اے؟'
    }
  },
  {
    id: 'age',
    sample: 'How old are you?',
    topic: { en: 'Age', ur: 'عمر', sk: 'عمر' },
    keys: ['how old', 'your age', 'عمر', 'کتنا سال'],
    answer: {
      en: "I'm twenty-six. Young enough to make mistakes, old enough to fix them. And you?",
      ur: 'میں چھبیس سال کا ہوں۔ غلطیاں کرنے کے لیے ابھی جوان ہوں، سنبھالنے کے لیے اتنا بڑا بھی۔ آپ؟',
      sk: 'میں چھوی سال دا ہاں۔ غلطیاں کرݨ کیتے ہلے جوان ہاں، سنبھالݨ کیتے اِتنا وݙا وی۔ تُساں؟'
    }
  },
  {
    id: 'work',
    sample: 'What do you do?',
    topic: { en: 'Work', ur: 'کام', sk: 'کم' },
    keys: ['what do you do', 'your job', 'do you work', 'your work', 'where do you work', 'کیا کرتے ہو', 'کام کیا', 'نوکری', 'کیا کریندے ہِیوے'],
    answer: {
      en: "I work at a small office in the city, mostly on the computer. The pay's alright, the traffic isn't. What do you do?",
      ur: 'میں شہر کے ایک چھوٹے دفتر میں کام کرتا ہوں، زیادہ تر کمپیوٹر پر۔ تنخواہ ٹھیک ہے، ٹریفک نہیں۔ آپ کیا کرتے ہیں؟',
      sk: 'میں شہر دے ہک نِکّے دفتر اِچ کم کرینداں، زیادہ کمپیوٹر تے۔ تنخواہ ٹھیک اے، ٹریفک کائنی۔ تُساں کیا کریندے ہِیوے؟'
    }
  },
  {
    id: 'study',
    sample: 'Are you studying?',
    topic: { en: 'Study', ur: 'پڑھائی', sk: 'پڑھائی' },
    keys: ['study', 'student', 'school', 'college', 'university', 'class', 'پڑھائی', 'پڑھتے', 'سکول', 'کالج'],
    answer: {
      en: "I'm studying business part-time. Classes are in the evening, so I work during the day. Are you studying too?",
      ur: 'میں پارٹ ٹائم بزنس پڑھ رہا ہوں۔ کلاس شام کو ہے، دن میں کام کرتا ہوں۔ آپ بھی پڑھتے ہیں؟',
      sk: 'میں پارٹ ٹائم بزنس پڑھدا پیاں۔ کلاس شام کوں اے، ݙینہ ویلے کم کرینداں۔ تُساں وی پڑھدے او؟'
    }
  },
  {
    id: 'busy',
    sample: 'Are you busy?',
    topic: { en: 'Being busy', ur: 'مصروفیت', sk: 'رُجھیا ہووݨ' },
    keys: ['busy', 'free time', 'got time', 'مصروف', 'فارغ', 'وقت ہے'],
    answer: {
      en: "Yeah, pretty busy these days. Work, home, then straight to bed. What about you — busy or free?",
      ur: 'ہاں، ان دنوں کافی مصروف ہوں۔ کام، گھر، پھر سیدھا سونا۔ آپ مصروف ہیں یا فارغ؟',
      sk: 'ہاں، انہیں ݙینہیں ٻہوں رُجھیا ہاں۔ کم، گھر، ول سدھا سمہݨ۔ تُساں رُجھے او یا فارغ؟'
    }
  },
  {
    id: 'food',
    sample: 'What did you eat today?',
    topic: { en: 'Food', ur: 'کھانا', sk: 'کھاݨاں' },
    keys: ['eat', 'food', 'lunch', 'dinner', 'breakfast', 'hungry', 'khana', 'کھانا', 'کھایا', 'روٹی', 'چاول', 'کھاݨاں'],
    answer: {
      en: 'I had rice and chicken for lunch. Simple stuff, but it hit the spot. Have you eaten?',
      ur: 'میں نے دوپہر میں چاول اور چکن کھایا۔ سادہ کھانا، لیکن مزہ آیا۔ آپ نے کھانا کھایا؟',
      sk: 'میں ڈیہاݨے چاول تے چکن کھادا۔ سادہ کھاݨاں، پر مزہ آیا۔ تُساں کھاݨاں کھادے؟'
    }
  },
  {
    id: 'tea',
    sample: 'Do you want tea?',
    topic: { en: 'Tea and coffee', ur: 'چائے', sk: 'چاء' },
    keys: ['tea', 'chai', 'coffee', 'چائے', 'چاء', 'کافی'],
    answer: {
      en: "I can't start the day without tea. Two cups before I even reach work. Do you take tea or coffee?",
      ur: 'چائے کے بغیر دن شروع نہیں ہوتا۔ دفتر پہنچنے سے پہلے دو کپ۔ آپ چائے پیتے ہیں یا کافی؟',
      sk: 'چاء دے بغیر ݙینہ شروع نئیں تھیندا۔ دفتر پُڄݨ تُوں پہلے ݙو کپ۔ تُساں چاء پیندے او یا کافی؟'
    }
  },
  {
    id: 'weather',
    sample: "How's the weather today?",
    topic: { en: 'Weather', ur: 'موسم', sk: 'موسم' },
    keys: ['weather', 'hot', 'cold', 'rain', 'raining', 'sunny', 'موسم', 'گرمی', 'سردی', 'بارش'],
    answer: {
      en: "It's really hot today. I've had the fan on all afternoon. How's the weather where you are?",
      ur: 'آج بہت گرمی ہے۔ ساری دوپہر پنکھا چلا رہا ہوں۔ آپ کے وہاں موسم کیسا ہے؟',
      sk: 'اڄ ٻہوں گرمی اے۔ سارا ڈیہاݨاں پکھا چلیندا پیاں۔ تُہاݙے اُتھ موسم کیویں اے؟'
    }
  },
  {
    id: 'time',
    sample: 'What time is it?',
    topic: { en: 'Time', ur: 'وقت', sk: 'ویلھا' },
    keys: ['what time', "what's the time", 'whats the time', 'وقت کیا', 'کتنے بجے'],
    answer: {
      en: "It's around four in the afternoon. Still a couple of hours of work left. Got somewhere to be?",
      ur: 'ابھی چار بجے ہیں۔ کام کے دو گھنٹے باقی ہیں۔ کہیں جانا ہے؟',
      sk: 'ہُݨ چار وڄے ہِن۔ کم دے ݙو گھنٹے باقی ہِن۔ کُݨیں ونڄݨ اے؟'
    }
  },
  {
    id: 'your-day',
    sample: 'How was your day?',
    topic: { en: 'Your day', ur: 'دن', sk: 'ݙینہ' },
    keys: ['how was your day', 'your day', 'how is your day', 'دن کیسا', 'ݙینہ کیویں'],
    answer: {
      en: "Long day, honestly. But it's done now, so I'm not complaining. How was yours?",
      ur: 'سچی بات، دن لمبا تھا۔ لیکن اب ختم ہو گیا، شکایت نہیں۔ آپ کا دن کیسا تھا؟',
      sk: 'سچی ڳالھ، ݙینہ لمبا ہا۔ پر ہُݨ مُک ڳیا، شکایت کائنی۔ تُہاݙا ݙینہ کیویں ہا؟'
    }
  },
  {
    id: 'price',
    sample: 'How much does this cost?',
    topic: { en: 'Prices', ur: 'قیمت', sk: 'قیمت' },
    keys: ['how much', 'price', 'cost', 'rupees', 'cheap', 'expensive', 'قیمت', 'کتنی', 'کتنا', 'روپے', 'مہنگا', 'سستا'],
    answer: {
      en: "That one's six hundred rupees. A bit much, but it lasts. Want to see a cheaper one?",
      ur: 'یہ والا چھ سو روپے کا ہے۔ تھوڑا مہنگا ہے، لیکن دیر تک چلتا ہے۔ کوئی سستا دکھاؤں؟',
      sk: 'ایہہ والا چھی سو روپے دا اے۔ تھوڑا مہنگا اے، پر دیر تئیں چلدا اے۔ کوئی سستا ݙکھاواں؟'
    }
  },
  {
    id: 'shopping',
    sample: 'Where can I buy bread?',
    topic: { en: 'Shopping', ur: 'خریداری', sk: 'خریداری' },
    keys: ['buy', 'shop', 'shopping', 'market', 'store', 'خرید', 'بازار', 'دکان'],
    answer: {
      en: "The market's just down the road. Go early, before the crowd. What are you looking for?",
      ur: 'بازار سڑک کے ساتھ ہی ہے۔ بھیڑ سے پہلے صبح چلے جائیں۔ آپ کیا لینا چاہ رہے ہیں؟',
      sk: 'بزار سڑک دے نال ای اے۔ رش تُوں پہلے سویرے ونڄو۔ تُساں کیا گھنݨ چاہندے او؟'
    }
  },
  {
    id: 'directions',
    sample: 'How do I get to the market?',
    topic: { en: 'Directions', ur: 'راستہ', sk: 'رستہ' },
    keys: ['where is', 'how do i get to', 'way to', 'address', 'directions', 'کہاں ہے', 'راستہ', 'کُݨیں اے', 'رستہ'],
    answer: {
      en: "Go straight for two minutes, then turn left at the mosque. You'll see it on your right. Can't miss it.",
      ur: 'دو منٹ سیدھے جائیں، پھر مسجد کے پاس بائیں مڑیں۔ دائیں طرف مل جائے گا۔ بھول نہیں سکتے۔',
      sk: 'ݙو منٹ سدھے ونڄو، ول مسیت دے نیڑے کھٻے مُڑو۔ سڄے پاسے مل ویسی۔ بُھل نئیں سڳدے۔'
    }
  },
  {
    id: 'transport',
    sample: 'How do I get to the station?',
    topic: { en: 'Getting around', ur: 'سفر', sk: 'سفر' },
    keys: ['bus', 'car', 'bike', 'rickshaw', 'taxi', 'travel', 'station', 'how do i go', 'بس', 'گاڑی', 'رکشہ', 'ٹیکسی', 'سفر', 'اسٹیشن'],
    answer: {
      en: "Take a rickshaw — it's cheaper than a taxi and faster than the bus. Should cost you about a hundred.",
      ur: 'رکشہ لے لیں — ٹیکسی سے سستا اور بس سے تیز ہے۔ سو روپے کے قریب ہو گا۔',
      sk: 'رکشہ گھنو — ٹیکسی تُوں سستا تے بس تُوں تیز اے۔ سو روپے دے نیڑے تھیسی۔'
    }
  },
  {
    id: 'health',
    sample: 'How are you feeling?',
    topic: { en: 'Health', ur: 'طبیعت', sk: 'طبیعت' },
    keys: ['health', 'sick', 'ill', 'fever', 'headache', 'doctor', 'how do you feel', 'طبیعت', 'بیمار', 'بخار', 'سر درد', 'ڈاکٹر'],
    answer: {
      en: "Not great today, to be honest. Bit of a headache. I'll take something and lie down for a while. How are you feeling?",
      ur: 'سچ کہوں تو آج ٹھیک نہیں ہوں۔ سر میں درد ہے۔ کچھ کھا کر تھوڑی دیر لیٹ جاؤں گا۔ آپ کی طبیعت کیسی ہے؟',
      sk: 'سچ آکھاں تاں اڄ ٹھیک کائنی ہاں۔ سر اِچ درد اے۔ کُجھ کھا کے تھوڑی دیر سمہ ویساں۔ تُہاݙی طبیعت کیویں اے؟'
    }
  },
  {
    id: 'tired',
    sample: "I'm really tired.",
    topic: { en: 'Being tired', ur: 'تھکن', sk: 'تھکاوٹ' },
    keys: ['tired', 'sleepy', 'exhausted', 'no energy', 'تھک', 'نیند'],
    answer: {
      en: "Same here. I've been on my feet all day. Let's call it a day and get some rest.",
      ur: 'میں بھی وہی حال ہوں۔ سارا دن کھڑے کھڑے تھک گیا۔ آؤ، بس کریں اور آرام کریں۔',
      sk: 'میں وی اوہو حال ہاں۔ سارا ݙینہ کھڑے کھڑے تھک ڳیاں۔ آؤ، بس کرو تے آرام کرو۔'
    }
  },
  {
    id: 'happy',
    sample: 'I got the job!',
    topic: { en: 'Good news', ur: 'خوشی', sk: 'خوشی' },
    keys: ['happy', 'good news', 'excited', 'great news', 'i got', 'خوش', 'خوشی', 'اچھی خبر'],
    answer: {
      en: "That's brilliant news! Really made my day. Tell me more.",
      ur: 'یہ تو بہت اچھی خبر ہے! سچی بات، دن بن گیا۔ مزید سنائیں۔',
      sk: 'ایہہ تاں ٻہوں چنگی خبر اے! سچی ڳالھ، ݙینہ بݨ ڳیا۔ ہور ݙسو۔'
    }
  },
  {
    id: 'sad',
    sample: "I'm feeling low today.",
    topic: { en: 'Feeling low', ur: 'اداسی', sk: 'اداسی' },
    keys: ['sad', 'upset', 'bad mood', 'worried', 'problem', 'غمگین', 'اداس', 'پریشان', 'مسئلہ'],
    answer: {
      en: "Sorry to hear that. You want to talk about it? I've got time.",
      ur: 'سن کر افسوس ہوا۔ بات کرنا چاہیں؟ میرے پاس وقت ہے۔',
      sk: 'سُݨ کے افسوس تھیا۔ ڳالھ کرݨ چاہندے او؟ میݙے کول ویلھا اے۔'
    }
  },
  {
    id: 'angry',
    sample: "I'm so angry right now.",
    topic: { en: 'Anger', ur: 'غصہ', sk: 'غصہ' },
    keys: ['angry', 'fight', 'annoyed', 'غصہ', 'لڑائی'],
    answer: {
      en: "Take it easy. It's not worth getting worked up over. Give it an hour and it won't bother you.",
      ur: 'آرام سے۔ اس بات پر الجھنے کا فائدہ نہیں۔ ایک گھنٹہ رہنے دیں، پھر یاد بھی نہیں رہے گا۔',
      sk: 'آرام نال۔ ایں ڳالھ تے الجھݨ دا فائدہ کائنی۔ ہک گھنٹہ رہوݨ ݙیوو، ول یاد وی نئیں رہسی۔'
    }
  },
  {
    id: 'thanks',
    sample: 'Thank you so much.',
    topic: { en: 'Thanks', ur: 'شکریہ', sk: 'شکریہ' },
    keys: ['thank you', 'thanks', 'shukriya', 'شکریہ', 'مہربانی'],
    answer: {
      en: 'No problem at all. Happy to help. Anything else you need?',
      ur: 'کوئی مسئلہ نہیں۔ خوشی سے مدد کرتا ہوں۔ کچھ اور چاہیے؟',
      sk: 'کوئی مسئلہ کائنی۔ خوشی نال مدد کرینداں۔ کُجھ ہور چاہیدا اے؟'
    }
  },
  {
    id: 'sorry',
    sample: 'Sorry, my mistake.',
    topic: { en: 'Apology', ur: 'معافی', sk: 'معافی' },
    keys: ['sorry', 'my mistake', 'excuse me', 'معاف', 'معافی', 'میری غلطی'],
    answer: {
      en: "Don't worry about it. It happens. No big deal.",
      ur: 'فکر نہ کریں۔ ہو جاتا ہے۔ کوئی بڑی بات نہیں۔',
      sk: 'فکر نہ کرو۔ تھی ویندا اے۔ کوئی وݙی ڳالھ کائنی۔'
    }
  },
  {
    id: 'goodbye',
    sample: 'See you tomorrow.',
    topic: { en: 'Saying goodbye', ur: 'الوداع', sk: 'وداع' },
    keys: ['goodbye', 'bye', 'see you', 'good night', 'talk later', 'خدا حافظ', 'الوداع', 'ملتے ہیں', 'مِلسوں'],
    answer: {
      en: "Alright, I'll let you go. See you tomorrow — take care!",
      ur: 'ٹھیک ہے، جانے دوں۔ کل ملتے ہیں — اپنا خیال رکھیں!',
      sk: 'ٹھیک اے، ونڄݨ ݙینداں۔ کل مِلسوں — آپݨا خیال رکھو!'
    }
  },
  {
    id: 'invite',
    sample: 'Come over for dinner.',
    topic: { en: 'Making a plan', ur: 'ملاقات', sk: 'مِلݨ' },
    keys: ['come over', 'dinner tonight', 'meet', 'let us meet', 'plan', 'ملاقات', 'مِلݨ', 'ملتے'],
    answer: {
      en: "Sounds good. I'm free after seven. Let's meet at the usual place — I'll text you when I'm leaving.",
      ur: 'اچھا ہے۔ سات کے بعد فارغ ہوں۔ معمول کی جگہ پر ملتے ہیں — نکلتے وقت میسج کر دوں گا۔',
      sk: 'چنگا اے۔ ستّے دے بعد فارغ ہاں۔ معمول دی جاہ تے مِلسوں — نکلدے ویلے میسج کریساں۔'
    }
  },
  {
    id: 'weekend',
    sample: 'What are you doing this weekend?',
    topic: { en: 'Weekend', ur: 'چھٹی', sk: 'چھٹی' },
    keys: ['weekend', 'saturday', 'sunday', 'holiday', 'چھٹی', 'اتوار', 'ہفتہ'],
    answer: {
      en: "Nothing big planned. Maybe a bit of cricket and a long sleep. What about you?",
      ur: 'کچھ خاص نہیں۔ تھوڑی کرکٹ اور لمبی نیند، بس۔ آپ کا کیا ارادہ ہے؟',
      sk: 'کُجھ خاص کائنی۔ تھوڑی کرکٹ تے لمبی نیند، بس۔ تُہاݙا کیا ارادہ اے؟'
    }
  },
  {
    id: 'hobby',
    sample: 'What do you do for fun?',
    topic: { en: 'Free time', ur: 'شوق', sk: 'شوق' },
    keys: ['hobby', 'for fun', 'like to', 'enjoy', 'music', 'cricket', 'movie', 'شوق', 'گانے', 'کرکٹ', 'فلم'],
    answer: {
      en: "I'm into cricket and old songs. Nothing too exciting. What do you do for fun?",
      ur: 'مجھے کرکٹ اور پرانے گانے پسند ہیں۔ کوئی خاص بات نہیں۔ آپ شوق سے کیا کرتے ہیں؟',
      sk: 'میکوں کرکٹ تے پرانے گانے پسند ہِن۔ کوئی خاص ڳالھ کائنی۔ تُساں شوق نال کیا کریندے او؟'
    }
  },
  {
    id: 'english-practice',
    sample: 'How can I improve my English?',
    topic: { en: 'Learning English', ur: 'انگریزی سیکھنا', sk: 'انگریزی سِکھݨ' },
    keys: ['english', 'practice english', 'improve my english', 'speak english', 'learn english', 'انگریزی', 'انگریزی سیکھ'],
    answer: {
      en: "Just talk. Short sentences, mistakes and all — that's how it comes. Don't wait to get it perfect.",
      ur: 'بس بولنا شروع کریں۔ چھوٹے جملے، غلطیاں بھی ساتھ — ایسے ہی آتا ہے۔ پہلے مکمل ہونے کا انتظار نہ کریں۔',
      sk: 'بس ٻولݨ شروع کرو۔ نِکّے جملے، غلطیاں وی نال — ایویں ای آندا اے۔ پہلے مکمل تھیوݨ دا انتظار نہ کرو۔'
    }
  },
  {
    id: 'help',
    sample: 'Can you help me?',
    topic: { en: 'Asking for help', ur: 'مدد', sk: 'مدد' },
    keys: ['help', 'can you', 'need your', 'مدد', 'کیا آپ'],
    answer: {
      en: 'Sure, I can help with that. Tell me what you need.',
      ur: 'ضرور، اس میں مدد کر سکتا ہوں۔ بتائیں کیا چاہیے۔',
      sk: 'ضرور، ایندے اِچ مدد کر سڳداں۔ ݙسو کیا چاہیدا اے۔'
    }
  },
  {
    id: 'compliment',
    sample: 'Your English is good.',
    topic: { en: 'Compliment', ur: 'تعریف', sk: 'تعریف' },
    keys: ['good job', 'well done', 'your english is', 'nice work', 'شاباش', 'تعریف', 'اچھا کام'],
    answer: {
      en: "Thanks! That means a lot. I'm still learning, same as everyone.",
      ur: 'شکریہ! یہ بہت اچھا لگا۔ میں ابھی سیکھ رہا ہوں، سب کی طرح۔',
      sk: 'شکریہ! ایہہ ٻہوں چنگا لڳا۔ میں ہلے سِکھدا پیاں، سب دی طرح۔'
    }
  },
  {
    id: 'opinion',
    sample: 'Should I take the job?',
    topic: { en: 'Asking my opinion', ur: 'رائے', sk: 'رائے' },
    keys: ['what do you think', 'your opinion', 'should i', 'رائے', 'کیا خیال'],
    answer: {
      en: "Honestly? I'd go for it. You'll learn more by trying than by waiting.",
      ur: 'سچ کہوں؟ کر گزریں۔ کوشش کرنے سے زیادہ سیکھیں گے، انتظار سے کچھ نہیں ہوگا۔',
      sk: 'سچ آکھاں؟ کر گھنو۔ کوشش کرݨ نال زیادہ سِکھسو، انتظار نال کُجھ نئیں تھیسی۔'
    }
  },
  {
    id: 'phone',
    sample: 'Can I have your number?',
    topic: { en: 'Phone', ur: 'فون', sk: 'فون' },
    keys: ['phone', 'call me', 'your number', 'whatsapp', 'فون', 'نمبر', 'کال'],
    answer: {
      en: "Sure, save my number. Call me after six — I'm usually free then.",
      ur: 'ضرور، میرا نمبر محفوظ کر لیں۔ چھ کے بعد کال کریں، تب فارغ ہوتا ہوں۔',
      sk: 'ضرور، میݙا نمبر محفوظ کر گھنو۔ چھیں دے بعد کال کرو، ول فارغ ہونداں۔'
    }
  },
  {
    id: 'nice-to-meet',
    sample: 'Nice to meet you.',
    topic: { en: 'Meeting someone', ur: 'ملاقات', sk: 'مِلݨ' },
    keys: ['nice to meet you', 'pleased to meet', 'مل کر خوشی', 'مِل کے خوشی'],
    answer: {
      en: "Nice to meet you too. I'm Ali. Where are you from?",
      ur: 'آپ سے بھی مل کر خوشی ہوئی۔ میں علی ہوں۔ آپ کہاں سے ہیں؟',
      sk: 'تُساں نال وی مِل کے خوشی تھئی۔ میں علی ہاں۔ تُساں کُݨیں دے ہِیوے؟'
    }
  },
  {
    id: 'how-do-i-say',
    sample: 'How do I say this in English?',
    topic: { en: 'How to say it', ur: 'کیسے کہیں', sk: 'کیویں آکھوں' },
    keys: ['how do i say', 'how to say', 'in english', 'کیسے کہیں', 'کیویں آکھاں', 'انگریزی میں کیسے'],
    answer: {
      en: "Say it the way you'd say it to a friend — short and simple. Type the Urdu line and I'll give you the everyday English.",
      ur: 'جیسے دوست سے بات کرتے ہیں، ویسے ہی کہیں — چھوٹا اور سیدھا۔ اردو میں لکھیں تو میں عام بول چال کی انگریزی بنا دوں گا۔',
      sk: 'جیویں سنگتی نال ڳالھ کریندے او، ایویں آکھو — نِکّا تے سدھا۔ اردو اِچ لکھو تاں میں عام ٻول چال دی انگریزی بݨا ݙیساں۔'
    }
  },
  {
    id: 'sleep',
    sample: 'What time do you sleep?',
    topic: { en: 'Sleep', ur: 'نیند', sk: 'نیند' },
    keys: ['sleep', 'go to bed', 'wake up', 'نیند', 'سونا', 'سو تے'],
    answer: {
      en: "I'm usually asleep by ten. Up at six, so early nights are a must. What about you?",
      ur: 'میں عام طور پر دس بجے تک سو جاتا ہوں۔ چھ بجے اٹھنا پڑتا ہے، اس لیے جلدی سونا ضروری ہے۔ آپ؟',
      sk: 'میں عام طور تے ݙہ وڄے تئیں سمہ وینداں۔ چھیں وڄے اُٹھݨا پوندا اے، ایں سانگے جلدی سمہݨا ضروری اے۔ تُساں؟'
    }
  },
  {
    id: 'water',
    sample: 'Can I get some water?',
    topic: { en: 'Water', ur: 'پانی', sk: 'پاݨی' },
    keys: ['water', 'پانی', 'پاݨی'],
    answer: {
      en: "Give me a minute — I'll get you some. It's hot today, isn't it?",
      ur: 'ایک منٹ — لے آتا ہوں۔ آج گرمی ہے، ہے نا؟',
      sk: 'ہک منٹ — گھن آنداں۔ اڄ گرمی اے، ہے ناں؟'
    }
  }
];

export const ASK_STARTERS = [
  'How are you?',
  "What's your name?",
  'What do you do?',
  'Where are you from?',
  "How's the weather today?",
  'What did you eat today?',
  'How do I get to the market?',
  'Do you want tea?',
  'How was your day?',
  'See you tomorrow.'
];

const NOT_FOUND = {
  en: "That one's outside my everyday set. Ask me about greetings, work, food, family, shopping, travel or health — I'll answer the way people actually talk.",
  ur: 'یہ سوال میرے روزمرہ سیٹ سے باہر ہے۔ سلام، کام، کھانا، خاندان، خریداری، سفر یا طبیعت کے بارے میں پوچھیں — میں ویسے جواب دوں گا جیسے لوگ بولتے ہیں۔',
  sk: 'ایہہ سوال میݙے روزمرہ سیٹ تُوں ٻاہر اے۔ سلام، کم، کھاݨاں، خاندان، خریداری، سفر یا طبیعت بارے پُچھو — میں ایویں جواب ݙیساں جیویں لوک ٻولدے ہِن۔'
};

const CLOSE = {
  en: "I don't have a ready answer for that, but this line from your course is close. Try it like this:",
  ur: 'اس کا تیار جواب میرے پاس نہیں، لیکن آپ کے کورس کا یہ جملہ قریب ہے۔ اس طرح کہیں:',
  sk: 'ایندے دا تیار جواب میکوں کائنی، پر تُہاݙے کورس دا ایہہ جملہ نیڑے اے۔ ایویں آکھو:'
};

const STOP = new Set(
  'a an the is are am was were be been do does did you your i me my we our they them he she it this that these those to of in on at for from with about and or but if so not no yes can could would should will please how what where when who why which there here have has had got get'.split(
    ' '
  )
);

// Course lines the agent can quote when the intent bank has nothing.
const CORPUS = (() => {
  const out = [];
  for (const lesson of CORE_LESSONS) {
    for (const s of lesson.sentences || []) {
      out.push({ en: s.en, ur: s.ur, sk: s.sk, day: lesson.id, title: lesson.title });
    }
  }
  for (const d of DIALOGUES) {
    for (const line of d.lines || []) {
      out.push({ en: line.en, ur: line.ur, sk: line.sk, day: null, title: d.title });
    }
  }
  return out;
})();

function englishOf(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreIntent(intent, padded, qNorm) {
  let score = 0;
  for (const key of intent.keys) {
    if (/[\u0600-\u06FF]/.test(key)) {
      if (qNorm.includes(normalize(key))) score += key.split(' ').length + 1;
    } else if (padded.includes(` ${key} `)) {
      score += key.split(' ').length;
    }
  }
  return score;
}

function searchCorpus(qEn) {
  const words = qEn.split(' ').filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return null;
  let best = null;
  let bestScore = 0;
  for (const line of CORPUS) {
    const text = ` ${englishOf(line.en)} `;
    let hits = 0;
    for (const w of words) if (text.includes(` ${w} `)) hits += 1;
    if (hits > bestScore) {
      bestScore = hits;
      best = line;
    }
  }
  return bestScore >= 2 ? best : null;
}

function suggestionsFor(id, seed = 0) {
  const pool = INTENTS.filter((i) => i.id !== id);
  const out = [];
  for (let i = 0; i < 3 && pool.length; i += 1) {
    out.push(pool[(seed + i * 7) % pool.length].sample);
  }
  return out;
}

export function askAnswer(question, { lang = 'ur' } = {}) {
  const raw = String(question || '').trim().slice(0, 300);
  if (!raw) return { kind: 'empty', answer: NOT_FOUND, suggestions: ASK_STARTERS.slice(0, 4) };

  let heard = null;
  let qEn = englishOf(raw);
  if (/[\u0600-\u06FF]/.test(raw)) {
    try {
      const tr = translate(raw, lang === 'sk' ? 'sk' : 'ur', 'daily');
      if (tr.ok && tr.confidence !== 'none' && tr.english) {
        heard = tr.english;
        qEn = englishOf(tr.english);
      }
    } catch {
      /* the intent bank still gets a chance on the raw text */
    }
  }

  const padded = ` ${qEn} `;
  const qNorm = normalize(raw);
  let best = null;
  let bestScore = 0;
  for (const intent of INTENTS) {
    const score = scoreIntent(intent, padded, qNorm);
    if (score > bestScore) {
      bestScore = score;
      best = intent;
    }
  }

  if (best) {
    return {
      kind: 'intent',
      question: raw,
      heard,
      topic: best.topic,
      answer: best.answer,
      suggestions: suggestionsFor(best.id, raw.length)
    };
  }

  const line = searchCorpus(qEn);
  if (line) {
    return {
      kind: 'corpus',
      question: raw,
      heard,
      topic: line.title,
      framing: CLOSE,
      answer: { en: line.en, ur: line.ur, sk: line.sk },
      day: line.day,
      suggestions: suggestionsFor('', raw.length)
    };
  }

  return {
    kind: 'none',
    question: raw,
    heard,
    topic: null,
    answer: NOT_FOUND,
    suggestions: suggestionsFor('', raw.length)
  };
}
