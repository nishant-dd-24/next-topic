import type { ErrorCode } from '../core/errors.ts';
import type { Code, Level, PartState, QuestionKind, Result } from '../core/types.ts';
import type { Notice } from './asking.ts';
import type { Deps } from './saving.ts';

export type SessionDeps = Deps;
export type Phase =
  | 'answer' // a question stands there
  | 'thinking' // a request is out
  | 'say back' // an explanation stands there
  | 'done' // the topic is finished: More, Say it back, next topic
  | 'offline' // the answer is saved and waits for signal
  | 'ask again' // three requests were used up, or the reply was cut off
  | 'not saved' // the storage refused. Nothing was sent
  | 'ask first' // the next model is a paid one
  | 'no model'; // only another chat app is left
export interface ShownTurn {
  n: number;
  /** Which question of this lesson it belongs to, counted from 0. A new number begins after right, said back and skipped */
  run: number;
  question: QuestionKind;
  /** Name of the part, or null */
  about: string | null;
  asked: string;
  said: string;
  reply: string;
  result: Result | null;
  /** The hint came with the reply */
  then_hint: boolean;
  seems_wrong: boolean;
  /** Identifier of the model that answered, if the service named another one than the lesson's */
  other_model: string | null;
}
export interface LessonView {
  /** The code of the lesson. With the number of an answer it names that answer, for app.forget */
  code: Code;
  topic: string;
  title: string;
  phase: Phase;
  /** Which question stands there: see on_table in src/core/lesson.ts */
  on_table: string;
  /** Number of the question on the table, as run in the turns */
  run: number;
  /** The question that is being worked on, as it was asked first. null: there is none yet */
  question: string | null;
  kind: QuestionKind | null;
  /** The prepared hint, once it was shown for this question */
  hint: string | null;
  /** Index of the part the question belongs to, or null */
  part: number | null;
  /** Every part of the topic as it stands with the answers of this lesson. A name tells only when its part is done */
  parts: PartState[];
  /** Answers to this same question from an earlier sitting, oldest first. Empty as soon as another question stands there */
  before: ShownTurn[];
  /** The moment of the last answer in before, or null */
  stopped_at: number | null;
  /** An explanation stands on the table and is to be said back. Stays true while the request is out, waits or failed */
  saying_back: boolean;
  /** The moment of the first answer of this sitting, or null */
  began_at: number | null;
  /** What was found when the lesson was opened: an answer without its reply, or half-typed text. Until the next answer goes out */
  came_back: 'waiting' | 'typed' | null;
  /** Their answer that waits for a reply, or stays there because it couldn't be saved */
  waiting: string | null;
  /** What was typed and not sent, only for the question on the table */
  typed: string;
  turns: ShownTurn[];
  /** The moment the request went out, for "Thinking, 6 s" */
  since: number | null;
  model: { name: string; thinking: Level; for_one_reply: boolean } | null;
  error: ErrorCode | null;
  /** One line about what the app did by itself */
  notice: Notice | null;
  ask_first: { name: string; inr: number } | null;
  can: { send: boolean; hint: boolean; explain: boolean; skip: boolean; more: boolean; say_back: boolean };
  /** 45 minutes have passed since the last break, and no question is half answered */
  break_due: boolean;
}
export interface Session {
  view: () => LessonView;
  subscribe: (listener: () => void) => () => void;
  /** Every key. Saved 300 ms after the last one. */
  type: (text: string) => void;
  /** Saves what is typed at once: the app leaves the screen. */
  flush: () => Promise<void>;
  send: (text: string) => Promise<void>;
  hint: () => Promise<void>;
  explain: () => Promise<void>;
  skip: () => Promise<void>;
  more: () => Promise<void>;
  sayTopicBack: (text: string) => Promise<void>;
  askAgain: () => Promise<void>;
  agree: (yes: boolean) => Promise<void>;
  choose: (model: string, thinking: Level, how: 'next reply' | 'this lesson') => Promise<void>;
  seemsWrong: (n: number, wrong: boolean) => Promise<void>;
  /** No more breaks for the next 45 minutes */
  goOn: () => void;
  /** Closes the part and waits until it is stored. The lesson can go on afterwards, in its next part. */
  leave: () => Promise<void>;
}
/**
 * Carries on with an unfinished answer of this topic, if there is one, or begins a lesson with a new code.
 * one question: for Quick check. It ends after the first part that is due.
 * What is left open by lessons of other topics is closed first.
 * anew: what was kept of this topic is over, and the lesson begins with what counts now.
 */
export async function openSession(deps: SessionDeps, topic: string, how: 'lesson' | 'one question' = 'lesson', anew = false): Promise<Session> {
  await Promise.resolve();
  throw new Error('STEP 25d: write this' + deps.who + topic + how + String(anew));
}
/** The box on Now: begins with their question, on a topic of its own named new- and the code of the lesson. Sends it at once. */
export async function openAsk(deps: SessionDeps, question: string): Promise<Session> {
  await Promise.resolve();
  throw new Error('STEP 25d: write this' + deps.who + question);
}
