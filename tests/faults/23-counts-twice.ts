// Built in on purpose: what phone.ts has worked in is worked in again
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/sync.ts';
import { gather as real } from '../../src/io/sync.ts';
import type { Gathered } from '../../src/io/sync.ts';
import type { Store } from '../../src/io/store.ts';
export async function gather(store: Store, now: number): Promise<Gathered> {
  const known = await real(store, now);
  return { ...known, entries: known.entries.map((e) => ({ ...e, old: false })) };
}
