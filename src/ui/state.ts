// What the driver knows beyond the state of the app: which page, what is typed, what is folded open. Part of the plan: never change this file.
// The makers in src/ui/show/ get the state of the app and this, and nothing else. They never read a clock, the storage or the page.
import type { AppState } from '../app/app.ts';
import type { NotebookEntry } from '../app/pages.ts';
import type { Card, Pasted } from '../app/practice.ts';
import type { LessonView } from '../app/session.ts';
import type { Trial } from '../app/trying.ts';
import type { ErrorCode } from '../core/errors.ts';
import type { Entry, Level } from '../core/types.ts';
import type { FieldName, Look, Place } from './blocks.ts';

export interface UiState {
  look: Look;
  /** The page in the laptop's browser, not the phone */
  laptop: boolean;
  /** Milliseconds. It ticks once a second while something is waited for */
  now: number;
  /** Minutes to add to UTC here: 330 in India */
  offset: number;
  online: boolean;
  /** The way here. The last one is shown, and it is never empty */
  places: Place[];
  /** What is typed in the fields of the page that is shown. Gone when another page is shown */
  text: Partial<Record<FieldName, string>>;
  /** What is wrong with a field, as a finished text that stands below it */
  bad: Partial<Record<FieldName, string>>;
  /** The menu, or Model and level with what is chosen in it */
  sheet: null | { is: 'menu' } | { is: 'model'; model: string; level: Level; for: 'next' | 'lesson' | 'always' };
  /** undo: it can be taken back */
  toast: null | { words: string; undo: boolean };
  /** Now: the topic that a tap put into the first place */
  first: string | null;
  lesson: {
    view: LessonView | null;
    /** The number of the question whose result still stands there, although the next one is ready: until Next question, Next part or Finish. null: the open question */
    result_of: number | null;
    /** The question that this result answers */
    result_question: string | null;
    main_open: boolean;
    earlier_open: boolean;
    /** Keep waiting was tapped at this moment, so the long wait begins anew */
    waited: number | null;
    /** Milliseconds of this sitting, without gaps of more than ten minutes */
    sitting: number;
  };
  /** The two sentences were saved, or Not now was tapped: the three ways on stand there */
  break_asked: boolean;
  quick: null | { topics: string[]; at: number };
  practise: null | { cards: Card[]; at: number; shown: 'question' | 'hint' | 'points' };
  chat: null | { topic: string; opened: boolean; code: string; prompt: string };
  paste: null | { is: 'nothing'; text: string } | { is: 'empty' } | { is: 'read'; items: Pasted[]; /** By the index of a block without a topic: the topic that was chosen */ chosen: Record<number, string> };
  /** Compare: the version that is chosen */
  version: 'newest' | 'other';
  /** Months whose texts were fetched for the notebook, and the one that is on its way or failed */
  older: { entries: Entry[]; months: string[]; wanted: string | null; failed: boolean };
  trial: null | { model: string; role: 'teach' | 'check'; running: boolean; trial: Trial | null; error: ErrorCode | null };
  replies: { question: string; said: string; reply: string }[];
  /** service: the name of a built-in one, or the code of an added one */
  add: null | { service: string; mark: 'paid' | 'free'; level: Level; levels: Level[]; asked: null | { since: number } | { ms: number; inr: number } | { error: ErrorCode; /** AI_FIELD: which one */ field?: string } };
  /** Save and connect was tapped, and GitHub hasn't answered yet */
  checking: boolean;
  /** Laptop: Chrome keeps the storage of this page. null: not asked yet */
  keeps_storage: boolean | null;
  version_name: string;
  /** The licence texts, once they are read from the app's own files */
  licences: { name: string; text: string }[] | null;
}
export type { AppState, NotebookEntry };
