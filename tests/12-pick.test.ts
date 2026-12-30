import { describe, expect, it } from 'vitest';
import type { CurrentList, ListedTopic } from '../src/core/list.ts';
import { dueText, dueTopics, standing, suggest } from '../src/core/pick.ts';
import type { PickInput } from '../src/core/pick.ts';
import type { EndsAs, PartState, TopicState, TopicStates } from '../src/core/types.ts';

const TODAY = '2026-12-31'; // a Thursday
const part = (more: Partial<PartState> = {}): PartState => ({
  name: 'A', asks: 'first', open: null, ends_as: null, due: null, gap: null, checked: false, judged_by: null, model: null, explained_in_a_row: 0, skipped: false, then_skipped: false, last: null, ...more });
const ended = (ends_as: EndsAs, due: string, gap: number, more: Partial<PartState> = {}) => part({ ends_as, due, gap, last: '2026-12-20T09:00:00+05:30', ...more });
const state = (id: string, parts: PartState[], more: Partial<TopicState> = {}): TopicState => {
  const dues = parts.filter((p) => p.open === null && p.due !== null).map((p) => p.due ?? '').sort();
  const begun = parts.some((p) => p.ends_as !== null || p.open !== null);
  return { id, parts, due: dues[0] ?? null, last: begun ? '2026-12-20T09:00:00+05:30' : null, begun,
    in_the_middle: parts.some((p) => p.open !== null) || (begun && parts.some((p) => p.ends_as === null && !p.skipped)), ...more };
};
const topic = (id: string, subject: string, more: Partial<ListedTopic> = {}): ListedTopic => ({
  id, title: id.toUpperCase(), note: '', subject, needs: [], checked: true, added: null, hidden_until: null,
  parts: [{ name: 'A', first: { ask: 'q', key: ['k'], key_id: 'aaaaaa', was: {}, hide: [], hint: 'h' }, then: { ask: 'q2', key: ['k'], key_id: 'bbbbbb', was: {}, hide: [], hint: 'h' } }], ...more });
const OPEN = part({ open: { question: 'first', try: 2, hint_shown: false } });
function input(topics: ListedTopic[], states: TopicState[], more: Partial<PickInput> = {}, order?: string[]): PickInput {
  const list: CurrentList = { order: order ?? topics.map((t) => t.id), topics: Object.fromEntries(topics.map((t) => [t.id, t])), dropped: [], conflicts: [] };
  const all: TopicStates = Object.fromEntries([...topics.map((t) => state(t.id, [part()])), ...states].map((s) => [s.id, s]));
  return { list, states: all, today: TODAY, last_lesson: '2026-12-30', away: new Set(), ...more };
}
const ids = (from: PickInput) => suggest(from).map((s) => s.topic);
const line = (from: PickInput, id: string) => suggest(from).find((s) => s.topic === id)?.line;

