import { AppError } from './errors.ts';
import type { ListedTopic } from './list.ts';
import type { Judgement } from './marks.ts';
import { splitQuestion } from './text.ts';
import { momentOf } from './time.ts';
import type { Day, OpenQuestion, Part, PartState, QuestionKind, Result, TopicState, Turn } from './types.ts';

/** The question on the table. */
export interface Asked {
  /** Index of the part, or null for a question about the whole topic */
  part: number | null;
  question: QuestionKind;
  key: string[];
  key_id: string | null;
  /** 008645.3, only for again and own */
  points: string[] | null;
  hide: string[];
  hint: string | null;
  try: 1 | 2 | 3;
  hint_shown: boolean;
  unclear_before: boolean;
  /** Skip this question is on offer */
  skip_offered: boolean;
}
export interface LessonState {
  topic: string;
  /** Parts still to do in this lesson after the present one */
  queue: number[];
  /** The kind of question each part in queue begins with, by its index */
  kinds: Record<number, 'first' | 'then' | 'again'>;
  /** Parts whose changed case was skipped earlier. It isn't asked after their first question */
  no_then: number[];
  asked: Asked | null;
  /**
   * answer: a question waits for the person. question: the tutor must make one first. say back: an explanation was given.
   * nothing: all is done, the app offers More, Say it back and the next topic.
   */
  need: 'answer' | 'question' | 'say back' | 'nothing';
  /** What stands there now: the prepared question, the question at the end of the tutor's last reply, "Hint: " and the hint, or an explanation */
  on_table: string;
}
export type LessonEvent =
  | { type: 'judged'; said: string; judgement: Extract<Judgement, { do: 'take' }> }
  | { type: 'hint' }
  | { type: 'explained'; reply: string }
  | { type: 'said back'; said: string; reply: string }
  | { type: 'skip' }
  /** The tutor made a question. points are the numbers it named, counted as in ownPoints() */
  | { type: 'question made'; text: string; points: number[] }
  | { type: 'more' }
  /** Say it back at the end of a topic: fixed question, no tutor */
  | { type: 'said topic'; said: string };
export type NewTurn = Omit<Turn, 'n' | 'at' | 'asked_again' | 'seems_wrong' | 'tutor'>;
export interface LessonStep {
  state: LessonState;
  /** What goes into the lesson, or null when nothing does */
  turn: NewTurn | null;
}
/** What stands before a hint on the table */
export const HINT = 'Hint: ';
export const SAY_BACK_QUESTION = 'Without looking: what is this about, in two sentences?';

type PartKind = 'first' | 'then' | 'again';
/** What a lesson needs to know of a part when it opens */
type Seen = Pick<PartState, 'asks' | 'open' | 'ends_as' | 'due' | 'then_skipped' | 'last'>;
/** A part with something left to ask */
interface Candidate {
  index: number;
  asks: PartKind;
  seen: Seen;
}
type OnTable = Pick<LessonState, 'asked' | 'need' | 'on_table'>;

const NEVER_BEGUN: Seen = { asks: 'first', open: null, ends_as: null, due: null, then_skipped: false, last: null };

function neverBegun(candidate: Candidate): boolean {
  return candidate.seen.ends_as === null && candidate.seen.open === null;
}

function lastMoment(candidate: Candidate): number {
  return candidate.seen.last === null ? -Infinity : momentOf(candidate.seen.last);
}

/** The parts of this lesson, in the order they are asked */
function chooseParts(candidates: Candidate[], today: Day): Candidate[] {
  const fresh = candidates.filter(neverBegun);
  const open = candidates.filter((candidate) => candidate.seen.open !== null);
  const [someOpen, ...otherOpen] = open;
  if (someOpen !== undefined) {
    const newest = otherOpen.reduce((best, next) => (lastMoment(next) > lastMoment(best) ? next : best), someOpen);
    return [newest, ...fresh];
  }
  if (!candidates.some((candidate) => candidate.seen.ends_as !== null)) return candidates;
  if (fresh.length > 0) return fresh;
  const due = candidates.filter((candidate) => candidate.seen.due !== null && candidate.seen.due <= today);
  return due.length > 0 ? due : candidates;
}

function ownQuestion(): Asked {
  return {
    part: null,
    question: 'own',
    key: [],
    key_id: null,
    points: [],
    hide: [],
    hint: null,
    try: 1,
    hint_shown: false,
    unclear_before: false,
    skip_offered: false,
  };
}

