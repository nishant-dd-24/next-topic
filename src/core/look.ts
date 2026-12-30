import type { LessonFile, LookFound, LookJudged, Topic, Turn } from './types.ts';
import type { ChatRequest } from './request.ts';

export interface LookInput {
  look: string; // the text of look.txt
  topic: string;
  lesson: LessonFile;
  /** Earlier turns of the same lesson on questions that this part goes on with */
  before: Turn[];
  topics: readonly Topic[];
  /** Only these answers, when some were missing the first time. null: all */
  only: number[] | null;
}
/** null when the lesson holds nothing that can be judged. */
export function lookRequest(input: LookInput): ChatRequest | null {
  throw new Error('STEP 16: write this' + input.topic);
}
/** Numbers of the answers that need a line. */
export function toJudge(lesson: LessonFile, topics: readonly Topic[]): number[] {
  throw new Error('STEP 16: write this' + lesson.code + String(topics.length));
}
export interface LookAnswer {
  judged: LookJudged[];
  found: LookFound[];
  /** Answers without a usable line */
  missing: number[];
}
/** counts: how many key points each answer has, by its number. */
export function readLook(raw: string, counts: ReadonlyMap<number, number>): LookAnswer {
  throw new Error('STEP 16: write this' + raw + String(counts.size));
}
