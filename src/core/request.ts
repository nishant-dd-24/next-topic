import type { Day } from './types.ts';

export const MAX_TOKENS = 4000;
export const MAX_TALK = 12;

export interface Talk {
  asked: string;
  said: string;
  reply: string;
}
export interface TeachInput {
  rules: string;
  case: 'TRY 1' | 'TRY 2' | 'TRY 3' | 'EXPLAIN' | 'SAY BACK' | 'OWN';
  /** The second unclear answer: the tutor may not use "?" any more */
  decide: boolean;
  topic: string;
  /** null in OWN, and in a topic that has no question yet */
  question: string | null;
  key: string[];
  hide: string[];
  hint: string | null;
  /** Names of finished parts. Never the name of the part that is open now. */
  got: string[];
  got_with_help: string[];
  /** Wrong ideas of earlier visits, at most two are sent */
  earlier: { on: Day; said: string }[];
  /** The first sentence of the explanation that didn't help last time */
  explained_before: string | null;
  /** The talk so far, oldest first */
  talk: Talk[];
  /** What they say now. null in OWN and EXPLAIN */
  said: string | null;
  /** Asking once more, because the last reply couldn't be used */
  again: { why: 'hidden word'; word: string } | { why: 'marks' | 'last line' } | null;
}
export interface ChatRequest {
  system: string;
  user: string;
  tokens: number;
}
export function teachRequest(input: TeachInput): ChatRequest {
  throw new Error('STEP 14: write this' + input.topic);
}
