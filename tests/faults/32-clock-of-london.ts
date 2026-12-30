// Built in on purpose: the clock ignores the zone of the device
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/ui/format.ts';
import { clockTime as real } from '../../src/ui/format.ts';
export const clockTime = (moment: number): string => real(moment, 0);
