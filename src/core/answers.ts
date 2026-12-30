import type { Code, Day, Entry, SettledEntry, Stamp, Turn } from './types.ts';

/** One answer after every check and correction has been worked in. */
export interface Answer {
  /** Under its present name */
  topic: string;
  lesson: Code;
  n: number;
  at: Stamp;
  /** The day on which the sitting began */
  day: Day;
  where: 'app' | 'memory' | 'chatgpt';
  turn: Turn;
  /** The model that judged it, or null */
  model: string | null;
  /** none: a question, an objection, an unclear answer, a voided one or a forgiven miss */
  verdict: 'right' | 'not yet' | 'explained' | 'skipped' | 'got it' | 'shaky' | 'pasted' | 'none';
  by: 'tutor' | 'checked' | 'you' | 'laptop';
  /** The tutor accepted it, and it was not right */
  taken_back: boolean;
  /** The tutor refused it, and a look or a void took that miss away. If the person or the laptop says right, it is right instead */
  forgiven: boolean;
  /** The tutor's reply to it holds a wrong statement */
  statement_wrong: boolean;
  /** The tutor's reply to it gave a key point away */
  gave_away: boolean;
  /** The person no longer trusts the model that judged it */
  distrusted: boolean;
}
export interface Known {
  entries: readonly Entry[];
  settled: readonly SettledEntry[];
  renamed: Readonly<Record<string, string>>;
}
/** Models whose results don't count at the moment, by role, with the moment up to which they don't. The order of entries must not matter. */
export function distrusted(entries: readonly Entry[]): { model: string; role: 'teach' | 'check'; until: number }[] {
  throw new Error('STEP 09: write this' + String(entries.length));
}
/** All answers in the order they were given. The order of entries must not matter. */
export function collectAnswers(known: Known): Answer[] {
  throw new Error('STEP 09: write this' + String(known.entries.length));
}

export interface Correction {
  lesson: Code;
  n: number;
  topic: string;
  /** accepted: it was not right after all. refused: it was right. statement: the tutor said something wrong. */
  kind: 'accepted' | 'refused' | 'statement';
  look_path: string;
  lesson_path: string;
  found_at: Stamp;
  /** The person tapped Keep it for later */
  put_off: boolean;
}
/** Corrections nobody has decided yet, newest first. */
export function openCorrections(known: Known): Correction[] {
  throw new Error('STEP 09: write this' + String(known.entries.length));
}
