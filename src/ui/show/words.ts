import type { AppState, ModelNow } from '../../app/app.ts';
import type { Known } from '../../app/pages.ts';
import type { ListedTopic } from '../../core/list.ts';
import type { Day, Level, Model, PartState } from '../../core/types.ts';
import type { Marks } from '../blocks.ts';
import type { UiState } from '../state.ts';

export function knownOf(s: AppState): Known {
  throw new Error('STEP 36a: write this' + String([s].length));
}
export function place(u: UiState): UiState['places'][number] {
  throw new Error('STEP 36a: write this' + String([u].length));
}
export function markOf(state: PartState | null): 'f' | 'h' | 'o' | 'e' | 's' {
  throw new Error('STEP 36a: write this' + String([state].length));
}
export function marksOfTopic(s: AppState, id: string): Marks {
  throw new Error('STEP 36a: write this' + String([s, id].length));
}
export function topicLine(s: AppState, topic: ListedTopic): string {
  throw new Error('STEP 36a: write this' + String([s, topic].length));
}
/** The question that a tap on the topic would open with. '' when the tutor has to think of one first */
export function firstQuestion(s: AppState, id: string): string {
  throw new Error('STEP 36a: write this' + String([s, id].length));
}
/** Their last answer about a topic, if the last thing they did there was an answer */
export function lastAnswer(s: AppState, id: string): { said: string; day: Day } | null {
  throw new Error('STEP 36a: write this' + String([s, id].length));
}
/** Wait and price of a reply on this level, or null: not measured */
export function paceOf(model: Model, level: Level, now: ModelNow | undefined, inr_per_usd: number): { ms: number; inr: number } | null {
  throw new Error('STEP 36a: write this' + String([model, level, now, inr_per_usd].length));
}
export function levelWords(model: Model, level: Level, now: ModelNow | undefined, inr_per_usd: number): string {
  throw new Error('STEP 36a: write this' + String([model, level, now, inr_per_usd].length));
}
export function levelName(level: Level): string {
  throw new Error('STEP 36a: write this' + String([level].length));
}
/** The model that is free again first, with the time */
export function freeAgain(s: AppState, u: UiState): { model: string; time: string } | null {
  throw new Error('STEP 36a: write this' + String([s, u].length));
}
