// Built in on purpose: two edits of the same thing are not shown as a conflict
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/list.ts';
import { currentList as real } from '../../src/core/list.ts';
import type { CurrentList, ListInput } from '../../src/core/list.ts';
export const currentList = (input: ListInput): CurrentList => ({ ...real(input), conflicts: [] });
