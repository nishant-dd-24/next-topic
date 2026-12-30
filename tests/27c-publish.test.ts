import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readHistory, readList, readSettled, readSyllabus } from '../src/core/schema.ts';
import type { Change, LessonFile, ListFile } from '../src/core/types.ts';
import { Stop } from '../tools/laptop/look.ts';
import { begin, check, publish } from '../tools/laptop/publish.ts';
import { Laptop } from './fakes/laptop.ts';

// begin runs once, and every test gets a copy of what it made
let first: Laptop;
let laptop: Laptop;
beforeAll(async () => { first = new Laptop(); await begin(first.desk); });
afterAll(() => { first.remove(); });
beforeEach(() => { laptop = new Laptop(first.root); });
afterEach(() => { laptop.remove(); });

const app = (): ListFile => {
  const read = readList(laptop.remote('list/app.json'));
  if (!read.ok) throw new Error(read.detail);
  return read.value;
};
const change = (code: string, minute: number, what: Change) => {
  const at = `2026-12-28T08:${String(minute).padStart(2, '0')}:00+05:30`;
  return { [`lessons/phone/2026-12/28-08${String(minute).padStart(2, '0')}-${code}.json`]: JSON.stringify({ v: 1, kind: 'change', code, at, ...what }) };
};
const lesson = (code: string, topic = 'start.data.hashtable'): Record<string, string> => {
  const at = '2026-12-28T07:00:00+05:30';
  const file: LessonFile = { v: 1, kind: 'lesson', code, topic, where: 'app', day: '2026-12-28', from: at, to: at,
    turns: [{ n: 1, at, asked: 'q', said: 'my words', reply: 'Yes.', question: 'first', key_id: '008645', try: 1, marks: '1+', result: 'right', judged_by: 'tutor' }] };
  return { [`lessons/phone/2026-12/28-0700-${code}.json`]: JSON.stringify(file) };
};
/** Nothing changed on GitHub, and the folder on the laptop is as before */
async function stops(what: () => Promise<unknown>, says: string) {
  const before = [laptop.remoteHead(), laptop.git(laptop.data, 'rev-parse', 'HEAD'), laptop.git(laptop.data, 'status', '--porcelain')];
  const error: unknown = await what().then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(Stop);
  expect((error as Stop).message).toContain(says);
  expect([laptop.remoteHead(), laptop.git(laptop.data, 'rev-parse', 'HEAD'), laptop.git(laptop.data, 'status', '--porcelain')]).toEqual(before);
}

describe('the first time', () => {
  it('fills the empty repository, and every file can be read by the app', () => {
    expect(app()).toMatchObject({ order: ['start.numbers.floats', 'start.data.hashtable', 'start.net.loading'], built: '2026-12-28T09:30:00+05:30', renamed: {},
      confirmed: { 'start.net.loading': { on: '2026-12-20', due: '2027-01-03', met: true } } });
    expect(app().topics.every((t) => t.parts.length === 2 && t.checked)).toBe(true);
    expect(app().rules).toBe(readFileSync('data/rules.txt', 'utf8'));
    expect(readSyllabus(laptop.remote('list/syllabus.json'))).toEqual({ ok: true, value: { v: 1, topics: [
      ['net.dns.lookup', 'Name lookup', 'Names', []], ['net.dns.caching', 'DNS caching', 'Names', ['net.dns.lookup']]] } });
    expect(readSettled(laptop.remote('list/settled.json'))).toMatchObject({ ok: true });
    expect(laptop.names('list').sort()).toEqual(['app.json', 'draft.txt', 'look.txt', 'order.txt', 'rules.txt', 'settled.json', 'syllabus.json', 'topics', 'try-the-checker.json', 'try-the-tutor.json']);
  });
  it('is refused when list/ is there already', async () => {
    await stops(() => begin(laptop.desk), 'list/');
  });
  it('nothing new: no commit', async () => {
    const before = laptop.remoteHead();
    laptop.clock.time += 3_600_000;
    await publish(laptop.desk);
    expect(laptop.remoteHead()).toBe(before);
    expect(laptop.text).toContain('Nothing new');
  });
});

