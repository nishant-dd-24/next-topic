import { describe, expect, it } from 'vitest';
import { toHistory } from '../src/core/history.ts';
import { MAX_FILE, readCheckerTest, readEntry, readHistory, readList, readSettled, readSyllabus, readTutorTest } from '../src/core/schema.ts';
import type { AnyFile, Entry } from '../src/core/types.ts';
import checker from '../data/try-the-checker.json';
import tutor from '../data/try-the-tutor.json';
import samples from './data/files.json';

const NOW = Date.UTC(2026, 11, 28, 14, 0, 0);
type Loose = Record<string, unknown>;
const all = samples as Record<string, { path: string; file: Loose }>;
const sample = (name: string) => {
  const found = all[name];
  if (found === undefined) throw new Error(name);
  return structuredClone(found);
};
const read = (path: string, file: unknown) => readEntry(path, JSON.stringify(file), NOW);

describe('files under lessons/', () => {
  it.each(Object.keys(all))('reads the sample: %s', (name) => {
    const { path, file } = sample(name);
    expect(read(path, file)).toEqual({ ok: true, value: { path, file, old: false } });
  });
  it('keeps a file from a newer app, without counting it', () => {
    const { path, file } = sample('lesson');
    expect(read(path, { ...file, v: 2, kind: 'something new' })).toMatchObject({ ok: false, problem: 'FILE_NEWER' });
  });
  it('leaves out a file from the future until that day', () => {
    const { file } = sample('change edit');
    const later = { ...file, at: '2026-12-30T09:00:00+05:30' };
    expect(read('phone/2026-12/30-0900-p2x7mk', later)).toMatchObject({ ok: false, problem: 'FILE_FUTURE', detail: '2026-12-30' });
    expect(readEntry('phone/2026-12/30-0900-p2x7mk', JSON.stringify(later), Date.UTC(2026, 11, 29, 4, 0, 0)).ok).toBe(true);
  });
  it.each([
    ['another folder', 'phone/CLAUDE'], ['a way out', 'phone/../list/27-0834-k3f9wt-1'], ['another code', 'phone/2026-12/27-0834-k3f9wu-1'],
    ['another month', 'phone/2026-11/27-0834-k3f9wt-1'], ['another day', 'phone/2026-12/26-0834-k3f9wt-1'], ['another writer', 'tablet/2026-12/27-0834-k3f9wt-1'],
  ])('refuses a name that does not fit: %s', (_name, path) => {
    expect(read(path, sample('lesson').file)).toMatchObject({ ok: false, problem: 'FILE_FOREIGN' });
  });
  it('refuses a correction that claims to come from the laptop', () => {
    const { path, file } = sample('settle');
    expect(read(path, { ...file, by: 'laptop' })).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
  });
  it.each<[string, (file: Loose) => unknown]>([
    ['no version', ({ v: _v, ...rest }) => rest], ['a version that is text', (f) => ({ ...f, v: '1' })], ['a list', () => []], ['nothing', () => null],
    ['an impossible day', (f) => ({ ...f, day: '2026-02-30' })], ['a time without a zone', (f) => ({ ...f, to: '2026-12-27T08:37:40' })],
    ['a try of 4', (f) => ({ ...f, turns: [{ ...(f['turns'] as Loose[])[0], try: 4 }] })],
    ['an unknown result', (f) => ({ ...f, turns: [{ ...(f['turns'] as Loose[])[0], result: 'known' }] })],
    ['marks in other words', (f) => ({ ...f, turns: [{ ...(f['turns'] as Loose[])[0], marks: 'all good' }] })],
  ])('refuses a lesson with %s', (_name, spoil) => {
    const { path, file } = sample('lesson');
    expect(read(path, spoil(file))).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
  });
  it('names the place of a fault, never what stands there', () => {
    const { path, file } = sample('lesson');
    const answer = read(path, { ...file, day: 'my secret words' });
    expect(answer).toMatchObject({ ok: false, detail: 'day' });
    expect(JSON.stringify(answer)).not.toContain('secret');
  });
  it('refuses broken and giant files without failing', () => {
    expect(readEntry('phone/2026-12/27-0834-k3f9wt-1', '{"v":1', NOW)).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
    expect(readEntry('phone/2026-12/27-0834-k3f9wt-1', ' '.repeat(MAX_FILE + 1), NOW)).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
  });
  it('cleans the texts on the way in', () => {
    const { path, file } = sample('change edit');
    const answer = read(path, { ...file, now: { title: 'DNS\u202E caching\r\n' } });
    expect(answer).toMatchObject({ ok: true, value: { file: { now: { title: 'DNS caching\n' } } } });
  });
});

describe('files under list/', () => {
  const list = {
    v: 1, built: '2027-01-03T11:40:05+05:30', rules: 'r', draft: 'd', look: 'l', order: ['os.vm.paging'], renamed: { 'new-p2x7mk': 'net.dns.caching' },
    confirmed: { 'os.vm.paging': { on: '2026-12-31', due: '2027-02-14', met: true } }, topics: [],
  };
  it('are read', () => {
    expect(readList(JSON.stringify(list))).toEqual({ ok: true, value: list });
    expect(readSyllabus('{"v":1,"topics":[["mem.translation.paging","Page tables","Memory",[]]]}').ok).toBe(true);
    expect(readSettled('{"v":1,"settled":[]}').ok).toBe(true);
    expect(readTutorTest(JSON.stringify(tutor)).ok).toBe(true);
    expect(readCheckerTest(JSON.stringify(checker)).ok).toBe(true);
    expect(readTutorTest(JSON.stringify({ ...tutor, answers: tutor.answers.slice(1) }))).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
    const own = { ...list, own: { 'os.vm.paging': { note: 'for work', hidden_until: '2027-01-26' } } };
    expect(readList(JSON.stringify(own))).toEqual({ ok: true, value: own });
  });
  it('are refused when they are broken or newer', () => {
    expect(readList(JSON.stringify({ ...list, order: ['os vm'] }))).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
    expect(readList(JSON.stringify({ ...list, v: 2 }))).toMatchObject({ ok: false, problem: 'FILE_NEWER' });
    expect(readSyllabus('nonsense')).toMatchObject({ ok: false, problem: 'FILE_BROKEN' });
  });
});

