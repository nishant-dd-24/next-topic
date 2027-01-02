import { AppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { draftRequest, nextToDraft } from '../core/draft.ts';
import { baseCode, pathOf } from '../core/ids.ts';
import { presentName } from '../core/list.ts';
import { lookRequest, readLook, toJudge } from '../core/look.ts';
import { changeModel, checkerFor, nextTeacher } from '../core/models.ts';
import type { ChoiceInput } from '../core/models.ts';
import type { ChatRequest } from '../core/request.ts';
import { dayOf, daysBetween, laterThan, stampFrom } from '../core/time.ts';
import { readDraft } from '../core/topicfile.ts';
import { checkerRequest, mergeLook, nextCheckerTest, scoreChecker } from '../core/tryout.ts';
import type { CheckerQuestion, CheckerTest } from '../core/tryout.ts';
import type { Day, DraftFile, LessonFile, LookFile, Model, ModelUse, Topic, Turn } from '../core/types.ts';
import type { AiError } from '../io/ai.ts';
import type { KeptJobs } from '../io/store.ts';
import { askOnce, choiceNow, dropLevel } from './asking.ts';
import type { OnceResult, Who } from './asking.ts';
import { addLoose, freshCode, saveModels, stamp, takeLoose, writeFile } from './saving.ts';
import type { Deps } from './saving.ts';

export interface JobDeps extends Deps {
  checker_test: CheckerTest;
  /** True while the person waits for a reply. Free requests then go to teaching first. */
  busy: () => boolean;
}
export type JobResult =
  | { did: 'look' | 'draft' | 'checker test'; path: string | null }
  /** Nothing to do, or nothing can be done now. until: when to try again, or null for "when something changes" */
  | { did: 'nothing'; until: number | null };

/** What one kind of work came to. blocked: there is work, but no model that may do it now. null: nothing to do */
type Work = JobResult | 'blocked' | null;
type UnderTest = NonNullable<KeptJobs['test']>;

const MAX_TOKENS_OUT = 16_000;
const RETRY_MS = 600_000;
const WRITTEN_MS = 60_000;
const LOOK_DAYS = 7;
const LOOK_TRIES = 2;
const BEGUN_DAYS = 6;
const BAD_DRAFTS = 3;
const NEIGHBOURS = 6;

/** The errors after which askOnce has paused the model */
const PAUSING: ReadonlySet<ErrorCode> = new Set<ErrorCode>(['AI_KEY', 'AI_NO_MODEL', 'AI_CREDIT', 'AI_DOWN', 'AI_BLOCKED', 'AI_BUSY', 'AI_DAY_USED']);

/** Such an error says nothing about the work itself, so it doesn't count as a try */
const sparesTry = (code: ErrorCode): boolean => PAUSING.has(code) || code === 'AI_LEVEL' || code === 'OFFLINE';

const emptyJobs = (): KeptJobs => ({ test: null, tried: {}, bad: { day: '', count: 0, topics: {} } });

async function readJobs(deps: JobDeps): Promise<KeptJobs> {
  return (await deps.store.get('jobs')) ?? emptyJobs();
}

async function changeJobs(deps: JobDeps, how: (old: KeptJobs) => KeptJobs): Promise<void> {
  await deps.store.change('jobs', (old) => how(old ?? emptyJobs()));
}

function todayOf(deps: JobDeps): Day {
  const now = deps.clock.now();
  return dayOf(stampFrom(now, deps.clock.offset(now)));
}

function ask(deps: JobDeps, who: Who, request: ChatRequest): Promise<OnceResult> {
  return askOnce(deps, {
    model: who.model,
    thinking: who.thinking,
    request,
    max_tokens: MAX_TOKENS_OUT,
    // Nobody stops background work
    signal: new AbortController().signal,
  });
}

/** The error of a request that brought no reply */
function errorOf(result: OnceResult): AiError {
  if (result.error === null) throw new AppError('BUG', 'jobs');
  return result.error;
}

/** What a failed request comes to. Never another model, never a question to the person. */
async function failed(deps: JobDeps, who: Who, error: AiError): Promise<JobResult> {
  if (error.code === 'AI_LEVEL') {
    const lower = await dropLevel(deps, who);
    return { did: 'nothing', until: lower === null ? null : deps.clock.now() };
  }
  if (error.code === 'OFFLINE') return { did: 'nothing', until: null };
  const pause = PAUSING.has(error.code) ? (await deps.store.get('pauses'))?.[who.model.name] : undefined;
  return { did: 'nothing', until: pause === undefined ? deps.clock.now() + RETRY_MS : pause.until };
}

// ---- the test of a checker

function testQuestion(deps: JobDeps, test: UnderTest): CheckerQuestion | null {
  const known = deps.knowledge();
  return checkerRequest(
    deps.checker_test,
    new Map(Object.entries(test.answers)),
    new Map(Object.entries(test.asked)),
    known.look,
    [...deps.starter.topics, ...Object.values(known.list.topics)],
  );
}

/** One more request was made for this lesson */
function askedUp(test: UnderTest, lesson: string): UnderTest {
  return { ...test, asked: { ...test.asked, [lesson]: (test.asked[lesson] ?? 0) + 1 } };
}

async function finishTest(deps: JobDeps, model: Model, test: UnderTest): Promise<void> {
  const result = scoreChecker(deps.checker_test, new Map(Object.entries(test.answers)), test.thinking, todayOf(deps));
  const tried_check = [...model.tried_check.filter((entry) => entry.thinking !== test.thinking), result];
  const at = await stamp(deps);
  await saveModels(deps, changeModel(deps.knowledge().settings, { ...model, tried_check }, at));
  await changeJobs(deps, (old) => ({ ...old, test: null }));
}

async function testChecker(deps: JobDeps, input: ChoiceInput): Promise<Work> {
  const usable = input.settings.models.filter((model) => input.has_key.has(model.name) && input.pauses[model.name]?.until !== null);
  const teaching = input.settings.teach.find((name) => input.has_key.has(name)) ?? null;
  const next = nextCheckerTest(usable, teaching);
  if (next === null) return null;
  const model = usable.find((one) => one.name === next.model);
  if (model === undefined) throw new AppError('BUG', 'jobs');
  const pause = input.pauses[model.name];
  if (pause !== undefined && (pause.until === null || pause.until > input.now)) return 'blocked';

  const held = (await readJobs(deps)).test;
  const test: UnderTest =
    held !== null && held.model === next.model && held.thinking === next.thinking
      ? held
      : { model: next.model, thinking: next.thinking, answers: {}, asked: {} };
  const question = testQuestion(deps, test);
  if (question === null) {
    // Everything was asked, but the app ended before the result was written
    await finishTest(deps, model, test);
    return { did: 'checker test', path: null };
  }

  const who: Who = { model, thinking: next.thinking };
  const sent = await ask(deps, who, question.request);
  if (sent.cost !== null) await addLoose(deps, { test: sent.cost });

  let after: UnderTest;
  let outcome: JobResult = { did: 'checker test', path: null };
  if (sent.reply === null) {
    const error = errorOf(sent);
    if (sparesTry(error.code)) return failed(deps, who, error);
    after = askedUp(test, question.lesson);
    outcome = await failed(deps, who, error);
  } else {
    const answer = mergeLook(test.answers[question.lesson] ?? null, readLook(sent.reply.text, question.counts));
    after = askedUp({ ...test, answers: { ...test.answers, [question.lesson]: answer } }, question.lesson);
  }
  await changeJobs(deps, (old) => ({ ...old, test: after }));
  if (testQuestion(deps, after) === null) await finishTest(deps, model, after);
  return outcome;
}

// ---- the second look

/** A model's identifier without what stands before the last slash */
const baseModel = (id: string): string => id.slice(id.lastIndexOf('/') + 1);

/** How many key points an answer has: those of its question, or for again and own the ones it names. */
function pointCount(turn: Turn, topic: Topic): number | null {
  const id = turn.key_id;
  if (id === undefined) return turn.points?.length ?? null;
  for (const part of topic.parts) {
    for (const question of [part.first, part.then]) {
      if (question.key_id === id || question.was[id] === 'reworded') return question.key.length;
    }
  }
  return null;
}

/** The turns of the earlier parts of the same lesson, in order */
function turnsBefore(deps: JobDeps, lesson: LessonFile): Turn[] {
  const lowest = Math.min(...lesson.turns.map((turn) => turn.n));
  const before: Turn[] = [];
  for (const { file } of deps.knowledge().known.entries) {
    if (file.kind !== 'lesson' || file.code === lesson.code || baseCode(file.code) !== baseCode(lesson.code)) continue;
    before.push(...file.turns.filter((turn) => turn.n < lowest));
  }
  return before.sort((a, b) => a.n - b.n);
}

/** The numbers that have no line in any look of this lesson. null: there is no look yet */
function stillMissing(deps: JobDeps, lesson: LessonFile, topic: Topic): number[] | null {
  const judged = new Set<number>();
  let looked = false;
  for (const { file } of deps.knowledge().known.entries) {
    if (file.kind !== 'look' || file.lesson !== lesson.code) continue;
    looked = true;
    for (const line of file.judged) judged.add(line.n);
  }
  return looked ? toJudge(lesson, [topic]).filter((n) => !judged.has(n)) : null;
}

interface Look {
  path: string;
  lesson: LessonFile;
  who: Who;
  request: ChatRequest;
  /** How many key points each asked answer has, by its number */
  counts: ReadonlyMap<number, number>;
}

async function sendLook(deps: JobDeps, look: Look): Promise<JobResult> {
  const { path, lesson, who } = look;
  const code = `${lesson.code}-look`;
  const by: ModelUse = { model: who.model.model, thinking: who.thinking };

  const now = deps.clock.now();
  const planned = laterThan(stampFrom(now, deps.clock.offset(now)), await deps.store.get('last_stamp'));
  const target = pathOf(deps.who, { v: 1, kind: 'look', code, at: planned, lesson: lesson.code, by, judged: [], found: [] });
  if ((await deps.store.files()).some((file) => file.path === target)) {
    return { did: 'nothing', until: now + WRITTEN_MS };
  }

  const count = (step: 1 | -1): Promise<void> =>
    changeJobs(deps, (old) => ({ ...old, tried: { ...old.tried, [path]: Math.max(0, (old.tried[path] ?? 0) + step) } }));
  await count(1);
  const sent = await ask(deps, who, look.request);
  const { reply, cost } = sent;
  if (reply === null) {
    const error = errorOf(sent);
    if (sparesTry(error.code)) await count(-1);
    if (cost !== null) await addLoose(deps, { look: cost });
    return failed(deps, who, error);
  }

  const { judged, found } = readLook(reply.text, look.counts);
  if (judged.length === 0 && found.length === 0) {
    if (cost !== null) await addLoose(deps, { look: cost });
    return { did: 'look', path: null };
  }
  const file: LookFile = { v: 1, kind: 'look', code, at: await stamp(deps), lesson: lesson.code, by, judged, found };
  if (cost !== null) file.used = { look: cost };
  return { did: 'look', path: await writeFile(deps, file) };
}

async function secondLook(deps: JobDeps, input: ChoiceInput): Promise<Work> {
  const known = deps.knowledge();
  const today = todayOf(deps);
  const { tried } = await readJobs(deps);
  let blocked = false;

  for (const { path, at } of known.unchecked) {
    if (!path.startsWith(`${deps.who}/`)) continue;
    if (daysBetween(dayOf(at), today) > LOOK_DAYS) continue;
    if ((tried[path] ?? 0) >= LOOK_TRIES) continue;
    const lesson = known.known.entries.find((entry) => entry.path === path)?.file;
    if (lesson?.kind !== 'lesson') continue;
    const id = presentName(lesson.topic, known.source.renamed);
    const topic = Object.hasOwn(known.list.topics, id) ? known.list.topics[id] : undefined;
    if (topic === undefined) continue;

    const taught = new Set(lesson.turns.flatMap((turn) => (turn.tutor === undefined ? [] : [baseModel(turn.tutor.model)])));
    const models = input.settings.models.filter((model) => !taught.has(baseModel(model.model)));
    // A lesson from another chat app names no tutor
    const who = checkerFor(lesson.tutor?.model ?? '', { ...input, settings: { ...input.settings, models } });
    if (who === null) {
      blocked = true;
      continue;
    }

    const only = stillMissing(deps, lesson, topic);
    const request = lookRequest({ look: known.look, topic: topic.title, lesson, before: turnsBefore(deps, lesson), topics: [topic], only });
    if (request === null) continue;

    const counts = new Map<number, number>();
    for (const n of toJudge(lesson, [topic])) {
      if (only !== null && !only.includes(n)) continue;
      const turn = lesson.turns.find((one) => one.n === n);
      const points = turn === undefined ? null : pointCount(turn, topic);
      if (points !== null) counts.set(n, points);
    }
    return sendLook(deps, { path, lesson, who, request, counts });
  }

  return blocked ? 'blocked' : null;
}

// ---- a draft

/** How many topics had their first lesson today or on one of the days just before */
function begunLately(deps: JobDeps, today: Day): number {
  const known = deps.knowledge();
  const first = new Map<string, Day>();
  for (const { file } of known.known.entries) {
    if (file.kind !== 'lesson') continue;
    const id = presentName(file.topic, known.source.renamed);
    const held = first.get(id);
    if (held === undefined || file.day < held) first.set(id, file.day);
  }
  return [...first.values()].filter((day) => {
    const ago = daysBetween(day, today);
    return ago >= 0 && ago <= BEGUN_DAYS;
  }).length;
}

async function prepareDraft(deps: JobDeps, input: ChoiceInput): Promise<Work> {
  const known = deps.knowledge();
  const today = todayOf(deps);
  const { bad } = await readJobs(deps);
  const drafts = known.known.entries.filter((entry) => entry.file.kind === 'draft' && dayOf(entry.file.at) === today).length;
  const { list } = known;
  const topics = Object.fromEntries(Object.entries(list.topics).filter(([id]) => (bad.topics[id] ?? 0) < BAD_DRAFTS));

  const id = nextToDraft({
    list: { ...list, topics },
    states: known.states,
    begun_lately: begunLately(deps, today),
    made_today: drafts + (bad.day === today ? bad.count : 0),
    today,
  });
  if (id === null) return null;
  const topic = list.topics[id];
  if (topic === undefined) throw new AppError('BUG', 'jobs');

  const free = new Set(input.settings.models.filter((model) => model.mark === 'free').map((model) => model.name));
  const teach = input.settings.teach.filter((name) => free.has(name));
  const { model } = nextTeacher({ ...input, settings: { ...input.settings, teach }, teaching: null });
  if (model === null) return 'blocked';
  const who: Who = { model, thinking: model.thinking };

  const near =
    topic.subject === ''
      ? []
      : list.order
          .flatMap((other) => {
            const one = other === id ? undefined : list.topics[other];
            return one?.subject === topic.subject ? [one.title] : [];
          })
          .slice(0, NEIGHBOURS);

  const sent = await ask(deps, who, draftRequest(known.draft, topic.title, near, []));
  if (sent.cost !== null) await addLoose(deps, { draft: sent.cost });
  if (sent.reply === null) return failed(deps, who, errorOf(sent));

  const parts = (await readDraft(sent.reply.text, [])).value;
  if (parts === null || parts.length === 0) {
    await changeJobs(deps, (old) => ({
      ...old,
      bad: {
        day: today,
        count: (old.bad.day === today ? old.bad.count : 0) + 1,
        topics: { ...old.bad.topics, [id]: (old.bad.topics[id] ?? 0) + 1 },
      },
    }));
    return { did: 'draft', path: null };
  }

  const code = await freshCode(deps);
  const at = await stamp(deps);
  const file: DraftFile = {
    v: 1,
    kind: 'draft',
    code,
    at,
    topic: id,
    by: { model: model.model, thinking: who.thinking },
    parts,
    used: await takeLoose(deps),
  };
  return { did: 'draft', path: await writeFile(deps, file) };
}

// ----

/** The earliest end of a pause that lies ahead, among the models with a key */
function soonest(input: ChoiceInput): number | null {
  const ahead = Object.entries(input.pauses).flatMap(([name, pause]) =>
    input.has_key.has(name) && pause.until !== null && pause.until > input.now ? [pause.until] : [],
  );
  return ahead.length === 0 ? null : Math.min(...ahead);
}

/** Does the one next piece of background work: one request at most. The app calls it again after each result. */
export async function nextJob(deps: JobDeps): Promise<JobResult> {
  if (deps.busy()) return { did: 'nothing', until: null };
  const input = await choiceNow(deps, { teaching: null, first: null, without: new Set<string>(), open_usd: 0 });
  let blocked = false;
  for (const work of [testChecker, secondLook, prepareDraft]) {
    const done = await work(deps, input);
    if (done === 'blocked') blocked = true;
    else if (done !== null) return done;
  }
  return { did: 'nothing', until: blocked ? soonest(input) : null };
}

/** Free requests left today for a model, or null when its limit isn't known. */
export async function freeLeft(deps: JobDeps, model: string): Promise<number | null> {
  const found = deps.knowledge().settings.models.find((one) => one.name === model);
  const limit = found?.replies_a_day ?? null;
  if (found === undefined || limit === null) return null;
  // All models at OpenRouter share one limit
  const shared = found.service === 'openrouter' ? 'openrouter' : found.name;
  const held = (await deps.store.get('free_used'))?.[shared];
  const used = held === undefined || held.until <= deps.clock.now() ? 0 : held.count;
  return Math.max(0, limit - used);
}
