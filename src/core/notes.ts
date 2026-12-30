import promptOpenRaw from '../../data/prompt-open.txt?raw';
import promptRaw from '../../data/prompt.txt?raw';
import { LETTERS } from './ids.ts';
import { cleanText, MAX_ANSWER, MAX_BLOCK, MAX_PASTE, sameText } from './text.ts';
import type { Code, Question, Turn } from './types.ts';

const CHAT_LINK_PREFIX = 'https://chatgpt.com/?q=';
const MAX_CHAT_LINK = 6000;
const MAX_ASKED = 4000;
const MAX_META = 400;

const NOTES_LINE_RE = /^NOTES(?:\s|$)/;
const END_LINE_RE = /^END(?:\s+[A-Za-z0-9-]{4,10})?$/;
const CODE_RE = new RegExp(`^[${LETTERS}]{6}$`);
const TOPIC_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const MAX_TOPIC_LEN = 80;

type Label = 'asked' | 'said' | 'you' | 'stopped' | 'shaky';
const LABELS: readonly { prefix: string; label: Label }[] = [
  { prefix: 'asked:', label: 'asked' },
  { prefix: 'i said:', label: 'said' },
  { prefix: 'you:', label: 'you' },
  { prefix: 'stopped at:', label: 'stopped' },
  { prefix: 'shaky:', label: 'shaky' },
];

export interface PromptInput {
  id: string;
  title: string;
  /** What they got last time and what is open, or null on a first visit */
  last_time: string | null;
  first: Question | null;
  then: Question | null;
  code: Code;
}

function flatLine(value: string): string {
  return value.replace(/\r\n|[\n\r\u2028\u2029]/g, ' ');
}

/** The text for another chat app. */
export function chatPrompt(input: PromptInput): string {
  const hasQuestions = input.first !== null && input.then !== null;
  let template = (hasQuestions ? promptRaw : promptOpenRaw).trimEnd();
  if (!input.last_time) {
    template = template.replace(/^LAST TIME \{\{last\}\}\r?\n/m, '');
  }
  const values: Record<string, string> = {
    id: flatLine(input.id),
    title: flatLine(input.title),
    last: input.last_time === null ? '' : flatLine(input.last_time),
    ask1: input.first === null ? '' : flatLine(input.first.ask),
    key1: input.first === null ? '' : flatLine(input.first.key.join('; ')),
    hint1: input.first === null ? '' : flatLine(input.first.hint),
    ask2: input.then === null ? '' : flatLine(input.then.ask),
    key2: input.then === null ? '' : flatLine(input.then.key.join('; ')),
    hint2: input.then === null ? '' : flatLine(input.then.hint),
    code: flatLine(input.code),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    Object.hasOwn(values, name) ? (values[name] ?? '') : '',
  );
}

/** The link that opens ChatGPT with the prompt, or null when it would be longer than 6,000 characters. */
export function chatLink(prompt: string): string | null {
  const link = CHAT_LINK_PREFIX + encodeURIComponent(prompt);
  return link.length > MAX_CHAT_LINK ? null : link;
}

export interface NotesBlock {
  /** null: the block has no code, or one that can't be read */
  code: Code | null;
  topic: string | null;
  /** false: the END line is missing */
  whole: boolean;
  answers: { asked: string; said: string; chat_app: NonNullable<Turn['chat_app']> }[];
  stopped: string | null;
  shaky: string | null;
  /** The text of the block as it was pasted */
  text: string;
}

function bareLine(raw: string): string {
  return raw.replace(/^[>\s]+/, '').replace(/^[\s*-]+/, '').replaceAll('**', '').trimEnd();
}

function labelOf(bare: string): Label | null {
  const lower = bare.toLowerCase();
  for (const entry of LABELS) {
    if (lower.startsWith(entry.prefix)) return entry.label;
  }
  return null;
}

