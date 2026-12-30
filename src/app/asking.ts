import type { ErrorCode } from '../core/errors.ts';
import type { ChoiceInput } from '../core/models.ts';
import type { ChatRequest, TeachInput } from '../core/request.ts';
import type { Level, Model, UsedSum } from '../core/types.ts';
import type { AiError, AiReply } from '../io/ai.ts';
import type { Deps } from './saving.ts';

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
  throw new Error('STEP 25c: write this' + model.name + String(now));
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
/** Everything the rules of step 15 need to know, as it is at this moment. */
export async function choiceNow(deps: Deps, wish: Wish): Promise<ChoiceInput> {
  await Promise.resolve();
  throw new Error('STEP 25c: write this' + deps.who + String(wish.first));
}
export interface Once extends Who {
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
/** One request to one model, with everything that has to be noted about it. Never throws. */
export async function askOnce(deps: Deps, once: Once): Promise<OnceResult> {
  await Promise.resolve();
  throw new Error('STEP 25c: write this' + deps.who + once.model.name);
}
/** A service refused this level: it leaves the list. Returns the model on the next lower one, or null when there is none. */
export async function dropLevel(deps: Deps, who: Who): Promise<Who | null> {
  await Promise.resolve();
  throw new Error('STEP 25c: write this' + deps.who + who.model.name);
}
/** The level a model answers on: the first one chosen for it, otherwise its own. Always one that it has. */
export function levelOf(model: Model, chosen: readonly { name: string; thinking: Level }[]): Level {
  throw new Error('STEP 25c: write this' + model.name + String(chosen.length));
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
  await Promise.resolve();
  throw new Error('STEP 25c: write this' + deps.who + String(question.made));
}
