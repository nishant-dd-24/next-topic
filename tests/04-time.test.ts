import { describe, expect, it } from 'vitest';
import { baseCode, LETTERS, newCode, pathOf } from '../src/core/ids.ts';
import {
  addDays, dayOf, daysBetween, isDay, isStamp, longDay, momentOf, laterThan, nextReset, stampFrom, weekday,
} from '../src/core/time.ts';
import type { AnyFile } from '../src/core/types.ts';

describe('time', () => {
  it('compares moments, not texts', () => {
    // 08:00 in India is earlier than 03:00 in London, although the text looks later
    expect(momentOf('2026-12-27T08:00:00+05:30')).toBe(Date.UTC(2026, 11, 27, 2, 30, 0));
    expect(momentOf('2026-12-27T08:00:00+05:30')).toBeLessThan(momentOf('2026-12-27T03:00:00+00:00'));
    expect(momentOf('2026-12-27T08:00:00-08:00')).toBe(Date.UTC(2026, 11, 27, 16, 0, 0));
  });
  it.each([
    ['2026-12-27T08:34:12+05:30', true], ['2028-02-29T00:00:00+00:00', true],
    ['2026-12-27T08:34+05:30', false], ['2026-12-27T08:34:12Z', false], ['2026-12-27 08:34:12+05:30', false],
    ['2026-02-30T08:34:12+05:30', false], ['2026-12-27T24:00:00+05:30', false], ['2026-12-27T08:60:00+05:30', false],
    ['2026-12-27T08:34:12+15:00', false], ['', false],
  ])('knows a stamp: %s', (text, good) => {
    expect(isStamp(text)).toBe(good);
    if (!good) expect(() => momentOf(text)).toThrow('FILE_BROKEN');
  });
  it.each([['2026-12-27', true], ['2028-02-29', true], ['2026-02-29', false], ['2026-13-01', false], ['2026-1-1', false]])(
    'knows a day: %s', (text, good) => { expect(isDay(text)).toBe(good); });
  it('takes the day from the stamp, not from the device', () => {
    expect(dayOf('2026-12-27T00:10:00+05:30')).toBe('2026-12-27');
    expect(dayOf('2026-12-27T23:50:00-08:00')).toBe('2026-12-27');
  });
  it('counts days over months, years and clock changes', () => {
    expect(addDays('2026-12-27', 14)).toBe('2027-01-10');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-13', 3)).toBe('2027-03-16');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(daysBetween('2026-12-27', '2027-01-10')).toBe(14);
    expect(daysBetween('2027-03-14', '2027-03-13')).toBe(-1);
    expect(daysBetween('2027-01-01', '2028-01-01')).toBe(365);
  });
  it('writes a stamp in the zone given', () => {
    const moment = Date.UTC(2026, 11, 27, 3, 4, 12, 700);
    expect(stampFrom(moment, 330)).toBe('2026-12-27T08:34:12+05:30');
    expect(stampFrom(moment, -480)).toBe('2026-12-26T19:04:12-08:00');
    expect(stampFrom(moment, 0)).toBe('2026-12-27T03:04:12+00:00');
    expect(stampFrom(moment, -210)).toBe('2026-12-26T23:34:12-03:30');
    expect(momentOf('2026-12-26T23:34:12-03:30')).toBe(Date.UTC(2026, 11, 27, 3, 4, 12));
  });
  it('is always later than the last one, also in the same second and when the clock goes back', () => {
    const last = '2026-12-27T09:00:00+05:30';
    expect(laterThan('2026-12-27T09:00:01+05:30', last)).toBe('2026-12-27T09:00:01+05:30');
    expect(laterThan('2026-12-27T09:00:00+05:30', last)).toBe('2026-12-27T09:00:01+05:30');
    expect(laterThan('2026-12-27T08:59:59+05:30', last)).toBe('2026-12-27T09:00:01+05:30');
    expect(laterThan('2026-12-27T03:30:00+00:00', last)).toBe('2026-12-27T03:30:01+00:00');
    expect(laterThan('2026-12-26T19:30:00-08:00', '2026-12-31T23:59:59+05:30')).toBe('2026-12-31T10:30:00-08:00');
    expect(laterThan('2026-12-27T04:00:00+00:00', last)).toBe('2026-12-27T04:00:00+00:00');
    expect(laterThan('2026-12-27T08:00:00+05:30', null)).toBe('2026-12-27T08:00:00+05:30');
  });
  it('finds midnight in California, in winter and in summer', () => {
    const inIndia = (stamp: string) => stampFrom(nextReset(momentOf(stamp), '00:00', 'America/Los_Angeles'), 330);
    expect(inIndia('2027-01-05T10:00:00+05:30')).toBe('2027-01-05T13:30:00+05:30');
    expect(inIndia('2027-01-05T13:30:00+05:30')).toBe('2027-01-06T13:30:00+05:30');
    expect(inIndia('2027-07-05T10:00:00+05:30')).toBe('2027-07-05T12:30:00+05:30');
    // The night the clocks change there, 14 March 2027: the next midnight is only 23 hours later
    expect(inIndia('2027-03-14T13:30:00+05:30')).toBe('2027-03-15T12:30:00+05:30');
  });
  it('names days in English whatever the device speaks', () => {
    expect(weekday('2026-12-27')).toBe('Sunday');
    expect(longDay('2026-12-14')).toBe('14 December');
  });
});

describe('codes', () => {
  const from = (...values: number[]) => {
    let at = 0;
    return (count: number) => Uint8Array.from({ length: count }, () => values[at++ % values.length] ?? 0);
  };
  it('uses 31 signs that nobody mixes up', () => {
    expect(LETTERS).toHaveLength(31);
    expect(LETTERS).not.toMatch(/[01ilo]/);
    expect(newCode(from(0, 1, 30, 31, 62, 247), new Set())).toBe('23z22z');
  });
  it('skips bytes that would favour some signs', () => {
    // 248 to 255 don't divide evenly by 31
    expect(newCode(from(255, 0, 250, 1, 2, 3, 4, 248, 5), new Set())).toBe('234567');
  });
  it('never gives a code that is taken', () => {
    expect(newCode(from(0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1), new Set(['222222']))).toBe('333333');
  });
  it('finds the lesson in a longer code', () => {
    expect([baseCode('k3f9wt'), baseCode('k3f9wt-1'), baseCode('k3f9wt-12-look')]).toEqual(['k3f9wt', 'k3f9wt', 'k3f9wt']);
  });
  it('builds the path from the time inside the file', () => {
    const lesson = { v: 1, kind: 'lesson', code: 'k3f9wt-1', from: '2026-12-27T08:34:12+05:30' } as AnyFile;
    const change = { v: 1, kind: 'change', code: 'p2x7mk', at: '2027-01-02T00:05:00+05:30' } as AnyFile;
    expect(pathOf('phone', lesson)).toBe('phone/2026-12/27-0834-k3f9wt-1');
    expect(pathOf('laptop', change)).toBe('laptop/2027-01/02-0005-p2x7mk');
  });
});
