import type { ModelSettings } from '../core/models.ts';
import type { AnyFile, Code, ListFile, Stamp, Used } from '../core/types.ts';
import type { AiInput, AiReply } from '../io/ai.ts';
import type { Clock } from '../io/clock.ts';
import type { Keys } from '../io/keys.ts';
import type { KeptLesson, Store } from '../io/store.ts';
import type { SecondCopy } from '../io/unsent.ts';
import type { Knowledge } from './knowledge.ts';

/** What lessons and background work need from the outside. */
export interface Deps {
  store: Store;
  copy: SecondCopy;
  keys: Keys;
  clock: Clock;
  who: 'phone' | 'laptop';
  ask: (input: AiInput) => Promise<AiReply>;
  /** The topics that come with the app */
  starter: ListFile;
  /** Read anew each time, because a check or the other device may have changed it */
  knowledge: () => Knowledge;
  /** Rupees spent this month on both devices, as far as this one knows, without the open part of a lesson */
  spent_inr: () => number;
  /** A file was written: time to work everything out anew, to send it and to look it over */
  closed: () => void;
}
/** The time to write into a file: now, but never earlier than the last one. */
export async function stamp(deps: Pick<Deps, 'store' | 'clock'>): Promise<Stamp> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + String(deps.clock.now()));
}
/** A code that nothing has yet. */
export async function freshCode(deps: Pick<Deps, 'store' | 'clock' | 'knowledge'>): Promise<Code> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + String(deps.clock.now()));
}
/** Writes a file in both places. Returns its path. */
export async function writeFile(deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed'>, file: AnyFile): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + deps.who + file.code);
}
/** Keeps costs that no file holds yet. */
export async function addLoose(deps: Pick<Deps, 'store'>, used: Used): Promise<void> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + typeof deps.store + String(Object.keys(used).length));
}
/** Hands out those costs and forgets them. Whoever takes them writes them into a file. */
export async function takeLoose(deps: Pick<Deps, 'store'>): Promise<Used> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + typeof deps.store);
}
/** Writes the whole list of models as a new file. Returns its path. */
export async function saveModels(deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed' | 'clock' | 'knowledge'>, settings: ModelSettings): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + deps.who + settings.teach.join());
}
/** The finished answers of one lesson become a closed part. next: what the store keeps as the open lesson afterwards. Returns the path, or null when nothing was finished. */
export async function closePart(deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed'>, code: Code, used: Used, next: KeptLesson | null): Promise<string | null> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + deps.who + code + String(Object.keys(used).length) + String(next?.part));
}
/** Answers left open by lessons of other topics become closed parts. null: of all topics. Returns how many parts that were. */
export async function closeLeftovers(deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed'>, exceptTopic: string | null): Promise<number> {
  await Promise.resolve();
  throw new Error('STEP 25b: write this' + deps.who + String(exceptTopic));
}
