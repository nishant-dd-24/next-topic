// The laptop's script, part 3: works out the new list, checks it and sends it.
import type { ListedTopic } from '../../src/core/list.ts';
import type { ListFile } from '../../src/core/types.ts';
import type { Ground } from './list.ts';
import type { Desk } from './look.ts';

export interface Plan {
  app: ListFile;
  /** Every topic as it stands after the app's changes, the ones that aren't in the order too */
  topics: Record<string, ListedTopic>;
  /** Path under data and new text, only files that would change */
  files: Map<string, string>;
  problems: string[];
  /** One entry for each change that came from the app */
  news: string[];
  left_out: string[];
}

/** Works out everything that publish would write, and reads each text back. Writes nothing. */
export async function workOut(desk: Desk, ground: Ground): Promise<Plan> {
  await Promise.resolve();
  throw new Error('STEP 27c: write this' + desk.memory + ground.rules);
}
/** Says what is wrong with the list. Changes nothing in it. true: could be published. */
export async function check(desk: Desk): Promise<boolean> {
  await Promise.resolve();
  throw new Error('STEP 27c: write this' + desk.memory);
}
export async function publish(desk: Desk): Promise<void> {
  await Promise.resolve();
  throw new Error('STEP 27c: write this' + desk.memory);
}
/** Once, in a new repository without list/: writes it from data/ and publishes it. */
export async function begin(desk: Desk): Promise<void> {
  await Promise.resolve();
  throw new Error('STEP 27c: write this' + desk.memory);
}
