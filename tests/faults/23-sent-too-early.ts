// Built in on purpose: files count as sent before GitHub has them
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/sync.ts';
import { sendAll as real } from '../../src/io/sync.ts';
import type { SyncDeps } from '../../src/io/sync.ts';
export async function sendAll(deps: SyncDeps): Promise<number> {
  await deps.store.markSent((await deps.store.unsent()).map((f) => f.path));
  return real(deps);
}