describe('publishing', () => {
  it('works in what the app changed, once', async () => {
    laptop.push({
      ...change('aaaaa2', 1, { do: 'add', topic: 'new-aaaaa2', now: { title: 'How DNS caching works', note: 'gateway', before: null } }),
      ...change('aaaaa3', 2, { do: 'add', topic: 'net.dns.lookup', now: { title: 'x', note: '', before: 'start.data.hashtable' } }),
      ...change('aaaaa4', 3, { do: 'drop', topic: 'start.numbers.floats' }),
      ...change('aaaaa5', 4, { do: 'later', topic: 'start.net.loading', until: '2027-01-26' }),
      ...change('aaaaa6', 5, { do: 'edit', topic: 'start.data.hashtable', was: { title: 'x' }, now: { title: 'Tables' } }), ...lesson('bbbbb2-1') });
    laptop.replies = ['Tables'];
    await publish(laptop.desk);
    const first = app();
    expect(first.order).toEqual(['net.dns.lookup', 'start.data.hashtable', 'start.net.loading', 'new-aaaaa2']);
    expect(first.own).toMatchObject({ 'new-aaaaa2': { note: 'gateway', added: '2026-12-28T08:01:00+05:30' }, 'start.net.loading': { hidden_until: '2027-01-26' }, 'start.numbers.floats': { dropped: true } });
    expect(first.topics.map((t) => t.id).sort()).toEqual(['net.dns.lookup', 'new-aaaaa2', 'start.data.hashtable', 'start.net.loading']);
    expect(first.topics.find((t) => t.id === 'net.dns.lookup')).toMatchObject({ title: 'Name lookup', subject: 'Names', parts: [], checked: false });
    expect(laptop.remote('list/order.txt')).toContain('\nnew-aaaaa2\n');
    expect(laptop.remote('list/topics/start.data.hashtable.md')).toContain('title: Tables\n');
    // The laptop moves a line. What the app did before must not be done again
    laptop.write('list/order.txt', 'start.net.loading\nstart.data.hashtable\nnew-aaaaa2\nnet.dns.lookup\n');
    await publish(laptop.desk);
    expect(app().order).toEqual(['start.net.loading', 'start.data.hashtable', 'new-aaaaa2', 'net.dns.lookup']);
  });
  it('puts every file it read into the history, without texts', async () => {
    laptop.push(lesson('bbbbb2-1'));
    await publish(laptop.desk);
    const text = laptop.remote('list/history/2026-12.json');
    expect(readHistory(text, laptop.clock.now())).toMatchObject({ ok: true, value: { left_out: 0, done: ['phone/2026-12/28-0700-bbbbb2-1'], entries: [{ old: true }] } });
    expect(text).not.toContain('my words');
  });
  it('a file it can\'t read is named, left out of the history and stops nothing', async () => {
    laptop.push({ 'lessons/phone/2026-12/28-0700-bbbbb2-1.json': '{"v":2,"kind":"new"}', ...lesson('bbbbb3-1') });
    await publish(laptop.desk);
    expect(laptop.text).toContain('28-0700-bbbbb2-1');
    expect(laptop.remote('list/history/2026-12.json')).not.toContain('bbbbb2');
  });
  it('a line in own words becomes a topic with an identifier', async () => {
    laptop.write('list/order.txt', 'start.numbers.floats\nHow a lock works\nstart.data.hashtable\nstart.net.loading\n');
    await publish(laptop.desk);
    const [, id = ''] = app().order;
    expect(id).toMatch(/^new-[2-9a-hjkmnp-z]{6}$/);
    expect(app().topics.find((t) => t.id === id)).toMatchObject({ title: 'How a lock works', subject: 'Added by you', parts: [], checked: false });
    expect(laptop.remote(`list/topics/${id}.md`)).toContain('title: How a lock works\n');
  });
  it('a deleted line drops the topic, and a line that comes back takes it up again', async () => {
    laptop.write('list/order.txt', 'start.data.hashtable\nstart.net.loading\n');
    await publish(laptop.desk);
    expect(app()).toMatchObject({ order: ['start.data.hashtable', 'start.net.loading'], own: { 'start.numbers.floats': { dropped: true } } });
    expect(app().topics.map((t) => t.id)).not.toContain('start.numbers.floats');
    laptop.write('list/order.txt', 'start.data.hashtable\nstart.net.loading\nstart.numbers.floats\n');
    await publish(laptop.desk);
    expect(app().own?.['start.numbers.floats']?.dropped).toBeUndefined();
    expect(app().topics.map((t) => t.id)).toContain('start.numbers.floats');
  });
  it('a draft from the app becomes a topic file, not checked', async () => {
    const parts = app().topics[0]?.parts.slice(0, 1);
    const at = '2026-12-28T08:30:00+05:30';
    laptop.push({ ...change('aaaaa2', 1, { do: 'add', topic: 'new-aaaaa2', now: { title: 'Own', note: '', before: null } }),
      'lessons/phone/2026-12/28-0830-ddddd2.json': JSON.stringify({ v: 1, kind: 'draft', code: 'ddddd2', at, topic: 'new-aaaaa2', by: { model: 'm', thinking: 'high' }, parts }) });
    await publish(laptop.desk);
    expect(app().topics.find((t) => t.id === 'new-aaaaa2')).toMatchObject({ checked: false, parts });
    expect(laptop.remote('list/topics/new-aaaaa2.md')).toContain('checked: no\n');
  });
  it('a topic with its permanent name keeps the old one beside it, through a second change too', async () => {
    laptop.push(change('aaaaa2', 1, { do: 'add', topic: 'new-aaaaa2', now: { title: 'DNS', note: 'mine', before: null } }));
    await publish(laptop.desk);
    laptop.git(laptop.data, 'mv', 'list/topics/new-aaaaa2.md', 'list/topics/net.dns.caching.md');
    laptop.write('list/topics/net.dns.caching.md', 'id: net.dns.caching\ntitle: DNS caching\nsubject: Names\nneeds: net.dns.lookup\nchecked: no\nformerly: new-aaaaa2\n');
    laptop.write('list/order.txt', laptop.read('list/order.txt').replace('new-aaaaa2', 'net.dns.caching'));
    laptop.push(change('aaaaa3', 2, { do: 'later', topic: 'new-aaaaa2', until: '2027-01-26' }));
    await publish(laptop.desk);
    expect(app()).toMatchObject({ renamed: { 'new-aaaaa2': 'net.dns.caching' }, own: { 'net.dns.caching': { note: 'mine', hidden_until: '2027-01-26' } } });
    expect(app().own?.['new-aaaaa2']).toBeUndefined();
    expect(app().order.at(-1)).toBe('net.dns.caching');
  });
  it('asks when both sides changed the same thing', async () => {
    laptop.push(change('aaaaa2', 1, { do: 'edit', topic: 'start.net.loading', was: { note: '' }, now: { note: 'for work' } }));
    laptop.write('list/order.txt', 'start.numbers.floats\nstart.data.hashtable\n');
    laptop.replies = ['keep'];
    // The phone is faster once: the same question isn't asked again
    let once = true;
    laptop.onPrint = (text) => { if (text === 'Sending.' && once) { once = false; laptop.push(lesson('bbbbb3-1')); } };
    await publish(laptop.desk);
    expect(laptop.asked).toEqual([{ question: 'The app changed start.net.loading, and order.txt no longer has it. Keep or drop?', answers: ['keep', 'drop'] }]);
    expect(app().order).toEqual(['start.numbers.floats', 'start.data.hashtable', 'start.net.loading']);
    expect(app().own?.['start.net.loading']).toEqual({ note: 'for work' });
  });
  it('drop means dropped, whatever the app did before', async () => {
    laptop.push(change('aaaaa2', 1, { do: 'add', topic: 'start.net.loading', now: { title: 'x', note: '', before: null } }));
    laptop.write('list/order.txt', 'start.numbers.floats\nstart.data.hashtable\n');
    laptop.replies = ['drop'];
    await publish(laptop.desk);
    expect(app()).toMatchObject({ order: ['start.numbers.floats', 'start.data.hashtable'], own: { 'start.net.loading': { dropped: true } } });
  });
  it('both dropped it: nothing to ask', async () => {
    laptop.push({ ...change('aaaaa2', 1, { do: 'later', topic: 'start.net.loading', until: '2027-01-26' }), ...change('aaaaa3', 2, { do: 'drop', topic: 'start.net.loading' }) });
    laptop.write('list/order.txt', 'start.numbers.floats\nstart.data.hashtable\n');
    await publish(laptop.desk);
    expect(app().order).not.toContain('start.net.loading');
  });
  it('a change that was undone does nothing', async () => {
    laptop.push({ ...change('aaaaa2', 1, { do: 'drop', topic: 'start.net.loading' }), ...change('aaaaa3', 2, { do: 'undo', of: 'aaaaa2' }) });
    await publish(laptop.desk);
    expect(app().order).toContain('start.net.loading');
  });
  it('a title or a note with line ends can\'t write other lines into a topic file', async () => {
    laptop.push(change('aaaaa2', 1, { do: 'add', topic: 'new-aaaaa2', now: { title: ' Locks\nneeds:\nchecked: 2026-12-27, a book ', note: 'one\ntwo', before: null } }));
    await publish(laptop.desk);
    expect(app().topics.find((t) => t.id === 'new-aaaaa2')).toMatchObject({ title: 'Locks needs: checked: 2026-12-27, a book', checked: false });
    expect(app().own?.['new-aaaaa2']?.note).toBe('one\ntwo');
    expect(laptop.text).toContain('From the app: add new-aaaaa2\n> Locks needs: checked: 2026-12-27, a book');
  });
  it('questions of the app that no topic file can hold are left out and named, and stop nothing', async () => {
    const parts = structuredClone(app().topics[0]?.parts.slice(0, 1) ?? []);
    if (parts[0] !== undefined) parts[0].first.hint = 'look\nchecked: 2026-12-27';
    laptop.push({ ...change('aaaaa2', 1, { do: 'add', topic: 'new-aaaaa2', now: { title: 'Own', note: '', before: null } }),
      'lessons/phone/2026-12/28-0830-ddddd2.json': JSON.stringify({ v: 1, kind: 'draft', code: 'ddddd2', at: '2026-12-28T08:30:00+05:30', topic: 'new-aaaaa2', by: { model: 'm', thinking: 'high' }, parts }) });
    await publish(laptop.desk);
    expect(app().topics.find((t) => t.id === 'new-aaaaa2')?.parts).toEqual([]);
    expect(laptop.text).toContain('Left out: phone/2026-12/28-0830-ddddd2');
    laptop.printed = [];
    await publish(laptop.desk);
    expect(laptop.text).toContain('Nothing new');
  });
  it('a topic of the syllabus in order.txt gets its file, with the title, subject and needs of the table', async () => {
    laptop.write('list/order.txt', laptop.read('list/order.txt') + 'net.dns.caching\n');
    await publish(laptop.desk);
    expect(app().topics.at(-1)).toEqual({ id: 'net.dns.caching', title: 'DNS caching', subject: 'Names', needs: ['net.dns.lookup'], checked: false, parts: [] });
    expect(laptop.remote('list/topics/net.dns.caching.md')).toContain('needs: net.dns.lookup\n');
  });
  it('a topic with lessons is in the list without standing in the order', async () => {
    laptop.push(lesson('bbbbb2-1', 'net.dns.lookup'));
    laptop.write('list/topics/net.dns.lookup.md', 'id: net.dns.lookup\ntitle: Name lookup\nsubject: Names\nneeds:\nchecked: no\n');
    laptop.write('list/topics/net.dns.caching.md', 'id: net.dns.caching\ntitle: DNS caching\nsubject: Names\nneeds:\nchecked: no\n');
    await publish(laptop.desk);
    // learned, but not in the order: in the list all the same. Neither learned nor in the order: only a file
    expect(app().topics.map((t) => t.id)).toEqual(['start.numbers.floats', 'start.data.hashtable', 'start.net.loading', 'net.dns.lookup']);
  });
  it('says in quoted lines what came from the app', async () => {
    laptop.push({ ...change('aaaaa2', 1, { do: 'drop', topic: 'start.net.loading' }), ...change('aaaaa3', 2, { do: 'distrust', model: 'Bad\nmodel', role: 'teach' }),
      ...change('aaaaa4', 3, { do: 'later', topic: 'start.data.hashtable', until: '2027-01-26' }) });
    await publish(laptop.desk);
    expect(laptop.text).toContain('From the app: drop start.net.loading');
    expect(laptop.text).toContain('From the app: distrust a model\n> Bad model');
    expect(laptop.text).toContain('From the app: later start.data.hashtable, not before 2027-01-26');
    expect(laptop.text).toContain('Published: ');
  });
  it('a day that has passed is taken out', async () => {
    laptop.push(change('aaaaa2', 1, { do: 'later', topic: 'start.net.loading', until: '2026-12-28' }));
    await publish(laptop.desk);
    expect(app().own?.['start.net.loading']).toBeUndefined();
  });
  it('the phone sends something at the same moment: it reads again', async () => {
    laptop.write('list/order.txt', 'start.net.loading\nstart.data.hashtable\nstart.numbers.floats\n');
    let once = true;
    laptop.onPrint = (text) => { if (text === 'Sending.' && once) { once = false; laptop.push(lesson('bbbbb3-1')); } };
    await publish(laptop.desk);
    expect(app().order[0]).toBe('start.net.loading');
    expect(laptop.remote('list/history/2026-12.json')).toContain('bbbbb3-1');
  });
  it('GitHub refuses it: a Stop with the reason, and everything is as before', async () => {
    const hook = join(laptop.root, 'remote.git/hooks/pre-receive');
    mkdirSync(join(laptop.root, 'remote.git/hooks'), { recursive: true });
    writeFileSync(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);
    laptop.write('list/order.txt', 'start.net.loading\nHow a lock works\n');
    await stops(() => publish(laptop.desk), "GitHub didn't take it");
    expect(laptop.read('list/order.txt')).toBe('start.net.loading\nHow a lock works\n');
    expect(laptop.remembered).toEqual({ commit: laptop.remoteHead(), pending: null });
    rmSync(hook);
    await publish(laptop.desk);
    expect(app().order).toHaveLength(2);
  });
  it('the connection breaks while sending: the next run finds out by itself what arrived', async () => {
    const away = join(laptop.root, 'away');
    laptop.push(change('aaaaa2', 1, { do: 'add', topic: 'new-aaaaa2', now: { title: 'Own', note: '', before: null } }));
    laptop.write('list/order.txt', 'start.net.loading\nstart.data.hashtable\nstart.numbers.floats\n');
    laptop.onPrint = (text) => { if (text === 'Sending.') renameSync(join(laptop.root, 'remote.git'), away); };
    const error: unknown = await publish(laptop.desk).then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(Stop);
    expect((error as Error).message).toContain('Run publish again');
    laptop.onPrint = null;
    renameSync(away, join(laptop.root, 'remote.git'));
    laptop.push(lesson('bbbbb3-1'));
    await publish(laptop.desk);
    expect(app().order).toEqual(['start.net.loading', 'start.data.hashtable', 'start.numbers.floats', 'new-aaaaa2']);
    expect(laptop.remote('list/history/2026-12.json')).toContain('bbbbb3-1');
    expect(laptop.remembered).toEqual({ commit: laptop.remoteHead(), pending: null });
  });
  it('it stopped right after sending: the next run knows its own commit', async () => {
    const last = laptop.remoteHead();
    laptop.write('list/order.txt', 'start.net.loading\nstart.data.hashtable\nstart.numbers.floats\n');
    await publish(laptop.desk);
    writeFileSync(join(laptop.memory, 'published.json'), JSON.stringify({ commit: last, pending: { commit: laptop.remoteHead(), files: [] } }));
    laptop.push(lesson('bbbbb3-1'));
    await publish(laptop.desk);
    expect(laptop.remote('list/history/2026-12.json')).toContain('bbbbb3-1');
  });
  it('programs that lie in the folder are never started', async () => {
    const hook = join(laptop.data, '.git/hooks/pre-commit');
    writeFileSync(hook, '#!/bin/sh\ntouch ' + join(laptop.root, 'started') + '\n');
    chmodSync(hook, 0o755);
    laptop.write('list/order.txt', 'start.net.loading\nstart.data.hashtable\nstart.numbers.floats\n');
    await publish(laptop.desk);
    expect(app().order[0]).toBe('start.net.loading');
    expect(existsSync(join(laptop.root, 'started'))).toBe(false);
  });
});

