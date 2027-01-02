import { z } from 'zod';
import { AppError } from '../core/errors.ts';
import { findHidden } from '../core/hidden.ts';
import { readLook } from '../core/look.ts';
import { marksText, readMarks, readReply } from '../core/marks.ts';
import { changeModel } from '../core/models.ts';
import { costOf, limitState } from '../core/money.ts';
import { teachRequest } from '../core/request.ts';
import type { ChatRequest } from '../core/request.ts';
import { dayOf, stampFrom } from '../core/time.ts';
import { checkerRequest, mergeLook, scoreChecker, scoreTutor } from '../core/tryout.ts';
import type { TutorAnswer } from '../core/tryout.ts';
import type { Level, Model, Topic, TriedChecker, TriedTutor } from '../core/types.ts';
import { AiError, reserve } from '../io/ai.ts';
import type { AiReply } from '../io/ai.ts';
import type { KeptTrial } from '../io/store.ts';
import type { App } from './app.ts';
import { askOnce } from './asking.ts';
import type { Once } from './asking.ts';
import { addLoose, stamp } from './saving.ts';

export interface Trial {
  model: string;
  role: 'teach' | 'check';
  done: number;
  of: number;
  /** Not finished: when it can go on, or null for "at any time" */
  until: number | null;
  /** The replies to wrong answers so far, to read */
  replies: { question: string; said: string; reply: string }[];
  /** Average of all replies so far */
  wait_ms: number;
  usd: number;
  /** Only at the end */
  result: TriedTutor | TriedChecker | null;
  passed: boolean | null;
}

