import type { Day, Stamp } from './types.ts';

/** Milliseconds since 1970. Throws FILE_BROKEN when the text isn't a real time. */
export function momentOf(stamp: Stamp): number {
  throw new Error('STEP 04: write this' + stamp);
}
export function isStamp(text: string): boolean {
  throw new Error('STEP 04: write this' + text);
}
export function isDay(text: string): boolean {
  throw new Error('STEP 04: write this' + text);
}
/** The day written in the stamp itself, never the day in the device's own zone. */
export function dayOf(stamp: Stamp): Day {
  throw new Error('STEP 04: write this' + stamp);
}
export function addDays(day: Day, count: number): Day {
  throw new Error('STEP 04: write this' + day + String(count));
}
/** How many days b is after a. Negative when it is before. */
export function daysBetween(a: Day, b: Day): number {
  throw new Error('STEP 04: write this' + a + b);
}
/** offsetMinutes is what must be added to UTC: 330 for India. */
export function stampFrom(moment: number, offsetMinutes: number): Stamp {
  throw new Error('STEP 04: write this' + String(moment + offsetMinutes));
}
/** now, or one second after last when now isn't later: of two files from the same second nobody could tell which came last. */
export function laterThan(now: Stamp, last: Stamp | null): Stamp {
  throw new Error('STEP 04: write this' + now + String(last));
}
/** The next moment at which it is `at` (HH:MM) in `zone`, strictly after `moment`. */
export function nextReset(moment: number, at: string, zone: string): number {
  throw new Error('STEP 04: write this' + String(moment) + at + zone);
}
/** Tuesday */
export function weekday(day: Day): string {
  throw new Error('STEP 04: write this' + day);
}
/** 14 December */
export function longDay(day: Day): string {
  throw new Error('STEP 04: write this' + day);
}
