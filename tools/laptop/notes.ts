// The laptop's script, part 4: prints the new lessons and the open cases.
import type { ListedTopic } from '../../src/core/list.ts';
import type { LessonFile, Question, Turn } from '../../src/core/types.ts';
import type { Ground } from './list.ts';
import type { Desk } from './look.ts';

export interface Lessons {
  ground: Ground;
  /** With the questions that the app wrote and nobody has published yet */
  topics: ListedTopic[];
  /** Oldest first */
  lessons: { file: LessonFile; old: boolean }[];
}

/** Looks, reads and works out, as check does. A Stop when the list has problems. */
export async function readLessons(desk: Desk): Promise<Lessons> {
  await Promise.resolve();
  throw new Error('STEP 28a: write this' + desk.memory);
}
/** The question with this fingerprint, also under an older one that is only reworded */
export function questionOf(topics: readonly ListedTopic[], key_id: string): Question | null {
  throw new Error('STEP 28a: write this' + key_id + String(topics.length));
}
/** The key points an answer was judged by. null when they aren't known (any more). */
export function keyPoints(topics: readonly ListedTopic[], turn: Turn): string[] | null {
  throw new Error('STEP 28a: write this' + String(turn.n) + String(topics.length));
}
/** Prints the new lessons and the open cases. Texts of others are always quoted. */
export async function notes(desk: Desk): Promise<void> {
  await Promise.resolve();
  throw new Error('STEP 28a: write this' + desk.memory);
}
