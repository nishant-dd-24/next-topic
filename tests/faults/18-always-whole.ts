// Built in on purpose: notes that were cut off count as whole
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/notes.ts';
import { readNotes as real } from '../../src/core/notes.ts';
import type { NotesBlock } from '../../src/core/notes.ts';
export const readNotes = (pasted: string): NotesBlock[] => real(pasted).map((block) => ({ ...block, whole: true }));
