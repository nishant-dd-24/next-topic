import { describe, expect, it } from 'vitest';
import { workOut } from '../src/app/knowledge.ts';
import { monthPage, months, notebook, searchNotebook, searchTopics, subjects, topicPage } from '../src/app/pages.ts';
import type { Known } from '../src/app/pages.ts';
import type { AnyFile, Entry, LessonFile, ListFile, ModelsFile, SettledEntry, SyllabusFile, Turn } from '../src/core/types.ts';
import models from '../data/models.json';
import starterData from '../data/starter.json';
import { madeUpTopic } from './build.ts';

const topic = { ...madeUpTopic(['A', 'B'], 'a.one'), title: 'Paging', subject: 'Memory', needs: ['m.tables', 'm.caches'] };
const list: ListFile = { v: 1, built: '2026-12-27T08:00:00+05:30', rules: '', draft: '', look: '', order: ['a.one', 'm.tables'], renamed: {}, confirmed: { 'm.caches': { on: '2026-12-20', due: '2027-01-03', met: true } },
  topics: [topic, { ...madeUpTopic(['T'], 'm.tables'), title: 'Page tables', subject: 'Memory' }], own: { 'a.one': { note: 'for work' } } };
const syllabus: SyllabusFile = { v: 1, topics: [
  ['m.bits', 'Bits', 'Basics', []], ['m.tables', 'Page tables', 'Memory', ['m.bits']], ['m.caches', 'Caches', 'Memory', []], ['a.one', 'Paging', 'Memory', ['m.tables', 'm.caches']], ['z.swap', 'Swapping pages out', 'Memory', ['a.one']]] };
const id = (which: 'first' | 'then') => topic.parts[0]?.[which].key_id ?? '';
const turn = (n: number, minute: number, more: Partial<Turn>): Turn => ({ n, at: `2026-12-28T09:${String(minute).padStart(2, '0')}:00+05:30`, asked: 'Question ' + String(n), said: 'Said ' + String(n), reply: 'Reply ' + String(n), question: 'first', key_id: id('first'), try: 1, marks: '1+ 2+', result: 'right', judged_by: 'tutor', ...more });
const put = (file: AnyFile, at: string): Entry => ({ path: `phone/${at.slice(0, 7)}/${at.slice(8, 10)}-${at.slice(11, 13)}${at.slice(14, 16)}-${file.code}`, file, old: false });
const lesson = (code: string, turns: Turn[], more: Partial<LessonFile> = {}): Entry => {
  const from = turns[0]?.at ?? '';
  return put({ v: 1, kind: 'lesson', code, topic: 'a.one', where: 'app', day: from.slice(0, 10), from, to: turns.at(-1)?.at ?? from, tutor: { model: 'tutor-a', thinking: 'high' }, turns, used: { teach: { in: 1, out: 1, usd: 0.01, estimated: false } }, ...more }, from);
};
const know = (entries: Entry[], settled: SettledEntry[] = []): Known => ({ entries, settled, syllabus,
  knowledge: workOut({ list, settled: { v: 1, settled }, syllabus, tutor_test: null, checker_test: null, entries, left_out: [] }, starterData as ListFile, models as ModelsFile) });
const day = [
  lesson('aaaaa2-1', [
    turn(1, 0, {}), turn(2, 4, { question: 'then', key_id: id('then'), result: 'not yet', marks: '1+ 2-' }), turn(3, 5, { question: 'then', key_id: id('then'), try: 2 }),
    turn(4, 6, { question: 'topic', result: 'said back', said: 'It moves pages.', marks: undefined as never, key_id: undefined as never, try: undefined as never }), turn(5, 40, { result: 'question', seems_wrong: true })]),
  put({ v: 1, kind: 'look', code: 'aaaaa2-1-look', at: '2026-12-28T09:50:00+05:30', lesson: 'aaaaa2-1', by: { model: 'c', thinking: 'high' }, judged: [{ n: 1, marks: '1+ 2-', sure: true }, { n: 2, marks: '1+ 2+', sure: true }], found: [] }, '2026-12-28T09:50:00+05:30'),
];