describe('which three', () => {
  const four = [topic('a', 'X'), topic('b', 'X'), topic('c', 'Y'), topic('d', 'Z')];
  it('nothing known: the first, the next of its subject, one from another subject', () => {
    expect(suggest(input(four, [])).map((s) => [s.topic, s.kind])).toEqual([['a', 'new'], ['b', 'new'], ['c', 'new']]);
  });
  it('an open topic comes first, then a revision, then something else', () => {
    const from = input(four, [state('d', [OPEN]), state('b', [ended('with help', '2026-12-29', 3)])]);
    expect(suggest(from).map((s) => [s.topic, s.kind])).toEqual([['d', 'carry on'], ['b', 'revision'], ['a', 'new']]);
    expect(suggest(from)[0]?.line).toBeNull();
  });
  it('the topic left last is carried on, not the one left first', () => {
    const from = input(four, [state('a', [OPEN], { last: '2026-12-28T09:00:00+05:30' }), state('c', [OPEN], { last: '2026-12-30T09:00:00+05:30' })]);
    expect(ids(from)[0]).toBe('c');
  });
  it('a topic with one finished and one untouched part is carried on, even if the first is due', () => {
    expect(suggest(input(four, [state('c', [ended('with help', '2026-12-29', 3), part()])]))[0]).toMatchObject({ topic: 'c', kind: 'carry on' });
  });
  it('measures lateness against the gap', () => {
    // 5 days late after 3 is worse than 10 days late after 45
    const from = input(four, [state('a', [ended('without help', '2026-12-21', 45)]), state('c', [ended('with help', '2026-12-26', 3)])]);
    expect(ids(from)[0]).toBe('c');
  });
  it('equally late: the older date, then checked key points, then your order', () => {
    const same = [state('a', [ended('got it', '2026-12-30', 14)]), state('b', [ended('got it', '2026-12-30', 14)])];
    expect(ids(input([topic('a', 'X', { checked: false }), topic('b', 'X')], same))[0]).toBe('b');
    expect(ids(input([topic('b', 'X'), topic('a', 'X')], same))[0]).toBe('b');
    const twice = [state('a', [ended('shaky', '2026-12-28', 3)]), state('b', [ended('got it', '2026-12-17', 14)])];
    expect(ids(input([topic('a', 'X'), topic('b', 'X')], twice))[0]).toBe('b');
  });
  it('wrong key points go before every other revision', () => {
    const from = input(four, [state('a', [ended('shaky', '2026-12-01', 3)]), state('c', [ended('key wrong', '2026-12-31', 0)])]);
    expect(ids(from)[0]).toBe('c');
  });
  it('what is due tomorrow is no revision', () => {
    expect(suggest(input([topic('a', 'X')], [state('a', [ended('shaky', '2027-01-01', 3)])]))).toEqual([]);
  });
  it('sorts new topics from other subjects by what they need', () => {
    const two = [topic('a', 'X'), topic('b', 'X')]; // for the first two places
    const good = (id: string) => state(id, [ended('without help', '2027-02-01', 45)]);
    const bad = state('bad', [ended('shaky', '2027-01-01', 3)]);
    const m = topic('m', 'Y', { needs: ['bad'] });
    const n = topic('n', 'Y', { needs: ['nobody'] });
    const o = topic('o', 'Z', { needs: ['good'] });
    expect(ids(input([...two, m, n, o], [good('good'), bad]))[2]).toBe('o');
    expect(ids(input([...two, m, n], [bad]))[2]).toBe('n');
    // Learning what a topic needs moves it up on the same day
    const p = topic('p', 'Y', { needs: ['other'] });
    expect(ids(input([...two, p, n], []))[2]).toBe('p');
    expect(ids(input([...two, p, n], [good('nobody')]))[2]).toBe('n');
  });
  it('one subject only: any subject will do, and no topic stands there twice', () => {
    const picked = ids(input([topic('a', 'X'), topic('b', 'X'), topic('c', 'X')], []));
    expect(picked).toEqual(['a', 'b', 'c']);
    expect(ids(input([topic('a', 'X')], []))).toEqual(['a']);
    expect(ids(input([], []))).toEqual([]);
  });
  it('everything due: three revisions, the latest first', () => {
    const from = input(four, [state('a', [ended('shaky', '2026-12-30', 3)]), state('b', [ended('shaky', '2026-12-28', 3)]),
      state('c', [ended('shaky', '2026-12-29', 3)]), state('d', [ended('shaky', '2026-12-31', 3)])]);
    expect(ids(from)).toEqual(['b', 'c', 'a']);
  });
  it('leaves out hidden and dropped topics, and those put away for today', () => {
    const list = [topic('a', 'X', { hidden_until: '2027-01-01' }), topic('b', 'X', { hidden_until: TODAY }), topic('c', 'X')];
    expect(ids(input(list, []))).toEqual(['b', 'c']);
    expect(ids(input(list, [], { away: new Set(['b']) }))).toEqual(['c']);
    // Everything put away: begin again instead of showing nothing
    expect(ids(input(list, [], { away: new Set(['b', 'c']) }))).toEqual(['b', 'c']);
  });
  it('revises a topic that comes back although it left the list, but not a dropped one', () => {
    const gone = state('b', [ended('shaky', '2026-12-28', 3)]);
    const from = input([topic('a', 'X'), topic('b', 'X')], [gone], {}, ['a']);
    expect(ids(from)).toEqual(['b', 'a']);
    from.list.dropped.push('b');
    expect(ids(from)).toEqual(['a']);
  });
  it('after 14 days away: the easiest first, then only new ones', () => {
    const known = [
      state('a', [ended('without help', '2026-12-01', 14), ended('shaky', '2026-12-01', 3)]),
      state('b', [ended('without help', '2026-12-10', 14)], { last: '2026-12-01T09:00:00+05:30' }),
      state('c', [ended('without help', '2026-12-10', 14)], { last: '2026-12-10T09:00:00+05:30' }),
    ];
    const from = input([...four, topic('e', 'X')], known, { last_lesson: '2026-12-17' });
    expect(suggest(from).map((s) => [s.topic, s.kind])).toEqual([['c', 'revision'], ['d', 'new'], ['e', 'new']]);
    expect(suggest(from)[0]?.line).toBe('You found this one easiest.');
    // 13 days is no long gap
    expect(suggest({ ...from, last_lesson: '2026-12-18' })[0]?.line).not.toBe('You found this one easiest.');
  });
});

