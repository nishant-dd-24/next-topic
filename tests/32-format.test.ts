import { describe, expect, it } from 'vitest';
import { clockTime, comesBack, date, dayAndTime, dayName, exact, heading, LEVELS, monthName, onDay, rough, seconds, spell, stoppedAt, whenBefore } from '../src/ui/format.ts';

const today = '2026-12-27'; // a Sunday
const at = (stamp: string): number => Date.parse(stamp + ':00+05:30');
const now = at('2026-12-27T20:00');

describe('days', () => {
  it.each([['2026-12-27', 'today'], ['2026-12-26', 'yesterday'], ['2026-12-25', 'Friday'], ['2026-12-21', 'Monday'], ['2026-12-20', '20 December'], ['2026-12-28', '28 December'], ['2025-12-14', '14 December 2025'], ['2027-12-01', '1 December 2027']])('%s is %s', (day, name) => {
    expect(dayName(day, today)).toBe(name);
  });
  it('in a sentence, as a date and as a heading', () => {
    expect([onDay('2026-12-26', today), onDay('2026-12-22', today), onDay('2026-12-14', today)]).toEqual(['yesterday', 'on Tuesday', 'on 14 December']);
    // A date that comes back soon after New Year needs no year, one that is almost a year away does
    expect([date('2027-01-10', today), date('2026-12-30', today), date('2027-12-20', today)]).toEqual(['10 January', '30 December', '20 December 2027']);
    expect([heading('2026-12-27', today), heading('2026-12-26', today), heading('2026-12-25', today), heading('2026-12-01', today)]).toEqual(['Today', 'Yesterday', 'Friday, 25 December', '1 December']);
  });
  it('months', () => {
    expect([monthName('2026-11', today), monthName('2025-11', today)]).toEqual(['November', 'November 2025']);
  });
});

describe('moments, in the zone of the device', () => {
  it('the clock has 24 hours', () => {
    expect(clockTime(at('2026-12-27T08:05'), 330)).toBe('08:05');
    expect(clockTime(at('2026-12-27T00:30'), 0)).toBe('19:00');
  });
  it('what lies behind', () => {
    expect(['2026-12-27T08:34', '2026-12-27T13:00', '2026-12-27T18:00', '2026-12-26T23:59', '2026-12-22T09:00'].map((stamp) => whenBefore(at(stamp), now, 330))).toEqual(['this morning', 'this afternoon', 'this evening', 'yesterday', 'Tuesday']);
    expect(stoppedAt(at('2026-12-27T08:34'), now, 330)).toBe('this morning at 08:34');
    expect(stoppedAt(at('2026-12-26T21:10'), now, 330)).toBe('yesterday at 21:10');
    expect(stoppedAt(at('2026-12-14T09:00'), now, 330)).toBe('on 14 December at 09:00');
    expect([dayAndTime(at('2026-12-27T08:34'), now, 330), dayAndTime(at('2026-12-26T21:10'), now, 330), dayAndTime(at('2026-12-14T09:00'), now, 330)]).toEqual(['today at 08:34', 'yesterday at 21:10', '14 December at 09:00']);
  });
  it('what comes back', () => {
    expect(comesBack(at('2026-12-27T23:30'), now, 330)).toBe('23:30');
    expect(comesBack(at('2026-12-28T13:30'), now, 330)).toBe('13:30 tomorrow');
    expect(comesBack(at('2027-01-01T00:00'), now, 330)).toBe('00:00 on 1 January');
  });
});

describe('numbers', () => {
  it('measured money has two decimals, limits and estimates from one rupee on are whole', () => {
    expect([exact(0.0834), exact(181.4), exact(123456.7), exact(0), exact(0.002)]).toEqual(['₹0.08', '₹181.40', '₹1,23,456.70', '₹0.00', 'under ₹0.01']);
    expect([rough(212.4), rough(500), rough(0.31), rough(57.6), rough(123456)]).toEqual(['₹212', '₹500', '₹0.31', '₹58', '₹1,23,456']);
  });
  it('time and seconds', () => {
    expect([spell(47), spell(125), spell(700), spell(180), spell(0)]).toEqual(['47 min', '2 h 5 min', '11 h 40 min', '3 h', '0 min']);
    expect([seconds(200), seconds(5_600), seconds(38_000)]).toEqual([1, 6, 38]);
  });
  it('levels', () => { expect(Object.values(LEVELS)).toEqual(['Minimal', 'Low', 'Medium', 'High', 'Extra high', 'Max']); });
});