describe('the notebook', () => {
  it('has every answer, newest first, with the word that counts now', () => {
    const page = notebook(know(day), '2026-12');
    expect(page.map((e) => [e.n, e.stands])).toEqual([[5, 'question'], [4, 'said back'], [3, 'right'], [2, 'counted again'], [1, 'taken back']]);
    expect(page[0]).toMatchObject({ seems_wrong: true, title: 'Paging', topic: 'a.one', model: 'tutor-a', said: 'Said 5' });
    expect(page.map((e) => [e.n, e.alone])).toEqual([[5, false], [4, false], [3, true], [2, false], [1, true]]);
    const hinted = notebook(know([lesson('ccccc2-1', [turn(1, 0, { result: 'not yet', marks: '1+ 2-', then_shown: 'hint' }), turn(2, 1, { try: 3 })])]), '2026-12');
    expect(hinted.map((e) => e.alone)).toEqual([false, false]);
    expect(months(know(day))).toEqual(['2026-12']);
    expect(notebook(know(day), '2026-11')).toEqual([]);
  });
  it('a text that isn\'t here is missing, not empty, and the same answer never stands there twice', () => {
    const bare = day.map((e): Entry => (e.file.kind === 'lesson' ? { ...e, old: true, file: { ...e.file, turns: e.file.turns.map(({ asked: _a, said: _s, reply: _r, ...rest }) => rest) } } : e));
    expect(notebook(know(bare), '2026-12')[0]).toMatchObject({ said: null, asked: null, reply: null });
    const both = notebook(know([...bare, ...day]), '2026-12');
    expect(both).toHaveLength(5);
    expect(both[0]?.said).toBe('Said 5');
  });
  it('pasted answers wait for a judgement', () => {
    const pasted = lesson('bbbbb2-1', [turn(1, 0, { result: 'pasted', judged_by: 'you' })], { where: 'chatgpt' });
    expect(notebook(know([pasted]), '2026-12')[0]?.stands).toBe('not judged yet');
  });
  it('is searched by all words, in any order and any case', () => {
    const page = notebook(know(day), '2026-12');
    expect(searchNotebook(page, 'PAGES moves').map((e) => e.n)).toEqual([4]);
    expect(searchNotebook(page, 'paging').map((e) => e.n)).toEqual([5, 4, 3, 2, 1]);
    expect(searchNotebook(page, 'pages nothing')).toEqual([]);
    expect(searchNotebook(page, ' ')).toHaveLength(5);
  });
});

describe('the topic page', () => {
  it('shows each part, but never the name of one that isn\'t done', () => {
    const page = topicPage(know(day), 'a.one');
    expect(page).toMatchObject({ title: 'Paging', subject: 'Memory', note: 'for work', checked: true, on_list: true, sentence: 'It moves pages.' });
    expect(page?.parts.map((p) => [p.name, p.state === null])).toEqual([['A', false], [null, true]]);
    const begun = topicPage(know([lesson('ccccc2-1', [turn(1, 0, { result: 'not yet', marks: '1+ 2-' })])]), 'a.one');
    expect(begun?.parts.map((p) => [p.name, p.state === null])).toEqual([[null, false], [null, true]]);
    expect(page?.needs).toEqual([{ id: 'm.tables', title: 'Page tables', standing: 'unknown' }, { id: 'm.caches', title: 'Caches', standing: 'known' }]);
    expect(page?.leads_to).toEqual([{ id: 'z.swap', title: 'Swapping pages out' }]);
    expect(page?.corrections.map((c) => c.kind).sort()).toEqual(['accepted', 'refused']);
  });
  it('names a part that is done, with the tutor and the level that judged it', () => {
    const page = topicPage(know([lesson('ccccc2-1', [turn(1, 0, { about: 'A' }), turn(2, 4, { about: 'A', question: 'then', key_id: id('then'), tutor: { model: 'tutor-b', thinking: 'xhigh' } })])]), 'a.one');
    expect(page?.parts[0]).toMatchObject({ name: 'A', state: { ends_as: 'without help' }, judged: { model: 'tutor-b', thinking: 'xhigh' } });
    expect(page?.parts[1]).toEqual({ name: null, state: null, judged: null });
  });
  it('works for a topic of the syllabus that isn\'t on the list, and says no to an unknown one', () => {
    expect(topicPage(know([]), 'z.swap')).toMatchObject({ title: 'Swapping pages out', on_list: false, parts: [], sentence: null });
    expect(topicPage(know([]), 'no.such')).toBeNull();
  });
});