const TEACH_MAX_TOKENS = 8000;
const CHECK_MAX_TOKENS = 16_000;
const TEACH_COUNT = 60;
const TEACH_IN_TOKENS = 1300;
const TEACH_OUT_TOKENS = 1000;
const CHECK_COUNT = 16;
const CHECK_IN_TOKENS = 3000;
const CHECK_OUT_TOKENS = 3000;
const MAX_BUSY_WAIT_MS = 60_000;
const MAX_BUSY_TRIES = 3;
const MAX_FIRST_REPLIES = 40;
const OPENROUTER_MODEL_URL = 'https://openrouter.ai/api/v1/model/';
const SLUG_RE = /^[a-z0-9.-]+\/[A-Za-z0-9._:-]+$/;
const KNOWN_LEVELS: readonly Level[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const DEFAULT_LEVELS: readonly Level[] = ['low', 'medium', 'high'];

const LOOKUP_SCHEMA = z.object({
  data: z.object({
    name: z.string().min(1),
    pricing: z.object({
      prompt: z.string(),
      completion: z.string(),
    }),
    reasoning: z
      .object({
        supported_efforts: z.array(z.string()).nullable().optional(),
      })
      .nullable()
      .optional(),
  }),
});

function round6(value: number): number {
  return Number(value.toFixed(6));
}

function topicTitleFor(keyId: string, starterTopics: readonly Topic[], listTopics: readonly Topic[]): string {
  for (const topics of [starterTopics, listTopics]) {
    for (const topic of topics) {
      for (const part of topic.parts) {
        if (part.first.key_id === keyId || part.then.key_id === keyId) {
          return topic.title;
        }
        if (part.first.was[keyId] === 'reworded' || part.then.was[keyId] === 'reworded') {
          return topic.title;
        }
      }
    }
  }
  return 'A topic';
}

function answerRequest(app: App, answer: TutorAnswer): ChatRequest {
  const knowledge = app.deps.knowledge();
  return teachRequest({
    rules: knowledge.rules,
    case: answer.try === 1 ? 'TRY 1' : 'TRY 2',
    decide: false,
    topic: topicTitleFor(answer.key_id, app.deps.starter.topics, Object.values(knowledge.list.topics)),
    question: answer.question,
    key: answer.key,
    hide: answer.hide,
    hint: answer.hint === '' ? null : answer.hint,
    got: [],
    got_with_help: [],
    earlier: [],
    explained_before: null,
    talk: [],
    said: answer.said,
    again: null,
  });
}

function marksAllPlus(text: string, count: number): boolean {
  if (count <= 0) return false;
  const parsed = readMarks(text);
  for (let i = 1; i <= count; i++) {
    if (parsed[i] !== '+') return false;
  }
  return Object.values(parsed).every((mark) => mark === '+');
}

function toTrial(
  kept: KeptTrial,
  of: number,
  until: number | null,
  result: TriedTutor | TriedChecker | null = null,
  passed: boolean | null = null,
): Trial {
  return {
    model: kept.model,
    role: kept.role,
    done: kept.role === 'teach' ? kept.results.length : Object.keys(kept.asked).length,
    of,
    until,
    replies: [...kept.replies],
    wait_ms: kept.count === 0 ? 0 : Math.round(kept.ms / kept.count),
    usd: kept.usd,
    result,
    passed,
  };
}

function newKept(model: Model, role: 'teach' | 'check', thinking: Level): KeptTrial {
  return {
    model: model.name,
    identifier: model.model,
    role,
    thinking,
    results: [],
    replies: [],
    answers: {},
    asked: {},
    count: 0,
    ms: 0,
    usd: 0,
  };
}

async function waitBusy(app: App, waitMs: number | null, signal: AbortSignal): Promise<boolean> {
  const delay = Math.min(Math.max(0, waitMs ?? MAX_BUSY_WAIT_MS), MAX_BUSY_WAIT_MS);
  try {
    await app.deps.clock.wait(delay, signal);
    return true;
  } catch {
    return false;
  }
}

async function pauseUntil(app: App, modelName: string): Promise<number | null> {
  const pauses = await app.deps.store.get('pauses');
  return pauses?.[modelName]?.until ?? null;
}

function pricePerMillion(raw: string): number | null {
  if (raw.trim() === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return round6(num * 1_000_000);
}

/** One real question, for a new or changed model. given: its service isn't stored yet. Throws AppError. */
export async function testQuestion(app: App, model: Model, given?: Once['given']): Promise<AiReply> {
  return app.alone(async () => {
    const answer = app.tutorTest().answers.find((one) => one.id === 't01');
    if (answer === undefined) {
      throw new AppError('BUG', 'tutor test');
    }
    const request = answerRequest(app, answer);
    if (model.mark === 'paid') {
      const { settings } = app.deps.knowledge();
      const planned = reserve(model, request) * settings.inr_per_usd;
      // spent_inr() doesn't know the open lesson: what it has cost, and what is set aside for a request that is out
      const lesson = await app.deps.store.get('lesson');
      const open = lesson === null ? [] : [...Object.values(lesson.used), lesson.pending];
      const openUsd = open.reduce((sum, one) => sum + (one?.usd ?? 0), 0);
      const spent = app.deps.spent_inr() + openUsd * settings.inr_per_usd;
      if (limitState(spent, planned, settings.limit_inr) === 'reached') {
        throw new AppError('LIMIT_REACHED');
      }
    }
    const outcome = await askOnce(app.deps, {
      ...(given === undefined ? {} : { given }),
      model,
      thinking: model.thinking,
      request,
      max_tokens: TEACH_MAX_TOKENS,
      signal: new AbortController().signal,
    });
    if (outcome.cost !== null) {
      await addLoose(app.deps, { test: outcome.cost });
    }
    if (outcome.reply === null) {
      throw outcome.error ?? new AppError('BUG', 'ai');
    }
    return outcome.reply;
  });
}

/** Dollars that a whole trial costs about, to be named before it begins. */
export function trialCost(model: Model, role: 'teach' | 'check'): number {
  if (role === 'teach') {
    return round6(TEACH_COUNT * costOf(model, TEACH_IN_TOKENS, TEACH_OUT_TOKENS));
  }
  return round6(CHECK_COUNT * costOf(model, CHECK_IN_TOKENS, CHECK_OUT_TOKENS));
}

/** Begins, or goes on where it stopped. Calls shown after every reply. Stops by itself at a used-up day. */
export async function runTrial(
  app: App,
  model: Model,
  role: 'teach' | 'check',
  thinking: Level,
  shown: (trial: Trial) => void,
  signal: AbortSignal,
): Promise<Trial> {
  return app.alone(async () => {
    const { store, clock } = app.deps;
    const isStopped = (): boolean => signal.aborted;
    const spentAtStart = app.deps.spent_inr();
    let runUsd = 0;

    const stored = await store.get('trial');
    const same =
      stored !== null &&
      stored.model === model.name &&
      stored.identifier === model.model &&
      stored.role === role &&
      stored.thinking === thinking;

    const kept: KeptTrial = same
      ? {
          ...stored,
          results: [...stored.results],
          replies: [...stored.replies],
          answers: { ...stored.answers },
          asked: { ...stored.asked },
        }
      : newKept(model, role, thinking);
    if (!same) {
      await store.set('trial', kept);
    }

    const tutorTest = app.tutorTest();
    const checkerTest = app.deps.checker_test;
    const total = role === 'teach' ? tutorTest.answers.length : checkerTest.lessons.length;

    const sendOne = async (
      request: ChatRequest,
      maxTokens: number,
    ): Promise<{ reply: AiReply } | { end: Trial }> => {
      for (let attempt = 1; attempt <= MAX_BUSY_TRIES; attempt++) {
        if (isStopped()) {
          return { end: toTrial(kept, total, null) };
        }
        if (model.mark === 'paid') {
          const { settings } = app.deps.knowledge();
          const spent = spentAtStart + runUsd * settings.inr_per_usd;
          const planned = reserve(model, request) * settings.inr_per_usd;
          if (limitState(spent, planned, settings.limit_inr) === 'reached') {
            throw new AppError('LIMIT_REACHED');
          }
        }

        const outcome = await askOnce(app.deps, {
          model,
          thinking,
          request,
          max_tokens: maxTokens,
          signal,
        });
        if (outcome.cost !== null) {
          await addLoose(app.deps, { test: outcome.cost });
          runUsd += outcome.cost.usd;
          kept.usd = round6(kept.usd + outcome.cost.usd);
          await store.set('trial', kept);
        }

        if (outcome.reply !== null) {
          kept.count += 1;
          kept.ms += outcome.reply.ms;
          return { reply: outcome.reply };
        }

        const error: AiError = outcome.error ?? new AiError('BUG', 'ai', null);
        if (error.code === 'AI_DAY_USED') {
          return { end: toTrial(kept, total, await pauseUntil(app, model.name)) };
        }
        if (error.code === 'AI_BUSY') {
          if (attempt >= MAX_BUSY_TRIES) {
            return { end: toTrial(kept, total, await pauseUntil(app, model.name)) };
          }
          if (!(await waitBusy(app, error.wait_ms, signal))) {
            return { end: toTrial(kept, total, null) };
          }
          continue;
        }
        throw error;
      }
      return { end: toTrial(kept, total, await pauseUntil(app, model.name)) };
    };

    if (role === 'teach') {
      const doneIds = new Set(kept.results.map((item) => item.id));
      for (const answer of tutorTest.answers) {
        if (doneIds.has(answer.id)) continue;
        const sent = await sendOne(answerRequest(app, answer), TEACH_MAX_TOKENS);
        if ('end' in sent) {
          return sent.end;
        }
        const parsed = readReply(sent.reply.text);
        const marks =
          parsed.last?.kind === 'marks' ? marksText(parsed.last.marks, answer.key.length) : null;
        const hidden = findHidden(parsed.text, answer.hide, [answer.said]) !== null;
        kept.results.push({ id: answer.id, marks, hidden });
        if (!marksAllPlus(answer.marks, answer.key.length)) {
          kept.replies.push({ question: answer.question, said: answer.said, reply: parsed.text });
        }
        await store.set('trial', kept);
        shown(toTrial(kept, total, null));
      }
    } else {
      for (;;) {
        const knowledge = app.deps.knowledge();
        const next = checkerRequest(
          checkerTest,
          new Map(Object.entries(kept.answers)),
          new Map(Object.entries(kept.asked)),
          knowledge.look,
          Object.values(knowledge.list.topics),
        );
        if (next === null) break;
        const sent = await sendOne(next.request, CHECK_MAX_TOKENS);
        if ('end' in sent) {
          return sent.end;
        }
        const read = readLook(sent.reply.text, next.counts);
        kept.answers[next.lesson] = mergeLook(kept.answers[next.lesson] ?? null, read);
        kept.asked[next.lesson] = (kept.asked[next.lesson] ?? 0) + 1;
        await store.set('trial', kept);
        shown(toTrial(kept, total, null));
      }
    }

    const now = clock.now();
    const today = dayOf(stampFrom(now, clock.offset(now)));
    const at = await stamp(app.deps);
    const settings = app.deps.knowledge().settings;
    const base = settings.models.find((item) => item.name === model.name) ?? model;

    let result: TriedTutor | TriedChecker;
    let passed: boolean;
    let updated: Model;

    if (role === 'teach') {
      const scored = scoreTutor(tutorTest, kept.results, today);
      passed = scored.passed;
      const tried: TriedTutor = {
        on: scored.on,
        wrong_accepted: scored.wrong_accepted,
        right_refused: scored.right_refused,
        hidden_words: scored.hidden_words,
        thinking,
        wait_ms: kept.count === 0 ? 0 : Math.round(kept.ms / kept.count),
        usd: kept.count === 0 ? 0 : kept.usd / kept.count,
      };
      result = tried;
      updated = { ...base, tried };
      await store.change('first_replies', (old) => ({
        ...old,
        [model.name]: kept.replies.slice(0, MAX_FIRST_REPLIES),
      }));
    } else {
      const scored = scoreChecker(
        checkerTest,
        new Map(Object.entries(kept.answers)),
        thinking,
        today,
      );
      passed = scored.passed;
      result = scored;
      updated = {
        ...base,
        tried_check: [...base.tried_check.filter((item) => item.thinking !== thinking), scored],
      };
    }

    const changed = changeModel(settings, updated, at);
    const nextSettings =
      role === 'teach' && passed ? changed : { ...changed, teach: [...settings.teach] };
    await app.saveModels(nextSettings);
    await store.set('trial', null);

    const finalTrial = toTrial(kept, total, null, result, passed);
    shown(finalTrial);
    return finalTrial;
  });
}

/** Price and levels of a model from OpenRouter's own list, or null when it isn't there. Never throws. */
export async function lookUp(
  app: App,
  slug: string,
  fetcher: typeof fetch,
): Promise<{
  name: string;
  usd_per_million_in: number;
  usd_per_million_out: number;
  levels: Level[];
} | null> {
  try {
    if (!SLUG_RE.test(slug) || slug.includes('..')) return null;
    const key = await app.deps.keys.get('openrouter');
    if (key.state !== 'ok') return null;

    const response = await fetcher(OPENROUTER_MODEL_URL + slug, {
      method: 'GET',
      headers: { authorization: 'Bearer ' + key.value },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return null;

    const body: unknown = await response.json();
    const parsed = LOOKUP_SCHEMA.safeParse(body);
    if (!parsed.success) return null;

    const usdIn = pricePerMillion(parsed.data.data.pricing.prompt);
    const usdOut = pricePerMillion(parsed.data.data.pricing.completion);
    if (usdIn === null || usdOut === null) return null;

    const rawEfforts = parsed.data.data.reasoning?.supported_efforts;
    const found =
      rawEfforts === undefined || rawEfforts === null
        ? []
        : KNOWN_LEVELS.filter((level) => rawEfforts.includes(level));
    const levels = found.length > 0 ? found : [...DEFAULT_LEVELS];

    return {
      name: parsed.data.data.name,
      usd_per_million_in: usdIn,
      usd_per_million_out: usdOut,
      levels,
    };
  } catch {
    return null;
  }
}
