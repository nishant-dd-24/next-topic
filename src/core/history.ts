import type { Entry, HistoryFile } from './types.ts';

/** One file the way history/ keeps it: without texts the app doesn't need any more. */
export function toHistory(entry: Entry): HistoryFile['files'][number] {
  throw new Error('STEP 06: write this' + entry.path);
}
