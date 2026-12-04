// Human male voice recordings.
// A recording is uploaded by the super admin and attached to one exact sentence,
// dialogue line or whole dialogue. Nothing here generates speech: if a target has
// no published recording the app says so instead of falling back to a machine voice.
import crypto from 'node:crypto';
import { db, listDays, getDialogues, getGrammarList } from './db.js';
import { bankEnglish } from './data/translate.js';

// Comparison key for a sentence: case, punctuation and apostrophes do not matter.
export function normalizeSpeech(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function textKey(text) {
  return crypto.createHash('sha1').update(normalizeSpeech(text)).digest('hex').slice(0, 12);
}

export function clipMeta(row) {
  return {
    id: row.id,
    target: row.target,
    label: row.label,
    kind: row.kind,
    lesson: row.lesson,
    speaker: row.speaker,
    lang: row.lang,
    mime: row.mime,
    bytes: row.bytes,
    published: Boolean(row.published),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    url: `/api/voice/${row.id}?v=${encodeURIComponent(row.updated_at)}`
  };
}

// Every line in the app that can carry a human recording, with its stable target id.
export function listVoiceTargets() {
  const targets = [];

  for (const day of listDays()) {
    const title = day.title?.en || `Day ${day.day}`;
    (day.sentences || []).forEach((sentence, index) => {
      if (!sentence.en) return;
      targets.push({
        target: `course:${day.day}:${index}`,
        text: sentence.en,
        kind: 'sentence',
        lesson: `course:${day.day}`,
        group: 'course',
        groupLabel: `Day ${day.day} · ${title}`
      });
    });
  }

  for (const dialogue of getDialogues()) {
    const title = dialogue.title?.en || dialogue.id;
    targets.push({
      target: `dialogue:${dialogue.id}`,
      text: title,
      kind: 'dialogue',
      lesson: `dialogue:${dialogue.id}`,
      group: 'dialogue',
      groupLabel: `Dialogue · ${title}`
    });
    (dialogue.lines || []).forEach((line, index) => {
      if (!line.en) return;
      targets.push({
        target: `dialogue:${dialogue.id}:${index}`,
        text: line.en,
        kind: 'sentence',
        lesson: `dialogue:${dialogue.id}`,
        group: 'dialogue',
        groupLabel: `Dialogue · ${title}`
      });
    });
  }

  for (const topic of getGrammarList()) {
    const title = topic.title?.en || topic.slug;
    (topic.sections || []).forEach((section, si) => {
      (section.examples || []).forEach((example, ei) => {
        if (!example.en) return;
        targets.push({
          target: `grammar:${topic.slug}:${si}:${ei}`,
          text: example.en,
          kind: 'sentence',
          lesson: `grammar:${topic.slug}`,
          group: 'grammar',
          groupLabel: `Grammar · ${title}`
        });
      });
    });
  }

  for (const phrase of bankEnglish()) {
    targets.push({
      target: `phrase:${textKey(phrase.en)}`,
      text: phrase.en,
      kind: 'sentence',
      lesson: 'phrase-bank',
      group: 'phrase',
      groupLabel: 'Everyday phrases'
    });
  }

  return targets;
}

export function voiceStats() {
  const targets = listVoiceTargets();
  const rows = db.query('SELECT target, published, speaker FROM voice_clips').all();
  const published = rows.filter((r) => r.published).length;
  const targetIds = new Set(targets.map((t) => t.target));
  return {
    total: targets.length,
    recorded: rows.filter((r) => targetIds.has(r.target)).length,
    published,
    drafts: rows.length - published,
    speakers: [...new Set(rows.map((r) => r.speaker).filter(Boolean))].slice(0, 12)
  };
}
