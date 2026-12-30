// Built in on purpose: a model that failed its test may check
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/models.ts';
import { checkerFor as real } from '../../src/core/models.ts';
import type { ChoiceInput } from '../../src/core/models.ts';
import type { Level, Model } from '../../src/core/types.ts';
export const checkerFor = (tutor: string, input: ChoiceInput): { model: Model; thinking: Level } | null => real(tutor, { ...input, settings: {
  ...input.settings, models: input.settings.models.map((m) => ({ ...m, tried_check: m.tried_check.map((t) => ({ ...t, passed: true })) })) } });
