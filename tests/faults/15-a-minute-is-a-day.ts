// Built in on purpose: too many requests in a minute ends the whole day
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/refusal.ts';
import { readRefusal as real } from '../../src/core/refusal.ts';
import type { Refusal } from '../../src/core/refusal.ts';
export function readRefusal(status: number, retryAfter: string | null, body: unknown): Refusal {
  const found = real(status, retryAfter, body);
  return found.code === 'AI_BUSY' ? { code: 'AI_DAY_USED', wait_ms: null } : found;
}