describe('the month', () => {
  it('counts the time spent, without long gaps', () => {
    // 09:00 to 09:06, then 34 minutes away
    expect(monthPage(know(day), '2026-12').minutes).toEqual([{ subject: 'Memory', minutes: 6 }]);
    expect(monthPage(know(day), '2026-12')).toMatchObject({ total: 6, longest: 6 });
    expect(monthPage(know([]), '2026-12')).toEqual({ month: '2026-12', total: 0, longest: 0, minutes: [], ready_for_level: [] });
  });
  it('the longest sitting goes over topics, and an hour away ends it', () => {
    const other = lesson('ddddd2-1', [turn(1, 45, { key_id: 'aaaaaaaa' }), turn(2, 52, { key_id: 'aaaaaaaa' })], { topic: 'm.tables' });
    const late = lesson('eeeee2-1', [turn(1, 0, { at: '2026-12-28T12:00:00+05:30' }), turn(2, 0, { at: '2026-12-28T12:09:00+05:30' })]);
    // 09:00 to 09:06, one answer at 09:40, 09:45 to 09:52, then 12:00 to 12:09
    expect(monthPage(know([...day, other, late]), '2026-12')).toMatchObject({ total: 22, longest: 18 });
  });
  it('names what is ready for the laptop: every part done, each with a second look or the laptop agreeing', () => {
    const good = (code: string, part: 0 | 1, minute: number) => lesson(code, [
      turn(1, minute, { key_id: topic.parts[part]?.first.key_id ?? '' }), turn(2, minute + 1, { question: 'then', key_id: topic.parts[part]?.then.key_id ?? '' })]);
    expect(monthPage(know([good('ccccc2-1', 0, 0)]), '2026-12').ready_for_level).toEqual([]);
    const agrees = (code: string, at: string) => put({ v: 1, kind: 'look', code: code + '-look', at, lesson: code, by: { model: 'c', thinking: 'high' }, judged: [{ n: 1, marks: '1+ 2+', sure: true }, { n: 2, marks: '1+ 2+', sure: true }], found: [] }, at);
    const both = [good('ccccc2-1', 0, 0), good('ccccc3-1', 1, 10)];
    expect(monthPage(know(both), '2026-12').ready_for_level).toEqual([]);
    expect(monthPage(know([...both, agrees('ccccc2-1', '2026-12-28T09:50:00+05:30')]), '2026-12').ready_for_level).toEqual([]);
    expect(monthPage(know([...both, agrees('ccccc2-1', '2026-12-28T09:50:00+05:30'), agrees('ccccc3-1', '2026-12-28T09:51:00+05:30')]), '2026-12').ready_for_level).toEqual([{ id: 'a.one', title: 'Paging' }]);
  });
});

describe('finding topics', () => {
  it('by subject, in the order of the syllabus', () => {
    const all = subjects(know(day));
    expect(all.map((s) => [s.name, s.topics.length])).toEqual([['Basics', 1], ['Memory', 4]]);
    expect(all[1]?.topics[2]).toEqual({ id: 'a.one', title: 'Paging', standing: 'open', on_list: true });
  });
  it('by a few letters', () => {
    const known = know([]);
    // Titles that begin with it come first, each group in the order of the syllabus
    expect(searchTopics(known, 'pag').map((t) => t.id)).toEqual(['m.tables', 'a.one', 'z.swap']);
    expect(searchTopics(known, 'out swap')).toEqual([{ id: 'z.swap', title: 'Swapping pages out', subject: 'Memory', on_list: false }]);
    expect(searchTopics(known, '')).toEqual([]);
  });
});
