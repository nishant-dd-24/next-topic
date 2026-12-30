import { findHidden } from './hidden.ts';
import { keyId } from './keyid.ts';
import { cleanText, sameText } from './text.ts';
import { isDay } from './time.ts';
import type { Fate, Part, Question, Topic } from './types.ts';

export interface TopicFile {
  topic: Topic;
  /** The text after "checked:", such as "2026-12-27, OSTEP chapter 23" or "no" */
  source: string;
  /** The old name when the topic got its permanent one */
  formerly: string | null;
}
export interface Checked<T> {
  value: T | null;
  /** Each one says the line and what is wrong. Not empty: value is null. */
  problems: string[];
  /** Worth reading, but no reason to refuse */
  notices: string[];
}

const ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const WAS_RE = /^([0-9a-f]{6})\s+(reworded|wrong)$/;
const MAX_ID = 80;
const MAX_SHORT = 120;
const MAX_ASK = 500;
const MAX_KEY_COUNT = 6;
const MAX_KEY_LEN = 200;
const MAX_HIDE_COUNT = 12;
const MAX_HIDE_LEN = 80;
const MAX_HINT = 300;
const MAX_NEEDS = 40;
const MAX_TOPIC_PARTS = 12;
const MAX_DRAFT_PARTS = 4;

type State =
  | 'id'
  | 'title'
  | 'subject'
  | 'needs'
  | 'checked'
  | 'after_checked'
  | 'part'
  | 'first_ask'
  | 'first_key'
  | 'first_hide'
  | 'first_hint'
  | 'then_ask'
  | 'then_key'
  | 'then_hide'
  | 'then_hint';

interface RawQuestion {
  ask: string;
  askLine: number;
  key: string[];
  was: Record<string, Fate>;
  wasLines: Record<string, number>;
  hide: string[];
  hint: string;
  hintLine: number;
}

interface RawPart {
  name: string;
  partLine: number;
  first: RawQuestion;
  then: RawQuestion;
}

interface ParsedSections {
  id: string;
  title: string;
  subject: string;
  needs: string[];
  checked: boolean;
  source: string;
  formerly: string | null;
  rawParts: RawPart[];
  problems: string[];
  structuralError: boolean;
}

function emptyRawQuestion(): RawQuestion {
  return { ask: '', askLine: 1, key: [], was: {}, wasLines: {}, hide: [], hint: '', hintLine: 1 };
}

function isValidId(value: string): boolean {
  return value.length <= MAX_ID && ID_RE.test(value);
}

