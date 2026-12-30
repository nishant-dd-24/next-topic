import type { Day, Level } from '../core/types.ts';

/** The names of the thinking levels, as the person reads them */
export const LEVELS: Readonly<Record<Level, string>> = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
export function dayName(day: Day, today: Day): string {
  throw new Error('STEP 32: write this' + String([day, today].length));
}
export function onDay(day: Day, today: Day): string {
  throw new Error('STEP 32: write this' + String([day, today].length));
}
export function date(day: Day, today: Day): string {
  throw new Error('STEP 32: write this' + String([day, today].length));
}
export function heading(day: Day, today: Day): string {
  throw new Error('STEP 32: write this' + String([day, today].length));
}
export function clockTime(moment: number, offset: number): string {
  throw new Error('STEP 32: write this' + String([moment, offset].length));
}
export function whenBefore(moment: number, now: number, offset: number): string {
  throw new Error('STEP 32: write this' + String([moment, now, offset].length));
}
export function stoppedAt(moment: number, now: number, offset: number): string {
  throw new Error('STEP 32: write this' + String([moment, now, offset].length));
}
/** yesterday at 19:05 */
export function dayAndTime(moment: number, now: number, offset: number): string {
  throw new Error('STEP 32: write this' + String([moment, now, offset].length));
}
export function comesBack(moment: number, now: number, offset: number): string {
  throw new Error('STEP 32: write this' + String([moment, now, offset].length));
}
export function exact(inr: number): string {
  throw new Error('STEP 32: write this' + String([inr].length));
}
export function rough(inr: number): string {
  throw new Error('STEP 32: write this' + String([inr].length));
}
export function spell(minutes: number): string {
  throw new Error('STEP 32: write this' + String([minutes].length));
}
export function seconds(ms: number): number {
  throw new Error('STEP 32: write this' + String([ms].length));
}
export function monthName(month: string, today: Day): string {
  throw new Error('STEP 32: write this' + String([month, today].length));
}
/** The first day of the month after this many months, as a date: "1 January" */
export function longDate(month: string, later: number): string {
  throw new Error('STEP 32: write this' + String([month, later].length));
}
