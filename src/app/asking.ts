import { toAppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { changeModel, lowerLevel, nextTeacher } from '../core/models.ts';
import type { ChoiceInput, ModelSettings, Pause } from '../core/models.ts';
import { limitState } from '../core/money.ts';
import { MAX_TOKENS } from '../core/request.ts';
import type { ChatRequest, TeachInput } from '../core/request.ts';
import { dayOf, nextReset, stampFrom } from '../core/time.ts';
import type { Level, Model, UsedSum } from '../core/types.ts';
import { AiError, reserve } from '../io/ai.ts';
import type { AiReply } from '../io/ai.ts';
import type { KeyName } from '../io/phone.ts';
import type { Values } from '../io/store.ts';
import { saveModels, stamp } from './saving.ts';
import type { Deps } from './saving.ts';

const MS_PER_DAY = 86_400_000;
const DEFAULT_WAIT_MS = 300_000;
const BUSY_IN_A_ROW = 3;
const PACE_COUNT = 20;
const MAX_REQUESTS = 3;
const ANSWER_MAX_TOKENS = 8000;
const RESERVED_OUT_TOKENS = 2000;

const PAUSE_WHY: Partial<Record<ErrorCode, Pause['why']>> = {
  AI_KEY: 'key',
  AI_NO_MODEL: 'gone',
  AI_CREDIT: 'credit',
  AI_DOWN: 'down',
  AI_BLOCKED: 'down',
  AI_BUSY: 'busy',
  AI_DAY_USED: 'day used',
};

/** After these a model is out for the answer. AI_LEVEL is one too, but only when there is no lower level. */
const OUT_AFTER: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'AI_KEY',
  'AI_NO_MODEL',
  'AI_CREDIT',
  'AI_DOWN',
  'AI_BLOCKED',
  'AI_FIELD',
  'AI_BUSY',
  'AI_DAY_USED',
  'AI_REFUSED',
]);

export interface Who {
  model: Model;
  thinking: Level;
}
/** One line about what the app did by itself */
export type Notice =
  /** old couldn't answer, so name does. key: its key was refused */
  | { kind: 'other model'; name: string; old: string; key: boolean }
  /** The level it answers on instead */
  | { kind: 'lower level'; name: string; thinking: Level };
/** The moment the day of a free model ends, in milliseconds */
export function dayEnd(model: Model, now: number): number {
  return model.resets === undefined ? now + MS_PER_DAY : nextReset(now, model.resets.at, model.resets.zone);
}
export interface Wish {
  /** Name of the model that taught last in this lesson, or null */
  teaching: string | null;
  /** Name of the model the person chose, or null. It stands above all others. */
  first: string | null;
  /** Names of models that are out for this answer */
  without: ReadonlySet<string>;
  /** Dollars of the open part, which spent_inr doesn't know yet */
  open_usd: number;
}

/** The name under which the key of a service lies: for an added one its address. Never the one of GitHub. null: no key can be kept for it. */
function keyName(deps: Deps, service: string): KeyName | null {
  if (service === 'openrouter' || service === 'google' || service === 'meta') return service;
  return deps.knowledge().services.find((one) => one.code === service)?.address ?? null;
}

const isAddress = (name: KeyName): name is `https://${string}` => name.startsWith('https://');

async function hasKey(deps: Deps, service: string): Promise<boolean> {
  const name = keyName(deps, service);
  return name !== null && (await deps.keys.get(name)).state === 'ok';
}

/** The names of the models whose key is here. Each service is asked once. */
async function withKey(deps: Deps, models: readonly Model[]): Promise<Set<string>> {
  const services = new Map<string, boolean>();
  const names = new Set<string>();
  for (const model of models) {
    let ok = services.get(model.service);
    if (ok === undefined) {
      ok = await hasKey(deps, model.service);
      services.set(model.service, ok);
    }
    if (ok) names.add(model.name);
  }
  return names;
}