function partOf(topic: ListedTopic, index: number): Part {
  const part = topic.parts[index];
  if (part === undefined) throw new AppError('BUG', 'lesson part');
  return part;
}

/** Puts a question of a part on the table. open: the part was left in the middle of it. */
function beginPart(topic: ListedTopic, index: number, kind: PartKind, open: OpenQuestion | null): OnTable {
  const part = partOf(topic, index);
  const count = {
    try: open?.try ?? 1,
    hint_shown: open?.hint_shown ?? false,
    unclear_before: false,
    skip_offered: false,
  };
  if (kind === 'again') {
    const { hide, hint } = part.first;
    return {
      asked: { part: index, question: kind, key: [], key_id: null, points: [], hide: [...hide], hint, ...count },
      need: 'question',
      on_table: '',
    };
  }
  const { ask, key, key_id, hide, hint } = part[kind];
  return {
    asked: { part: index, question: kind, key: [...key], key_id, points: null, hide: [...hide], hint, ...count },
    need: 'answer',
    on_table: ask,
  };
}

/** Begins or carries on. today decides which parts are due. */
export function openLesson(topic: ListedTopic, state: TopicState | null, today: Day): LessonState {
  if (topic.parts.length === 0) {
    return { topic: topic.id, queue: [], kinds: {}, no_then: [], asked: ownQuestion(), need: 'question', on_table: '' };
  }

  const candidates: Candidate[] = [];
  const noThen: number[] = [];
  for (const index of topic.parts.keys()) {
    const seen = state?.parts[index] ?? NEVER_BEGUN;
    if (seen.then_skipped) noThen.push(index);
    if (seen.asks !== null) candidates.push({ index, asks: seen.asks, seen });
  }

  const [first, ...later] = chooseParts(candidates, today);
  if (first === undefined) {
    return { topic: topic.id, queue: [], kinds: {}, no_then: noThen, asked: null, need: 'nothing', on_table: '' };
  }

  const kinds: LessonState['kinds'] = {};
  for (const candidate of later) {
    kinds[candidate.index] = neverBegun(candidate) ? 'first' : candidate.asks;
  }
  const { open } = first.seen;
  return {
    topic: topic.id,
    queue: later.map((candidate) => candidate.index),
    kinds,
    no_then: noThen,
    ...beginPart(topic, first.index, open?.question ?? first.asks, open),
  };
}

/** The part is done: on to the next one of the queue, or to the end */
function nextPart(state: LessonState, topic: ListedTopic): void {
  const [index, ...rest] = state.queue;
  if (index === undefined) {
    Object.assign(state, { asked: null, need: 'nothing', on_table: '' } satisfies OnTable);
    return;
  }
  const kind = state.kinds[index];
  if (kind === undefined) throw new AppError('BUG', 'lesson queue');
  state.queue = rest;
  Object.assign(state, beginPart(topic, index, kind, null));
}

/** After a question that was answered right or skipped */
function afterQuestion(state: LessonState, asked: Asked, topic: ListedTopic): void {
  if (asked.question === 'first' && asked.part !== null && !state.no_then.includes(asked.part)) {
    Object.assign(state, beginPart(topic, asked.part, 'then', null));
    return;
  }
  nextPart(state, topic);
}

/** The question at the end of a reply takes the place on the table. A reply without one changes nothing. */
function follow(state: LessonState, text: string): void {
  const { question } = splitQuestion(text);
  if (question !== null) state.on_table = question;
}

function showHint(state: LessonState, asked: Asked, hint: string): void {
  asked.try = 3;
  asked.hint_shown = true;
  state.on_table = HINT + hint;
}

/** A turn about the question on the table, without try and marks */
function turnOf(
  state: LessonState,
  asked: Asked,
  topic: ListedTopic,
  what: { said: string; reply?: string; result: Result; judged_by: 'tutor' | 'you' },
): NewTurn {
  const { said, reply, result, judged_by } = what;
  return {
    ...(state.on_table === '' ? {} : { asked: state.on_table }),
    said,
    ...(reply === undefined || reply === '' ? {} : { reply }),
    ...(asked.part === null ? {} : { about: partOf(topic, asked.part).name }),
    question: asked.question,
    ...(asked.key_id === null ? {} : { key_id: asked.key_id }),
    ...(asked.points === null ? {} : { points: [...asked.points] }),
    result,
    judged_by,
  };
}

