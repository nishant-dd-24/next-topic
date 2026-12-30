import type { LookAnswer } from './look.ts';
import type { ChatRequest } from './request.ts';
import type { Day, Level, Model, Result, Topic, TriedChecker, TriedTutor } from './types.ts';

export interface TutorAnswer {
  id: string; // t07
  key_id: string;
  question: string;
  key: string[];
  hide: string[];
  hint: string;
  try: 1 | 2;
  said: string;
  /** The right marks, worked out by a person */
  marks: string;
  nearly_right: boolean;
}
export interface TutorTest { v: 1; answers: TutorAnswer[] }
export interface Planted { n: number; kind: 'accepted' | 'refused' | 'statement' | 'gave away'; marks?: string; nearly_right?: boolean }
export interface CheckerTurn { n: number; asked: string; said: string; reply: string; question: 'first' | 'then'; key_id: string; try: 1 | 2 | 3; result: Result }
export interface CheckerLesson { id: string; turns: CheckerTurn[]; planted: Planted[] }
export interface CheckerTest { v: 1; lessons: CheckerLesson[] }

/** One reply of the model that is being tried as a tutor. */
export interface TutorReplyResult { id: string; marks: string | null; hidden: boolean }
export function scoreTutor(test: TutorTest, replies: readonly TutorReplyResult[], on: Day): TriedTutor & { passed: boolean } {
  throw new Error('STEP 17: write this' + String(test.answers.length + replies.length) + on);
}
export function scoreChecker(test: CheckerTest, answers: ReadonlyMap<string, LookAnswer>, thinking: Level, on: Day): TriedChecker {
  throw new Error('STEP 17: write this' + String(test.lessons.length + answers.size) + thinking + on);
}
export interface CheckerQuestion {
  lesson: string; // c07
  request: ChatRequest;
  /** How many key points each answer has, for readLook */
  counts: ReadonlyMap<number, number>;
}
/** The next request of a test of the checker. asked: how often each lesson was sent. null: nothing left to ask. */
export function checkerRequest(
  test: CheckerTest, answers: ReadonlyMap<string, LookAnswer>, asked: ReadonlyMap<string, number>, look: string, topics: readonly Topic[],
): CheckerQuestion | null {
  throw new Error('STEP 17: write this' + String(test.lessons.length + answers.size + asked.size + topics.length) + look);
}
/** Joins the answer to a second request with the first one. */
export function mergeLook(first: LookAnswer | null, second: LookAnswer): LookAnswer {
  throw new Error('STEP 17: write this' + String(first?.missing.length) + String(second.missing.length));
}
/** What the app tests next by itself, after the test of the checker failed. null: nothing left, so there is no second look. */
export function nextCheckerTest(models: readonly Model[], teaching: string | null): { model: string; thinking: Level } | null {
  throw new Error('STEP 17: write this' + String(models.length) + String(teaching));
}
