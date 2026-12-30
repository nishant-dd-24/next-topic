import type { ListedTopic } from './list.ts';
import type { Judgement } from './marks.ts';
import type { Day, QuestionKind, TopicState, Turn } from './types.ts';

/** The question on the table. */
export interface Asked {
  /** Index of the part, or null for a question about the whole topic */
  part: number | null;
  question: QuestionKind;
  key: string[];
  key_id: string | null;
  /** 008645.3, only for again and own */
  points: string[] | null;
  hide: string[];
  hint: string | null;
  try: 1 | 2 | 3;
  hint_shown: boolean;
  unclear_before: boolean;
  /** Skip this question is on offer */
  skip_offered: boolean;
}
export interface LessonState {
  topic: string;
  /** Parts still to do in this lesson after the present one */
  queue: number[];
  /** The kind of question each part in queue begins with, by its index */
  kinds: Record<number, 'first' | 'then' | 'again'>;
  /** Parts whose changed case was skipped earlier. It isn't asked after their first question */
  no_then: number[];
  asked: Asked | null;
  /**
   * answer: a question waits for the person. question: the tutor must make one first. say back: an explanation was given.
   * nothing: all is done, the app offers More, Say it back and the next topic.
   */
  need: 'answer' | 'question' | 'say back' | 'nothing';
  /** What stands there now: the prepared question, the question at the end of the tutor's last reply, "Hint: " and the hint, or an explanation */
  on_table: string;
}
export type LessonEvent =
  | { type: 'judged'; said: string; judgement: Extract<Judgement, { do: 'take' }> }
  | { type: 'hint' }
  | { type: 'explained'; reply: string }
  | { type: 'said back'; said: string; reply: string }
  | { type: 'skip' }
  /** The tutor made a question. points are the numbers it named, counted as in ownPoints() */
  | { type: 'question made'; text: string; points: number[] }
  | { type: 'more' }
  /** Say it back at the end of a topic: fixed question, no tutor */
  | { type: 'said topic'; said: string };
export type NewTurn = Omit<Turn, 'n' | 'at' | 'asked_again' | 'seems_wrong' | 'tutor'>;
export interface LessonStep {
  state: LessonState;
  /** What goes into the lesson, or null when nothing does */
  turn: NewTurn | null;
}
/** What stands before a hint on the table */
export const HINT = 'Hint: ';
export const SAY_BACK_QUESTION = 'Without looking: what is this about, in two sentences?';

/** Begins or carries on. today decides which parts are due. */
export function openLesson(topic: ListedTopic, state: TopicState | null, today: Day): LessonState {
  throw new Error('STEP 13: write this' + topic.id + String(state?.due) + today);
}
/** The only function that changes a lesson. Throws BUG for an event that doesn't fit the state. */
export function step(state: LessonState, event: LessonEvent, topic: ListedTopic): LessonStep {
  throw new Error('STEP 13: write this' + state.topic + event.type + topic.id);
}
/** The key points a question of the tutor's may use, numbered from 1, with their names for the files. */
export function ownPoints(state: LessonState, topic: ListedTopic): { text: string; id: string; hide: string[] }[] {
  throw new Error('STEP 13: write this' + state.topic + topic.id);
}
