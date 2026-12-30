import type { ErrorCode } from '../core/errors.ts';
import type { Day, Entry } from '../core/types.ts';
import type { Clock } from '../io/clock.ts';
import type { GitHub } from '../io/github.ts';
import type { Keys } from '../io/keys.ts';
import type { Store } from '../io/store.ts';
import type { SecondCopy } from '../io/unsent.ts';

export interface ExchangeState {
  /** There is a repository and a token, even one that can't be opened */
  connected: boolean;
  working: boolean;
  problem: ErrorCode | null;
  /** The moment of the last fetch that brought everything */
  last: number | null;
  /** Texts still missing. first: this device never had everything from this repository */
  loading: { missing: number; first: boolean } | null;
}
export interface ExchangeDeps {
  store: Store;
  copy: SecondCopy;
  keys: Keys;
  clock: Clock;
  who: 'phone' | 'laptop';
  github: (repo: string, token: string) => GitHub;
  /** state() is another one now */
  changed: () => void;
  /** Files came or went: everything has to be worked out anew. Waited for. */
  arrived: () => Promise<void>;
}
export interface ConnectInput {
  repo: string; // owner/name
  token: string;
  until: Day;
}
export interface Exchange {
  state: () => ExchangeState;
  /** Reads what is stored. No request. */
  open: () => Promise<void>;
  /** Fetches, then sends. One at a time. Never throws: errors stand in state(). */
  sync: () => Promise<void>;
  /** null: connected. Otherwise what is wrong, and nothing was stored. */
  connect: (input: ConnectInput) => Promise<ErrorCode | null>;
  /** An older month with its texts. Throws OFFLINE when nothing is connected. */
  month: (month: string) => Promise<{ entries: Entry[]; missing: number }>;
}

/** Makes one function out of work that never runs twice at the same time: calls during a run share one more run after it. */
export function oneAtATime(work: () => Promise<void>): () => Promise<void> {
  throw new Error('STEP 29a: write this' + typeof work);
}
export function createExchange(deps: ExchangeDeps): Exchange {
  throw new Error('STEP 29a: write this' + deps.who);
}
