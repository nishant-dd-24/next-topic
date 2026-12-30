import type { Actions, Inner } from './inner.ts';

/** Look, breaks, aloud, models, tests, the monthly limit, keys, sending */
export function settingsActs({ app, clock, out, state, ui, here, set, say, show, back, put }: Inner): Actions {
  return () => Promise.reject(new Error('STEP 39b: write this' + String([app, clock, out, state, ui, here, set, say, show, back, put].length)));
}
