// The laptop's script, part 5: keeps a verdict of the laptop, and lets Try the tutor learn from it.
import type { TutorAnswer, TutorTest } from '../../src/core/tryout.ts';
import type { Desk } from './look.ts';

export interface SettleInput {
  lesson: string; // k3f9wt
  what: 'answer' | 'statement';
  /** Number of the answer to marks such as "1+ 2-", or to right, not yet, void */
  verdicts: Record<number, string>;
  why: string;
}

/** The test after a verdict. example: an answer that the tutor judged wrongly. null: the tutor was right, so an earlier example with this id goes. */
export function learn(test: TutorTest, prepared: TutorTest, example: TutorAnswer | null, id: string): TutorTest {
  throw new Error('STEP 28b: write this' + id + String(test.answers.length + prepared.answers.length) + String(example === null));
}
/** Adds to list/settled.json. Goes out with the next publish. */
export async function settle(desk: Desk, input: SettleInput): Promise<void> {
  await Promise.resolve();
  throw new Error('STEP 28b: write this' + desk.memory + input.lesson);
}
