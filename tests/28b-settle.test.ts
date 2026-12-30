import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readSettled, readTutorTest } from '../src/core/schema.ts';
import type { AnyFile, LessonFile, ListFile, LookFile, Turn } from '../src/core/types.ts';
import { Stop } from '../tools/laptop/look.ts';
import { notes } from '../tools/laptop/notes.ts';
import { publish } from '../tools/laptop/publish.ts';
import { settle } from '../tools/laptop/settle.ts';
import { readCommand } from '../tools/phone.ts';
import starterData from '../data/starter.json';
import { Laptop } from './fakes/laptop.ts';

const question = (starterData as ListFile).topics[0]?.parts[0]?.first;
if (question === undefined) throw new Error('starter');
const plus = question.key.map((_, i) => String(i + 1) + '+').join(' ');
const minus = plus.replace('1+', '1-');
let laptop: Laptop;
beforeEach(() => { laptop = Laptop.started(); });
afterEach(() => { laptop.remove(); });

const file = (file: AnyFile, at: string) => ({ [`lessons/phone/${at.slice(0, 7)}/${at.slice(8, 10)}-${at.slice(11, 13)}${at.slice(14, 16)}-${file.code}.json`]: JSON.stringify(file) });
const AT = '2026-12-27T09:00:00+05:30';
const lesson = (code: string, turns: Partial<Turn>[], at = AT) => file({
  v: 1, kind: 'lesson', code, topic: 'start.numbers.floats', where: 'app', day: at.slice(0, 10), from: at, to: at, tutor: { model: 'tutor-a', thinking: 'high' },
  turns: turns.map((t, i) => ({ n: i + 1, at, asked: question.ask, said: 'my words ' + String(i + 1), reply: 'Yes: good.', question: 'first', key_id: question.key_id, try: 1, marks: plus, result: 'right', judged_by: 'tutor', ...t })),
} satisfies LessonFile, at);
const look = (code: string, more: Partial<LookFile>, at = '2026-12-27T10:00:00+05:30') => file({ v: 1, kind: 'look', code: code + '-look', at, lesson: code, by: { model: 'checker-a', thinking: 'high' }, judged: [], found: [], ...more }, at);


describe('settle', () => {
  const settled = () => { const read = readSettled(laptop.read('list/settled.json')); if (!read.ok) throw new Error(read.detail); return read.value.settled; };
  it('stores marks as a verdict of the laptop, and the case is closed', async () => {
    laptop.push({ ...lesson('bbbbb2-1', [{}, {}]), ...look('bbbbb2-1', { judged: [{ n: 1, marks: minus, sure: true }] }) });
    await settle(laptop.desk, { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: minus, 2: plus }, why: 'IEEE 754' });
    expect(settled()).toEqual([
      { at: '2026-12-28T09:30:00+05:30', lesson: 'bbbbb2', n: 1, what: 'answer', verdict: 'not yet', marks: minus, by: 'laptop', why: 'IEEE 754' },
      { at: '2026-12-28T09:30:00+05:30', lesson: 'bbbbb2', n: 2, what: 'answer', verdict: 'right', marks: plus, by: 'laptop', why: 'IEEE 754' }]);
    laptop.printed = [];
    await notes(laptop.desk);
    expect(laptop.text).not.toContain('correction');
    await publish(laptop.desk);
    expect(laptop.remote('list/settled.json')).toContain('IEEE 754');
  });
  it('an answer the tutor judged wrongly takes the place of a prepared one of its kind', async () => {
    laptop.push(lesson('bbbbb2-1', [{}]));
    await settle(laptop.desk, { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: minus }, why: 'x' });
    const read = readTutorTest(laptop.read('list/try-the-tutor.json'));
    if (!read.ok) throw new Error(read.detail);
    expect(read.value.answers).toHaveLength(60);
    expect(read.value.answers.find((a) => a.id === 'bbbbb2.1')).toMatchObject({ key_id: question.key_id, question: question.ask, said: 'my words 1', marks: minus, try: 1, nearly_right: true });
    const wrong = read.value.answers.filter((a) => /[-x?]/.test(a.marks));
    expect(wrong).toHaveLength(40);
    const own = read.value.answers;
    // The same case again replaces itself, not another one
    await settle(laptop.desk, { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: minus }, why: 'y' });
    const again = readTutorTest(laptop.read('list/try-the-tutor.json'));
    expect(again.ok && again.value.answers.filter((a) => a.id.startsWith('t')).length).toBe(59);
    expect(settled()).toHaveLength(2);
    expect(own).toHaveLength(60);
    // Later the laptop agrees with the tutor after all: the prepared answer comes back
    await settle(laptop.desk, { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: plus }, why: 'z' });
    const back = readTutorTest(laptop.read('list/try-the-tutor.json'));
    const prepared = readTutorTest(readFileSync('data/try-the-tutor.json', 'utf8'));
    if (!back.ok || !prepared.ok) throw new Error('test');
    expect(back.value.answers.map((a) => a.id).sort()).toEqual(prepared.value.answers.map((a) => a.id).sort());
  });
  it('a verdict that agrees with the tutor, a third try or a verdict without marks changes no test', async () => {
    laptop.push(lesson('bbbbb2-1', [{}, { try: 3 }, {}]));
    const before = laptop.read('list/try-the-tutor.json');
    await settle(laptop.desk, { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: plus, 2: minus, 3: 'void' }, why: 'x' });
    expect(laptop.read('list/try-the-tutor.json')).toBe(before);
    expect(settled().map((each) => [each.verdict, each.marks])).toEqual([['right', plus], ['not yet', minus], ['void', undefined]]);
  });
  it('a statement: no marks, and no example for the tutor', async () => {
    laptop.push(lesson('bbbbb2-1', [{ seems_wrong: true }]));
    await settle(laptop.desk, { lesson: 'bbbbb2', what: 'statement', verdicts: { 1: 'not yet' }, why: 'x' });
    expect(settled()).toMatchObject([{ what: 'statement', verdict: 'not yet' }]);
    laptop.printed = [];
    await notes(laptop.desk);
    expect(laptop.text).toContain('No open cases.');
  });
  it.each<[string, Parameters<typeof settle>[1], string]>([
    ['an unknown lesson', { lesson: 'zzzzz9', what: 'answer', verdicts: { 1: 'right' }, why: 'x' }, 'zzzzz9'], ['an unknown answer', { lesson: 'bbbbb2', what: 'answer', verdicts: { 9: 'right' }, why: 'x' }, '9'],
    ['marks for another number of points', { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: '1+' }, why: 'x' }, 'key points'],
    ['a word where marks are needed', { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: 'right' }, why: 'x' }, 'key points'], ['no reason', { lesson: 'bbbbb2', what: 'answer', verdicts: { 1: plus }, why: ' ' }, 'why'],
  ])('refuses %s and writes nothing', async (_name, input, says) => {
    laptop.push(lesson('bbbbb2-1', [{}]));
    const before = laptop.read('list/settled.json');
    const error: unknown = await settle(laptop.desk, input).then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(Stop);
    expect((error as Stop).message).toContain(says);
    expect(laptop.read('list/settled.json')).toBe(before);
  });
});

