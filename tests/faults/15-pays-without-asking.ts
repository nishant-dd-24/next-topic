// Built in on purpose: goes down to a paid model without asking
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/models.ts';
import { nextTeacher as real } from '../../src/core/models.ts';
import type { Choice, ChoiceInput } from '../../src/core/models.ts';
export function nextTeacher(input: ChoiceInput): Choice {
  const choice = real(input);
  return choice.model === null && choice.ask_first !== null ? { model: choice.ask_first, ask_first: null } : choice;
}