/** Rupees of the dearest paid request that could come next. */
function plannedInr(settings: ModelSettings): number {
  const largest: ChatRequest = { system: '', user: '', tokens: MAX_TOKENS };
  let usd = 0;
  for (const model of settings.models) {
    if (model.mark !== 'paid') continue;
    if (model.usd_per_million_in === undefined || model.usd_per_million_out === undefined) continue;
    usd = Math.max(usd, reserve(model, largest));
  }
  return usd * settings.inr_per_usd;
}

/** Everything the rules of step 15 need to know, as it is at this moment. */
export async function choiceNow(deps: Deps, wish: Wish): Promise<ChoiceInput> {
  const known = deps.knowledge().settings;
  const first = wish.first;
  const settings = first === null ? known : { ...known, teach: [first, ...known.teach.filter((name) => name !== first)] };

  const pauses: Record<string, Pause> = { ...(await deps.store.get('pauses')) };
  for (const name of wish.without) {
    pauses[name] = { why: 'refused', until: null };
  }
  const has_key = await withKey(deps, settings.models);
  const asked = await deps.store.get('asked_today');

  const now = deps.clock.now();
  const today = dayOf(stampFrom(now, deps.clock.offset(now)));
  const answered = asked !== null && asked.day === today ? asked : null;
  const spent = deps.spent_inr() + wish.open_usd * settings.inr_per_usd;

  return {
    settings,
    pauses,
    now,
    limit_reached: limitState(spent, plannedInr(settings), settings.limit_inr) === 'reached',
    has_key,
    teaching: wish.teaching,
    agreed: new Set(answered?.agreed),
    declined: new Set(answered?.declined),
  };
}
export interface Once extends Who {
  /** A service that is only tried: nothing of it is stored yet */
  given?: { address: `https://${string}`; /** null: the one that is stored for this address */ key: string | null };
  request: ChatRequest;
  max_tokens: number;
  signal: AbortSignal;
}
export interface OnceResult {
  reply: AiReply | null;
  error: AiError | null;
  /** What it cost, also when it failed. null: nothing */
  cost: UsedSum | null;
}

/** A request to a free model counts before it goes out. All models at OpenRouter share one limit. */
async function countFree(deps: Deps, model: Model): Promise<void> {
  const shared = model.service === 'openrouter' ? 'openrouter' : model.name;
  const now = deps.clock.now();
  await deps.store.change('free_used', (old) => {
    const held = old?.[shared];
    const next =
      held === undefined || held.until <= now
        ? { until: dayEnd(model, now), count: 1 }
        : { until: held.until, count: held.count + 1 };
    return { ...old, [shared]: next };
  });
}

/** Sends the request with the key of this moment. took: how long the reply was on its way. */
async function send(deps: Deps, once: Once): Promise<{ reply: AiReply; took: number }> {
  const { model, thinking, request, max_tokens, signal } = once;
  const name = once.given?.address ?? keyName(deps, model.service);
  const held = name === null ? null : await deps.keys.get(name);
  const key = once.given?.key ?? (held?.state === 'ok' ? held.value : null);
  if (key === null) throw new AiError('AI_KEY', '', null);
  if (model.mark === 'free') await countFree(deps, model);

  // Stopped while the key was fetched or the request counted: nothing goes out any more
  if (signal.aborted) throw new AiError('AI_TIMEOUT', 'stopped', 0);

  const before = deps.clock.now();
  const reply = await deps.ask({ service: model.service, ...(name !== null && isAddress(name) ? { address: name } : {}), key, model, thinking, request, max_tokens, signal });
  return { reply, took: deps.clock.now() - before };
}

function leftOut<T>(record: Readonly<Record<string, T>> | null, name: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record ?? {}).filter(([key]) => key !== name));
}

/** The wait and the cost of this level, and whether the model is paused from now on. */
async function noteReply(deps: Deps, once: Once, reply: AiReply, took: number): Promise<void> {
  const { model, thinking } = once;
  const level = model.name + '|' + thinking;
  await deps.store.change('pace', (old) => {
    const held = old?.[level] ?? { count: 0, ms: 0, usd: 0 };
    const count = Math.min(held.count + 1, PACE_COUNT);
    return {
      ...old,
      [level]: { count, ms: held.ms + (took - held.ms) / count, usd: held.usd + (reply.usd - held.usd) / count },
    };
  });
  await deps.store.change('pauses', (old) =>
    model.mark === 'free' && reply.usd > 0
      ? { ...old, [model.name]: { why: 'charged', until: null } }
      : leftOut(old, model.name),
  );
}

