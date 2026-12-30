// Built in on purpose: an unchecked success counts like a checked one
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/replay.ts';
import { replay as real } from '../../src/core/replay.ts';
import type { Answer } from '../../src/core/answers.ts';
import type { Confirmed, Topic, TopicStates } from '../../src/core/types.ts';
export const replay = (answers: readonly Answer[], topics: readonly Topic[], confirmed: Readonly<Record<string, Confirmed>>): TopicStates =>
  real(answers.map((a) => (a.by === 'tutor' ? { ...a, by: 'checked' as const } : a)), topics, confirmed);
