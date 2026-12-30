// Built in on purpose: answers without a line are not reported as missing
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/look.ts';
import { readLook as real } from '../../src/core/look.ts';
import type { LookAnswer } from '../../src/core/look.ts';
export const readLook = (raw: string, counts: ReadonlyMap<number, number>): LookAnswer => ({ ...real(raw, counts), missing: [] });
