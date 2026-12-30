import { describe, expect, it } from 'vitest';
import { workOut } from '../src/app/knowledge.ts';
import type { Knowledge } from '../src/app/knowledge.ts';
import { pathOf } from '../src/core/ids.ts';
import type { AnyFile, Entry, LessonFile, ListFile, LookFile, ModelsFile, Turn } from '../src/core/types.ts';
import type { Gathered } from '../src/io/sync.ts';
import models from '../data/models.json';
import starterData from '../data/starter.json';

const starter = starterData as ListFile;
const [floats, tables] = starter.topics;
if (floats?.parts[0] === undefined || tables === undefined) throw new Error('starter');
const FIRST = floats.parts[0].first;
const TOPIC = floats.id;
const nothing: Gathered = { list: null, settled: null, syllabus: null, tutor_test: null, checker_test: null, entries: [], left_out: [] };
const entry = (file: AnyFile, old = false): Entry => ({ path: pathOf('phone', file), file, old });
let made = 0;
const lesson = (day: string, turns: Partial<Turn>[], more: Partial<LessonFile> = {}): LessonFile => {
  made += 1;
  const at = day + 'T09:00:00+05:30';
  return {
    v: 1, kind: 'lesson', code: 'aaaaa' + '23456789abcdefgh'.charAt(made % 16) + '-1', topic: TOPIC, where: 'app', day, from: at, to: at,
    turns: turns.map((t, i) => ({ n: i + 1, at, asked: 'Q', said: 'x', reply: 'r', question: 'first', key_id: FIRST.key_id, try: 1, result: 'right', judged_by: 'tutor', ...t })), ...more };
};
const look = (of: LessonFile, judged: number[]): LookFile => ({
  v: 1, kind: 'look', code: of.code + '-look', at: of.day + 'T10:00:00+05:30', lesson: of.code, by: { model: 'm', thinking: 'high' }, judged: judged.map((n) => ({ n, marks: '1+ 2+ 3+', sure: true })), found: [] });
const work = (files: AnyFile[], more: Partial<Gathered> = {}): Knowledge => workOut({ ...nothing, entries: files.map((f) => entry(f)), ...more }, starter, models as ModelsFile);
const miss = (said: string): Partial<Turn> => ({ said, marks: '1x 2- 3-', result: 'not yet' });