describe('the words in the terminal', () => {
  it('are read', () => {
    expect(readCommand(['publish'])).toEqual({ do: 'publish' });
    expect(readCommand(['settle', 'k3f9wt', '3=1+ 2+ 3- 4+', '4=right', '--why', 'OSTEP 23.2'])).toEqual({
      do: 'settle', input: { lesson: 'k3f9wt', what: 'answer', verdicts: { 3: '1+ 2+ 3- 4+', 4: 'right' }, why: 'OSTEP 23.2' } });
    expect(readCommand(['settle', 'k3f9wt', '3=not yet', '--statement', '--why', 'x'])).toMatchObject({ input: { what: 'statement', verdicts: { 3: 'not yet' } } });
  });
  it.each([[[]], [['push']], [['publish', 'now']], [['settle']], [['settle', 'k3f9wt', '3=good', '--why', 'x']], [['settle', 'k3f9wt', '3=right']], [['settle', '../x', '3=right', '--why', 'x']],
    [['settle', 'k3f9wt', '3=1+ 2-', '3=1+ 2+', '--why', 'x']], [['settle', 'k3f9wt', '3=1+', '--statement', '--why', 'x']], [['settle', 'k3f9wt', '0=right', '--why', 'x']], [['settle', 'k3f9wt', '3=right', '--why']]])('refuses %j', (words) => {
    expect(() => readCommand(words)).toThrow(Stop);
  });
});

describe('the program itself', () => {
  let home: string;
  beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'home-')); mkdirSync(join(home, '.config/next-topic'), { recursive: true }); });
  afterEach(() => { rmSync(home, { recursive: true, force: true }); });
  const run = (...words: string[]) => spawnSync(process.execPath, ['tools/phone.ts', ...words], { encoding: 'utf8', env: { ...process.env, HOME: home }, input: '' });
  const settings = (text: string) => { writeFileSync(join(home, '.config/next-topic/phone.json'), text); };
  it('starts with Node alone, and without a command it prints the commands and ends with 1', () => {
    const { status, stdout, stderr } = run();
    expect(stderr).toBe('');
    expect(status).toBe(1);
    expect(stdout).toContain('node tools/phone.ts publish');
  });
  it('says which file is missing or broken', () => {
    expect(run('notes').stdout).toContain('phone.json is missing');
    settings('{"data":"~/learning-sync"}');
    expect(run('notes').stdout).toMatch(/phone\.json can't be read \(data\)/);
  });
  it('check ends with 0 for a good list and with 1 for a bad one', () => {
    laptop.git(laptop.data, 'log', '-1');
    const { data, syllabus, dates } = laptop.desk.settings;
    settings(JSON.stringify({ data, syllabus, dates }));
    writeFileSync(join(home, '.config/next-topic/published.json'), JSON.stringify(laptop.remembered));
    expect(run('check')).toMatchObject({ status: 0, stdout: expect.stringContaining('Everything can be published.') as string });
    laptop.write('list/rules.txt', '');
    expect(run('check')).toMatchObject({ status: 1, stdout: expect.stringContaining('rules.txt: is empty') as string });
    expect(run('publish')).toMatchObject({ status: 1, stdout: expect.stringContaining('Nothing was published') as string });
  });
  it('a question that only the owner can answer stops it when nobody sits at the terminal', () => {
    const { data, syllabus, dates } = laptop.desk.settings;
    settings(JSON.stringify({ data, syllabus, dates }));
    writeFileSync(join(home, '.config/next-topic/published.json'), JSON.stringify(laptop.remembered));
    laptop.push(file({ v: 1, kind: 'change', code: 'aaaaa2', at: '2026-12-26T08:00:00+05:30', do: 'later', topic: 'start.net.loading', until: '2027-06-26' }, '2026-12-26T08:00:00+05:30'));
    laptop.write('list/order.txt', 'start.numbers.floats\n');
    const { status, stdout } = run('publish');
    expect(status).toBe(1);
    expect(stdout).toContain('Run this in your own terminal');
    expect(laptop.read('list/order.txt')).toBe('start.numbers.floats\n');
  });
});
