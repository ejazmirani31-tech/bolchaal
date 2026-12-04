// Script-to-course: turns a pasted Urdu/Saraiki script into a small practice course.
// It uses the same offline engine as the translator, so it is honest: lines it cannot
// phrase naturally are reported back instead of being invented.
import { translate } from './data/translate.js';
import { buildQuiz } from './data/course.js';
import { CORE_LESSONS } from './data/lessons.js';

const SPEAKER_PREFIX = /^([A-Za-z]{1,2}|[^\s:：]{1,4})\s*[:：]\s*/;

export function parseScript(raw, lang = 'ur', chunkSize = 6) {
  const text = String(raw || '').replace(/\r/g, '');
  const chunks = text
    .split(/[۔؟!\n]+|\.(?=\s|$)/)
    .map((s) => s.replace(SPEAKER_PREFIX, '').replace(/^[\s"'“”«»-]+|[\s"'“”«»-]+$/g, ''))
    .filter((s) => s.replace(/\s/g, '').length > 2);

  const seen = new Set();
  const unique = [];
  for (const c of chunks) {
    const key = c.replace(/\s+/g, ' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(key);
  }

  const allEnglish = CORE_LESSONS.flatMap((l) => l.sentences.map((s) => s.en));
  const accepted = [];
  const skipped = [];

  for (const line of unique) {
    const result = translate(line, lang, 'daily');
    if (result.ok && result.confidence !== 'approximate') {
      accepted.push({
        en: result.english,
        ur: lang === 'ur' ? line : '',
        sk: lang === 'sk' ? line : '',
        confidence: result.confidence
      });
    } else if (result.ok) {
      accepted.push({
        en: result.english,
        ur: lang === 'ur' ? line : '',
        sk: lang === 'sk' ? line : '',
        confidence: 'approximate',
        needsReview: true
      });
    } else {
      skipped.push(line);
    }
  }

  const lessons = [];
  for (let i = 0; i < accepted.length; i += chunkSize) {
    const sentences = accepted.slice(i, i + chunkSize);
    const first = sentences[0].en.replace(/[.!?]$/, '');
    const index = lessons.length + 1;
    lessons.push({
      id: index,
      title: {
        en: `Lesson ${index}: ${first.length > 42 ? first.slice(0, 42).trim() + '…' : first}`,
        ur: `سبق ${index}: ${first}`,
        sk: `سبق ${index}: ${first}`
      },
      sentences,
      quiz: buildQuiz(sentences, allEnglish)
    });
  }

  return {
    lessons,
    stats: {
      lines: unique.length,
      accepted: accepted.length,
      skipped: skipped.length,
      skippedSamples: skipped.slice(0, 8)
    }
  };
}
