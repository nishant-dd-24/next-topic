import type { CurrentList } from '../core/list.ts';
import type { NotesBlock } from '../core/notes.ts';
import type { Day, TopicStates } from '../core/types.ts';
import type { App } from './app.ts';

// ---- Practice from memory: no signal, no money

export interface Card {
  topic: string;
  title: string;
  part: string;
  question: 'first' | 'then';
  key_id: string;
  ask: string;
  hint: string;
  key: string[];
}
/** One topic: its parts that are due, or all when none is. null: at most three cards from different topics, due ones first, then new ones from the list. */
export function cards(list: CurrentList, states: TopicStates, today: Day, topic: string | null): Card[] {
  throw new Error('STEP 30a: write this' + String(topic) + today + String(list.order.length + Object.keys(states).length));
}
/** Writes one small closed lesson. hint: the hint was opened first. Resolves with the code of the lesson, for Undo through app.forget(code, 1). */
export async function judgeCard(app: App, card: Card, verdict: 'got it' | 'shaky', hint: boolean): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 30a: write this' + card.key_id + verdict + String(hint) + typeof app);
}

// ---- The second way: another chat app

export interface ChatOut {
  code: string;
  prompt: string;
  /** null: too long, so only copying works */
  link: string | null;
}
export async function chatOut(app: App, topic: string): Promise<ChatOut> {
  await Promise.resolve();
  throw new Error('STEP 30a: write this' + topic + typeof app);
}
/** One tap in place of notes. "Didn't start" writes nothing. */
export async function chatBack(app: App, code: string, verdict: 'got it' | 'shaky' | "didn't start"): Promise<void> {
  await Promise.resolve();
  throw new Error('STEP 30a: write this' + code + verdict + typeof app);
}
export interface Pasted {
  block: NotesBlock;
  /** The topic it belongs to, by its code or its name. null: unknown, it waits for the weekly step under a name of its own */
  topic: string | null;
  /** The very same block is saved already */
  saved: boolean;
}
/** What would be saved. Writes nothing. Throws NOTES_NONE. */
export async function readPaste(app: App, text: string): Promise<Pasted[]> {
  await Promise.resolve();
  throw new Error('STEP 30a: write this' + text + typeof app);
}
/** Returns how many files that made. */
export async function savePaste(app: App, pasted: readonly Pasted[]): Promise<number> {
  await Promise.resolve();
  throw new Error('STEP 30a: write this' + String(pasted.length) + typeof app);
}
