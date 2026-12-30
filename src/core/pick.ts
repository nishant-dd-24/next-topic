import type { CurrentList } from './list.ts';
import type { Day, TopicStates } from './types.ts';

export interface Suggestion {
  topic: string;
  kind: 'carry on' | 'revision' | 'new';
  /** Why it is here. null for carry on, because its open question stands there instead. */
  line: string | null;
}
export interface PickInput {
  list: CurrentList;
  states: TopicStates;
  today: Day;
  /** Day of the last lesson on any device, or null */
  last_lesson: Day | null;
  /** Topics that "Three others" has put away for today */
  away: ReadonlySet<string>;
}
/** At most three topics, the first one for the big button. */
export function suggest(input: PickInput): Suggestion[] {
  throw new Error('STEP 12: write this' + input.today);
}
/** "Due today.", "Due since Tuesday." or "Due since 14 December." */
export function dueText(due: Day, today: Day): string {
  throw new Error('STEP 12: write this' + due + today);
}
/** known: every part without help or confirmed. open: one part is open or came back weaker. unknown: all else. */
export function standing(id: string, states: TopicStates): 'known' | 'unknown' | 'open' {
  throw new Error('STEP 12: write this' + id + String(Object.keys(states).length));
}
/** Topics for Quick check: due today or earlier, the latest first, none of them open. */
export function dueTopics(input: PickInput): string[] {
  throw new Error('STEP 12: write this' + input.today);
}
