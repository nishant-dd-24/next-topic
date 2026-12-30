import { describe, expect, it } from 'vitest';
import { collectAnswers, distrusted, openCorrections } from '../src/core/answers.ts';
import type { Known } from '../src/core/answers.ts';
import type { AnyFile, Entry, LessonFile, Turn } from '../src/core/types.ts';
import { build, TOPIC } from './build.ts';
import type { Line } from './build.ts';

const lesson = (path: string, code: string, turns: Partial<Turn>[], more: Partial<LessonFile> = {}): Entry => ({
  path, old: false,
  file: {
    v: 1, kind: 'lesson', code, topic: 'a.b', where: 'app', day: '2026-12-27', from: '2026-12-27T09:00:00+05:30', to: '2026-12-27T09:30:00+05:30',
    tutor: { model: 'tutor-a', thinking: 'high' },
    turns: turns.map((turn, i): Turn => ({ n: i + 1, at: '2026-12-27T09:00:00+05:30', question: 'first', result: 'right', judged_by: 'tutor', ...turn })), ...more,
  } satisfies LessonFile,
});
const known = (entries: Entry[], more: Partial<Known> = {}): Known => ({ entries, settled: [], renamed: {}, ...more });
const from = (...answers: Line[]) => {
  const made = build({ name: '', answers, expect: {} });
  return collectAnswers({ ...made, renamed: {} });
};
const numbers = (entries: Entry[]) => collectAnswers(known(entries)).map((a) => a.lesson + '/' + String(a.n));

describe('all answers in order', () => {
  it('sorts by the moment, not by the text of the time', () => {
    const india = lesson('phone/2026-12/27-0900-aaaaaa-1', 'aaaaaa-1', [{ at: '2026-12-27T09:00:00+05:30' }]);
    const london = lesson('laptop/2026-12/27-0400-bbbbbb-1', 'bbbbbb-1', [{ at: '2026-12-27T04:00:00+00:00' }]);
    const early = lesson('laptop/2026-12/27-0300-cccccc-1', 'cccccc-1', [{ at: '2026-12-27T03:00:00+00:00' }]);
    expect(numbers([london, india, early])).toEqual(['cccccc/1', 'aaaaaa/1', 'bbbbbb/1']);
    expect(numbers([early, india, london])).toEqual(['cccccc/1', 'aaaaaa/1', 'bbbbbb/1']);
  });
  it('settles equal moments by code and number', () => {
    const b = lesson('phone/2026-12/27-0900-bbbbbb-1', 'bbbbbb-1', [{ n: 2 }, { n: 1 }]);
    const a = lesson('laptop/2026-12/27-0900-aaaaaa-1', 'aaaaaa-1', [{ n: 1 }]);
    expect(numbers([b, a])).toEqual(['aaaaaa/1', 'bbbbbb/1', 'bbbbbb/2']);
  });
  it('counts the same answer in two files once, whichever is read first', () => {
    const one = lesson('phone/2026-12/27-0900-aaaaaa-1', 'aaaaaa-1', [{ n: 1, result: 'right' }]);
    const two = lesson('phone/2026-12/27-0910-aaaaaa-2', 'aaaaaa-2', [{ n: 1, result: 'not yet' }, { n: 2 }]);
    for (const entries of [[one, two], [two, one]]) {
      expect(collectAnswers(known(entries)).map((a) => [a.n, a.verdict])).toEqual([[1, 'right'], [2, 'right']]);
    }
  });
  it('puts lessons under an old name to the new one, over two steps too, and never runs in circles', () => {
    const entry = lesson('phone/2026-12/27-0900-aaaaaa-1', 'aaaaaa-1', [{}], { topic: 'new-p2x7mk' });
    expect(collectAnswers(known([entry], { renamed: { 'new-p2x7mk': 'x.y', 'x.y': 'net.dns' } }))[0]?.topic).toBe('net.dns');
    expect(collectAnswers(known([entry], { renamed: { 'new-p2x7mk': 'x.y', 'x.y': 'new-p2x7mk' } }))).toHaveLength(1);
  });
  it('names the model of the reply, not of the lesson', () => {
    const entry = lesson('phone/2026-12/27-0900-aaaaaa-1', 'aaaaaa-1', [{}, { tutor: { model: 'tutor-b', thinking: 'max' } }]);
    expect(collectAnswers(known([entry])).map((a) => a.model)).toEqual(['tutor-a', 'tutor-b']);
  });
});

