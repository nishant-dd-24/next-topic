import { AppError } from './errors.ts';
import type { Entry, Model, Used, UsedKind, UsedSum } from './types.ts';

const USED_KINDS: readonly UsedKind[] = ['teach', 'again', 'look', 'draft', 'test'];
const LIMIT_TOLERANCE = 0.000001;

function round6(value: number): number {
  return Number(value.toFixed(6));
}

function ceil6(value: number): number {
  return Math.ceil(Number((value * 1e6).toFixed(3))) / 1e6;
}

/** Dollars for one request, rounded up to a millionth. */
export function costOf(model: Model, tokensIn: number, tokensOut: number): number {
  if (model.mark === 'free') return 0;
  if (model.usd_per_million_in === undefined || model.usd_per_million_out === undefined) {
    throw new AppError('BUG', 'price');
  }
  const raw = (tokensIn * model.usd_per_million_in + tokensOut * model.usd_per_million_out) / 1_000_000;
  return ceil6(raw);
}

/** Adds one request to the sums of a file. */
export function addUsed(used: Used, kind: UsedKind, sum: UsedSum): Used {
  const result: Used = {};
  for (const k of USED_KINDS) {
    const existing = used[k];
    if (existing !== undefined) {
      result[k] = { ...existing };
    }
  }
  const prev = result[kind];
  if (prev === undefined) {
    result[kind] = {
      in: sum.in,
      out: sum.out,
      usd: round6(sum.usd),
      estimated: sum.estimated,
    };
  } else {
    result[kind] = {
      in: prev.in + sum.in,
      out: prev.out + sum.out,
      usd: round6(prev.usd + sum.usd),
      estimated: prev.estimated || sum.estimated,
    };
  }
  return result;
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
  const by_kind: Record<UsedKind, { usd: number; estimated: boolean }> = {
    teach: { usd: 0, estimated: false },
    again: { usd: 0, estimated: false },
    look: { usd: 0, estimated: false },
    draft: { usd: 0, estimated: false },
    test: { usd: 0, estimated: false },
  };
  let replies = 0;
  let askedAgain = 0;

  for (const entry of entries) {
    const file = entry.file;
    let fileMonth: string;
    if (file.kind === 'lesson') {
      fileMonth = file.day.slice(0, 7);
    } else if (file.kind === 'look' || file.kind === 'draft' || file.kind === 'models') {
      fileMonth = file.at.slice(0, 7);
    } else {
      continue;
    }
    if (fileMonth !== month) continue;

    if (file.kind === 'lesson') {
      for (const turn of file.turns) {
        if (turn.judged_by === 'tutor') {
          replies += 1;
        }
        if (turn.asked_again !== undefined) {
          askedAgain += turn.asked_again;
        }
      }
    }

    if (file.used !== undefined) {
      for (const kind of USED_KINDS) {
        const sum = file.used[kind];
        if (sum !== undefined) {
          by_kind[kind].usd += sum.usd;
          if (sum.estimated) {
            by_kind[kind].estimated = true;
          }
        }
      }
    }
  }

  let totalUsd = 0;
  let estimated = false;
  for (const kind of USED_KINDS) {
    const raw = by_kind[kind].usd;
    by_kind[kind].usd = round6(raw);
    totalUsd += raw;
    if (by_kind[kind].estimated) {
      estimated = true;
    }
  }
  const usd = round6(totalUsd);
  const inr = round6(usd * inrPerUsd);
  const again = replies === 0 ? 0 : askedAgain / (replies + askedAgain);

  return {
    by_kind,
    usd,
    inr,
    estimated,
    replies,
    again,
  };
}

export type LimitState = 'fine' | 'warn' | 'reached';

/** spent and planned in rupees. warn from 80%, reached when the next request would pass the limit. */
export function limitState(spent: number, planned: number, limit: number): LimitState {
  if (spent + planned > limit + LIMIT_TOLERANCE) return 'reached';
  if (spent + LIMIT_TOLERANCE >= 0.8 * limit) return 'warn';
  return 'fine';
}
