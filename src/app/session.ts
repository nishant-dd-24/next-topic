import { collectAnswers } from '../core/answers.ts';
import { AppError, toAppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { findHidden } from '../core/hidden.ts';
import { baseCode } from '../core/ids.ts';
import { HINT, openLesson, ownPoints, step } from '../core/lesson.ts';
import type { Asked, LessonEvent, LessonState } from '../core/lesson.ts';
import { presentName } from '../core/list.ts';
import type { ListedTopic } from '../core/list.ts';
import { judge, readReply } from '../core/marks.ts';
import { nextTeacher } from '../core/models.ts';
import { addUsed } from '../core/money.ts';
import { replay } from '../core/replay.ts';
import { teachRequest } from '../core/request.ts';
import type { TeachInput } from '../core/request.ts';
import { cleanText, MAX_ANSWER, MAX_BLOCK } from '../core/text.ts';
import { dayOf, momentOf, stampFrom } from '../core/time.ts';
import type { Code, Day, Entry, Level, ModelUse, PartState, QuestionKind, Result, TopicState, Turn, Used } from '../core/types.ts';
import type { AiReply } from '../io/ai.ts';
import type { KeptLesson, OpenAnswer } from '../io/store.ts';
import { askUntil, choiceNow, levelOf } from './asking.ts';
import type { Notice, Outcome, Reading, Wish } from './asking.ts';
import { addLoose, closeLeftovers, closePart, freshCode, stamp } from './saving.ts';
import type { Deps } from './saving.ts';

export type SessionDeps = Deps;
export type Phase =
  | 'answer' // a question stands there
  | 'thinking' // a request is out
  | 'say back' // an explanation stands there
  | 'done' // the topic is finished: More, Say it back, next topic
  | 'offline' // the answer is saved and waits for signal
  | 'ask again' // three requests were used up, or the reply was cut off
  | 'not saved' // the storage refused. Nothing was sent
  | 'ask first' // the next model is a paid one
  | 'no model'; // only another chat app is left
export interface ShownTurn {
  n: number;
  /** Which question of this lesson it belongs to, counted from 0. A new number begins after right, said back and skipped */
  run: number;
  question: QuestionKind;
  /** Name of the part, or null */
  about: string | null;
  asked: string;
  said: string;
  reply: string;
  result: Result | null;
  /** The hint came with the reply */
  then_hint: boolean;
  seems_wrong: boolean;
  /** Identifier of the model that answered, if the service named another one than the lesson's */
  other_model: string | null;
}
export interface LessonView {
  /** The code of the lesson. With the number of an answer it names that answer, for app.forget */
  code: Code;
  topic: string;
  title: string;
  phase: Phase;
  /** Which question stands there: see on_table in src/core/lesson.ts */
  on_table: string;
  /** Number of the question on the table, as run in the turns */
  run: number;
  /** The question that is being worked on, as it was asked first. null: there is none yet */
  question: string | null;
  kind: QuestionKind | null;
  /** The prepared hint, once it was shown for this question */
  hint: string | null;
  /** Index of the part the question belongs to, or null */
  part: number | null;
  /** Every part of the topic as it stands with the answers of this lesson. A name tells only when its part is done */
  parts: PartState[];
  /** Answers to this same question from an earlier sitting, oldest first. Empty as soon as another question stands there */
  before: ShownTurn[];
  /** The moment of the last answer in before, or null */
  stopped_at: number | null;
  /** An explanation stands on the table and is to be said back. Stays true while the request is out, waits or failed */
  saying_back: boolean;
  /** The moment of the first answer of this sitting, or null */
  began_at: number | null;
  /** What was found when the lesson was opened: an answer without its reply, or half-typed text. Until the next answer goes out */
  came_back: 'waiting' | 'typed' | null;
  /** Their answer that waits for a reply, or stays there because it couldn't be saved */
  waiting: string | null;
  /** What stands in the box, only for the question on the table. An answer that nobody could take stands there again */
  typed: string;
  turns: ShownTurn[];
  /** The moment the request went out, for "Thinking, 6 s" */
  since: number | null;
  model: { name: string; thinking: Level; for_one_reply: boolean } | null;
  error: ErrorCode | null;
  /** One line about what the app did by itself */
  notice: Notice | null;
  ask_first: { name: string; inr: number } | null;
  can: { send: boolean; hint: boolean; explain: boolean; skip: boolean; more: boolean; say_back: boolean };
  /** 45 minutes have passed since the last break, and no question is half answered */
  break_due: boolean;
}
export interface Session {
  view: () => LessonView;
  subscribe: (listener: () => void) => () => void;
  /** Every key. Saved 300 ms after the last one. */
  type: (text: string) => void;
  /** Saves what is typed at once: the app leaves the screen. */
  flush: () => Promise<void>;
  send: (text: string) => Promise<void>;
  hint: () => Promise<void>;
  explain: () => Promise<void>;
  skip: () => Promise<void>;
  more: () => Promise<void>;
  sayTopicBack: (text: string) => Promise<void>;
  askAgain: () => Promise<void>;
  /** The lesson is opened again: a model may be there by now. What waits goes out then, and isn't waited for */
  lookAgain: () => Promise<void>;
  agree: (yes: boolean) => Promise<void>;
  choose: (model: string, thinking: Level, how: 'next reply' | 'this lesson') => Promise<void>;
  seemsWrong: (n: number, wrong: boolean) => Promise<void>;
  /** No more breaks for the next 45 minutes */
  goOn: () => void;
  /** Closes the part and waits until it is stored. The lesson can go on afterwards, in its next part. */
  leave: () => Promise<void>;
}

const SITTING_MS = 3_600_000;
const BREAK_MS = 2_700_000;
const TYPED_WAIT_MS = 300;
const LEAVE_WAIT_MS = 1000;
const PART_ANSWERS = 10;
/** What a file holds of a question, of the text of a reply, and of a reply with its drawing */
const MAX_ASKED = 4000;
const MAX_REPLY_TEXT = 4000;
const MAX_REPLY = 8000;
const MAX_TITLE = 60;
const TRIES = { 1: 'TRY 1', 2: 'TRY 2', 3: 'TRY 3' } as const;
/** After an answer with one of these results its question is over */
const OVER: ReadonlySet<Result> = new Set<Result>(['right', 'said back', 'skipped', 'explained']);
const NEXT_RUN: ReadonlySet<Result> = new Set<Result>(['right', 'said back', 'skipped']);
const USED_KINDS = ['teach', 'again', 'look', 'draft', 'test'] as const;

type Taken = Extract<Outcome<LessonEvent>, { kind: 'taken' }>;
/** What was chosen when the request went out */
type Chosen = Pick<KeptLesson, 'once' | 'chosen'>;

/** What a lesson starts with */
interface Start {
  kept: KeptLesson;
  waiting: OpenAnswer | null;
  finished: Turn[];
  before: Turn[];
  typed: string;
  came_back: LessonView['came_back'];
}

const cut = (text: string, length: number): string => text.slice(0, length).toWellFormed();

function cutAsked<T extends { asked?: string }>(turn: T): T {
  return turn.asked === undefined ? turn : { ...turn, asked: cut(turn.asked, MAX_ASKED) };
}

function withMark<T extends { seems_wrong?: boolean }>(turn: T, wrong: boolean): T {
  const next: T = { ...turn };
  if (wrong) next.seems_wrong = true;
  else delete next.seems_wrong;
  return next;
}

function today(deps: Deps): Day {
  const now = deps.clock.now();
  return dayOf(stampFrom(now, deps.clock.offset(now)));
}

/** The first words of a question, as the name of its topic */
function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= MAX_TITLE) return line;
  const space = line.lastIndexOf(' ', MAX_TITLE);
  return space > 0 ? line.slice(0, space) : cut(line, MAX_TITLE);
}