function valueAfterColon(raw: string): string {
  const colon = raw.indexOf(':');
  if (colon === -1) return raw.trim();
  return raw.slice(colon + 1).replace(/^\*\*/, '').trim();
}

function parseHeader(bareFirst: string): { code: Code | null; topic: string | null } {
  const rest = bareFirst.slice('NOTES'.length).trim();
  const tokens = rest === '' ? [] : rest.split(/\s+/);
  const firstWord = tokens[0];
  const code = firstWord !== undefined && CODE_RE.test(firstWord) ? firstWord : null;
  let topic: string | null = null;
  for (const word of tokens) {
    if (
      word.length <= MAX_TOPIC_LEN &&
      (word.includes('.') || word.startsWith('new-')) &&
      TOPIC_RE.test(word)
    ) {
      topic = word;
      break;
    }
  }
  return { code, topic };
}

function parseChatApp(value: string): NonNullable<Turn['chat_app']> {
  const lower = value.toLowerCase();
  if (lower.startsWith('accepted')) return 'accepted';
  if (lower.startsWith('gave a hint')) return 'gave a hint';
  if (lower.startsWith('explained')) return 'explained';
  return 'asked again';
}

function parseMeta(value: string): string | null {
  const cut = value.slice(0, MAX_META).trim();
  const lower = cut.toLowerCase();
  if (cut === '' || lower === 'none' || lower === 'none.') return null;
  return cut;
}

function parseBlock(
  rawLines: string[],
  bareLines: string[],
  start: number,
  end: number,
  endedWithEnd: boolean,
): NotesBlock | null {
  const firstBare = bareLines[start];
  if (firstBare === undefined) return null;
  const { code, topic } = parseHeader(firstBare);

  const fields: { label: Label; lines: string[] }[] = [];
  const bodyEnd = endedWithEnd ? end - 1 : end;
  for (let i = start + 1; i < bodyEnd; i++) {
    const raw = rawLines[i];
    const bare = bareLines[i];
    if (raw === undefined || bare === undefined) continue;
    if (raw.trim() === '') continue;
    const label = labelOf(bare);
    if (label !== null) {
      fields.push({ label, lines: [valueAfterColon(raw)] });
    } else {
      const current = fields[fields.length - 1];
      if (current !== undefined) {
        current.lines.push(raw);
      }
    }
  }

  const answers: NotesBlock['answers'] = [];
  let lastAsked: string | null = null;
  let youSetForLast = false;
  let stopped: string | null = null;
  let shaky: string | null = null;

  for (const field of fields) {
    const value = field.lines.join('\n').trim();
    if (field.label === 'asked') {
      lastAsked = value === '' ? null : value;
    } else if (field.label === 'said') {
      if (value !== '' && value !== '<my answer>' && lastAsked !== null) {
        answers.push({
          asked: lastAsked.slice(0, MAX_ASKED),
          said: value,
          chat_app: 'asked again',
        });
        youSetForLast = false;
      }
    } else if (field.label === 'you') {
      const lastAnswer = answers[answers.length - 1];
      if (lastAnswer !== undefined && !youSetForLast) {
        lastAnswer.chat_app = parseChatApp(value);
        youSetForLast = true;
      }
    } else if (field.label === 'stopped') {
      stopped = parseMeta(value);
    } else if (field.label === 'shaky') {
      shaky = parseMeta(value);
    }
  }

  if (answers.length === 0) return null;

  const rawBlock = rawLines.slice(start, end).join('\n').trim();
  const wasCut = rawBlock.length > MAX_BLOCK;
  const text = wasCut ? rawBlock.slice(0, MAX_BLOCK) : rawBlock;
  const whole = endedWithEnd && !wasCut;

  return {
    code,
    topic,
    whole,
    answers,
    stopped,
    shaky,
    text,
  };
}

