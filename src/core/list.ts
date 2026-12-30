import { momentOf } from './time.ts';
import type { AnyFile, Code, Day, Entry, ListFile, Part, Stamp, SyllabusFile } from './types.ts';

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
  const visited = new Set<string>();
  let name = id;
  while (!visited.has(name)) {
    visited.add(name);
    const next = Object.hasOwn(renamed, name) ? renamed[name] : undefined;
    if (next === undefined) break;
    name = next;
  }
  return name;
}
/** Codes of changes that a later undo took back. */
export function undoneCodes(entries: readonly Entry[]): ReadonlySet<Code> {
  const files = new Map<string, AnyFile>(entries.map((entry) => [entry.file.code, entry.file]));
  const undone = new Set<Code>();
  for (const { file } of entries) {
    if (file.kind !== 'change' || file.do !== 'undo') continue;
    const target = files.get(file.of);
    // A target that isn't here may still be loading, so its undo counts already
    if (target !== undefined) {
      if (target.kind === 'change' && target.do === 'undo') continue;
      if (momentOf(file.at) < momentOf(target.kind === 'lesson' ? target.from : target.at)) continue;
    }
    undone.add(file.of);
  }
  return undone;
}
