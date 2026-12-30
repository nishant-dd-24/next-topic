import { AppError } from '../core/errors.ts';
import { baseCode, newCode } from '../core/ids.ts';
import { presentName } from '../core/list.ts';
import type { CurrentList, ListedTopic } from '../core/list.ts';
import { chatLink, chatPrompt, notesToTurns, readNotes } from '../core/notes.ts';
import type { NotesBlock } from '../core/notes.ts';
import { dueTopics } from '../core/pick.ts';
import { dayOf, daysBetween, momentOf } from '../core/time.ts';
import type { Code, Day, EndsAs, LessonFile, PartState, TopicState, TopicStates, Turn } from '../core/types.ts';
import type { Values } from '../io/store.ts';
import type { App } from './app.ts';
import type { Knowledge } from './knowledge.ts';
import { freshCode, stamp } from './saving.ts';

const MAX_CHATS = 30;
const GOT_ENDS: ReadonlySet<EndsAs> = new Set<EndsAs>(['without help', 'got it', 'confirmed']);

interface SoFar {
  files: LessonFile[];
  nextPart: number;
  lastN: number;
}

function topicOf(list: CurrentList, id: string): ListedTopic | undefined {
  return Object.hasOwn(list.topics, id) ? list.topics[id] : undefined;
}

function stateOf(states: TopicStates, id: string): TopicState | undefined {
  return Object.hasOwn(states, id) ? states[id] : undefined;
}

function cardOfPart(listed: ListedTopic, index: number, partState: PartState | undefined): Card | null {
  const part = listed.parts[index];
  if (part === undefined) return null;
  const asks = partState === undefined ? 'first' : partState.asks;
  if (asks === null) return null;
  const question: 'first' | 'then' = asks === 'again' ? 'then' : asks;
  const chosen = question === 'first' ? part.first : part.then;
  return {
    topic: listed.id,
    title: listed.title,
    part: part.name,
    question,
    key_id: chosen.key_id,
    ask: chosen.ask,
    hint: chosen.hint,
    key: [...chosen.key],
  };
}

function lastTimeOf(state: TopicState | undefined): string | null {
  if (state === undefined) return null;
  const got = state.parts
    .filter((part) => part.ends_as !== null && GOT_ENDS.has(part.ends_as))
    .map((part) => part.name);
  const openPart =
    state.parts.find((part) => part.open !== null) ??
    state.parts.find((part) => part.ends_as !== null && !GOT_ENDS.has(part.ends_as));
  const bits: string[] = [];
  if (got.length > 0) bits.push(`I got ${got.join(', ')}.`);
  if (openPart !== undefined) bits.push(`Open: ${openPart.name}.`);
  return bits.length === 0 ? null : bits.join(' ');
}

function partNumberOf(fileCode: string, code: Code): number | null {
  const prefix = `${code}-`;
  if (!fileCode.startsWith(prefix)) return null;
  const raw = fileCode.slice(prefix.length);
  if (!/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) ? num : null;
}

function soFar(app: App, code: Code): SoFar {
  const files: LessonFile[] = [];
  let maxPart = 0;
  let lastN = 0;
  for (const entry of app.state().knowledge.known.entries) {
    if (entry.file.kind !== 'lesson' || baseCode(entry.file.code) !== code) continue;
    files.push(entry.file);
    const part = partNumberOf(entry.file.code, code);
    if (part !== null && part > maxPart) maxPart = part;
    for (const turn of entry.file.turns) {
      if (turn.n > lastN) lastN = turn.n;
    }
  }
  return { files, nextPart: maxPart + 1, lastN };
}

async function freshChatCode(app: App, chats: Readonly<Record<string, unknown>>): Promise<Code> {
  const taken = new Set<string>(app.deps.knowledge().codes);
  for (const answer of await app.deps.store.openAnswers()) {
    taken.add(baseCode(answer.code));
  }
  const lesson = await app.deps.store.get('lesson');
  if (lesson !== null) {
    taken.add(baseCode(lesson.code));
  }
  for (const key of Object.keys(chats)) {
    taken.add(key);
  }
  return newCode(app.deps.clock.bytes, taken);
}

