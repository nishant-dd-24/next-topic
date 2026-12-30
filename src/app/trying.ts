import type { Level, Model, TriedChecker, TriedTutor } from '../core/types.ts';
import type { AiReply } from '../io/ai.ts';
import type { App } from './app.ts';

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
/** One real question, for a new or changed model. Throws AppError. */
export async function testQuestion(app: App, model: Model): Promise<AiReply> {
  await Promise.resolve();
  throw new Error('STEP 30b: write this' + model.name + typeof app);
}
/** Dollars that a whole trial costs about, to be named before it begins. */
export function trialCost(model: Model, role: 'teach' | 'check'): number {
  throw new Error('STEP 30b: write this' + model.name + role);
}
/** Begins, or goes on where it stopped. Calls shown after every reply. Stops by itself at a used-up day. */
export async function runTrial(app: App, model: Model, role: 'teach' | 'check', thinking: Level, shown: (trial: Trial) => void, signal: AbortSignal): Promise<Trial> {
  await Promise.resolve();
  throw new Error('STEP 30b: write this' + model.name + role + thinking + typeof app + typeof shown + String(signal.aborted));
}
/** Price and levels of a model from OpenRouter's own list, or null when it isn't there. Never throws. */
export async function lookUp(app: App, slug: string, fetcher: typeof fetch): Promise<{ name: string; usd_per_million_in: number; usd_per_million_out: number; levels: Level[] } | null> {
  await Promise.resolve();
  throw new Error('STEP 30b: write this' + slug + typeof app + typeof fetcher);
}
