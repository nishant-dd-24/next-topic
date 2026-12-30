import type { Actions, Inner } from './inner.ts';

/** Corrections, practice from memory, another chat app, sharing, topics, the notebook */
export function learnActs({ app, out, state, ui, here, set, say, show, replace, back, home, run }: Inner): Actions {
  return () => Promise.reject(new Error('STEP 39a: write this' + String([app, out, state, ui, here, set, say, show, replace, back, home, run].length)));
}
