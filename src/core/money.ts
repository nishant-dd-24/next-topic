import type { Entry, Model, Used, UsedKind, UsedSum } from './types.ts';

/** Dollars for one request, rounded up to a millionth. */
export function costOf(model: Model, tokensIn: number, tokensOut: number): number {
  throw new Error('STEP 15: write this' + model.name + String(tokensIn + tokensOut));
}
/** Adds one request to the sums of a file. */
export function addUsed(used: Used, kind: UsedKind, sum: UsedSum): Used {
  throw new Error('STEP 15: write this' + kind + String(sum.in) + String(Object.keys(used).length));
}
export interface MonthSums {
  by_kind: Record<UsedKind, { usd: number; estimated: boolean }>;
  usd: number;
  inr: number;
  estimated: boolean;
  replies: number;
  /** Share of replies that had to be asked again, 0 to 1 */
  again: number;
}
/** month is 2026-12, by the day written in each file. */
export function monthSums(entries: readonly Entry[], month: string, inrPerUsd: number): MonthSums {
  throw new Error('STEP 15: write this' + String(entries.length) + month + String(inrPerUsd));
}
export type LimitState = 'fine' | 'warn' | 'reached';
/** spent and planned in rupees. warn from 80%, reached when the next request would pass the limit. */
export function limitState(spent: number, planned: number, limit: number): LimitState {
  throw new Error('STEP 15: write this' + String(spent + planned + limit));
}
