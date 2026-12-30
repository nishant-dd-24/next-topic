// Built in on purpose: what a person or a model wrote stands there like a line of the program
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../tools/laptop/notes.ts';
import { notes as real } from '../../tools/laptop/notes.ts';
import type { Desk } from '../../tools/laptop/look.ts';
export const notes = (desk: Desk): Promise<void> => real({ ...desk, print: (text) => { desk.print(text.replace(/: > /g, ': ')); } });
