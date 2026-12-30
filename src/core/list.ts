import type { Code, Day, Entry, ListFile, Part, Stamp, SyllabusFile } from './types.ts';

export interface ListedTopic {
  id: string;
  title: string;
  note: string;
  subject: string;
  needs: string[];
  checked: boolean;
  parts: Part[];
  /** When it was added in the app. null: it came with the list. */
  added: Stamp | null;
  /** Later was tapped: not suggested before this day */
  hidden_until: Day | null;
}
/** Both devices changed the same thing without knowing of each other. */
export interface Conflict {
  topic: string;
  field: 'title' | 'note';
  /** Counts until someone decides */
  newest: string;
  other: string;
}
export interface CurrentList {
  order: string[];
  topics: Record<string, ListedTopic>;
  dropped: string[];
  conflicts: Conflict[];
}
export interface ListInput {
  list: ListFile;
  /** The three topics that come with the app. The same object as list before anything is connected. */
  starter: ListFile;
  syllabus: SyllabusFile | null;
  entries: readonly Entry[];
  /** Topics with at least one answer */
  answered: ReadonlySet<string>;
}
/** The list as published, with every newer change worked in. The order of entries must not matter. */
export function currentList(input: ListInput): CurrentList {
  throw new Error('STEP 11: write this' + String(input.entries.length));
}
/** The present name of a topic. A circle of names ends at the first one that comes back. */
export function presentName(id: string, renamed: Readonly<Record<string, string>>): string {
  throw new Error('STEP 09: write this' + id + String(Object.keys(renamed).length));
}
/** Codes of changes that a later undo took back. */
export function undoneCodes(entries: readonly Entry[]): ReadonlySet<Code> {
  throw new Error('STEP 09: write this' + String(entries.length));
}
