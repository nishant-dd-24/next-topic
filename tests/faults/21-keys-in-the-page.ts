// Built in on purpose: on the phone the keys lie in the storage of the page
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/keys.ts';
import { openKeys as real } from '../../src/io/keys.ts';
import type { Keys } from '../../src/io/keys.ts';
export const openKeys = (_phone: unknown, database: string): Keys => real(null, database);