function knownTopic(knowledge: Knowledge, raw: string | null): string | null {
  if (raw === null) return null;
  const id = presentName(raw, knowledge.source.renamed);
  if (Object.hasOwn(knowledge.list.topics, id)) return id;
  const syllabus = knowledge.known.syllabus;
  if (syllabus !== null && syllabus.topics.some(([rowId]) => rowId === id)) return id;
  return null;
}

// ---- Practice from memory: no signal, no money

export interface Card {
  topic: string;
  title: string;
  part: string;
  question: 'first' | 'then';
  key_id: string;
  ask: string;
  hint: string;
  key: string[];
}
/** One topic: its parts that are due, or all when none is. null: at most three cards from different topics, due ones first, then new ones from the list. */
export function cards(list: CurrentList, states: TopicStates, today: Day, topic: string | null): Card[] {
  if (topic !== null) {
    const listed = topicOf(list, topic);
    if (listed === undefined) return [];
    const state = stateOf(states, topic);
    const all: Card[] = [];
    const due: Card[] = [];
    for (let i = 0; i < listed.parts.length; i++) {
      const partState = state?.parts[i];
      const card = cardOfPart(listed, i, partState);
      if (card === null) continue;
      all.push(card);
      if (partState?.due !== undefined && partState.due !== null && daysBetween(partState.due, today) >= 0) {
        due.push(card);
      }
    }
    return due.length > 0 ? due : all;
  }

  const dueIds = dueTopics({ list, states, today, last_lesson: null, away: new Set<string>() });
  const newIds = list.order.filter((id) => stateOf(states, id)?.begun !== true);
  const picked: Card[] = [];
  const seen = new Set<string>();
  for (const id of [...dueIds, ...newIds]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const first = cards(list, states, today, id)[0];
    if (first === undefined) continue;
    picked.push(first);
    if (picked.length === 3) break;
  }
  return picked;
}
/** Writes one small closed lesson. hint: the hint was opened first. Resolves with the code of the lesson, for Undo through app.forget(code, 1). */
export async function judgeCard(app: App, card: Card, verdict: 'got it' | 'shaky', hint: boolean): Promise<string> {
  const at = await stamp(app.deps);
  const code = `${await freshCode(app.deps)}-1`;
  const file: LessonFile = {
    v: 1,
    kind: 'lesson',
    code,
    topic: card.topic,
    where: 'memory',
    day: dayOf(at),
    from: at,
    to: at,
    turns: [
      {
        n: 1,
        at,
        asked: card.ask,
        about: card.part,
        question: card.question,
        key_id: card.key_id,
        try: hint ? 3 : 1,
        result: verdict,
        judged_by: 'you',
      },
    ],
  };
  await app.save(file);
  return code;
}

// ---- The second way: another chat app

