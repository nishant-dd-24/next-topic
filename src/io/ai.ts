import type { ErrorCode } from '../core/errors.ts';
import { AppError } from '../core/errors.ts';
import type { ChatRequest } from '../core/request.ts';
import type { Level, Model } from '../core/types.ts';
import type { Clock } from './clock.ts';
import type { Fetch } from './github.ts';

export interface AiReply {
  text: string;
  /** The model that really answered */
  model: string;
  in: number;
  out: number;
  usd: number;
  /** The service gave no figures, so they are worked out from the length */
  estimated: boolean;
  ms: number;
}
export class AiError extends AppError {
  /** See Refusal.wait_ms */
  readonly wait_ms: number | null;
  /** What it may have cost all the same */
  readonly cost: { in: number; out: number; usd: number } | null;
  constructor(code: ErrorCode, detail: string, wait_ms: number | null, cost: { in: number; out: number; usd: number } | null = null) {
    super(code, detail);
    this.name = 'AiError';
    this.wait_ms = wait_ms;
    this.cost = cost;
  }
}
export interface AiInput {
  service: string;
  key: string;
  model: Model;
  thinking: Level;
  request: ChatRequest;
  /** Thinking and answer together: 8000 for teaching, 16000 for checks and drafts */
  max_tokens: number;
  /** Stopped by the person: another model was chosen, or the lesson was left */
  signal: AbortSignal;
}
export interface AiDeps {
  fetch: Fetch;
  clock: Clock;
  online: () => boolean;
}
/** Service names and addresses from services.txt. The only addresses that ever get a request. */
export function readServices(text: string): Record<string, string> {
  throw new Error('STEP 24: write this' + text);
}
/** One request, one complete reply. Throws AiError. Never repeats anything by itself. */
export async function ask(input: AiInput, addresses: Readonly<Record<string, string>>, deps: AiDeps): Promise<AiReply> {
  await Promise.resolve();
  throw new Error('STEP 24: write this' + input.service + String(Object.keys(addresses).length) + typeof deps);
}
/** What a usual request costs, to be set aside before it goes out: 2,000 tokens come back, thinking included. */
export function reserve(model: Model, request: ChatRequest): number {
  throw new Error('STEP 24: write this' + model.name + String(request.tokens));
}
