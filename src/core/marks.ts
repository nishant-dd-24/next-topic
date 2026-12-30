export type Mark = '+' | '-' | 'x' | '?';
export type LastLine =
  | { kind: 'marks'; marks: Record<number, Mark> }
  | { kind: 'right' | 'not yet' | 'explained' | 'question' | 'objection' }
  | { kind: 'asked'; points: number[] };
export interface TutorReply {
  /** What the person may see: without the last line, the drawing line and any thinking */
  text: string;
  last: LastLine | null;
  /** What is still open, at most 8 words, or null */
  open: string | null;
  /** The raw text after "draw:", or null */
  draw: string | null;
}
/** Reads what the tutor sent. Never throws. */
export function readReply(raw: string): TutorReply {
  throw new Error('STEP 08: write this' + raw);
}
/** "1+ 2- 3x 4?" for points 1 to count. A point without a mark is "-". Marks for other points are left out. */
export function marksText(marks: Record<number, Mark>, count: number): string {
  throw new Error('STEP 08: write this' + String(count) + JSON.stringify(marks));
}
/** Reads marks from a file back. */
export function readMarks(text: string): Record<number, Mark> {
  throw new Error('STEP 08: write this' + text);
}

export interface JudgeInput {
  reply: TutorReply;
  /** How many key points the question has. 0 for a topic without key points. */
  points: number;
  try: 1 | 2 | 3;
  /** The question has a prepared hint. Questions the tutor made itself have none. */
  has_hint: boolean;
  /** The person was asked once already to say a bit in other words */
  unclear_before: boolean;
  /** A hidden word found in the reply, or null */
  hidden: string | null;
  /** One more request was already made because of a hidden word, the marks or the last line */
  asked_again: boolean;
}
export type Judgement =
  | { do: 'ask again'; why: 'hidden word' | 'marks' | 'last line' }
  | { do: 'keep open' }
  | {
      do: 'take';
      result: 'right' | 'not yet' | 'explained' | 'unclear' | 'question' | 'objection';
      /** As stored in the lesson. null without key points. */
      marks: string | null;
      /** What the person sees. The app's own sentence when the tutor's didn't fit. */
      text: string;
      /** The app adds the prepared hint under the text */
      show_hint: boolean;
    };
/** Decides from a complete reply to a TRY what it means. */
export function judge(input: JudgeInput): Judgement {
  throw new Error('STEP 08: write this' + String(input.points));
}
