// Built in on purpose: the day is taken in London time
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/time.ts';
import { momentOf } from '../../src/core/time.ts';
export const dayOf = (stamp: string): string => new Date(momentOf(stamp)).toJSON().slice(0, 10);
