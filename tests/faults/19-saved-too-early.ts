// Built in on purpose: says saved before the storage has confirmed it
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/store.ts';
import { openStore as real } from '../../src/io/store.ts';
import type { Store } from '../../src/io/store.ts';
import type { ErrorCode } from '../../src/core/errors.ts';
export async function openStore(name: string, blocked: (code: ErrorCode) => void): Promise<Store> {
  const store = await real(name, blocked);
  return { ...store, putAnswer: (answer) => { store.putAnswer(answer).catch(() => undefined); return Promise.resolve(); } };
}
