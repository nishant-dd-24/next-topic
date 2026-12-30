import type { ErrorCode } from './errors.ts';

export interface Refusal {
  code: Extract<ErrorCode, `AI_${string}`>;
  /** Wait this long before asking the same service again. null: until something is changed. 0: ask again at once is fine. */
  wait_ms: number | null;
}
/** What a "no" from a service means. body is what came back, already read as JSON, or null when it was no JSON. */
export function readRefusal(status: number, retryAfter: string | null, body: unknown): Refusal {
  throw new Error('STEP 15: write this' + String(status) + String(retryAfter) + typeof body);
}
