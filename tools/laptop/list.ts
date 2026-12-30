// The laptop's script, part 2: reads the list and the lessons, and collects everything that is wrong.
import type { TopicFile } from '../../src/core/topicfile.ts';
import type { TutorTest } from '../../src/core/tryout.ts';
import type { Entry, ListFile, SettledEntry, SyllabusRow } from '../../src/core/types.ts';
import type { Desk } from './look.ts';

export interface Ground {
  /** Each one says the file and what is wrong. Not empty: nothing may be published. */
  problems: string[];
  /** Worth a look, but no reason to stop */
  notices: string[];
  /** app.json as it was published last. null before the first time */
  published: ListFile | null;
  /** The lines of order.txt: ids under their present names, and own words */
  order: string[];
  /** The topic files, by id */
  files: Map<string, TopicFile>;
  /** The topics of the syllabus table */
  rows: SyllabusRow[];
  /** What the command for the dates gave */
  confirmed: ListFile['confirmed'];
  rules: string;
  draft: string;
  look: string;
  settled: SettledEntry[];
  tutor: TutorTest | null;
  /** Every old name, leading straight to the present one */
  renamed: Record<string, string>;
  /** Every lesson file that can be read. old: publish has worked it in already */
  entries: Entry[];
  /** Files under lessons/ that can't be read, each with the reason */
  left_out: string[];
}

/** Has this line of order.txt the form of an id, and not of own words? */
export function looksLikeId(line: string): boolean {
  throw new Error('STEP 27b: write this' + line);
}
/** Reads everything. commit: the one published last. */
export async function readGround(desk: Desk, commit: string): Promise<Ground> {
  await Promise.resolve();
  throw new Error('STEP 27b: write this' + desk.memory + commit);
}