async function notePause(deps: Deps, model: Model, error: AiError): Promise<void> {
  const why = PAUSE_WHY[error.code];
  if (why === undefined) return;
  const now = deps.clock.now();
  await deps.store.change('pauses', (old) => {
    // Only a good reply takes the entry away, so another kind of pause keeps the count
    const inARow = (old?.[model.name]?.in_a_row ?? 0) + (why === 'busy' ? 1 : 0);
    const dayUsed = why === 'day used' || (why === 'busy' && inARow >= BUSY_IN_A_ROW);
    const waited = now + (error.wait_ms ?? DEFAULT_WAIT_MS);
    const pause: Values['pauses'][string] =
      why === 'key' || why === 'gone'
        ? { why, until: null }
        : dayUsed
          ? { why: 'day used', until: dayEnd(model, now) }
          : { why, until: waited };
    if (inARow > 0) pause.in_a_row = inARow;
    return { ...old, [model.name]: pause };
  });
}

function toAiError(thrown: unknown): AiError {
  if (thrown instanceof AiError) return thrown;
  const known = toAppError(thrown);
  return new AiError(known.code, known.detail, null);
}

function costOfError(error: AiError): UsedSum | null {
  if (error.cost === null) return null;
  return { ...error.cost, estimated: error.code === 'AI_TIMEOUT' || error.code === 'AI_DOWN' };
}

