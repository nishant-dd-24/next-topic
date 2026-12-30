import type { Answer } from './answers.ts';
import type { Confirmed, Topic, TopicStates } from './types.ts';

/** Works out where every topic stands. The only place in the whole project that decides results and dates. */
export function replay(answers: readonly Answer[], topics: readonly Topic[], confirmed: Readonly<Record<string, Confirmed>>): TopicStates {
  throw new Error('STEP 10: write this' + String(answers.length + topics.length + Object.keys(confirmed).length));
}