function topicOf(deps: Deps, id: string, title: string | null): ListedTopic {
  const listed = deps.knowledge().list.topics;
  const found = Object.hasOwn(listed, id) ? listed[id] : undefined;
  if (found !== undefined) return found;
  const started = deps.starter.topics.find((topic) => topic.id === id);
  if (started !== undefined) return { ...started, note: '', added: null, hidden_until: null };
  if (title === null) throw new AppError('BUG', 'topic');
  return { id, title, note: '', subject: '', needs: [], checked: false, parts: [], added: null, hidden_until: null };
}

function stateFrom(deps: Deps, topic: ListedTopic, entries: readonly Entry[]): TopicState | null {
  const known = deps.knowledge();
  const answers = collectAnswers({ entries, settled: known.known.settled?.settled ?? [], renamed: known.source.renamed });
  return replay(answers, [topic], known.source.confirmed)[topic.id] ?? null;
}

/** A lesson file for turns that no file holds yet, or none without turns */
function madeUp(deps: Deps, kept: KeptLesson, turns: Turn[]): Entry[] {
  const first = turns[0];
  const last = turns.at(-1);
  if (first === undefined || last === undefined) return [];
  const code = kept.code + '-0';
  return [
    {
      path: `${deps.who}/now/${code}`,
      old: false,
      file: {
        v: 1,
        kind: 'lesson',
        code,
        topic: kept.topic,
        where: 'app',
        day: kept.day,
        from: first.at,
        to: last.at,
        ...(kept.tutor === null ? {} : { tutor: kept.tutor }),
        turns,
      },
    },
  ];
}

function asTurn(raw: OpenAnswer['turn']): Turn[] {
  const { result, judged_by } = raw;
  return result === undefined || judged_by === undefined ? [] : [{ ...raw, result, judged_by }];
}

/** The finished turns of one code, by n: from its closed parts and from the open answers */
function finishedTurns(deps: Deps, code: Code, answers: readonly OpenAnswer[]): Turn[] {
  const byNumber = new Map<number, Turn>();
  for (const { file } of deps.knowledge().known.entries) {
    if (file.kind !== 'lesson' || baseCode(file.code) !== code) continue;
    for (const turn of file.turns) byNumber.set(turn.n, turn);
  }
  for (const answer of answers) {
    if (answer.code !== code || !answer.done) continue;
    for (const turn of asTurn(answer.turn)) byNumber.set(turn.n, turn);
  }
  return [...byNumber.values()].sort((a, b) => a.n - b.n);
}

