import type { Part, Topic } from './types.ts';

export interface TopicFile {
  topic: Topic;
  /** The text after "checked:", such as "2026-12-27, OSTEP chapter 23" or "no" */
  source: string;
  /** The old name when the topic got its permanent one */
  formerly: string | null;
}
export interface Checked<T> {
  value: T | null;
  /** Each one says the line and what is wrong. Not empty: value is null. */
  problems: string[];
  /** Worth reading, but no reason to refuse */
  notices: string[];
}

/** Reads list/topics/<id>.md. published is the topic as both devices know it now, or null for a new one. */
export async function readTopicFile(text: string, published: Topic | null): Promise<Checked<TopicFile>> {
  await Promise.resolve();
  throw new Error('STEP 07: write this' + text + String(published?.id));
}
export function writeTopicFile(file: TopicFile): string {
  throw new Error('STEP 07: write this' + file.source);
}
/** Reads what a model answered to draft.txt: only parts. taken holds the questions the topic already has. */
export async function readDraft(text: string, taken: readonly string[]): Promise<Checked<Part[]>> {
  await Promise.resolve();
  throw new Error('STEP 07: write this' + text + taken.join());
}
/** Reads list/order.txt */
export function readOrder(text: string): Checked<string[]> {
  throw new Error('STEP 07: write this' + text);
}
export function writeOrder(order: readonly string[]): string {
  throw new Error('STEP 07: write this' + order.join());
}