function splitList(value: string): string[] {
  if (value.length === 0) return [];
  return value
    .split(';')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function checkLength(
  problems: string[],
  lineNo: number,
  label: string,
  value: string,
  max: number,
): void {
  if (value.length < 1 || value.length > max) {
    problems.push(`line ${String(lineNo)}: ${label} must be 1 to ${String(max)} characters`);
  }
}

function checkKey(problems: string[], lineNo: number, value: string): string[] {
  const items = splitList(value);
  if (items.length < 1 || items.length > MAX_KEY_COUNT) {
    problems.push(`line ${String(lineNo)}: key must have 1 to ${String(MAX_KEY_COUNT)} points`);
  }
  for (const item of items) {
    if (item.length > MAX_KEY_LEN) {
      problems.push(`line ${String(lineNo)}: key point must be at most ${String(MAX_KEY_LEN)} characters`);
    }
  }
  return items;
}

function checkHide(problems: string[], lineNo: number, value: string): string[] {
  const items = splitList(value);
  if (items.length > MAX_HIDE_COUNT) {
    problems.push(`line ${String(lineNo)}: hide may have at most ${String(MAX_HIDE_COUNT)} entries`);
  }
  for (const item of items) {
    if (item.length > MAX_HIDE_LEN) {
      problems.push(`line ${String(lineNo)}: hidden word must be at most ${String(MAX_HIDE_LEN)} characters`);
    }
  }
  return items;
}

function checkWas(problems: string[], lineNo: number, value: string, q: RawQuestion): void {
  const match = WAS_RE.exec(value);
  if (match === null || match[1] === undefined) {
    problems.push(`line ${String(lineNo)}: was must be six hex characters followed by "reworded" or "wrong"`);
    return;
  }
  const oldId = match[1];
  const fate: Fate = match[2] === 'wrong' ? 'wrong' : 'reworded';
  if (Object.hasOwn(q.was, oldId)) {
    problems.push(`line ${String(lineNo)}: duplicate was entry ${oldId}`);
    return;
  }
  q.was[oldId] = fate;
  q.wasLines[oldId] = lineNo;
}

function stripOuterFence(lines: string[]): { lines: string[]; offset: number } {
  let start = 0;
  while (start < lines.length && (lines[start] ?? '').trim().length === 0) start += 1;
  let end = lines.length - 1;
  while (end >= start && (lines[end] ?? '').trim().length === 0) end -= 1;
  if (end <= start) return { lines, offset: 0 };
  const first = (lines[start] ?? '').trim();
  const last = (lines[end] ?? '').trim();
  if (first.startsWith('```') && last === '```') {
    return { lines: lines.slice(start + 1, end), offset: start + 1 };
  }
  return { lines, offset: 0 };
}

function requiredAtEnd(state: State, mode: 'topic' | 'draft', partCount: number): string | null {
  switch (state) {
    case 'id':
    case 'title':
    case 'subject':
    case 'needs':
    case 'checked':
      return state;
    case 'after_checked':
      return null;
    case 'part':
      return mode === 'draft' && partCount === 0 ? 'part' : null;
    case 'first_ask':
      return 'ask';
    case 'first_key':
      return 'key';
    case 'first_hide':
      return 'hide';
    case 'first_hint':
      return 'hint';
    case 'then_ask':
      return 'then';
    case 'then_key':
      return 'key';
    case 'then_hide':
      return 'hide';
    case 'then_hint':
      return 'hint';
  }
}

function parseSections(rawText: string, mode: 'topic' | 'draft'): ParsedSections {
  const cleaned = cleanText(rawText).split('\n');
  const sliced = mode === 'draft' ? stripOuterFence(cleaned) : { lines: cleaned, offset: 0 };
  const lines = sliced.lines;
  const offset = sliced.offset;

  let state: State = mode === 'topic' ? 'id' : 'part';
  let id = '';
  let title = '';
  let subject = '';
  let needs: string[] = [];
  let checked = false;
  let source = '';
  let formerly: string | null = null;
  const rawParts: RawPart[] = [];
  let current: RawPart | null = null;
  const problems: string[] = [];
  let structuralError = false;
  let lastNonEmpty = offset + 1;

  const failOrder = (lineNo: number, expected: string, found: string): void => {
    problems.push(`line ${String(lineNo)}: expected "${expected}:", found "${found}"`);
    structuralError = true;
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNo = offset + i + 1;
    const trimmed = (lines[i] ?? '').trim();
    if (trimmed.length === 0) continue;
    lastNonEmpty = lineNo;
    if (trimmed.startsWith('#')) continue;

    const colon = trimmed.indexOf(':');
    const name = colon === -1 ? trimmed : trimmed.slice(0, colon).trim();
    const value = colon === -1 ? '' : trimmed.slice(colon + 1).trim();
    const found = colon === -1 ? name : `${name}:`;

    switch (state) {
      case 'id':
        if (name !== 'id') {
          failOrder(lineNo, 'id', found);
          break;
        }
        id = value;
        if (!isValidId(value)) problems.push(`line ${String(lineNo)}: invalid id`);
        state = 'title';
        break;
      case 'title':
        if (name !== 'title') {
          failOrder(lineNo, 'title', found);
          break;
        }
        title = value;
        checkLength(problems, lineNo, 'title', value, MAX_SHORT);
        state = 'subject';
        break;
      case 'subject':
        if (name !== 'subject') {
          failOrder(lineNo, 'subject', found);
          break;
        }
        subject = value;
        checkLength(problems, lineNo, 'subject', value, MAX_SHORT);
        state = 'needs';
        break;
      case 'needs':
        if (name !== 'needs') {
          failOrder(lineNo, 'needs', found);
          break;
        }
        needs = value.length === 0 ? [] : value.split(/\s+/).filter((entry) => entry.length > 0);
        if (needs.length > MAX_NEEDS) {
          problems.push(`line ${String(lineNo)}: needs may have at most ${String(MAX_NEEDS)} entries`);
        }
        for (const entry of needs) {
          if (!isValidId(entry)) {
            problems.push(`line ${String(lineNo)}: invalid id in needs`);
          }
        }
        state = 'checked';
        break;
      case 'checked':
        if (name !== 'checked') {
          failOrder(lineNo, 'checked', found);
          break;
        }
        source = value;
        if (value === 'no') {
          checked = false;
        } else if (value.length >= 10 && isDay(value.slice(0, 10))) {
          checked = true;
        } else {
          problems.push(`line ${String(lineNo)}: checked must begin with a real date or be "no"`);
        }
        state = 'after_checked';
        break;
      case 'after_checked':
        if (name === 'formerly') {
          formerly = value;
          if (!isValidId(value)) problems.push(`line ${String(lineNo)}: invalid formerly id`);
          state = 'part';
          break;
        }
        if (name === 'part') {
          checkLength(problems, lineNo, 'part name', value, MAX_SHORT);
          current = { name: value, partLine: lineNo, first: emptyRawQuestion(), then: emptyRawQuestion() };
          state = 'first_ask';
          break;
        }
        failOrder(lineNo, 'part', found);
        break;
      case 'part':
        if (name !== 'part') {
          failOrder(lineNo, 'part', found);
          break;
        }
        checkLength(problems, lineNo, 'part name', value, MAX_SHORT);
        current = { name: value, partLine: lineNo, first: emptyRawQuestion(), then: emptyRawQuestion() };
        state = 'first_ask';
        break;
      case 'first_ask':
        if (name !== 'ask' || current === null) {
          failOrder(lineNo, 'ask', found);
          break;
        }
        current.first.ask = value;
        current.first.askLine = lineNo;
        checkLength(problems, lineNo, 'question', value, MAX_ASK);
        state = 'first_key';
        break;
      case 'first_key':
        if (name !== 'key' || current === null) {
          failOrder(lineNo, 'key', found);
          break;
        }
        current.first.key = checkKey(problems, lineNo, value);
        state = 'first_hide';
        break;
      case 'first_hide':
        if (name === 'was' && current !== null) {
          if (mode === 'draft') {
            problems.push(`line ${String(lineNo)}: was is not allowed in a draft`);
          } else {
            checkWas(problems, lineNo, value, current.first);
          }
          break;
        }
        if (name !== 'hide' || current === null) {
          failOrder(lineNo, 'hide', found);
          break;
        }
        current.first.hide = checkHide(problems, lineNo, value);
        state = 'first_hint';
        break;
      case 'first_hint':
        if (name !== 'hint' || current === null) {
          failOrder(lineNo, 'hint', found);
          break;
        }
        current.first.hint = value;
        current.first.hintLine = lineNo;
        checkLength(problems, lineNo, 'hint', value, MAX_HINT);
        state = 'then_ask';
        break;
      case 'then_ask':
        if (name !== 'then' || current === null) {
          failOrder(lineNo, 'then', found);
          break;
        }
        current.then.ask = value;
        current.then.askLine = lineNo;
        checkLength(problems, lineNo, 'question', value, MAX_ASK);
        state = 'then_key';
        break;
      case 'then_key':
        if (name !== 'key' || current === null) {
          failOrder(lineNo, 'key', found);
          break;
        }
        current.then.key = checkKey(problems, lineNo, value);
        state = 'then_hide';
        break;
      case 'then_hide':
        if (name === 'was' && current !== null) {
          if (mode === 'draft') {
            problems.push(`line ${String(lineNo)}: was is not allowed in a draft`);
          } else {
            checkWas(problems, lineNo, value, current.then);
          }
          break;
        }
        if (name !== 'hide' || current === null) {
          failOrder(lineNo, 'hide', found);
          break;
        }
        current.then.hide = checkHide(problems, lineNo, value);
        state = 'then_hint';
        break;
      case 'then_hint':
        if (name !== 'hint' || current === null) {
          failOrder(lineNo, 'hint', found);
          break;
        }
        current.then.hint = value;
        current.then.hintLine = lineNo;
        checkLength(problems, lineNo, 'hint', value, MAX_HINT);
        rawParts.push(current);
        current = null;
        state = 'part';
        break;
    }

    if (structuralError) break;
  }

  if (!structuralError) {
    const expected = requiredAtEnd(state, mode, rawParts.length);
    if (expected !== null) {
      problems.push(`line ${String(lastNonEmpty)}: expected "${expected}:", found the end`);
      structuralError = true;
    }
  }

  return { id, title, subject, needs, checked, source, formerly, rawParts, problems, structuralError };
}

function buildQuestion(raw: RawQuestion, key_id: string, problems: string[]): Question {
  if (Object.hasOwn(raw.was, key_id)) {
    const lineNo = raw.wasLines[key_id] ?? raw.askLine;
    problems.push(`line ${String(lineNo)}: was names the question's own fingerprint ${key_id}`);
  }
  return {
    ask: raw.ask,
    key: raw.key,
    key_id,
    was: raw.was,
    hide: raw.hide,
    hint: raw.hint,
  };
}

function checkQuestions(
  rawParts: readonly RawPart[],
  taken: readonly string[],
  problems: string[],
): void {
  const seenAsks: string[] = [];
  for (const part of rawParts) {
    for (const rawQ of [part.first, part.then]) {
      const inAsk = findHidden(rawQ.ask, rawQ.hide, []);
      if (inAsk !== null) {
        problems.push(`line ${String(rawQ.askLine)}: question contains hidden word "${inAsk}"`);
      }
      const inHint = findHidden(rawQ.hint, rawQ.hide, []);
      if (inHint !== null) {
        problems.push(`line ${String(rawQ.hintLine)}: hint contains hidden word "${inHint}"`);
      }
      if (rawQ.ask.length > 0 && taken.some((existing) => sameText(existing, rawQ.ask))) {
        problems.push(`line ${String(rawQ.askLine)}: question already exists in this topic`);
      }
    }
    if (part.first.ask.length > 0) {
      if (seenAsks.some((seen) => sameText(seen, part.first.ask))) {
        problems.push(`line ${String(part.first.askLine)}: question appears twice in this topic`);
      }
      seenAsks.push(part.first.ask);
    }
    if (part.then.ask.length > 0) {
      if (part.first.ask.length > 0 && sameText(part.first.ask, part.then.ask)) {
        problems.push(`line ${String(part.then.askLine)}: then repeats the part's first question`);
      } else if (seenAsks.some((seen) => sameText(seen, part.then.ask))) {
        problems.push(`line ${String(part.then.askLine)}: question appears twice in this topic`);
      }
      seenAsks.push(part.then.ask);
    }
  }
}

function checkPublished(
  published: Topic,
  parts: readonly Part[],
  problems: string[],
  notices: string[],
): void {
  const present = new Set<string>();
  const currentNames = new Set<string>();
  const currentKeys = new Set<string>();
  const currentAsks: string[] = [];

  for (const part of parts) {
    currentNames.add(part.name);
    for (const q of [part.first, part.then]) {
      present.add(q.key_id);
      currentKeys.add(q.key_id);
      currentAsks.push(q.ask);
      for (const oldId of Object.keys(q.was)) {
        present.add(oldId);
      }
    }
  }

  for (const pubPart of published.parts) {
    const missing: { id: string; fate: Fate; isOldWas: boolean }[] = [];
    for (const pubQ of [pubPart.first, pubPart.then]) {
      if (!present.has(pubQ.key_id)) {
        missing.push({ id: pubQ.key_id, fate: 'reworded', isOldWas: false });
      }
      for (const [oldId, oldFate] of Object.entries(pubQ.was)) {
        if (!present.has(oldId)) {
          missing.push({ id: oldId, fate: oldFate, isOldWas: true });
        }
      }
    }
    if (missing.length === 0) continue;

    const stillThere =
      currentNames.has(pubPart.name) ||
      [pubPart.first, pubPart.then].some(
        (pubQ) =>
          currentKeys.has(pubQ.key_id) ||
          currentAsks.some((ask) => sameText(ask, pubQ.ask)),
      );

    if (stillThere) {
      for (const item of missing) {
        if (item.isOldWas) {
          problems.push(`part "${pubPart.name}" lost ${item.id}; add: was: ${item.id} ${item.fate}`);
        } else {
          problems.push(`part "${pubPart.name}" lost ${item.id}; add: was: ${item.id} reworded (or \`wrong\`)`);
        }
      }
    } else {
      notices.push(`part "${pubPart.name}" was removed`);
    }
  }
}

async function readParts(
  parsed: ParsedSections,
  maxParts: number,
  taken: readonly string[],
): Promise<Part[]> {
  if (!parsed.structuralError && parsed.rawParts.length > maxParts) {
    const extra = parsed.rawParts[maxParts];
    const lineNo = extra?.partLine ?? 1;
    parsed.problems.push(`line ${String(lineNo)}: at most ${String(maxParts)} parts are allowed`);
  }

  const parts: Part[] = [];
  for (const rawPart of parsed.rawParts) {
    const firstId = await keyId(rawPart.first.ask, rawPart.first.key);
    const thenId = await keyId(rawPart.then.ask, rawPart.then.key);
    parts.push({
      name: rawPart.name,
      first: buildQuestion(rawPart.first, firstId, parsed.problems),
      then: buildQuestion(rawPart.then, thenId, parsed.problems),
    });
  }

  if (!parsed.structuralError) {
    checkQuestions(parsed.rawParts, taken, parsed.problems);
  }
  return parts;
}

/** Reads list/topics/<id>.md. published is the topic as both devices know it now, or null for a new one. */
export async function readTopicFile(text: string, published: Topic | null): Promise<Checked<TopicFile>> {
  const parsed = parseSections(text, 'topic');
  const parts = await readParts(parsed, MAX_TOPIC_PARTS, []);
  const notices: string[] = [];

  if (!parsed.structuralError && published !== null) {
    checkPublished(published, parts, parsed.problems, notices);
  }

  if (parsed.problems.length > 0) {
    return { value: null, problems: parsed.problems, notices };
  }

  return {
    value: {
      topic: {
        id: parsed.id,
        title: parsed.title,
        subject: parsed.subject,
        needs: parsed.needs,
        checked: parsed.checked,
        parts,
      },
      source: parsed.source,
      formerly: parsed.formerly,
    },
    problems: [],
    notices,
  };
}

function writeQuestionLines(label: 'ask' | 'then', q: Question): string[] {
  const lines = [`${label}: ${q.ask}`, `key: ${q.key.join('; ')}`];
  for (const oldId of Object.keys(q.was).sort()) {
    const fate = q.was[oldId];
    if (fate !== undefined) {
      lines.push(`was: ${oldId} ${fate}`);
    }
  }
  lines.push(q.hide.length === 0 ? 'hide:' : `hide: ${q.hide.join('; ')}`);
  lines.push(`hint: ${q.hint}`);
  return lines;
}

export function writeTopicFile(file: TopicFile): string {
  const { topic, source, formerly } = file;
  const lines = [
    `id: ${topic.id}`,
    `title: ${topic.title}`,
    `subject: ${topic.subject}`,
    topic.needs.length === 0 ? 'needs:' : `needs: ${topic.needs.join(' ')}`,
    `checked: ${source}`,
  ];
  if (formerly !== null) {
    lines.push(`formerly: ${formerly}`);
  }
  for (const part of topic.parts) {
    lines.push('');
    lines.push(`part: ${part.name}`);
    lines.push(...writeQuestionLines('ask', part.first));
    lines.push(...writeQuestionLines('then', part.then));
  }
  return lines.join('\n') + '\n';
}

/** Reads what a model answered to draft.txt: only parts. taken holds the questions the topic already has. */
export async function readDraft(text: string, taken: readonly string[]): Promise<Checked<Part[]>> {
  const parsed = parseSections(text, 'draft');
  const parts = await readParts(parsed, MAX_DRAFT_PARTS, taken);
  if (parsed.problems.length > 0) {
    return { value: null, problems: parsed.problems, notices: [] };
  }
  return { value: parts, problems: [], notices: [] };
}

/** Reads list/order.txt */
export function readOrder(text: string): Checked<string[]> {
  const lines = cleanText(text).split('\n');
  const order: string[] = [];
  const seen = new Set<string>();
  const problems: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const entry = (lines[i] ?? '').trim();
    if (entry.length === 0 || entry.startsWith('#')) continue;
    if (seen.has(entry)) {
      problems.push(`line ${String(i + 1)}: duplicate entry "${entry}"`);
      continue;
    }
    seen.add(entry);
    order.push(entry);
  }
  return { value: problems.length === 0 ? order : null, problems, notices: [] };
}

export function writeOrder(order: readonly string[]): string {
  const lines = [
    '# One topic a line, in the order to learn.',
    '# Move a line to reorder, delete it to drop.',
    ...order,
  ];
  return lines.join('\n') + '\n';
}
