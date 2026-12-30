import { AppError } from './errors.ts';
import type { Day, Stamp } from './types.ts';

const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

const STAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})([+-])(\d{2}):(\d{2})$/;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const AT_RE = /^(\d{2}):(\d{2})$/;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

interface ParsedStamp {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  offsetMinutes: number;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function utcDateMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  if (year < 100) {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute, second, 0);
    return date.getTime();
  }
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

function dayUtcMs(day: Day): number {
  const match = DAY_RE.exec(day);
  if (!match) throw new AppError('FILE_BROKEN', 'time');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const dayNum = Number(match[3]);
  const ms = utcDateMs(year, month, dayNum);
  const date = new Date(ms);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== dayNum) {
    throw new AppError('FILE_BROKEN', 'time');
  }
  return ms;
}

function parseStamp(text: string): ParsedStamp | null {
  const match = STAMP_RE.exec(text);
  if (!match) return null;
  if (!isDay(text.slice(0, 10))) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const sign = match[7];
  const zoneHour = Number(match[8]);
  const zoneMinute = Number(match[9]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  if (zoneHour > 14 || zoneMinute > 59) return null;
  const offsetMinutes = (sign === '+' ? 1 : -1) * (zoneHour * 60 + zoneMinute);
  return { year, month, day, hour, minute, second, offsetMinutes };
}

function momentOfParsed(parsed: ParsedStamp): number {
  return (
    utcDateMs(parsed.year, parsed.month, parsed.day, parsed.hour, parsed.minute, parsed.second) -
    parsed.offsetMinutes * MS_PER_MINUTE
  );
}

/** Milliseconds since 1970. Throws FILE_BROKEN when the text isn't a real time. */
export function momentOf(stamp: Stamp): number {
  const parsed = parseStamp(stamp);
  if (parsed === null) throw new AppError('FILE_BROKEN', 'time');
  return momentOfParsed(parsed);
}

export function isStamp(text: string): boolean {
  return parseStamp(text) !== null;
}

export function isDay(text: string): boolean {
  const match = DAY_RE.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(utcDateMs(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The day written in the stamp itself, never the day in the device's own zone. */
export function dayOf(stamp: Stamp): Day {
  return stamp.slice(0, 10);
}

export function addDays(day: Day, count: number): Day {
  const date = new Date(dayUtcMs(day) + count * MS_PER_DAY);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

/** How many days b is after a. Negative when it is before. */
export function daysBetween(a: Day, b: Day): number {
  return (dayUtcMs(b) - dayUtcMs(a)) / MS_PER_DAY;
}

/** offsetMinutes is what must be added to UTC: 330 for India. */
export function stampFrom(moment: number, offsetMinutes: number): Stamp {
  const wholeSeconds = Math.floor(moment / MS_PER_SECOND) * MS_PER_SECOND;
  const date = new Date(wholeSeconds + offsetMinutes * MS_PER_MINUTE);
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absOffset = Math.abs(offsetMinutes);
  const zoneHour = Math.floor(absOffset / 60);
  const zoneMinute = absOffset % 60;
  return (
    `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}` +
    `T${pad(date.getUTCHours(), 2)}:${pad(date.getUTCMinutes(), 2)}:${pad(date.getUTCSeconds(), 2)}` +
    `${sign}${pad(zoneHour, 2)}:${pad(zoneMinute, 2)}`
  );
}

/** now, or one second after last when now isn't later: of two files from the same second nobody could tell which came last. */
export function laterThan(now: Stamp, last: Stamp | null): Stamp {
  if (last === null) return now;
  const nowParsed = parseStamp(now);
  if (nowParsed === null) throw new AppError('FILE_BROKEN', 'time');
  const nowMoment = momentOfParsed(nowParsed);
  const lastMoment = momentOf(last);
  if (nowMoment > lastMoment) return now;
  return stampFrom(lastMoment + MS_PER_SECOND, nowParsed.offsetMinutes);
}

/** The next moment at which it is `at` (HH:MM) in `zone`, strictly after `moment`. */
export function nextReset(moment: number, at: string, zone: string): number {
  const match = AT_RE.exec(at);
  if (!match) throw new AppError('FILE_BROKEN', 'time');
  const atHour = Number(match[1]);
  const atMinute = Number(match[2]);
  if (atHour > 23 || atMinute > 59) throw new AppError('FILE_BROKEN', 'time');

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });

  const readParts = (
    m: number,
  ): { year: number; month: number; day: number; hour: number; minute: number; second: number } => {
    const parts = formatter.formatToParts(new Date(m));
    const values: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        values[part.type] = Number(part.value);
      }
    }
    const year = values['year'];
    const month = values['month'];
    const day = values['day'];
    const hour = values['hour'];
    const minute = values['minute'];
    const second = values['second'];
    if (
      year === undefined ||
      month === undefined ||
      day === undefined ||
      hour === undefined ||
      minute === undefined ||
      second === undefined
    ) {
      throw new AppError('BUG', 'time');
    }
    return { year, month, day, hour: hour % 24, minute, second };
  };

  const offsetAt = (m: number): number => {
    const whole = Math.floor(m / MS_PER_SECOND) * MS_PER_SECOND;
    const parts = readParts(whole);
    return utcDateMs(parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second) - whole;
  };

  const start = readParts(moment);
  for (let offset = 0; offset <= 2; offset++) {
    const guess = Date.UTC(start.year, start.month - 1, start.day + offset, atHour, atMinute, 0);
    const result = guess - offsetAt(guess - offsetAt(guess));
    if (result > moment) return result;
  }
  throw new AppError('BUG', 'time');
}

/** Tuesday */
export function weekday(day: Day): string {
  const name = WEEKDAYS[new Date(dayUtcMs(day)).getUTCDay()];
  if (name === undefined) throw new AppError('BUG', 'time');
  return name;
}

/** 14 December */
export function longDay(day: Day): string {
  const date = new Date(dayUtcMs(day));
  const month = MONTHS[date.getUTCMonth()];
  if (month === undefined) throw new AppError('BUG', 'time');
  return `${String(date.getUTCDate())} ${month}`;
}
