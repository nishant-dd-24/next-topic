import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LessonFile, ListFile } from '../src/core/types.ts';
import { looksLikeId, readGround } from '../tools/laptop/list.ts';
import type { Ground } from '../tools/laptop/list.ts';
import { Laptop } from './fakes/laptop.ts';

let laptop: Laptop;
beforeEach(() => { laptop = Laptop.started(); });
afterEach(() => { laptop.remove(); });
const ground = (): Promise<Ground> => readGround(laptop.desk, laptop.remoteHead());
const topicText = (id: string, more: Partial<Record<'title' | 'needs' | 'checked' | 'formerly', string>> = {}) =>
  `id: ${id}\ntitle: ${more.title ?? 'A title'}\nsubject: Names\nneeds: ${more.needs ?? ''}\nchecked: ${more.checked ?? 'no'}\n` + (more.formerly === undefined ? '' : `formerly: ${more.formerly}\n`);
const lesson = (code: string, turns = 1, time = '0700'): Record<string, string> => {
  const at = `2026-12-28T${time.slice(0, 2)}:${time.slice(2)}:00+05:30`;
  const file: LessonFile = { v: 1, kind: 'lesson', code, topic: 'start.data.hashtable', where: 'app', day: '2026-12-28', from: at, to: at,
    turns: Array.from({ length: turns }, (_, i) => ({ n: i + 1, at, asked: 'q', said: 'words', reply: 'Yes.', question: 'first' as const, key_id: '008645', try: 1 as const, marks: '1+', result: 'right' as const, judged_by: 'tutor' as const })) };
  return { [`lessons/phone/2026-12/28-${time}-${code}.json`]: JSON.stringify(file) };
};

describe('a good list', () => {
  it('is read whole', async () => {
    const all = await ground();
    expect(all.problems).toEqual([]);
    expect(all.notices).toEqual([]);
    expect(all.order).toEqual(['start.numbers.floats', 'start.data.hashtable', 'start.net.loading']);
    expect([...all.files.keys()].sort()).toEqual(['start.data.hashtable', 'start.net.loading', 'start.numbers.floats']);
    expect(all.files.get('start.net.loading')?.source).toBe('2026-12-27, comes with the app');
    expect(all.rows).toEqual([['net.dns.lookup', 'Name lookup', 'Names', []], ['net.dns.caching', 'DNS caching', 'Names', ['net.dns.lookup']]]);
    expect(all.confirmed).toEqual({ 'start.net.loading': { on: '2026-12-20', due: '2027-01-03', met: true } });
    expect(all.published?.order).toEqual(all.order);
    expect(all.rules).toBe(laptop.read('list/rules.txt'));
    expect(all.tutor?.answers).toHaveLength(60);
    expect(all).toMatchObject({ settled: [], renamed: {}, entries: [], left_out: [] });
  });
  it('line ends of Windows make no difference', async () => {
    for (const name of ['rules.txt', 'order.txt', 'topics/start.net.loading.md']) laptop.write('list/' + name, laptop.read('list/' + name).replaceAll('\n', '\r\n'));
    const all = await ground();
    expect(all.problems).toEqual([]);
    expect(all.rules).not.toContain('\r');
  });
  it('what was published is read from the published commit, not from the folder', async () => {
    const commit = laptop.remoteHead();
    laptop.write('list/app.json', JSON.stringify({ ...(JSON.parse(laptop.read('list/app.json')) as ListFile), order: [] }));
    laptop.write('list/history/2026-12.json', '{"v":1,"month":"2026-12","files":[{"path":"phone/2026-12/28-0700-bbbbb2-1","kind":"lesson","code":"bbbbb2-1"}]}');
    for (const [path, text] of Object.entries(lesson('bbbbb2-1'))) laptop.write(path, text);
    const all = await readGround(laptop.desk, commit);
    expect(all.published?.order).toHaveLength(3);
    expect(all.entries.map(({ old }) => old)).toEqual([false]);
  });
  it('before the first time nothing is published', async () => {
    const first = laptop.git(laptop.data, 'rev-list', '--max-parents=0', 'HEAD').trim();
    const all = await readGround(laptop.desk, first);
    expect(all.published).toBeNull();
    expect(all.problems).toEqual([]);
  });
});

