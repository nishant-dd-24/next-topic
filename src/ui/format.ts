import { addDays, daysBetween, longDay, stampFrom, weekday } from '../core/time.ts';
import type { Day, Level } from '../core/types.ts';

const TWO_DECIMALS = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WHOLE = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const LONG_YEAR_GAP = 300;

/** The names of the thinking levels, as the person reads them */
export const LEVELS: Readonly<Record<Level, string>> = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

export function dayName(day: Day, today: Day): string {
  const ago = daysBetween(day, today);
  if (ago === 0) return 'today';
  if (ago === 1) return 'yesterday';
  if (ago >= 2 && ago <= 6) return weekday(day);
  return date(day, today);
}

export function onDay(day: Day, today: Day): string {
  const name = dayName(day, today);
  if (name === 'today' || name === 'yesterday') return name;
  return `on ${name}`;
}

export function date(day: Day, today: Day): string {
  const base = longDay(day);
  return Math.abs(daysBetween(today, day)) > LONG_YEAR_GAP ? `${base} ${day.slice(0, 4)}` : base;
}

export function heading(day: Day, today: Day): string {
  const ago = daysBetween(day, today);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago >= 2 && ago <= 6) return `${weekday(day)}, ${date(day, today)}`;
  return date(day, today);
}

export function clockTime(moment: number, offset: number): string {
  return stampFrom(moment, offset).slice(11, 16);
}

export function whenBefore(moment: number, now: number, offset: number): string {
  const stamp = stampFrom(moment, offset);
  const day = stamp.slice(0, 10);
  const today = stampFrom(now, offset).slice(0, 10);
  if (day === today) {
    const hour = Number(stamp.slice(11, 13));
    if (hour < 12) return 'this morning';
    if (hour < 18) return 'this afternoon';
    return 'this evening';
  }
  return dayName(day, today);
}

export function stoppedAt(moment: number, now: number, offset: number): string {
  const stamp = stampFrom(moment, offset);
  const day = stamp.slice(0, 10);
  const today = stampFrom(now, offset).slice(0, 10);
  const label = day === today ? whenBefore(moment, now, offset) : onDay(day, today);
  return `${label} at ${stamp.slice(11, 16)}`;
}

/** yesterday at 19:05 */
export function dayAndTime(moment: number, now: number, offset: number): string {
  const stamp = stampFrom(moment, offset);
  const day = stamp.slice(0, 10);
  const today = stampFrom(now, offset).slice(0, 10);
  return `${dayName(day, today)} at ${stamp.slice(11, 16)}`;
}

export function comesBack(moment: number, now: number, offset: number): string {
  const stamp = stampFrom(moment, offset);
  const day = stamp.slice(0, 10);
  const today = stampFrom(now, offset).slice(0, 10);
  const time = stamp.slice(11, 16);
  if (day === today) return time;
  if (day === addDays(today, 1)) return `${time} tomorrow`;
  return `${time} on ${date(day, today)}`;
}

export function exact(inr: number): string {
  if (inr > 0 && inr < 0.01) return 'under ₹0.01';
  return `₹${TWO_DECIMALS.format(inr)}`;
}

export function rough(inr: number): string {
  if (inr < 0.995) return exact(inr);
  return `₹${WHOLE.format(inr)}`;
}

export function spell(minutes: number): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${String(rest)} min`;
  if (rest === 0) return `${String(hours)} h`;
  return `${String(hours)} h ${String(rest)} min`;
}

export function seconds(ms: number): number {
  return Math.max(1, Math.round(ms / 1000));
}

export function monthName(month: string, today: Day): string {
  const full = longDay(`${month}-01`);
  const name = full.slice(full.indexOf(' ') + 1);
  return month.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${month.slice(0, 4)}`;
}

/** The first day of the month after this many months, as a date: "1 January" */
export function longDate(month: string, later: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + later;
  const total = year * 12 + index;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return longDay(`${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-01`);
}
