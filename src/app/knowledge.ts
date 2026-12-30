import type { Correction } from '../core/answers.ts';
import type { CurrentList } from '../core/list.ts';
import type { ModelSettings } from '../core/models.ts';
import type { Day, ListFile, ModelsFile, Stamp, TopicStates } from '../core/types.ts';
import type { Gathered } from '../io/sync.ts';

/** Everything the screens and the lesson need to know, worked out from all files. Never stored as truth, only as a picture to show first. */
export interface Knowledge {
  /** What it was worked out from */
  known: Gathered;
  /** The published list, or the starter before anything is connected */
  source: ListFile;
  list: CurrentList;
  states: TopicStates;
  settings: ModelSettings;
  corrections: Correction[];
  last_lesson: Day | null;
  rules: string;
  draft: string;
  look: string;
  /** All codes ever used, so a new one is never the same */
  codes: ReadonlySet<string>;
  /** Wrong ideas by topic: their words at points marked x that were not right on a later day. Newest first. */
  earlier: Record<string, { on: Day; said: string }[]>;
  /** First sentence of the last explanation, by the present key_id of the question */
  explained: Record<string, string>;
  /** Lessons that wait for a second look, oldest first */
  unchecked: { path: string; at: Stamp }[];
}
export function workOut(known: Gathered, starter: ListFile, models: ModelsFile): Knowledge {
  throw new Error('STEP 25a: write this' + String(known.entries.length) + starter.built + models.code);
}