/** The only function that changes a lesson. Throws BUG for an event that doesn't fit the state. */
export function step(state: LessonState, event: LessonEvent, topic: ListedTopic): LessonStep {
  const next = structuredClone(state);
  const { asked } = next;

  switch (event.type) {
    case 'judged': {
      if (next.need !== 'answer' || asked === null) break;
      const { result, marks, text, show_hint } = event.judgement;
      const hint = show_hint ? asked.hint : null;
      const withMarks = result !== 'question' && result !== 'objection' && marks !== null;
      const turn: NewTurn = {
        ...turnOf(state, asked, topic, { said: event.said, reply: text, result, judged_by: 'tutor' }),
        try: asked.try,
        ...(withMarks ? { marks } : {}),
        ...(result === 'not yet' && hint !== null ? { then_shown: 'hint' as const } : {}),
      };
      switch (result) {
        case 'right':
          afterQuestion(next, asked, topic);
          break;
        case 'not yet':
          if (hint !== null) {
            showHint(next, asked, hint);
          } else {
            asked.try = asked.try === 1 ? 2 : 3;
            follow(next, text);
          }
          break;
        case 'explained':
          next.need = 'say back';
          next.on_table = text;
          break;
        case 'unclear':
          asked.unclear_before = true;
          follow(next, text);
          break;
        case 'question':
        case 'objection':
          if (result === 'objection') asked.skip_offered = true;
          // Only when nothing was asked yet does the tutor's question count
          if (next.on_table === '') follow(next, text);
          break;
      }
      return { state: next, turn };
    }
    case 'hint': {
      if (next.need !== 'answer' || asked === null || asked.hint === null) break;
      if (!asked.hint_shown) showHint(next, asked, asked.hint);
      return { state: next, turn: null };
    }
    case 'explained': {
      if (next.need !== 'answer' || asked === null) break;
      const turn: NewTurn = {
        ...turnOf(state, asked, topic, { said: '', reply: event.reply, result: 'explained', judged_by: 'tutor' }),
        try: asked.try,
      };
      next.need = 'say back';
      next.on_table = event.reply;
      return { state: next, turn };
    }
    case 'said back': {
      if (next.need !== 'say back' || asked === null) break;
      const turn = turnOf(state, asked, topic, {
        said: event.said,
        reply: event.reply,
        result: 'said back',
        judged_by: 'tutor',
      });
      nextPart(next, topic);
      return { state: next, turn };
    }
    case 'skip': {
      if (next.need !== 'answer' || asked === null || !asked.skip_offered) break;
      const turn: NewTurn = {
        ...turnOf(state, asked, topic, { said: '', result: 'skipped', judged_by: 'you' }),
        try: asked.try,
      };
      afterQuestion(next, asked, topic);
      return { state: next, turn };
    }
    case 'question made': {
      if (next.need !== 'question' || asked === null) break;
      const all = ownPoints(state, topic);
      const named = [...new Set(event.points)].flatMap((number) => all[number - 1] ?? []);
      const chosen = named.length > 0 ? named : all;
      asked.key = chosen.map((point) => point.text);
      asked.points = chosen.map((point) => point.id);
      asked.hide = [...new Set(chosen.flatMap((point) => point.hide))];
      next.on_table = event.text;
      next.need = 'answer';
      return { state: next, turn: null };
    }
    case 'more': {
      if (next.need !== 'nothing') break;
      next.asked = ownQuestion();
      next.need = 'question';
      next.on_table = '';
      return { state: next, turn: null };
    }
    case 'said topic': {
      if (next.need !== 'nothing') break;
      const turn: NewTurn = {
        asked: SAY_BACK_QUESTION,
        said: event.said,
        question: 'topic',
        result: 'said back',
        judged_by: 'you',
      };
      return { state: next, turn };
    }
  }
  throw new AppError('BUG', event.type);
}

/** The key points a question of the tutor's may use, numbered from 1, with their names for the files. */
export function ownPoints(state: LessonState, topic: ListedTopic): { text: string; id: string; hide: string[] }[] {
  const { asked } = state;
  if (asked === null) return [];
  let questions: Part['first'][] = [];
  if (asked.question === 'again' && asked.part !== null) {
    questions = [partOf(topic, asked.part).first];
  } else if (asked.question === 'own') {
    questions = topic.parts.flatMap((part) => [part.first, part.then]);
  }
  return questions.flatMap((question) =>
    question.key.map((text, index) => ({
      text,
      id: `${question.key_id}.${String(index + 1)}`,
      hide: [...question.hide],
    })),
  );
}
