import type { Correction } from '../core/answers.ts';
import type { Day, Entry, Level, PartState, SettledEntry, Stamp, SyllabusFile } from '../core/types.ts';
import type { Knowledge } from './knowledge.ts';

export interface Known {
  entries: readonly Entry[];
  settled: readonly SettledEntry[];
  syllabus: SyllabusFile | null;
  knowledge: Knowledge;
}
export interface NotebookEntry {
  /** Lesson file and number, together never twice */
  path: string;
  n: number;
  at: Stamp;
  day: Day;
  topic: string;
  title: string;
  /** null: the text isn't on this device yet */
  asked: string | null;
  said: string | null;
  reply: string | null;
  /** The words for the short line beside it */
  stands: 'right' | 'not yet' | 'explained' | 'said back' | 'question' | 'objection' | 'skipped' | 'unclear' | 'got it' | 'shaky' | 'not judged yet' | 'taken back' | 'counted again';
  seems_wrong: boolean;
  /** Right, before the hint was shown for this question and before an explanation: try 1 or 2 */
  alone: boolean;
  model: string | null;
}
/** All answers of one month, newest first. Entries with texts win over the same ones from history. */
export function notebook(known: Known, month: string): NotebookEntry[] {
  throw new Error('STEP 31: write this' + month + String(known.entries.length));
}
/** Months that hold any answer, newest first. */
export function months(known: Known): string[] {
  throw new Error('STEP 31: write this' + String(known.entries.length));
}
/** Every word must be found, in the question, the answer, the reply or the title. */
export function searchNotebook(entries: readonly NotebookEntry[], words: string): NotebookEntry[] {
  throw new Error('STEP 31: write this' + words + String(entries.length));
}
export interface TopicPage {
  id: string;
  title: string;
  subject: string;
  note: string;
  checked: boolean;
  on_list: boolean;
  due: Day | null;
  /**
   * name: only of parts that are done, because a name like "Copy-on-write" is half the answer. state: null for a part that was never begun.
   * judged: the tutor and level that judged its last result. null: judged by the person or the laptop, or not done.
   */
  parts: { name: string | null; state: PartState | null; judged: { model: string; thinking: Level | null } | null }[];
  needs: { id: string; title: string; standing: 'known' | 'unknown' | 'open' }[];
  leads_to: { id: string; title: string }[];
  /** Their own words from the newest Say it back, or null */
  sentence: string | null;
  corrections: Correction[];
}
export function topicPage(known: Known, id: string): TopicPage | null {
  throw new Error('STEP 31: write this' + id + String(known.entries.length));
}
export interface MonthPage {
  month: string;
  /** Minutes in all, and of the longest sitting. A gap of more than 10 minutes between two answers doesn't count, one of more than an hour ends the sitting */
  total: number;
  longest: number;
  /** By subject, the most first */
  minutes: { subject: string; minutes: number }[];
  /** Topics whose parts all ended without help, each with a second look or the laptop agreeing, and not all of them confirmed at the laptop */
  ready_for_level: { id: string; title: string }[];
}
export function monthPage(known: Known, month: string): MonthPage {
  throw new Error('STEP 31: write this' + month + String(known.entries.length));
}
export interface Subject { name: string; topics: { id: string; title: string; standing: 'known' | 'unknown' | 'open'; on_list: boolean }[] }
/** The whole syllabus by subject, in its own order. */
export function subjects(known: Known): Subject[] {
  throw new Error('STEP 31: write this' + String(known.entries.length));
}
/** For Add: topics of the syllabus and of the list whose title holds every word, titles that begin with the first word first. At most 20. */
export function searchTopics(known: Known, words: string): { id: string; title: string; subject: string; on_list: boolean }[] {
  throw new Error('STEP 31: write this' + words + String(known.entries.length));
}
