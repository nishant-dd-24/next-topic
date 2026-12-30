// Built in on purpose: a text that isn't loaded looks like an empty answer
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/pages.ts';
import { notebook as real } from '../../src/app/pages.ts';
import type { Known, NotebookEntry } from '../../src/app/pages.ts';
export const notebook = (known: Known, month: string): NotebookEntry[] => real(known, month).map((e) => ({ ...e, said: e.said ?? '' }));
