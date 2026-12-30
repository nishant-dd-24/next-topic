// Built in on purpose: a conflict is decided without asking
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../tools/laptop/publish.ts';
import { publish as real } from '../../tools/laptop/publish.ts';
import type { Desk } from '../../tools/laptop/look.ts';
export const publish = (desk: Desk): Promise<void> => real({ ...desk, choose: (_question, answers) => Promise.resolve(answers[0] ?? '') });