/** One request to one model, with everything that has to be noted about it. Never throws. */
export async function askOnce(deps: Deps, once: Once): Promise<OnceResult> {
  /** Set as soon as a reply is there: it was paid for, whatever happens after it */
  let paid: UsedSum | null = null;
  try {
    const { reply, took } = await send(deps, once);
    paid = { in: reply.in, out: reply.out, usd: reply.usd, estimated: reply.estimated };
    await noteReply(deps, once, reply, took);
    return { reply, error: null, cost: paid };
  } catch (thrown) {
    let error = toAiError(thrown);
    const cost = paid ?? costOfError(error);
    try {
      await notePause(deps, once.model, error);
    } catch (failed) {
      error = toAiError(failed);
    }
    return { reply: null, error, cost };
  }
}
/** A service refused this level: it leaves the list. Returns the model on the next lower one, or null when there is none. */
export async function dropLevel(deps: Deps, who: Who): Promise<Who | null> {
  const { model, thinking } = who;
  const lower = lowerLevel(model, thinking);
  if (lower === null) return null;
  const at = await stamp(deps);
  const changed: Model = {
    ...model,
    at,
    levels: model.levels.filter((level) => level !== thinking),
    thinking: model.thinking === thinking ? lower : model.thinking,
  };
  await saveModels(deps, changeModel(deps.knowledge().settings, changed, at));
  return { model: changed, thinking: lower };
}
/** The level a model answers on: the first one chosen for it, otherwise its own. Always one that it has. */
export function levelOf(model: Model, chosen: readonly { name: string; thinking: Level }[]): Level {
  const wanted = chosen.find((one) => one.name === model.name)?.thinking ?? model.thinking;
  if (model.levels.includes(wanted)) return wanted;
  return lowerLevel(model, wanted) ?? model.levels[0] ?? wanted;
}
/** What the caller makes of a complete reply */
export type Reading<T> = { do: 'take'; value: T } | { do: 'ask again'; again: NonNullable<TeachInput['again']> } | { do: 'keep open' };
export interface Question<T> {
  build: (again: TeachInput['again']) => ChatRequest;
  /** repeated: one more request was already made because a reply couldn't be used */
  read: (reply: AiReply, repeated: boolean) => Reading<T>;
  /** Asked anew before each choice */
  wish: () => Omit<Wish, 'without'>;
  /** Models and levels the person chose, the one for the next reply first */
  chosen: readonly { name: string; thinking: Level }[];
  signal: AbortSignal;
  /** Requests already made for this answer */
  made: number;
  /** Before each request, and waited for */
  before: (who: Who, set_aside: UsedSum) => Promise<void>;
  /** After each request, also a failed one, and waited for. teach: the first one of an answer. again: every further one */
  after: (kind: 'teach' | 'again', cost: UsedSum | null) => Promise<void>;
}
export type Outcome<T> = { made: number; notice: Notice | null } & (
  | { kind: 'taken'; value: T; who: Who; reply: AiReply; repeats: number }
  | { kind: 'open'; why: 'offline' | 'ask again' | 'no model' | 'stopped'; error: ErrorCode | null }
  | { kind: 'ask first'; model: Model; inr: number }
);
/** Asks until a reply can be used, over all models, but never more than three requests for one answer. */
export async function askUntil<T>(deps: Deps, question: Question<T>): Promise<Outcome<T>> {
  const stopped = (): boolean => question.signal.aborted;
  const without = new Set<string>();
  let made = question.made;
  let notice: Notice | null = null;
  let who: Who | null = null;
  /** The model that was out last in this call */
  let out: { name: string; key: boolean } | null = null;
  let again: TeachInput['again'] = null;
  let repeats = 0;
  let last: ErrorCode | null = null;

  while (made < MAX_REQUESTS) {
    if (who === null) {
      const choice = nextTeacher(await choiceNow(deps, { ...question.wish(), without }));
      if (choice.ask_first !== null) {
        const inr = reserve(choice.ask_first, question.build(null)) * deps.knowledge().settings.inr_per_usd;
        return { kind: 'ask first', model: choice.ask_first, inr, made, notice };
      }
      if (choice.model === null) {
        return { kind: 'open', why: 'no model', error: 'NO_MODEL_LEFT', made, notice };
      }
      who = { model: choice.model, thinking: levelOf(choice.model, question.chosen) };
      if (out !== null) {
        notice = { kind: 'other model', name: who.model.name, old: out.name, key: out.key };
      }
      again = null;
    }

    const request = question.build(again);
    await question.before(who, {
      in: request.tokens,
      out: RESERVED_OUT_TOKENS,
      usd: reserve(who.model, request),
      estimated: true,
    });
    if (stopped()) {
      await question.after('teach', null);
      return { kind: 'open', why: 'stopped', error: null, made, notice };
    }

    const { reply, error, cost } = await askOnce(deps, {
      model: who.model,
      thinking: who.thinking,
      request,
      max_tokens: ANSWER_MAX_TOKENS,
      signal: question.signal,
    });
    made += 1;
    await question.after(made === 1 ? 'teach' : 'again', cost);
    if (stopped()) {
      return { kind: 'open', why: 'stopped', error: null, made, notice };
    }

    if (error !== null || reply === null) {
      const code: ErrorCode = error?.code ?? 'BUG';
      last = code;
      if (code === 'OFFLINE') {
        return { kind: 'open', why: 'offline', error: code, made, notice };
      }
      if (code === 'AI_LEVEL') {
        const lower: Who | null = await dropLevel(deps, who);
        if (lower !== null) {
          who = lower;
          notice = { kind: 'lower level', name: lower.model.name, thinking: lower.thinking };
          continue;
        }
      } else if (!OUT_AFTER.has(code)) {
        return { kind: 'open', why: 'ask again', error: code, made, notice };
      }
      without.add(who.model.name);
      out = { name: who.model.name, key: code === 'AI_KEY' };
      who = null;
      continue;
    }

    last = null;
    const reading = question.read(reply, repeats > 0);
    if (reading.do === 'take') {
      return { kind: 'taken', value: reading.value, who, reply, repeats, made, notice };
    }
    if (reading.do === 'keep open') {
      return { kind: 'open', why: 'ask again', error: null, made, notice };
    }
    again = reading.again;
    repeats += 1;
  }

  return { kind: 'open', why: 'ask again', error: last, made, notice };
}