export interface ChatOut {
  code: string;
  prompt: string;
  /** null: too long, so only copying works */
  link: string | null;
}
export async function chatOut(app: App, topic: string): Promise<ChatOut> {
  const { knowledge, today } = app.state();
  const listed = topicOf(knowledge.list, topic);
  const title = listed?.title ?? topic;
  const [card] = cards(knowledge.list, knowledge.states, today, topic);
  const part = card === undefined || listed === undefined ? undefined : listed.parts.find((item) => item.name === card.part);
  const first = part?.first ?? null;
  const then = part?.then ?? null;
  const last_time = lastTimeOf(stateOf(knowledge.states, topic));

  const existing = (await app.deps.store.get('chats')) ?? {};
  const code = await freshChatCode(app, existing);
  const at = await stamp(app.deps);
  await app.deps.store.change('chats', (old) => {
    const next: Values['chats'] = { ...(old ?? {}), [code]: { topic, at, first, then } };
    const entries = Object.entries(next).sort(([, a], [, b]) => momentOf(b.at) - momentOf(a.at));
    return Object.fromEntries(entries.slice(0, MAX_CHATS));
  });

  const prompt = chatPrompt({ id: topic, title, last_time, first, then, code });
  return { code, prompt, link: chatLink(prompt) };
}
/** One tap in place of notes. "Didn't start" writes nothing. */
export async function chatBack(app: App, code: string, verdict: 'got it' | 'shaky' | "didn't start"): Promise<void> {
  if (verdict === "didn't start") return;
  const chats = (await app.deps.store.get('chats')) ?? {};
  const entry = Object.hasOwn(chats, code) ? chats[code] : undefined;
  const prior = soFar(app, code);
  const first = entry?.first ?? null;
  const then = entry?.then ?? null;
  const hasQuestions = first !== null && then !== null;
  const topic = entry?.topic ?? prior.files.find((file) => file.where === 'chatgpt')?.topic ?? `new-${code}`;
  const at = await stamp(app.deps);
  const turn: Turn = hasQuestions
    ? {
        n: prior.lastN + 1,
        at,
        asked: then.ask,
        question: 'then',
        key_id: then.key_id,
        try: 1,
        result: verdict,
        judged_by: 'you',
      }
    : {
        n: prior.lastN + 1,
        at,
        question: 'own',
        result: verdict,
        judged_by: 'you',
      };
  const file: LessonFile = {
    v: 1,
    kind: 'lesson',
    code: `${code}-${String(prior.nextPart)}`,
    topic,
    where: 'chatgpt',
    day: dayOf(at),
    from: at,
    to: at,
    turns: [turn],
    back: 'tapped',
    ...(hasQuestions ? { keys: [first.key_id, then.key_id] } : {}),
  };
  await app.save(file);
}
export interface Pasted {
  block: NotesBlock;
  /** The topic it belongs to, by its code or its name. null: unknown, it waits for the weekly step under a name of its own */
  topic: string | null;
  /** The very same block is saved already */
  saved: boolean;
}
/** What would be saved. Writes nothing. Throws NOTES_NONE. */
export async function readPaste(app: App, text: string): Promise<Pasted[]> {
  const blocks = readNotes(text);
  if (blocks.length === 0) throw new AppError('NOTES_NONE');
  const chats = (await app.deps.store.get('chats')) ?? {};
  const { knowledge } = app.state();
  return blocks.map((block) => {
    const chat = block.code !== null && Object.hasOwn(chats, block.code) ? chats[block.code] : undefined;
    const prior = block.code !== null ? soFar(app, block.code) : null;
    const chatgptLesson = prior?.files.find((file) => file.where === 'chatgpt');
    const topic = chat?.topic ?? chatgptLesson?.topic ?? knownTopic(knowledge, block.topic);
    const saved =
      prior !== null && prior.files.some((file) => file.where === 'chatgpt' && file.pasted === block.text);
    return { block, topic, saved };
  });
}
/** Returns how many files that made. */
export async function savePaste(app: App, pasted: readonly Pasted[]): Promise<number> {
  let count = 0;
  for (const item of pasted) {
    if (item.saved) continue;
    const chats = (await app.deps.store.get('chats')) ?? {};
    const rawCode = item.block.code;
    const chat = rawCode !== null && Object.hasOwn(chats, rawCode) ? chats[rawCode] : undefined;
    const rawPrior = rawCode !== null ? soFar(app, rawCode) : null;
    if (rawPrior !== null && rawPrior.files.some((file) => file.where === 'chatgpt' && file.pasted === item.block.text)) {
      continue;
    }

    let code: Code;
    let prior: SoFar;
    if (
      rawCode === null ||
      (chat === undefined && rawPrior !== null && rawPrior.files.some((file) => file.where !== 'chatgpt'))
    ) {
      code = await freshCode(app.deps);
      prior = { files: [], nextPart: 1, lastN: 0 };
    } else {
      code = rawCode;
      prior = rawPrior ?? soFar(app, rawCode);
    }

    const first = chat?.first ?? null;
    const then = chat?.then ?? null;
    const hasQuestions = first !== null && then !== null;
    const topic = item.topic ?? `new-${code}`;
    const at = await stamp(app.deps);
    const turns = notesToTurns(item.block, first, then, at).map((turn) => ({
      ...turn,
      n: turn.n + prior.lastN,
    }));
    const file: LessonFile = {
      v: 1,
      kind: 'lesson',
      code: `${code}-${String(prior.nextPart)}`,
      topic,
      where: 'chatgpt',
      day: dayOf(at),
      from: at,
      to: at,
      turns,
      back: 'pasted',
      pasted: item.block.text,
      ...(item.block.stopped !== null ? { stopped: item.block.stopped } : {}),
      ...(hasQuestions ? { keys: [first.key_id, then.key_id] } : {}),
    };
    await app.save(file);
    count += 1;
  }
  return count;
}