describe('what the app knows, worked out from all files', () => {
  it('before anything is there: the three topics that come with the app', () => {
    const k = work([]);
    expect(k.list.order).toEqual(starter.order);
    expect(k).toMatchObject({ last_lesson: null, earlier: {}, explained: {}, unchecked: [], corrections: [] });
    expect([k.rules, k.draft, k.look]).toEqual([starter.rules, starter.draft, starter.look]);
    expect(k.codes.size).toBe(0);
    expect(k.settings.teach).toEqual((models as ModelsFile).teach);
  });
  it('a published list takes its place, and an empty text is filled from the app', () => {
    const list: ListFile = { ...starter, order: [tables.id], topics: [tables], rules: 'new rules', look: '' };
    const k = work([], { list });
    expect(k.list.order).toEqual([tables.id]);
    expect([k.rules, k.look]).toEqual(['new rules', starter.look]);
    expect(k.source).toBe(list);
  });
  it('knows every code and the last day', () => {
    const one = lesson('2026-12-20', [{}]);
    const late = lesson('2026-12-26', [{}]);
    const k = work([late, one, look(one, [1]), { v: 1, kind: 'change', code: 'zzzzz2', at: '2026-12-27T09:00:00+05:30', do: 'later', topic: TOPIC, until: '2027-01-01' }]);
    expect([...k.codes].sort()).toEqual([one.code.slice(0, 6), late.code.slice(0, 6), 'zzzzz2'].sort());
    expect(k.last_lesson).toBe('2026-12-26');
  });
  it('wrong ideas: newest first, gone once the question was right on a later day', () => {
    const files = [lesson('2026-12-01', [miss('oldest')]), lesson('2026-12-03', [miss('newer')]), lesson('2026-12-04', [{ said: 'gap', marks: '1- 2+ 3+', result: 'not yet' }])];
    expect(work(files).earlier).toEqual({ [TOPIC]: [{ on: '2026-12-03', said: 'newer' }, { on: '2026-12-01', said: 'oldest' }] });
    // Right on the same day doesn't settle it, right on a later one does
    expect(work([...files, lesson('2026-12-03', [{}])]).earlier[TOPIC]).toEqual([{ on: '2026-12-03', said: 'newer' }]);
    expect(work([...files, lesson('2026-12-05', [{}])]).earlier[TOPIC]).toBeUndefined();
  });
  it('a reworded question is the same one, and a renamed topic too', () => {
    const list: ListFile = { ...starter, renamed: { 'old.name': TOPIC }, topics: starter.topics.map((t) => (t.id === TOPIC ? { ...t, parts: t.parts.map((p, i) => (i === 0 ? { ...p, first: { ...p.first, was: { aaaaaa: 'reworded' as const, bbbbbb: 'wrong' as const } } } : p)) } : t)) };
    const files = [lesson('2026-12-01', [{ ...miss('then'), key_id: 'aaaaaa' }], { topic: 'old.name' }), lesson('2026-12-02', [{ ...miss('of no use'), key_id: 'bbbbbb' }])];
    expect(work(files, { list }).earlier).toEqual({ [TOPIC]: [{ on: '2026-12-01', said: 'then' }] });
    expect(work([...files, lesson('2026-12-05', [{}])], { list }).earlier).toEqual({});
  });
  it('the explanation that didn\'t help, by its first sentence', () => {
    const files = [
      lesson('2026-12-01', [{ said: '', reply: 'Old one. More.', result: 'explained' }]), lesson('2026-12-02', [{ said: '', reply: 'Both read one page. Then it splits.', result: 'explained' }]),
      lesson('2026-12-03', [{ said: '', reply: '', result: 'explained' }])];
    expect(work(files).explained).toEqual({ [FIRST.key_id]: 'Both read one page.' });
    const { key_id: _none, ...again } = lesson('2026-12-04', [{ question: 'again', points: [FIRST.key_id + '.1'], said: '', reply: 'Newest! x', result: 'explained' }]).turns[0] ?? {};
    expect(work([...files, lesson('2026-12-04', [{ ...again, key_id: undefined as never }])]).explained).toEqual({ [FIRST.key_id]: 'Newest!' });
  });
  it('lessons that wait for a second look: only own ones, only with something to judge, oldest first', () => {
    const waits = lesson('2026-12-02', [{}, {}]);
    const older = lesson('2026-12-01', [{}]);
    const half = lesson('2026-12-03', [{}, {}]);
    const done = lesson('2026-12-04', [{}]);
    const only_talk = lesson('2026-12-05', [{ result: 'question' }]);
    const cards = lesson('2026-12-05', [{ result: 'got it' }], { where: 'memory' });
    const pasted = lesson('2026-12-06', [{ result: 'pasted' }], { where: 'chatgpt' });
    const k = work([waits, older, half, look(half, [1]), done, look(done, [1]), only_talk, cards, pasted]);
    expect(k.unchecked.map((u) => u.path)).toEqual([older, waits, half, pasted].map((f) => pathOf('phone', f)));
    // What the weekly step has worked in is done
    expect(workOut({ ...nothing, entries: [entry(waits, true)] }, starter, models as ModelsFile).unchecked).toEqual([]);
  });
  it('is fast enough for years of lessons', () => {
    const files = Array.from({ length: 12_000 }, (_, i) => {
      const at = `${String(2027 + (i % 3))}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}T09:${String(i % 60).padStart(2, '0')}:00+05:30`;
      return { ...lesson(at.slice(0, 10), Array.from({ length: 6 }, () => (i % 5 === 0 ? miss('x') : {}))), code: 'b' + (i + 700_000).toString(27).replace(/./g, (c) => '23456789abcdefghjkmnpqrstuvw'.charAt(parseInt(c, 27))).padStart(5, '2') + '-1', from: at, to: at };
    });
    const entries = files.map((f) => entry(f, true));
    const from = performance.now();
    workOut({ ...nothing, entries }, starter, models as ModelsFile);
    expect(performance.now() - from).toBeLessThan(4000);
  }, 30_000);
});