describe('lines of order.txt', () => {
  it.each([['net.dns.lookup', true], ['new-aaaaa2', true], ['x86-64.registers', true], ['How a lock works', false], ['recursion', false], ['tail-calls', false], ['Node.js', false]])('%s looks like an id: %s', (line, yes) => {
    expect(looksLikeId(line)).toBe(yes);
  });
  it('ids of topic files, ids of the syllabus and own words are fine', async () => {
    laptop.write('list/order.txt', 'start.numbers.floats\nnet.dns.caching\nHow a lock works\nrecursion\n');
    const all = await ground();
    expect(all.problems).toEqual([]);
    expect(all.order).toEqual(['start.numbers.floats', 'net.dns.caching', 'How a lock works', 'recursion']);
  });
  it.each<[string, string, string]>([
    ['an unknown id', 'no.such.topic\n', 'no.such.topic names no topic'], ['a code without a file', 'new-aaaaa2\n', 'new-aaaaa2 names no topic'],
    ['a line twice', 'recursion\nrecursion\n', 'recursion'], ['long own words', 'why '.repeat(31) + '\n', 'longer than 120 characters'],
  ])('%s is a problem', async (_name, text, says) => {
    laptop.write('list/order.txt', text);
    const { problems } = await ground();
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^order\.txt: /);
    expect(problems[0]).toContain(says);
  });
  it('a topic with questions whose file is gone: fine without its line, a problem with it', async () => {
    laptop.delete('list/topics/start.net.loading.md');
    laptop.write('list/order.txt', 'net.dns.lookup\n');
    expect((await ground()).problems).toEqual([]);
    laptop.write('list/order.txt', 'start.net.loading\n');
    expect((await ground()).problems).toEqual(['order.txt: start.net.loading is on the list, but topics/start.net.loading.md is gone']);
  });
});

describe('names that changed', () => {
  const rename = (from: string, to: string) => {
    laptop.write(`list/topics/${to}.md`, laptop.read(`list/topics/${from}.md`).replace('id: ' + from, 'id: ' + to).replace(/(checked: .*\n)/, `$1formerly: ${from}\n`));
    laptop.delete(`list/topics/${from}.md`);
  };
  it('the old name in order.txt means the new one, and the questions are compared with those of the old one', async () => {
    rename('start.net.loading', 'net.dns.lookup');
    expect(await ground()).toMatchObject({ problems: [], renamed: { 'start.net.loading': 'net.dns.lookup' }, order: ['start.numbers.floats', 'start.data.hashtable', 'net.dns.lookup'] });
    laptop.write('list/topics/net.dns.lookup.md', laptop.read('list/topics/net.dns.lookup.md').replace(/\nkey: /, '\nkey: something else; '));
    expect((await ground()).problems.join('\n')).toContain('was:');
  });
  it('a name that changed twice leads straight to the present one', async () => {
    const app = JSON.parse(laptop.read('list/app.json')) as ListFile;
    laptop.write('list/app.json', JSON.stringify({ ...app, renamed: { 'new-aaaaa2': 'start.net.loading' } }));
    laptop.commit();
    rename('start.net.loading', 'net.dns.lookup');
    expect((await ground()).renamed).toEqual({ 'new-aaaaa2': 'net.dns.lookup', 'start.net.loading': 'net.dns.lookup' });
  });
  it.each<[string, () => void]>([
    ['names a topic that is still there', () => { laptop.write('list/topics/net.dns.lookup.md', topicText('net.dns.lookup', { formerly: 'start.net.loading' })); }],
    ['names itself', () => { laptop.write('list/topics/net.dns.lookup.md', topicText('net.dns.lookup', { formerly: 'net.dns.lookup' })); }],
    ['stands in two files', () => { for (const id of ['net.dns.lookup', 'net.dns.caching']) laptop.write(`list/topics/${id}.md`, topicText(id, { formerly: 'new-aaaaa2' })); }],
  ])('formerly %s: a problem', async (_name, spoil) => {
    spoil();
    const { problems } = await ground();
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^topics\/net\.dns\./);
  });
  it('the old and the new name both in order.txt', async () => {
    rename('start.net.loading', 'net.dns.lookup');
    laptop.write('list/order.txt', 'start.net.loading\nnet.dns.lookup\n');
    expect((await ground()).problems).toEqual(['order.txt: net.dns.lookup stands here twice, once under an old name']);
  });
});

