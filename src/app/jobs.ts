import type { CheckerTest } from '../core/tryout.ts';
import type { Deps } from './saving.ts';

export interface JobDeps extends Deps {
  checker_test: CheckerTest;
  /** True while the person waits for a reply. Free requests then go to teaching first. */
  busy: () => boolean;
}
export type JobResult =
  | { did: 'look' | 'draft' | 'checker test'; path: string | null }
  /** Nothing to do, or nothing can be done now. until: when to try again, or null for "when something changes" */
  | { did: 'nothing'; until: number | null };
/** Does the one next piece of background work: one request at most. The app calls it again after each result. */
export async function nextJob(deps: JobDeps): Promise<JobResult> {
  await Promise.resolve();
  throw new Error('STEP 26: write this' + deps.who);
}
/** Free requests left today for a model, or null when its limit isn't known. */
export async function freeLeft(deps: JobDeps, model: string): Promise<number | null> {
  await Promise.resolve();
  throw new Error('STEP 26: write this' + deps.who + model);
}
