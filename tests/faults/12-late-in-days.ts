// Built in on purpose: lateness is counted in days, not against the gap
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/pick.ts';
import { suggest as real } from '../../src/core/pick.ts';
import type { PickInput, Suggestion } from '../../src/core/pick.ts';
export const suggest = (input: PickInput): Suggestion[] => real({ ...input, states: Object.fromEntries(
  Object.entries(input.states).map(([id, s]) => [id, { ...s, parts: s.parts.map((p) => ({ ...p, gap: p.gap === null ? null : 1 })) }])) });