describe('what is wrong is named, all of it at once', () => {
  it.each<[string, () => void, string]>([
    ['a broken topic file', () => { laptop.write('list/topics/start.net.loading.md', 'id: start.net.loading\n'); }, 'topics/start.net.loading.md: line '],
    ['a topic file under another name', () => { laptop.write('list/topics/net.dns.caching.md', topicText('net.dns.lookup')); }, 'topics/net.dns.caching.md: must be called net.dns.lookup.md'],
    ['a changed key point without a was line', () => { laptop.write('list/topics/start.net.loading.md', laptop.read('list/topics/start.net.loading.md').replace(/\nkey: /, '\nkey: something else; ')); }, 'was:'],
    ['checked without questions', () => { laptop.write('list/topics/net.dns.lookup.md', topicText('net.dns.lookup', { checked: '2026-12-27, a book' })); }, 'there are no questions'],
    ['empty rules', () => { laptop.write('list/rules.txt', '\n'); }, 'rules.txt: is empty'],
    ['rules that are too long', () => { laptop.write('list/rules.txt', 'x'.repeat(20_001)); }, 'rules.txt: is longer than 20,000 characters'],
    ['a missing file', () => { laptop.delete('list/settled.json'); }, 'settled.json: is missing'],
    ['a spoiled test of the tutor', () => { laptop.write('list/try-the-tutor.json', '{"v":1,"answers":[]}'); }, 'try-the-tutor.json: can\'t be read'],
    ['a spoiled test of the checker', () => { laptop.write('list/try-the-checker.json', '{'); }, 'try-the-checker.json: can\'t be read'],
    ['a file that doesn\'t belong there', () => { laptop.write('list/.env', 'KEY=1'); }, '> .env'],
    ['dates that make no sense', () => { laptop.confirmed = { 'start.net.loading': { on: 'soon' } }; }, 'dates: '],
    ['dates that end before they begin', () => { laptop.confirmed = { 'start.net.loading': { on: '2026-12-20', due: '2026-12-19', met: true } }; }, 'dates: '],
    ['a syllabus table with other columns', () => { writeFileSync(laptop.desk.settings.syllabus, 'id\tname\n'); }, 'syllabus: '],
  ])('%s', async (_name, spoil, says) => {
    spoil();
    const { problems } = await ground();
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(says);
  });
  it('no table and no program for the dates: two problems, no crash', async () => {
    laptop.delete('../index.tsv');
    const desk = { ...laptop.desk, settings: { ...laptop.desk.settings, dates: ['/no/such/program'] } };
    expect((await readGround(desk, laptop.remoteHead())).problems.map((each) => each.split(':')[0])).toEqual(['syllabus', 'dates']);
  });
  it('a topic it needs that doesn\'t exist is worth a look, but no problem', async () => {
    laptop.write('list/topics/net.dns.lookup.md', topicText('net.dns.lookup', { needs: 'net.dns.caching no.such.topic' }));
    const all = await ground();
    expect(all.problems).toEqual([]);
    expect(all.notices).toEqual(['topics/net.dns.lookup.md: "needs:" names no.such.topic, and there is no such topic']);
  });
});

describe('the lessons', () => {
  const history = (paths: string[]) => { laptop.write('list/history/2026-12.json', JSON.stringify({ v: 1, month: '2026-12', files: paths.map((path) => ({ path, kind: 'lesson', code: path.slice(21) })) })); laptop.commit(); };
  it('new ones and old ones, all with their texts', async () => {
    for (const [path, text] of Object.entries({ ...lesson('bbbbb2-1'), ...lesson('bbbbb3-1', 1, '0701') })) laptop.write(path, text);
    history(['phone/2026-12/28-0700-bbbbb2-1']);
    const { entries, left_out } = await ground();
    expect(entries.map(({ path, old }) => [path, old])).toEqual([['phone/2026-12/28-0700-bbbbb2-1', true], ['phone/2026-12/28-0701-bbbbb3-1', false]]);
    expect(entries[0]?.file).toMatchObject({ turns: [{ said: 'words' }] });
    expect(left_out).toEqual([]);
  });
  it('one that can\'t be read is left out and named', async () => {
    laptop.write('lessons/phone/2026-12/28-0700-bbbbb2-1.json', '{"v":2,"kind":"new"}');
    laptop.write('lessons/phone/2027-03/01-0700-bbbbb3-1.json', JSON.stringify({ ...(JSON.parse(Object.values(lesson('bbbbb3-1'))[0] ?? '') as LessonFile), from: '2027-03-01T07:00:00+05:30' }));
    const { entries, left_out, problems } = await ground();
    expect(entries).toEqual([]);
    expect(problems).toEqual([]);
    expect(left_out).toEqual([expect.stringMatching(/^phone\/2026-12\/28-0700-bbbbb2-1 \(FILE_NEWER/), expect.stringMatching(/^phone\/2027-03\/01-0700-bbbbb3-1 \(FILE_FUTURE/)]);
  });
  it('one that was read before and can\'t be read now is a problem, because the history would lose it', async () => {
    laptop.write('lessons/phone/2026-12/28-0700-bbbbb2-1.json', '{"v":2}');
    history(['phone/2026-12/28-0700-bbbbb2-1']);
    expect((await ground()).problems.join('\n')).toContain('lessons/phone/2026-12/28-0700-bbbbb2-1.json: was read before');
  });
  it('a second file with an answer that exists already is worth a look', async () => {
    for (const [path, text] of Object.entries({ ...lesson('bbbbb2-1', 2), ...lesson('bbbbb2-2', 1, '0701') })) laptop.write(path, text);
    expect((await ground()).notices).toEqual(['phone/2026-12/28-0701-bbbbb2-2: answer 1 of bbbbb2 is in phone/2026-12/28-0700-bbbbb2-1 already']);
  });
});
