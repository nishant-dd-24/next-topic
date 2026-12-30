import type { Code, Question, Turn } from './types.ts';

export interface PromptInput {
  id: string;
  title: string;
  /** What they got last time and what is open, or null on a first visit */
  last_time: string | null;
  first: Question | null;
  then: Question | null;
  code: Code;
}
/** The text for another chat app. */
export function chatPrompt(input: PromptInput): string {
  throw new Error('STEP 18: write this' + input.id);
}
/** The link that opens ChatGPT with the prompt, or null when it would be longer than 6,000 characters. */
export function chatLink(prompt: string): string | null {
  throw new Error('STEP 18: write this' + prompt);
}
export interface NotesBlock {
  /** null: the block has no code, or one that can't be read */
  code: Code | null;
  topic: string | null;
  /** false: the END line is missing */
  whole: boolean;
  answers: { asked: string; said: string; chat_app: NonNullable<Turn['chat_app']> }[];
  stopped: string | null;
  shaky: string | null;
  /** The text of the block as it was pasted */
  text: string;
}
/** All blocks of notes in a pasted text, in order. Empty when there are none. */
export function readNotes(pasted: string): NotesBlock[] {
  throw new Error('STEP 18: write this' + pasted);
}
/** Turns answers into turns. first and then are the questions that stood in the prompt. */
export function notesToTurns(block: NotesBlock, first: Question | null, then: Question | null, at: string): Turn[] {
  throw new Error('STEP 18: write this' + String(block.answers.length) + String(first?.key_id) + String(then?.key_id) + at);
}