describe('what counts after checks and corrections', () => {
  const day = '2026-12-27';
  it.each<[string, Line, Record<string, unknown>]>([
    ['nothing said about it', [day, 'A', 'then', 1, 'right'], { verdict: 'right', by: 'tutor', taken_back: false }],
    ['the check agrees', [day, 'A', 'then', 1, 'right', { look: 'agrees' }], { verdict: 'right', by: 'checked' }],
    ['the check disagrees with a yes', [day, 'A', 'then', 1, 'right', { look: 'disagrees' }], { verdict: 'not yet', by: 'checked', taken_back: true }],
    ['the check disagrees with a no', [day, 'A', 'then', 1, 'not yet', { look: 'disagrees' }], { verdict: 'none', forgiven: true }],
    ['the check is not sure', [day, 'A', 'then', 1, 'right', { look: 'not sure' }], { verdict: 'right', by: 'tutor' }],
    ['I say it was right', [day, 'A', 'then', 1, 'right', { look: 'disagrees', you: 'right' }], { verdict: 'right', by: 'you', taken_back: false }],
    ['I put it off', [day, 'A', 'then', 1, 'right', { look: 'disagrees', you: 'later' }], { verdict: 'not yet', taken_back: true }],
    ['the laptop voids it', [day, 'A', 'then', 1, 'not yet', { laptop: 'void' }], { verdict: 'none', forgiven: true }],
    ['the laptop says no after I said yes', [day, 'A', 'then', 1, 'right', { look: 'disagrees', you: 'right', laptop: 'not yet' }], { verdict: 'not yet', by: 'laptop', taken_back: true }],
    ['pasted and not judged', [day, 'A', 'then', 1, 'pasted', { where: 'chatgpt' }], { verdict: 'pasted', by: 'you' }],
    ['pasted and judged right', [day, 'A', 'then', 1, 'pasted', { where: 'chatgpt', look: 'agrees' }], { verdict: 'right', by: 'checked' }],
    ['pasted, wrong, explained there', [day, 'A', 'then', 1, 'pasted', { where: 'chatgpt', chat_app: 'explained', look: 'disagrees' }], { verdict: 'explained', by: 'checked' }],
    ['a wrong statement', [day, 'A', 'then', 1, 'right', { look: 'agrees', statement: 'sure' }], { verdict: 'right', statement_wrong: true }],
    ['a wrong statement I checked', [day, 'A', 'then', 1, 'right', { statement: 'sure', you_statement: 'right' }], { statement_wrong: false }],
    ['a reply that said too much', [day, 'A', 'first', 1, 'not yet', { gave_away: true }], { verdict: 'not yet', gave_away: true }],
    ['a question of mine', [day, 'A', 'first', 1, 'question'], { verdict: 'none', forgiven: false }],
  ])('%s', (_name, line, expected) => {
    expect(from(line)[0]).toMatchObject(expected);
  });
  it('the newest of two checks counts, and the newest of my two decisions', () => {
    const made = build({ name: '', answers: [[day, 'A', 'then', 1, 'right', { look: 'disagrees', you: 'right' }]], expect: {} });
    const look = made.entries.find((e) => e.file.kind === 'look');
    const settle = made.entries.find((e) => e.file.kind === 'settle');
    if (look?.file.kind !== 'look' || settle?.file.kind !== 'settle') throw new Error('build');
    const newer: AnyFile = { ...look.file, at: '2026-12-29T10:00:00+05:30', judged: [{ n: 1, marks: '1+ 2+', sure: true }] };
    const entries = made.entries.filter((e) => e !== settle);
    expect(collectAnswers(known([...entries, { path: 'laptop/2026-12/29-1000-' + newer.code, file: newer, old: false }]))[0]).toMatchObject({ verdict: 'right', by: 'checked' });
    const changedMind: AnyFile = { ...settle.file, code: 'mmmmmm', at: '2026-12-29T10:00:00+05:30', verdict: 'not yet' };
    expect(collectAnswers(known([...made.entries, { path: 'phone/2026-12/29-1000-mmmmmm', file: changedMind, old: false }]))[0]).toMatchObject({ verdict: 'not yet', by: 'you' });
  });
});