/** All blocks of notes in a pasted text, in order. Empty when there are none. */
export function readNotes(pasted: string): NotesBlock[] {
  const cleaned = cleanText(pasted).slice(0, MAX_PASTE);
  const rawLines = cleaned.split(/[\n\u2028\u2029]/);
  const bareLines = rawLines.map(bareLine);

  const blocks: NotesBlock[] = [];
  let i = 0;
  while (i < rawLines.length) {
    const bare = bareLines[i];
    if (bare === undefined || !NOTES_LINE_RE.test(bare)) {
      i += 1;
      continue;
    }
    const start = i;
    let end = rawLines.length;
    let endedWithEnd = false;
    let j = start + 1;
    while (j < rawLines.length) {
      const nextBare = bareLines[j];
      if (nextBare === undefined) break;
      if (END_LINE_RE.test(nextBare)) {
        end = j + 1;
        endedWithEnd = true;
        break;
      }
      if (NOTES_LINE_RE.test(nextBare) || nextBare.startsWith('```')) {
        end = j;
        break;
      }
      j += 1;
    }
    const block = parseBlock(rawLines, bareLines, start, end, endedWithEnd);
    if (block !== null) {
      blocks.push(block);
    }
    i = end;
  }
  return blocks;
}

function clampTry(count: number): 1 | 2 | 3 {
  if (count <= 1) return 1;
  if (count === 2) return 2;
  return 3;
}

/** Turns answers into turns. first and then are the questions that stood in the prompt. */
export function notesToTurns(block: NotesBlock, first: Question | null, then: Question | null, at: string): Turn[] {
  const turns: Turn[] = [];

  let seenThen = false;
  let lastThenChatApp: NonNullable<Turn['chat_app']> | null = null;
  let ownSinceThen = false;

  let firstCount = 0;
  let thenCount = 0;
  let ownTry = 0;
  let lastQuestion: 'first' | 'then' | 'own' | null = null;
  let lastOwnChatApp: NonNullable<Turn['chat_app']> | null = null;

  for (let i = 0; i < block.answers.length; i++) {
    const answer = block.answers[i];
    if (answer === undefined) continue;

    let question: 'first' | 'then' | 'own';
    if (first === null || then === null) {
      question = 'own';
    } else if (!seenThen) {
      if (sameText(answer.asked, then.ask)) {
        question = 'then';
        seenThen = true;
        lastThenChatApp = answer.chat_app;
        ownSinceThen = false;
      } else {
        question = 'first';
      }
    } else if (sameText(answer.asked, then.ask)) {
      question = 'then';
      lastThenChatApp = answer.chat_app;
      ownSinceThen = false;
    } else if (lastThenChatApp !== 'accepted' && !ownSinceThen) {
      question = 'then';
      lastThenChatApp = answer.chat_app;
      ownSinceThen = false;
    } else {
      question = 'own';
      ownSinceThen = true;
    }

    let tryNum: 1 | 2 | 3;
    if (question === 'first') {
      firstCount += 1;
      tryNum = clampTry(firstCount);
    } else if (question === 'then') {
      thenCount += 1;
      tryNum = clampTry(thenCount);
    } else {
      if (lastQuestion !== 'own' || lastOwnChatApp === 'accepted' || lastOwnChatApp === 'explained') {
        ownTry = 1;
      } else {
        ownTry += 1;
      }
      tryNum = clampTry(ownTry);
      lastOwnChatApp = answer.chat_app;
    }
    lastQuestion = question;

    const turn: Turn = {
      n: i + 1,
      at,
      asked: answer.asked,
      said: answer.said.slice(0, MAX_ANSWER),
      question,
      try: tryNum,
      result: 'pasted',
      judged_by: 'you',
      chat_app: answer.chat_app,
    };
    if (question === 'first' && first !== null) {
      turn.key_id = first.key_id;
    } else if (question === 'then' && then !== null) {
      turn.key_id = then.key_id;
    }
    turns.push(turn);
  }

  return turns;
}