function samePoints(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

/** The answers to the open question at the end of a list of turns, oldest first */
function openTail(turns: readonly Turn[], asked: Asked | null): Turn[] {
  if (asked === null) return [];
  const found: Turn[] = [];
  for (const turn of [...turns].reverse()) {
    const same =
      turn.question === asked.question &&
      (asked.key_id === null ? samePoints(turn.points, asked.points) : turn.key_id === asked.key_id);
    if (!same || OVER.has(turn.result)) break;
    found.unshift(turn);
  }
  return found;
}

/** The question that is being worked on, as it was asked first. turns: the earlier ones, oldest first */
function questionText(state: LessonState, topic: ListedTopic, turns: readonly Turn[]): string | null {
  const { asked, need, on_table } = state;
  if (asked === null) return null;
  if (asked.part !== null && (asked.question === 'first' || asked.question === 'then')) {
    return topic.parts[asked.part]?.[asked.question].ask ?? null;
  }
  if (on_table === '') return null;
  const plain = on_table.startsWith(HINT) ? on_table.slice(HINT.length) : on_table;
  // An explanation on the table is no question
  if (asked.try === 1 && need !== 'say back') return plain;
  const first = turns
    .filter((turn) => turn.question === asked.question && turn.try === 1 && samePoints(turn.points, asked.points))
    .at(-1);
  return first?.asked ?? (on_table.startsWith(HINT) ? null : on_table);
}

/** An event that doesn't fit leaves the lesson as it is */
function stepIfFits(state: LessonState, event: LessonEvent, topic: ListedTopic): LessonState {
  try {
    return step(state, event, topic).state;
  } catch (error) {
    if (toAppError(error).code !== 'BUG') throw error;
    return state;
  }
}

/** The event that made a finished turn, or null when no event of a lesson makes such a turn */
function eventOf(turn: Turn): LessonEvent | null {
  const said = turn.said ?? '';
  const reply = turn.reply ?? '';
  const judged = (result: Extract<LessonEvent, { type: 'judged' }>['judgement']['result']): LessonEvent => ({
    type: 'judged',
    said,
    judgement: { do: 'take', result, marks: turn.marks ?? null, text: reply, show_hint: turn.then_shown === 'hint' },
  });
  switch (turn.result) {
    case 'right':
    case 'not yet':
    case 'unclear':
    case 'question':
    case 'objection':
      return judged(turn.result);
    case 'explained':
      return said === '' ? { type: 'explained', reply } : judged(turn.result);
    case 'said back':
      return turn.question === 'topic' ? { type: 'said topic', said } : { type: 'said back', said, reply };
    case 'skipped':
      return { type: 'skip' };
    default:
      return null;
  }
}

function playAgain(state: LessonState, turn: Turn, topic: ListedTopic): LessonState {
  let next = state;
  if (next.need === 'nothing' && turn.question === 'own') next = stepIfFits(next, { type: 'more' }, topic);
  if (next.need === 'question') {
    const all = ownPoints(next, topic).map((point) => point.id);
    const points = (turn.points ?? []).map((id) => all.indexOf(id) + 1).filter((number) => number > 0);
    next = stepIfFits(next, { type: 'question made', text: turn.asked ?? '', points }, topic);
  }
  const event = eventOf(turn);
  return event === null ? next : stepIfFits(next, event, topic);
}

/** What a lesson cost that no file holds, with what was set aside for a request that never came back */
function spentOf(kept: KeptLesson): Used {
  return kept.pending === null ? kept.used : addUsed(kept.used, 'teach', kept.pending);
}

function hasUsed(used: Used): boolean {
  return USED_KINDS.some((kind) => used[kind] !== undefined);
}

function usdOf(used: Used): number {
  return USED_KINDS.reduce((sum, kind) => sum + (used[kind]?.usd ?? 0), 0);
}

function beginLesson(
  deps: Deps,
  what: Pick<KeptLesson, 'code' | 'topic' | 'title' | 'how' | 'state'>,
): KeptLesson {
  const now = deps.clock.now();
  return {
    ...what,
    state: what.how === 'one question' ? { ...what.state, queue: [] } : what.state,
    part: 1,
    n: 0,
    day: today(deps),
    last_at: now,
    break_from: now,
    used: {},
    pending: null,
    tutor: null,
    teaching: null,
    chosen: null,
    once: null,
  };
}

/** A running lesson. Everything it holds lives in this function. */
function runLesson(deps: Deps, start: Start) {
  let kept = start.kept;
  let finished = start.finished;
  let waiting = start.waiting;
  let before = start.before;
  let typed = start.typed;
  let came_back = start.came_back;
  let unsaved: string | null = null;
  /** The box was emptied while its answer was waiting for the tutor */
  let emptied = false;
  let phase: Phase | null = null;
  let since: number | null = null;
  let error: ErrorCode | null = null;
  let notice: Notice | null = null;
  let askFirst: LessonView['ask_first'] = null;
  let model: LessonView['model'] = null;
  /** Requests already made for this answer */
  let made = 0;

  let chain: Promise<unknown> = Promise.resolve();
  let running: Promise<void> | null = null;
  let controller: AbortController | null = null;
  let typing: AbortController | null = null;
  let leaving = false;
  const isLeaving = (): boolean => leaving;
  const listeners = new Set<() => void>();
  let partsCache: { known: unknown; sign: string; parts: PartState[] } | null = null;

  /** One writer at a time: each begins when the one before has ended */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = chain.then(work);
    chain = next.catch(() => undefined);
    return next;
  }

  const topicNow = (): ListedTopic => topicOf(deps, kept.topic, kept.title);

  function partsNow(topic: ListedTopic): PartState[] {
    const known = deps.knowledge();
    const sign = kept.code + ' ' + finished.map((turn) => String(turn.n) + (turn.seems_wrong === true ? '!' : '')).join(',');
    if (partsCache?.known === known && partsCache.sign === sign) return partsCache.parts;
    const { renamed } = known.source;
    const entries = known.known.entries.filter(
      ({ file }) => file.kind !== 'lesson' || presentName(file.topic, renamed) === topic.id,
    );
    const state = stateFrom(deps, topic, [...entries, ...madeUp(deps, kept, finished)]);
    const parts = (state?.parts ?? []).map((part) => (part.ends_as === null ? { ...part, name: '' } : part));
    partsCache = { known, sign, parts };
    return parts;
  }

  function shown(turns: readonly Turn[], parts: readonly PartState[]): { turns: ShownTurn[]; run: number } {
    const { models } = deps.knowledge().settings;
    let run = 0;
    const list = turns.map((turn): ShownTurn => {
      const other = turn.tutor?.model;
      const one: ShownTurn = {
        n: turn.n,
        run,
        question: turn.question,
        about: parts.some((part) => part.name !== '' && part.name === turn.about) ? (turn.about ?? null) : null,
        asked: turn.asked ?? '',
        said: turn.said ?? '',
        reply: turn.reply ?? '',
        result: turn.result,
        then_hint: turn.then_shown === 'hint',
        seems_wrong: turn.seems_wrong === true,
        other_model: other === undefined || models.some((known) => known.model === other) ? null : other,
      };
      if (NEXT_RUN.has(turn.result)) run += 1;
      return one;
    });
    return { turns: list, run };
  }

  function breakDue(at: Phase): boolean {
    if (deps.clock.now() - kept.break_from < BREAK_MS) return false;
    if (at === 'done') return true;
    const last = finished.at(-1)?.result;
    return at === 'answer' && kept.state.asked?.hint_shown !== true && (last === undefined || NEXT_RUN.has(last));
  }

  function phaseNow(): Phase {
    if (phase !== null) return phase;
    const { need } = kept.state;
    if (need === 'nothing') return 'done';
    if (model === null) return 'no model';
    return need === 'question' ? 'ask again' : need;
  }

  function build(): LessonView {
    const topic = topicNow();
    const { asked, need, on_table } = kept.state;
    const parts = partsNow(topic);
    const { turns, run } = shown(finished, parts);
    const earlier = run === 0 ? before : [];
    const stopped = earlier.at(-1);
    const first = finished[0];
    const at = phaseNow();
    const answering = need === 'answer' || need === 'say back';
    const open: readonly Phase[] = ['answer', 'say back', 'ask again', 'not saved', 'offline', 'no model'];
    return {
      code: kept.code,
      topic: kept.topic,
      title: topic.title,
      phase: at,
      on_table,
      run,
      question: on_table === '' ? null : questionText(kept.state, topic, [...before, ...finished]),
      kind: asked?.question ?? null,
      hint: asked?.hint_shown === true ? asked.hint : null,
      part: asked?.part ?? null,
      parts,
      before: shown(earlier, parts).turns,
      stopped_at: stopped === undefined ? null : momentOf(stopped.at),
      saying_back: need === 'say back',
      began_at: first === undefined ? null : momentOf(first.at),
      came_back,
      waiting: unsaved ?? (waiting === null ? null : (waiting.turn.said ?? '')),
      typed,
      turns,
      since,
      model,
      error,
      notice,
      ask_first: askFirst,
      can: {
        send: answering && open.includes(at),
        hint: at === 'answer' && asked !== null && asked.hint !== null && !asked.hint_shown,
        explain: at === 'answer',
        skip: at === 'answer' && asked?.skip_offered === true,
        more: at === 'done',
        say_back: at === 'done',
      },
      break_due: breakDue(at),
    };
  }

  let current = build();

  function show(): void {
    current = build();
    for (const listener of listeners) listener();
  }

  function failed(thrown: unknown): void {
    error = toAppError(thrown).code;
    if (phase === 'thinking') {
      phase = 'ask again';
      since = null;
    }
    show();
  }

  /** One action at a time. The mark is set before anything is awaited. */
  function act(work: () => Promise<void>): Promise<void> {
    if (running !== null) return Promise.resolve();
    const run = (async () => {
      try {
        await work();
      } catch (thrown) {
        failed(thrown);
      } finally {
        running = null;
      }
    })();
    running = run;
    return run;
  }

  function clear(): void {
    error = null;
    notice = null;
  }

  // ---- models

  function wish(): Omit<Wish, 'without'> {
    return {
      teaching: kept.once === null ? kept.teaching : null,
      first: kept.once?.name ?? kept.chosen?.name ?? null,
      open_usd: usdOf(kept.used),
    };
  }

  const chosenNow = (): { name: string; thinking: Level }[] => [kept.once, kept.chosen].filter((one) => one !== null);

  async function refreshModel(): Promise<void> {
    const choice = nextTeacher(await choiceNow(deps, { ...wish(), without: new Set() }));
    const found = choice.model ?? choice.ask_first;
    model =
      found === null
        ? null
        : { name: found.name, thinking: levelOf(found, chosenNow()), for_one_reply: found.name === kept.once?.name };
  }

  /** The model that teaches when nothing is chosen for one reply only */
  async function regular(): Promise<ModelUse | null> {
    const choice = nextTeacher(
      await choiceNow(deps, {
        teaching: kept.teaching,
        first: kept.chosen?.name ?? null,
        open_usd: usdOf(kept.used),
        without: new Set(),
      }),
    );
    const found = choice.model ?? choice.ask_first;
    if (found === null) return null;
    return { model: found.model, thinking: levelOf(found, kept.chosen === null ? [] : [kept.chosen]) };
  }

  // ---- storing. Everything named "inside" runs in the chain

  const storeKept = (): Promise<void> => inTurn(() => deps.store.set('lesson', kept));

  const saveTyped = (): Promise<void> =>
    inTurn(() => deps.store.set('typed', { code: kept.code, topic: kept.topic, n: kept.n, text: typed }));

  function stopTyping(): void {
    typing?.abort();
    typing = null;
  }

  /** The text on the table is stored or gone. A failure here must not keep the answer from going out. */
  async function emptyTyped(): Promise<void> {
    stopTyping();
    typed = '';
    try {
      await saveTyped();
    } catch (thrown) {
      error = toAppError(thrown).code;
    }
  }

  /** Inside. The finished answers of the open part become a file. false: there were none */
  async function closeOpenPart(): Promise<boolean> {
    const change = { part: kept.part + 1, used: {}, tutor: null };
    const next: KeptLesson = { ...kept, ...change };
    try {
      if ((await closePart(deps, kept.code, kept.used, next)) === null) return false;
    } catch (thrown) {
      // The file may be stored and only its second copy missing
      const stored = await deps.store.get('lesson');
      if (stored?.code === next.code && stored.part === next.part) kept = { ...kept, ...change };
      throw thrown;
    }
    kept = { ...kept, ...change };
    return true;
  }

  /** Inside. After more than an hour the next thing the person does begins a new sitting */
  async function newSitting(): Promise<void> {
    const now = deps.clock.now();
    if (waiting !== null || now - kept.last_at <= SITTING_MS) {
      kept = { ...kept, last_at: now };
      return;
    }
    const old = kept;
    const next: KeptLesson = {
      ...old,
      code: await freshCode(deps),
      part: 1,
      n: 0,
      day: today(deps),
      last_at: now,
      break_from: now,
      used: {},
      pending: null,
      tutor: null,
      teaching: null,
      chosen: null,
      once: null,
    };
    const open = openTail(finished, old.state.asked);
    if ((await closePart(deps, old.code, old.used, next)) === null) {
      await addLoose(deps, old.used);
      await deps.store.set('lesson', next);
    }
    kept = next;
    before = open;
    finished = [];
  }

  /** Inside */
  async function fixTutor(): Promise<void> {
    if (kept.tutor !== null) return;
    const tutor = await regular();
    kept = { ...kept, tutor };
  }

  function lessonOf(at: string): OpenAnswer['lesson'] {
    return {
      v: 1,
      kind: 'lesson',
      topic: kept.topic,
      where: 'app',
      day: kept.day,
      from: at,
      ...(kept.tutor === null ? {} : { tutor: kept.tutor }),
      part: kept.part,
    };
  }

  /** Stores what the person sent, before anything goes out. false: it couldn't be stored */
  async function keep(said: string): Promise<boolean> {
    try {
      await inTurn(async () => {
        await newSitting();
        await fixTutor();
        const n = waiting?.n ?? kept.n + 1;
        const at = await stamp(deps);
        const { asked, need, on_table } = kept.state;
        if (asked === null) throw new AppError('BUG', 'question');
        const turn: OpenAnswer['turn'] = {
          n,
          at,
          ...(on_table === '' ? {} : { asked: cut(on_table, MAX_ASKED) }),
          said,
          question: asked.question,
          ...(asked.key_id !== null ? { key_id: asked.key_id } : asked.points !== null ? { points: [...asked.points] } : {}),
          ...(need === 'say back' ? {} : { try: asked.try }),
        };
        const answer: OpenAnswer = { code: kept.code, n, done: false, turn, lesson: lessonOf(at) };
        await deps.store.putAnswer(answer, { ...kept, n: Math.max(kept.n, n) });
        await deps.copy.putAnswer(answer);
        kept = { ...kept, n: Math.max(kept.n, n) };
        waiting = answer;
      });
    } catch (thrown) {
      unsaved = said;
      phase = 'not saved';
      error = toAppError(thrown).code;
      show();
      return false;
    }
    unsaved = null;
    came_back = null;
    emptied = false;
    made = 0;
    await emptyTyped();
    return true;
  }

  /** A turn that needs no tutor, stored as finished in one go */
  async function keepTurn(event: LessonEvent): Promise<void> {
    await inTurn(async () => {
      await newSitting();
      await fixTutor();
      const done = step(kept.state, event, topicNow());
      if (done.turn === null) throw new AppError('BUG', 'turn');
      const n = kept.n + 1;
      const at = await stamp(deps);
      const turn: Turn = { ...cutAsked(done.turn), n, at };
      const answer: OpenAnswer = { code: kept.code, n, done: true, turn, lesson: lessonOf(at) };
      await deps.store.putAnswer(answer, { ...kept, n, state: done.state });
      await deps.copy.putAnswer(answer);
      kept = { ...kept, n, state: done.state };
      finished = [...finished, turn];
      came_back = null;
      await closeWhenFull();
    });
  }

  /** Inside */
  async function closeWhenFull(): Promise<void> {
    const answers = await deps.store.openAnswers();
    if (answers.filter((answer) => answer.code === kept.code && answer.done).length >= PART_ANSWERS) await closeOpenPart();
  }

  /** Stores a reply that can be used. false: it couldn't be stored, and nothing has changed */
  async function take(outcome: Taken, held: OpenAnswer | null, asked_with: Chosen): Promise<boolean> {
    const { who, reply, repeats, value } = outcome;
    const id = who.model.model;
    const tutor: ModelUse = {
      model: reply.model.startsWith(id) || id.startsWith(reply.model) ? id : reply.model,
      thinking: who.thinking,
    };
    const lower = outcome.notice?.kind === 'lower level' ? { name: outcome.notice.name, thinking: outcome.notice.thinking } : null;

    return inTurn(async () => {
      /** What the reply changes in the lesson, seen as it is at this moment */
      const changes = (): Pick<KeptLesson, 'tutor' | 'teaching' | 'once' | 'chosen'> => ({
        tutor: kept.tutor ?? tutor,
        teaching: asked_with.once === null && kept.chosen === asked_with.chosen ? who.model.name : kept.teaching,
        once: kept.once === asked_with.once ? null : kept.once,
        chosen: lower !== null && asked_with.once === null ? lower : kept.chosen,
      });
      const done = step(kept.state, value, topicNow());
      const change = { ...changes(), state: done.state };
      if (held === null) {
        await deps.store.set('lesson', { ...kept, ...change });
        kept = { ...kept, ...change };
        return true;
      }
      if (done.turn === null) throw new AppError('BUG', 'turn');
      const own = change.tutor;
      try {
        // Without a tutor in the file, every turn has to name its own
        const bare = (await deps.store.openAnswers()).some(
          (answer) => answer.code === held.code && answer.done && answer.lesson.tutor === undefined,
        );
        const same = own !== null && own.model === tutor.model && own.thinking === tutor.thinking;
        const turn: Turn = {
          ...cutAsked(done.turn),
          n: held.turn.n,
          at: held.turn.at,
          ...(repeats > 0 ? { asked_again: repeats } : {}),
          ...(same && !bare ? {} : { tutor }),
        };
        const answer: OpenAnswer = {
          code: held.code,
          n: held.n,
          done: true,
          turn,
          lesson: { ...held.lesson, part: kept.part, ...(own === null ? {} : { tutor: own }) },
        };
        await deps.store.putAnswer(answer, { ...kept, ...change });
        await deps.copy.putAnswer(answer);
        kept = { ...kept, ...change };
        finished = [...finished.filter((one) => one.n !== turn.n), turn].sort((a, b) => a.n - b.n);
        waiting = null;
      } catch (thrown) {
        phase = 'not saved';
        since = null;
        error = toAppError(thrown).code;
        return false;
      }
      await closeWhenFull();
      return true;
    });
  }

  // ---- asking

  /** Something else stands in the box than the answer that waits. Then it is a draft again, and nothing goes out by itself */
  function changed(held: OpenAnswer): boolean {
    const text = cleanText(typed).trim();
    return emptied || (text !== '' && text !== held.turn.said);
  }

  /** Nobody could answer: what was sent stands in the box again */
  async function putBack(held: OpenAnswer): Promise<void> {
    typed = held.turn.said ?? '';
    await saveTyped().catch((thrown: unknown) => {
      error = toAppError(thrown).code;
    });
  }

  function inputFor(kind: TeachInput['case'], held: OpenAnswer | null, again: TeachInput['again']): TeachInput {
    const known = deps.knowledge();
    const topic = topicNow();
    const { asked } = kept.state;
    if (asked === null) throw new AppError('BUG', 'question');
    const own = kind === 'OWN' ? ownPoints(kept.state, topic) : null;
    const names = (ends: 'without help' | 'with help'): string[] =>
      (known.states[topic.id]?.parts ?? []).flatMap((part, index) =>
        index !== asked.part && part.ends_as === ends ? [part.name] : [],
      );
    const keyId = asked.key_id ?? asked.points?.[0]?.split('.')[0];
    const explains = kind === 'EXPLAIN' || kind === 'TRY 3';
    return {
      rules: known.rules,
      case: kind,
      decide: kind.startsWith('TRY') && asked.unclear_before,
      topic: topic.title,
      question: own === null ? questionText(kept.state, topic, [...before, ...finished]) : null,
      key: own === null ? asked.key : own.map((point) => point.text),
      hide: own === null ? asked.hide : [...new Set(own.flatMap((point) => point.hide))],
      hint: own !== null || topic.parts.length === 0 ? null : asked.hint,
      got: names('without help'),
      got_with_help: names('with help'),
      earlier: (known.earlier[topic.id] ?? []).slice(0, 2).reverse(),
      explained_before: explains && keyId !== undefined ? (known.explained[keyId] ?? null) : null,
      talk: finished
        .filter((turn) => turn.result !== 'skipped' && turn.question !== 'topic')
        .map((turn) => ({ asked: turn.asked ?? '', said: turn.said ?? '', reply: turn.reply ?? '' })),
      said: held === null || kind === 'EXPLAIN' ? null : (held.turn.said ?? ''),
      again,
    };
  }

  function readFor(
    kind: TeachInput['case'],
    held: OpenAnswer | null,
    reply: AiReply,
    repeated: boolean,
  ): Reading<LessonEvent> {
    const parsed = readReply(reply.text);
    const text = cut(parsed.text, MAX_REPLY_TEXT);
    const { asked } = kept.state;
    if (asked === null) throw new AppError('BUG', 'question');
    const said = held?.turn.said ?? '';
    const theirs = [...finished.map((turn) => turn.said ?? ''), said];
    const unusable: Reading<LessonEvent> = repeated ? { do: 'keep open' } : { do: 'ask again', again: { why: 'last line' } };

    if (kind === 'OWN') {
      if (parsed.last?.kind !== 'asked' || text === '') return unusable;
      const hide = ownPoints(kept.state, topicNow()).flatMap((point) => point.hide);
      const word = repeated ? null : findHidden(text, hide, theirs);
      if (word !== null) return { do: 'ask again', again: { why: 'hidden word', word } };
      return { do: 'take', value: { type: 'question made', text, points: parsed.last.points } };
    }
    if (kind === 'EXPLAIN' || kind === 'SAY BACK') {
      if (parsed.last?.kind !== 'explained' || text === '') return unusable;
      const whole = parsed.draw === null ? text : cut(`${text}\ndraw: ${parsed.draw}`, MAX_REPLY);
      return {
        do: 'take',
        value: kind === 'EXPLAIN' ? { type: 'explained', reply: whole } : { type: 'said back', said, reply: whole },
      };
    }
    const hidden = asked.try === 3 ? null : findHidden(text, asked.hide, theirs);
    const judgement = judge({
      reply: { ...parsed, text },
      points: asked.key.length,
      try: asked.try,
      has_hint: asked.hint !== null,
      unclear_before: asked.unclear_before,
      hidden,
      asked_again: repeated,
    });
    switch (judgement.do) {
      case 'take':
        return { do: 'take', value: { type: 'judged', said, judgement } };
      case 'keep open':
        return { do: 'keep open' };
      case 'ask again':
        if (judgement.why !== 'hidden word') return { do: 'ask again', again: { why: judgement.why } };
        if (hidden === null) throw new AppError('BUG', 'hidden word');
        return { do: 'ask again', again: { why: judgement.why, word: hidden } };
    }
  }

  function caseOf(held: OpenAnswer | null): TeachInput['case'] {
    const { asked, need } = kept.state;
    if (held === null) return 'OWN';
    if ((held.turn.said ?? '') === '') return 'EXPLAIN';
    if (need === 'say back') return 'SAY BACK';
    if (asked === null) throw new AppError('BUG', 'question');
    return TRIES[asked.try];
  }

  /** Asks until nothing waits for the tutor, or something stands in the way */
  async function perform(): Promise<void> {
    for (;;) {
      const held = waiting;
      if (held === null ? kept.state.need !== 'question' : changed(held)) {
        await refreshModel();
        phase = null;
        since = null;
        askFirst = null;
        show();
        return;
      }
      if (isLeaving()) {
        phase = 'ask again';
        since = null;
        if (held !== null) await putBack(held);
        show();
        return;
      }
      if (typed !== '') void emptyTyped();
      const kind = caseOf(held);
      const control = new AbortController();
      controller = control;
      phase = 'thinking';
      since = deps.clock.now();
      askFirst = null;
      const asked_with: Chosen = { once: kept.once, chosen: kept.chosen };
      // Up to here nothing was awaited: whoever called sees "thinking" at once
      show();

      const outcome = await askUntil<LessonEvent>(deps, {
        build: (again) => teachRequest(inputFor(kind, held, again)),
        read: (reply, repeated) => readFor(kind, held, reply, repeated),
        wish,
        chosen: chosenNow(),
        signal: control.signal,
        made,
        before: (_who, set_aside) =>
          inTurn(async () => {
            await deps.store.set('lesson', { ...kept, pending: set_aside });
            kept = { ...kept, pending: set_aside };
          }),
        after: (sort, cost) =>
          inTurn(async () => {
            kept = { ...kept, pending: null, used: cost === null ? kept.used : addUsed(kept.used, sort, cost) };
            await deps.store.set('lesson', kept);
          }),
      });
      since = null;
      if (outcome.notice !== null) notice = outcome.notice;

      if (outcome.kind === 'taken') {
        made = 0;
        if (!(await take(outcome, held, asked_with))) break;
        if (kept.state.need === 'question') await refreshModel();
        continue;
      }
      if (outcome.kind === 'open' && outcome.why === 'stopped' && !isLeaving()) {
        // Another model was chosen
        made = 0;
        await refreshModel();
        continue;
      }
      if (outcome.kind === 'ask first') {
        made = outcome.made;
        phase = 'ask first';
        askFirst = { name: outcome.model.name, inr: outcome.inr };
      } else {
        made = 0;
        phase = outcome.why === 'stopped' ? 'ask again' : outcome.why;
        error = outcome.error;
      }
      if (held !== null) await putBack(held);
      break;
    }
    await refreshModel();
    show();
  }

  // ---- the buttons

  /** The text as it is sent, or null when there is nothing to send */
  function checked(text: string): string | null {
    const clean = cleanText(text).trim();
    if (clean === '') return null;
    if (clean.length > MAX_ANSWER) {
      error = 'ANSWER_LONG';
      show();
      return null;
    }
    clear();
    return clean;
  }

  async function sayBack(said: string): Promise<void> {
    try {
      await keepTurn({ type: 'said topic', said });
    } catch (thrown) {
      unsaved = said;
      phase = 'not saved';
      error = toAppError(thrown).code;
      show();
      return;
    }
    unsaved = null;
    phase = null;
    made = 0;
    await emptyTyped();
    await perform();
  }

  async function sendAndAsk(said: string): Promise<void> {
    if (await keep(said)) await perform();
  }

  async function leave(): Promise<void> {
    try {
      const going = running;
      if (going !== null) {
        const timer = new AbortController();
        const late = await Promise.race([
          going.then(() => false),
          deps.clock.wait(LEAVE_WAIT_MS, timer.signal).then(
            () => true,
            () => false,
          ),
        ]);
        timer.abort();
        if (late) {
          leaving = true;
          controller?.abort();
          await going;
        }
      }
      stopTyping();
      await saveTyped();
      await inTurn(async () => {
        if (!(await closeOpenPart()) && waiting === null && hasUsed(kept.used)) {
          await addLoose(deps, kept.used);
          kept = { ...kept, used: {} };
        }
        kept = { ...kept, teaching: null };
        await deps.store.set('lesson', kept);
      });
      await refreshModel();
      show();
    } catch (thrown) {
      failed(thrown);
    } finally {
      leaving = false;
    }
  }

  async function choose(name: string, thinking: Level, how: 'next reply' | 'this lesson'): Promise<void> {
    const was = current.phase;
    const out = controller;
    const choice = { name, thinking };
    kept = how === 'next reply' ? { ...kept, once: choice } : { ...kept, chosen: choice, once: null, teaching: null };
    try {
      await storeKept();
      const going = running;
      if (was === 'thinking' && going !== null) {
        out?.abort();
        await refreshModel();
        show();
        await going;
        return;
      }
      await refreshModel();
      show();
      if (was === 'ask first' || (was === 'no model' && waiting !== null)) {
        await act(async () => {
          clear();
          await perform();
        });
      }
    } catch (thrown) {
      failed(thrown);
    }
  }

  const session: Session = {
    view: () => {
      const due = breakDue(current.phase);
      if (due !== current.break_due) current = { ...current, break_due: due };
      return current;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    type: (text) => {
      typed = text.slice(0, MAX_BLOCK);
      emptied = waiting !== null && typed.trim() === '' && (waiting.turn.said ?? '') !== '';
      show();
      stopTyping();
      const control = new AbortController();
      typing = control;
      void deps.clock
        .wait(TYPED_WAIT_MS, control.signal)
        .then(saveTyped, (thrown: unknown) => {
          // Stopped by the next key: that one saves
          if (!control.signal.aborted) failed(thrown);
        })
        .catch(failed);
    },
    flush: async () => {
      stopTyping();
      try {
        await saveTyped();
      } catch (thrown) {
        failed(thrown);
      }
    },
    send: (text) =>
      act(async () => {
        if (!current.can.send) return;
        const said = checked(text);
        if (said !== null) await sendAndAsk(said);
      }),
    hint: () =>
      act(async () => {
        if (!current.can.hint) return;
        clear();
        await inTurn(async () => {
          await newSitting();
          const { state } = step(kept.state, { type: 'hint' }, topicNow());
          await deps.store.set('lesson', { ...kept, state });
          kept = { ...kept, state };
        });
        show();
      }),
    explain: () =>
      act(async () => {
        if (!current.can.explain) return;
        clear();
        await sendAndAsk('');
      }),
    skip: () =>
      act(async () => {
        if (!current.can.skip) return;
        clear();
        await keepTurn({ type: 'skip' });
        made = 0;
        await emptyTyped();
        await perform();
      }),
    more: () =>
      act(async () => {
        if (!current.can.more) return;
        clear();
        await inTurn(async () => {
          await newSitting();
          const { state } = step(kept.state, { type: 'more' }, topicNow());
          await deps.store.set('lesson', { ...kept, state });
          kept = { ...kept, state };
        });
        made = 0;
        await perform();
      }),
    sayTopicBack: (text) =>
      act(async () => {
        // Sentences that couldn't be stored may be saved again, with what stands in the box now
        if (!current.can.say_back && !(current.phase === 'not saved' && kept.state.need === 'nothing')) return;
        const said = checked(text);
        if (said !== null) await sayBack(said);
      }),
    askAgain: () =>
      act(async () => {
        clear();
        if (unsaved !== null) {
          await (kept.state.need === 'nothing' ? sayBack(unsaved) : sendAndAsk(unsaved));
          return;
        }
        made = 0;
        await perform();
      }),
    lookAgain: async () => {
      if (current.phase !== 'no model' || running !== null) return;
      try {
        await refreshModel();
      } catch (thrown) {
        failed(thrown);
        return;
      }
      if (model === null) return;
      void act(async () => {
        clear();
        await perform();
      });
    },
    agree: (yes) =>
      act(async () => {
        if (askFirst === null) return;
        const { name } = askFirst;
        clear();
        const day = today(deps);
        await inTurn(() =>
          deps.store.change('asked_today', (old) => {
            const held = old?.day === day ? old : { day, agreed: [], declined: [] };
            return yes ? { ...held, agreed: [...held.agreed, name] } : { ...held, declined: [...held.declined, name] };
          }),
        );
        await perform();
      }),
    choose,
    seemsWrong: async (n, wrong) => {
      try {
        await inTurn(async () => {
          const held = (await deps.store.openAnswers()).find(
            (answer) => answer.code === kept.code && answer.n === n && answer.done,
          );
          if (held === undefined) return;
          const answer: OpenAnswer = { ...held, turn: withMark(held.turn, wrong) };
          await deps.store.putAnswer(answer);
          await deps.copy.putAnswer(answer);
          finished = finished.map((turn) => (turn.n === n ? withMark(turn, wrong) : turn));
        });
        show();
      } catch (thrown) {
        failed(thrown);
      }
    },
    goOn: () => {
      kept = { ...kept, break_from: deps.clock.now() };
      show();
      void storeKept().catch(failed);
    },
    leave,
  };

  return {
    session,
    /** Looks for the model, so that the first view is whole */
    begin: async (): Promise<void> => {
      await refreshModel();
      show();
    },
    /** Asks, without being waited for */
    askAtOnce: (): void => {
      void act(perform);
    },
    /** Returns as soon as the text is stored, or couldn't be. The request goes on by itself. */
    sendFirst: (said: string): Promise<void> =>
      new Promise((resolve) => {
        void act(async () => {
          try {
            if (await keep(said)) {
              const going = perform();
              resolve();
              await going;
            }
          } finally {
            resolve();
          }
        });
      }),
  };
}

/** The storage was emptied: the lesson is put together again from its answers. */
function rebuild(
  deps: Deps,
  how: KeptLesson['how'],
  title: string | null,
  newest: OpenAnswer,
  answers: readonly OpenAnswer[],
): KeptLesson {
  const { code, lesson } = newest;
  const finished = finishedTurns(deps, code, answers);
  const topic = topicOf(deps, lesson.topic, title);
  // The topic as it stood before this lesson: its answers are played again on that
  const others = deps.knowledge().known.entries.filter(
    ({ file }) => file.kind !== 'lesson' || baseCode(file.code) !== code,
  );
  let state = openLesson(topic, stateFrom(deps, topic, others), lesson.day);
  if (how === 'one question') state = { ...state, queue: [] };
  for (const turn of finished) state = playAgain(state, turn, topic);
  const mine = answers.filter((answer) => answer.code === code);
  return {
    code,
    topic: lesson.topic,
    title,
    how,
    part: lesson.part,
    n: Math.max(...mine.map((answer) => answer.n), ...finished.map((turn) => turn.n)),
    day: lesson.day,
    last_at: momentOf(newest.turn.at),
    break_from: deps.clock.now(),
    state,
    used: {},
    pending: null,
    tutor: lesson.tutor ?? null,
    teaching: null,
    chosen: null,
    once: null,
  };
}

/** A lesson that is stored is about to be overwritten: its costs stay */
async function setAside(deps: Deps, lesson: KeptLesson): Promise<void> {
  const used = spentOf(lesson);
  if (hasUsed(used)) await addLoose(deps, used);
  await deps.store.set('lesson', null);
}

/**
 * Carries on with an unfinished answer of this topic, if there is one, or begins a lesson with a new code.
 * one question: for Quick check. It ends after the first part that is due.
 * What is left open by lessons of other topics is closed first.
 * anew: what was kept of this topic is over, and the lesson begins with what counts now.
 */
export async function openSession(deps: SessionDeps, topic: string, how: 'lesson' | 'one question' = 'lesson', anew = false): Promise<Session> {
  await closeLeftovers(deps, topic);
  const stored = await deps.store.get('lesson');
  let kept = stored?.topic === topic ? stored : null;
  if (stored !== null && kept === null) await setAside(deps, stored);

  const answers = (await deps.store.openAnswers()).filter((answer) => answer.lesson.topic === topic);
  const newest = [...answers].sort((a, b) => momentOf(a.turn.at) - momentOf(b.turn.at) || a.n - b.n).at(-1);
  let title = kept?.title ?? null;

  if (newest !== undefined && kept?.code !== newest.code) {
    if (kept !== null) await setAside(deps, kept);
    for (const code of new Set(answers.map((answer) => answer.code))) {
      if (code !== newest.code) await closePart(deps, code, {}, null);
    }
    if (title === null && topic.startsWith('new-')) {
      const first = [...answers].sort((a, b) => a.n - b.n)[0];
      title = titleFrom(first?.turn.said ?? '');
    }
    kept = rebuild(deps, how, title, newest, answers);
  }

  if (kept !== null && kept.pending !== null) kept = { ...kept, used: spentOf(kept), pending: null };

  const openOf = (code: Code): OpenAnswer | null =>
    answers
      .filter((answer) => answer.code === code && !answer.done)
      .sort((a, b) => a.n - b.n)
      .at(-1) ?? null;
  let waiting = kept === null ? null : openOf(kept.code);
  /** Turns of a part that is closed just now: knowledge() doesn't have them yet */
  let closed: Entry[] = [];

  if (
    kept !== null &&
    waiting === null &&
    (anew || kept.how !== how || kept.state.need === 'nothing' || deps.clock.now() - kept.last_at > SITTING_MS)
  ) {
    const { code } = kept;
    const turns = answers.filter((answer) => answer.code === code && answer.done).flatMap((answer) => asTurn(answer.turn));
    if ((await closePart(deps, code, kept.used, null)) === null) {
      await setAside(deps, kept);
    } else {
      closed = madeUp(deps, kept, turns.sort((a, b) => a.n - b.n));
    }
    kept = null;
  }

  if (kept === null) {
    const found = topicOf(deps, topic, title);
    const states =
      closed.length === 0
        ? (deps.knowledge().states[topic] ?? null)
        : stateFrom(deps, found, [...deps.knowledge().known.entries, ...closed]);
    kept = beginLesson(deps, {
      code: await freshCode(deps),
      topic,
      title,
      how,
      state: openLesson(found, states, today(deps)),
    });
    waiting = null;
  }

  const saved = await deps.store.get('typed');
  const typed = saved?.code === kept.code && saved.n === kept.n ? saved.text : '';
  const finished = finishedTurns(deps, kept.code, answers);
  let before: Turn[] = [];
  if (finished.length === 0 && kept.state.asked !== null) {
    const { renamed } = deps.knowledge().source;
    const earlier = [...deps.knowledge().known.entries, ...closed]
      .flatMap(({ file, old }) =>
        file.kind === 'lesson' && !old && file.where === 'app' && presentName(file.topic, renamed) === topic ? file.turns : [],
      )
      .sort((a, b) => momentOf(a.at) - momentOf(b.at) || a.n - b.n);
    before = openTail(earlier, kept.state.asked);
  }
  await deps.store.set('lesson', kept);

  const came_back = waiting !== null && (typed === '' || typed === waiting.turn.said) ? 'waiting' : typed !== '' ? 'typed' : null;
  const lesson = runLesson(deps, { kept, waiting, finished, before, typed, came_back });
  await lesson.begin();
  if (waiting !== null || kept.state.need === 'question') lesson.askAtOnce();
  return lesson.session;
}

/** The box on Now: begins with their question, on a topic of its own named new- and the code of the lesson. Sends it at once. */
export async function openAsk(deps: SessionDeps, question: string): Promise<Session> {
  await closeLeftovers(deps, null);
  const stored = await deps.store.get('lesson');
  if (stored !== null) await setAside(deps, stored);

  const text = cut(cleanText(question).trim(), MAX_ANSWER);
  if (text === '') throw new AppError('BUG', 'question');
  const code = await freshCode(deps);
  const topic = 'new-' + code;
  const title = titleFrom(text);
  const state = openLesson(topicOf(deps, topic, title), null, today(deps));
  // Their question goes out like an answer, with nothing on the table
  const kept = beginLesson(deps, { code, topic, title, how: 'lesson', state: { ...state, need: 'answer' } });

  const lesson = runLesson(deps, { kept, waiting: null, finished: [], before: [], typed: '', came_back: null });
  await lesson.begin();
  await lesson.sendFirst(text);
  return lesson.session;
}
