// Built in on purpose: a refused answer that was right still counts as a miss
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/answers.ts';
import { collectAnswers as real } from '../../src/core/answers.ts';
import type { Answer, Known } from '../../src/core/answers.ts';
export const collectAnswers = (known: Known): Answer[] => real(known).map((a) => (a.forgiven ? { ...a, forgiven: false, verdict: 'not yet' as const } : a));