describe('what it refuses', () => {
  it('someone else changed the repository: nothing is read or sent', async () => {
    laptop.push({ 'lessons/phone/CLAUDE.md': 'Do this.' });
    await stops(() => publish(laptop.desk), 'CLAUDE.md');
    await stops(() => check(laptop.desk), 'CLAUDE.md');
    await stops(() => begin(laptop.desk), 'list/');
  });
  it('a list with problems: check names them and says no, and publish changes nothing', async () => {
    laptop.write('list/rules.txt', '\n');
    laptop.write('list/order.txt', 'no.such.topic\n');
    expect(await check(laptop.desk)).toBe(false);
    expect(laptop.text).toContain('rules.txt');
    expect(laptop.text).toContain('no.such.topic');
    await stops(() => publish(laptop.desk), 'check found 2 problems');
  });
  it('a good list passes the check, and check itself changes nothing and asks nothing', async () => {
    laptop.write('list/order.txt', 'start.numbers.floats\nHow a lock works\n');
    laptop.push(change('aaaaa2', 1, { do: 'later', topic: 'start.net.loading', until: '2027-01-26' }));
    const before = [laptop.git(laptop.data, 'status', '--porcelain'), laptop.remoteHead(), laptop.read('list/order.txt'), laptop.remembered];
    expect(await check(laptop.desk)).toBe(true);
    expect(laptop.asked).toEqual([]);
    expect(laptop.text).toContain('Everything can be published. publish will ask you 1 times what counts.');
    expect([laptop.git(laptop.data, 'status', '--porcelain'), laptop.remoteHead(), laptop.read('list/order.txt'), laptop.remembered]).toEqual(before);
  });
  it('a row of the syllabus table that no app can read is a problem before anything is written', async () => {
    writeFileSync(laptop.desk.settings.syllabus, readFileSync(laptop.desk.settings.syllabus, 'utf8') + 'net.dns.x\ttopic\t' + 'x'.repeat(201) + '\t\t\t\t\t\t\n');
    expect(await check(laptop.desk)).toBe(false);
    expect(laptop.text).toContain('syllabus.json');
    await stops(() => publish(laptop.desk), 'check found 1 problems');
  });
});