describe('why this one', () => {
  const one = (ends_as: EndsAs, due: string, more: Partial<PartState> = {}, needs: string[] = []) =>
    line(input([topic('a', 'X', { needs }), topic('page', 'X', { title: 'Page tables' })], [state('a', [ended(ends_as, due, 3, more)])], {}, ['a']), 'a');
  it.each<[EndsAs, string]>([
    ['with help', 'Due since Tuesday. Last time you needed help.'], ['explained', 'Due since Tuesday. Last time it was explained to you.'],
    ['shaky', 'Due since Tuesday. You said it was shaky.'], ['without help', 'Due since Tuesday. Last time you got it without help.'],
    ['confirmed', 'Due since Tuesday. Last time you got it without help.'], ['got it', 'Due since Tuesday. Last time you judged it yourself.'],
    ['corrected', 'A check found a mistake in your last lesson.'], ['key wrong', 'Its key points were wrong. They are corrected now.'],
    ['distrusted', 'Due since Tuesday. You no longer trust the tutor that judged it.'], ['missed', 'Due since Tuesday. You missed it at the laptop.'],
  ])('%s', (ends_as, text) => {
    expect(one(ends_as, '2026-12-29')).toBe(text);
  });
  it('explained twice in a row names what it builds on', () => {
    expect(one('explained', '2026-12-29', { explained_in_a_row: 2 }, ['page'])).toBe('Explained twice. Builds on Page tables.');
    expect(one('explained', '2026-12-29', { explained_in_a_row: 3 })).toBe('Explained twice.');
  });
  it('dates: today, this week, longer ago', () => {
    expect(dueText('2026-12-31', TODAY)).toBe('Due today.');
    expect(dueText('2026-12-30', TODAY)).toBe('Due since Wednesday.');
    expect(dueText('2026-12-25', TODAY)).toBe('Due since Friday.');
    expect(dueText('2026-12-24', TODAY)).toBe('Due since 24 December.');
  });
  it('new topics', () => {
    const show = (more: Partial<ListedTopic>, known: TopicState[] = []) =>
      line(input([topic('a', 'Virtual memory', more), topic('page', 'X', { title: 'Page tables' }), topic('dns', 'X', { title: 'DNS' })], known, {}, ['a']), 'a');
    const good = (id: string) => state(id, [ended('without help', '2027-02-01', 45)]);
    const bad = (id: string) => state(id, [ended('explained', '2027-01-02', 3)]);
    expect(show({})).toBe('New. Next in Virtual memory.');
    expect(show({ needs: ['page', 'dns'] }, [good('page'), good('dns')])).toBe('New. Builds on Page tables, which you know.');
    expect(show({ needs: ['page', 'dns'] }, [good('page')])).toBe('New. Builds on DNS.');
    expect(show({ needs: ['dns', 'page'] }, [bad('page')])).toBe('New. Builds on Page tables, which is still open.');
    expect(show({ added: '2026-12-25T09:00:00+05:30' })).toBe('New. You added it on Friday.');
    expect(show({ added: '2026-12-31T09:00:00+05:30' })).toBe('New. You added it today.');
    expect(show({ added: '2026-12-01T09:00:00+05:30' })).toBe('New. You added it on 1 December.');
    expect(show({ checked: false })).toBe('New. Next in Virtual memory. Not checked yet.');
    expect(show({ checked: false, parts: [] })).toBe('New. Next in Virtual memory.');
  });
  it('two topics with wrong key points: the one due longer comes first', () => {
    const wrong = (id: string, due: string) => state(id, [ended('key wrong', due, 0)]);
    expect(ids(input([topic('a', 'X'), topic('b', 'X')], [wrong('a', '2026-12-30'), wrong('b', '2026-12-20')]))).toEqual(['b', 'a']);
  });
  it('a part with nothing left to ask decides nothing', () => {
    const parts = [ended('without help', '2026-12-01', 14, { asks: null, skipped: true }), ended('shaky', '2026-12-29', 3)];
    expect(line(input([topic('a', 'X')], [state('a', parts, { due: '2026-12-29' })]), 'a')).toBe('Due since Tuesday. You said it was shaky.');
  });
  it('the part that is latest for its gap decides the line', () => {
    const parts = [ended('without help', '2026-12-20', 45), ended('shaky', '2026-12-29', 3)];
    expect(line(input([topic('a', 'X')], [state('a', parts)]), 'a')).toBe('Due since Tuesday. You said it was shaky.');
  });
});

describe('standing and quick check', () => {
  it('knows known, open and unknown', () => {
    const states: TopicStates = Object.fromEntries([
      state('good', [ended('without help', '2027-01-01', 14), ended('confirmed', '2027-01-01', 14)]), state('half', [ended('without help', '2027-01-01', 14), part()]),
      state('own', [ended('got it', '2027-01-01', 14)]), state('bad', [ended('with help', '2027-01-01', 3)]), state('begun', [OPEN]),
    ].map((s) => [s.id, s]));
    expect(['good', 'half', 'own', 'bad', 'begun', 'never'].map((id) => standing(id, states))).toEqual(['known', 'unknown', 'unknown', 'open', 'open', 'unknown']);
  });
  it('takes due topics only, the latest first', () => {
    const from = input([topic('a', 'X'), topic('b', 'X'), topic('c', 'X')], [state('a', [ended('shaky', '2026-12-31', 3)]), state('b', [ended('shaky', '2026-12-20', 3)]), state('c', [OPEN])]);
    expect(dueTopics(from)).toEqual(['b', 'a']);
  });
});