describe('history', () => {
  const keep = (name: string) => {
    const { path, file } = sample(name);
    return toHistory({ path, file: file as unknown as AnyFile, old: false }) as Loose;
  };
  it('keeps every answer without its texts', () => {
    const kept = keep('lesson');
    expect(kept).toMatchObject({ path: 'phone/2026-12/27-0834-k3f9wt-1', kind: 'lesson', code: 'k3f9wt-1', day: '2026-12-27' });
    expect(kept['stopped']).toBeUndefined();
    expect((kept['turns'] as Loose[])[0]).toEqual({
      n: 1, at: '2026-12-27T08:35:02+05:30', question: 'first', key_id: '008645', try: 1, marks: '1+ 2- 3- 4-', result: 'not yet', judged_by: 'tutor' });
    // The hint they saw decides which try comes next, so it stays
    expect((kept['turns'] as Loose[])[1]).toMatchObject({ then_shown: 'hint', tutor: { model: 'meta/muse-ember-1.1', thinking: 'max' } });
  });
  it('keeps the three texts that the tutor needs later', () => {
    const turns = keep('lesson with three texts')['turns'] as Loose[];
    expect(turns[0]).toMatchObject({ said: "the parent's pages change too", marks: '1x 2- 3- 4-' });
    expect(turns[0]?.['reply']).toBeUndefined();
    expect(turns[1]).toMatchObject({ result: 'explained', reply: 'Here is how it works: both read the same page until one writes.' });
    expect(turns[1]?.['said']).toBeUndefined();
    expect(turns[2]).toMatchObject({ question: 'topic', result: 'said back', said: 'fork shares pages. The first write copies one.' });
  });
  it('keeps the answers of a pasted lesson, not the pasted text', () => {
    const kept = keep('chatgpt lesson');
    expect(kept['pasted']).toBeUndefined();
    expect(kept).toMatchObject({ back: 'pasted', keys: ['008645', 'f60f7d'], turns: [{ n: 1, result: 'pasted', chat_app: 'asked again' }] });
  });
  it('keeps the marks and the cost of a second look', () => {
    expect(keep('look')).toMatchObject({
      judged: [{ n: 3, marks: '1+ 2+ 3- 4+', sure: true }], found: [{ n: 4, what: 'wrong', sure: true }], used: { look: { usd: 0 } } });
    expect(JSON.stringify(keep('look'))).not.toContain('TLB');
  });
  it('only names what phone.ts has worked in', () => {
    expect(keep('change edit')).toEqual({ path: 'phone/2026-12/27-0851-p2x7mk', kind: 'change', code: 'p2x7mk' });
    expect(keep('draft')['parts']).toBeUndefined();
    expect(keep('draft')).toMatchObject({ kind: 'draft', topic: 'new-p2x7mk', used: { draft: { in: 600 } } });
  });
  it('keeps distrust, trust, undo and the model list whole', () => {
    expect(keep('change trust')).toMatchObject({ do: 'trust', model: 'meta/muse-ember-1.1', role: 'teach', at: '2026-12-29T09:00:00+05:30' });
    expect(keep('change distrust')).toMatchObject({ do: 'distrust', model: 'meta/muse-ember-1.1', role: 'teach', at: '2026-12-28T09:00:00+05:30' });
    expect(keep('models')).toMatchObject({ limit_inr: 500, teach: ['Muse Ember 1.1', 'Gemini 4 Hydrogen'] });
  });
  it('keeps every other field, and a correction without its reason', () => {
    const { file } = sample('settle');
    const { v: _v, why: _why, ...rest } = file;
    expect(keep('settle')).toEqual({ path: sample('settle').path, ...rest });
    expect(keep('lesson')['used']).toEqual(sample('lesson').file['used']);
    const { path } = sample('lesson');
    const [turn] = sample('lesson').file['turns'] as Loose[];
    const entry = { path, old: false, file: { ...sample('lesson').file, turns: [{ ...turn, asked_again: 2, seems_wrong: true }] } as unknown as AnyFile };
    expect((toHistory(entry) as Loose)['turns']).toMatchObject([{ asked_again: 2, seems_wrong: true }]);
  });
  it('is read by the same function as the lessons', () => {
    const files = Object.keys(all).map(keep);
    const read = readHistory(JSON.stringify({ v: 1, month: '2026-12', files }), NOW);
    if (!read.ok) throw new Error(read.detail);
    expect(read.value.left_out).toBe(0);
    expect(read.value.done).toHaveLength(files.length);
    expect(read.value.entries.every((entry: Entry) => entry.old)).toBe(true);
    const named = files.filter((file) => file['kind'] === 'change' && file['do'] === undefined).length;
    expect(read.value.entries).toHaveLength(files.length - named);
  });
  it('one broken entry does not spoil the month', () => {
    const files = [keep('lesson'), { path: 'phone/2026-12/27-0900-aaaaaa-1', kind: 'lesson', code: 'aaaaaa-1' , day: 'x' }];
    const read = readHistory(JSON.stringify({ v: 1, month: '2026-12', files }), NOW);
    expect(read).toMatchObject({ ok: true, value: { left_out: 1, entries: [{ file: { code: 'k3f9wt-1' } }] } });
  });
});
