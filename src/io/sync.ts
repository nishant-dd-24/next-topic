import type { Entry, ListFile, SettledFile, SyllabusFile } from '../core/types.ts';
import type { ErrorCode } from '../core/errors.ts';
import type { CheckerTest, TutorTest } from '../core/tryout.ts';
import type { Clock } from './clock.ts';
import type { GitHub } from './github.ts';
import type { Seen, Store } from './store.ts';
import type { SecondCopy } from './unsent.ts';

export interface SyncDeps {
  store: Store;
  copy: SecondCopy;
  github: GitHub;
  clock: Clock;
  who: 'phone' | 'laptop';
  /** Called while files are loading: how many are still missing */
  progress: (missing: number) => void;
}
export interface FetchResult {
  changed: boolean;
  /** Texts still missing, because it was interrupted or GitHub gave one of them in an odd way. 0 when all is there. */
  missing: number;
}
/** Asks GitHub for everything new. Every text is kept as soon as it is here, so a second call goes on where the first one stopped. */
export async function fetchNew(deps: SyncDeps): Promise<FetchResult> {
  await Promise.resolve();
  throw new Error('STEP 23: write this' + deps.who);
}
/** Sends all closed files in one commit. Returns how many went out. */
export async function sendAll(deps: SyncDeps): Promise<number> {
  await Promise.resolve();
  throw new Error('STEP 23: write this' + deps.who);
}
export interface LeftOut {
  path: string;
  problem: ErrorCode;
  detail: string;
}
export interface Gathered {
  list: ListFile | null;
  settled: SettledFile | null;
  syllabus: SyllabusFile | null;
  /** null: use the ones that come with the app */
  tutor_test: TutorTest | null;
  checker_test: CheckerTest | null;
  entries: Entry[];
  left_out: LeftOut[];
}
/** Everything this device knows: published list, history, all newer files and its own. The input for replay and currentList. */
export async function gather(store: Store, now: number): Promise<Gathered> {
  await Promise.resolve();
  throw new Error('STEP 23: write this' + String(now) + typeof store);
}
/** The lessons of an older month with their texts, for the notebook. Fetches what isn't here yet. */
export async function fetchMonth(deps: SyncDeps, month: string): Promise<{ entries: Entry[]; missing: number }> {
  await Promise.resolve();
  throw new Error('STEP 23: write this' + deps.who + month);
}
/** Which files of the repository the app reads, by their path in Seen. Everything else is only for the laptop. */
export function wanted(path: string, done: ReadonlySet<string>): boolean {
  throw new Error('STEP 23: write this' + path + String(done.size));
}
export type { Seen };
