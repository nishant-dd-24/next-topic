import type { CurrentList } from './list.ts';
import type { ChatRequest } from './request.ts';
import type { Day, TopicStates } from './types.ts';

export function draftRequest(draft: string, title: string, neighbours: readonly string[], taken: readonly string[]): ChatRequest {
  throw new Error('STEP 16: write this' + draft + title + neighbours.join() + taken.join());
}
export interface StockInput {
  list: CurrentList;
  states: TopicStates;
  /** Topics begun in the last 7 days, today included */
  begun_lately: number;
  /** Drafts already made today, on this device or the other */
  made_today: number;
  today: Day;
}
/** The next topic that needs prepared questions, or null when there are enough. */
export function nextToDraft(input: StockInput): string | null {
  throw new Error('STEP 16: write this' + input.today);
}