describe('corrections nobody has decided', () => {
  const day = '2026-12-27';
  const open = (...answers: Line[]) => {
    const made = build({ name: '', answers, expect: {} });
    return openCorrections({ ...made, renamed: {} });
  };
  it('lists the three kinds with both files', () => {
    const list = open([day, 'A', 'first', 1, 'right', { look: 'disagrees' }], [day, 'A', 'first', 1, 'not yet', { look: 'disagrees' }],
      [day, 'A', 'then', 1, 'right', { look: 'agrees', statement: 'sure' }]);
    expect(list.map((c) => c.kind).sort()).toEqual(['accepted', 'refused', 'statement']);
    expect(list[0]).toMatchObject({ topic: TOPIC, n: 1, put_off: false });
    expect(list.every((c) => c.look_path.endsWith('-look') && c.lesson_path.endsWith('-1'))).toBe(true);
    // Newest first
    expect(list[0]?.kind).toBe('statement');
  });
  it('leaves out what is decided, agreed on or not sure', () => {
    expect(open(
      [day, 'A', 'then', 1, 'right', { look: 'disagrees', you: 'right' }], [day, 'A', 'then', 1, 'right', { look: 'disagrees', laptop: 'not yet' }],
      [day, 'A', 'then', 1, 'right', { look: 'agrees' }], [day, 'A', 'then', 1, 'right', { look: 'not sure' }],
      [day, 'A', 'then', 1, 'right', { statement: 'sure', you_statement: 'right' }], [day, 'A', 'then', 1, 'pasted', { where: 'chatgpt', look: 'disagrees' }],
    )).toEqual([]);
  });
  it('keeps what I put off, and says so', () => {
    expect(open([day, 'A', 'then', 1, 'right', { look: 'disagrees', you: 'later' }])).toMatchObject([{ kind: 'accepted', put_off: true }]);
  });
  it('trusts a model again: the newer of the two changes counts, and only for that model and role', () => {
    const made = build({ name: '', answers: [[day, 'A', 'then', 1, 'right', {}]], distrust: { model: 'tutor-a', role: 'teach', on: '2027-01-01' }, expect: {} });
    const change = (code: string, at: string, what: 'trust' | 'distrust', model = 'tutor-a', role: 'teach' | 'check' = 'teach') => ({ path: 'phone/2027-01/x-' + code, old: false, file: { v: 1 as const, kind: 'change' as const, code, at: at + 'T10:00:00+05:30', do: what, model, role } });
    const bad = (...more: ReturnType<typeof change>[]) => collectAnswers({ ...made, entries: [...made.entries, ...more], renamed: {} }).map((a) => a.distrusted);
    expect(bad()).toEqual([true]);
    expect(bad(change('yyyyy2', '2027-01-05', 'trust'))).toEqual([false]);
    expect(bad(change('yyyyy2', '2027-01-05', 'trust', 'tutor-b'), change('yyyyy3', '2027-01-05', 'trust', 'tutor-a', 'check'))).toEqual([true]);
    expect(bad(change('yyyyy2', '2026-12-31', 'trust'))).toEqual([true]);
    expect(bad(change('yyyyy2', '2027-01-05', 'trust'), change('yyyyy4', '2027-01-06', 'distrust'))).toEqual([true]);
    expect(distrusted(made.entries)).toEqual([{ model: 'tutor-a', role: 'teach', until: Date.parse('2027-01-01T22:00:00+05:30') }]);
    expect(distrusted([...made.entries, change('yyyyy2', '2027-01-05', 'trust')])).toEqual([]);
  });
  it('forgets corrections of a checker I no longer trust', () => {
    const made = build({ name: '', answers: [[day, 'A', 'then', 1, 'right', { look: 'disagrees' }]], distrust: { model: 'checker-a', role: 'check', on: '2027-01-01' }, expect: {} });
    expect(openCorrections({ ...made, renamed: {} })).toEqual([]);
  });
});
