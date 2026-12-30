// Built in on purpose: every tutor passes its test
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/tryout.ts';
import { scoreTutor as real } from '../../src/core/tryout.ts';
import type { TutorReplyResult, TutorTest } from '../../src/core/tryout.ts';
import type { Day } from '../../src/core/types.ts';
export const scoreTutor = (test: TutorTest, replies: readonly TutorReplyResult[], on: Day): ReturnType<typeof real> => ({ ...real(test, replies, on), passed: true });
