import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addLoose, closeLeftovers, closePart, freshCode, saveModels, stamp, takeLoose, writeFile } from '../src/app/saving.ts';
import type { Deps } from '../src/app/saving.ts';
import { currentModels } from '../src/core/models.ts';
import { readEntry } from '../src/core/schema.ts';
import type { AnyFile, LessonFile, ModelsFile, Turn } from '../src/core/types.ts';
import { openStore } from '../src/io/store.ts';
import type { KeptLesson, OpenAnswer, Store } from '../src/io/store.ts';
import { secondCopy } from '../src/io/unsent.ts';
import models from '../data/models.json';
import { FakeClock, FakePhone } from './fakes/device.ts';

let count = 0;
let store: Store;
let phone: FakePhone;
let clock: FakeClock;
let deps: Deps;
let written = 0;
beforeEach(async () => {
  count += 1;
  written = 0;
  store = await openStore('saving-' + String(count), () => undefined);
  phone = new FakePhone();
  clock = new FakeClock();
  deps = { store, clock, copy: secondCopy(phone), who: 'phone', closed: () => { written += 1; }, knowledge: () => ({ codes: new Set(['k3f9wt']) }) } as unknown as Deps;
});
const at = (n: number) => `2026-12-27T09:${String(n).padStart(2, '0')}:00+05:30`;
const HYDRO = { model: 'gemini-4-hydrogen', thinking: 'high' } as const;
const EMBER = { model: 'meta/muse-ember-1.1', thinking: 'high' } as const;
const answer = (n: number, more: Partial<OpenAnswer> & { tutor?: Turn['tutor']; part?: number; topic?: string } = {}): OpenAnswer => ({
  code: more.code ?? 'k3f9wt', n, done: more.done ?? true,
  turn: { n, at: at(n), asked: 'Q', said: 'said ' + String(n), question: 'first', key_id: '008645', try: 1, ...(more.done === false ? {} : { reply: 'r', result: 'right', judged_by: 'tutor' }), ...(more.tutor === undefined ? {} : { tutor: more.tutor }) },
  lesson: { v: 1, kind: 'lesson', topic: more.topic ?? 'a.b', where: 'app', day: '2026-12-27', from: at(n), tutor: EMBER, part: more.part ?? 1 } });
const put = async (...answers: OpenAnswer[]) => { for (const a of answers) { await store.putAnswer(a); await deps.copy.putAnswer(a); } };
const files = async () => (await store.files()).map((f) => {
  const read = readEntry(f.path, f.text, clock.now());
  if (!read.ok) throw new Error(f.path + ' ' + read.problem + ' ' + read.detail);
  return read.value.file;
});
const lessons = async () => (await files()) as LessonFile[];
const kept = (more: Partial<KeptLesson>) => ({ code: 'k3f9wt', topic: 'a.b', used: {}, pending: null, ...more }) as KeptLesson;

describe('times and codes', () => {
  it('every time is later than the last one, whatever the clock says', async () => {
    const first = await stamp(deps);
    expect(first).toBe('2026-12-27T08:30:00+05:30');
    clock.time -= 3_600_000;
    expect(Date.parse(await stamp(deps))).toBeGreaterThan(Date.parse(first));
    expect(await store.get('last_stamp')).not.toBeNull();
    const many = await Promise.all(Array.from({ length: 5 }, () => stamp(deps)));
    expect(new Set(many).size).toBe(5);
    expect([...many].sort((a, b) => Date.parse(a) - Date.parse(b))).toEqual(many);
  });
  it('a new code is none that a file, an open answer or the open lesson has', async () => {
    const bytes: number[] = [];
    const letters = '23456789abcdefghjkmnpqrstuvwxyz';
    for (const code of ['k3f9wt', 'm4t7vz', 'p2x7mk', 'zzzzz2']) for (const c of code) bytes.push(letters.indexOf(c));
    clock.bytes = (n) => Uint8Array.from({ length: n }, () => bytes.shift() ?? 0);
    await store.putAnswer(answer(1, { code: 'm4t7vz' }), kept({ code: 'p2x7mk' }));
    expect(await freshCode(deps)).toBe('zzzzz2');
  });
});

describe('writing a file', () => {
  it('lies in both places before anybody is told', async () => {
    const file: AnyFile = { v: 1, kind: 'change', code: 'm4t7vz', at: at(5), do: 'drop', topic: 'a.b' };
    deps.closed = () => { written += 1; expect(phone.unsent.size).toBe(1); };
    expect(await writeFile(deps, file)).toBe('phone/2026-12/27-0905-m4t7vz');
    expect(await files()).toEqual([file]);
    expect(written).toBe(1);
    phone.full = true;
    await expect(writeFile(deps, { ...file, code: 'p2x7mk' })).rejects.toMatchObject({ code: 'SECOND_COPY' });
    expect(written).toBe(1);
  });
  it('costs that no file holds wait for the next list of models, and go along once', async () => {
    const one = { in: 10, out: 5, usd: 0.001, estimated: false };
    await Promise.all([addLoose(deps, { test: one }), addLoose(deps, { test: one, teach: one })]);
    const settings = currentModels([], models as ModelsFile);
    await saveModels(deps, settings);
    await saveModels(deps, settings);
    const [first, second] = (await files()) as ModelsFile[];
    expect([first?.used, second?.used].filter((u) => u !== undefined)).toEqual([{ test: { in: 20, out: 10, usd: 0.002, estimated: false }, teach: one }]);
    expect(first).toMatchObject({ kind: 'models', teach: settings.teach, limit_inr: 500 });
    expect(await takeLoose(deps)).toEqual({});
  });
});

describe('closing a part', () => {
  it('holds all finished answers in their order, and an unfinished one stays open', async () => {
    await put(answer(2, { tutor: HYDRO }), answer(1), answer(3, { tutor: EMBER }), answer(4, { done: false }));
    const next = kept({ part: 2 });
    const used = { teach: { in: 1, out: 1, usd: 0.1, estimated: false } };
    expect(await closePart(deps, 'k3f9wt', used, next)).toBe('phone/2026-12/27-0901-k3f9wt-1');
    const [file] = await lessons();
    expect(file).toMatchObject({ code: 'k3f9wt-1', topic: 'a.b', where: 'app', day: '2026-12-27', from: at(1), to: at(3), tutor: EMBER, used });
    // A turn names its tutor only when it was another one
    expect(file?.turns.map((t) => [t.n, t.tutor])).toEqual([[1, undefined], [2, HYDRO], [3, undefined]]);
    expect((await store.openAnswers()).map((a) => a.n)).toEqual([4]);
    expect(await store.get('lesson')).toEqual(next);
    expect([...phone.unsent.keys()].sort()).toEqual(['a-k3f9wt-0004', 'f-2026-12-27-0901-k3f9wt-1']);
    expect(written).toBe(1);
  });
  it('nothing finished: no file, and nothing else changes', async () => {
    await put(answer(1, { done: false }));
    expect(await closePart(deps, 'k3f9wt', {}, null)).toBeNull();
    expect([await store.files(), (await store.openAnswers()).length, written]).toEqual([[], 1, 0]);
  });
  it('gets the next free number, from the files here or from the answers themselves', async () => {
    await put(answer(1));
    await closePart(deps, 'k3f9wt', {}, null);
    await put(answer(2));
    await closePart(deps, 'k3f9wt', {}, null);
    // After Android emptied the storage no file is here, but the answers know their part
    await put(answer(1, { code: 'm4t7vz', part: 4 }));
    await closePart(deps, 'm4t7vz', {}, null);
    expect((await lessons()).map((f) => f.code).sort()).toEqual(['k3f9wt-1', 'k3f9wt-2', 'm4t7vz-4']);
  });
});

describe('answers that an earlier lesson left open', () => {
  it('become closed parts, one for each lesson, except those of the topic that goes on', async () => {
    await put(answer(1), answer(1, { code: 'm4t7vz', topic: 'c.d' }), answer(1, { code: 'p2x7mk', topic: 'e.f' }));
    expect(await closeLeftovers(deps, 'e.f')).toBe(2);
    expect((await lessons()).map((f) => f.topic).sort()).toEqual(['a.b', 'c.d']);
    expect((await store.openAnswers()).map((a) => a.code)).toEqual(['p2x7mk']);
    expect(await closeLeftovers(deps, null)).toBe(1);
    expect(await closeLeftovers(deps, null)).toBe(0);
  });
  it('an answer without a reply is kept, and uses no try', async () => {
    await put(answer(1), answer(2, { done: false }));
    await closeLeftovers(deps, null);
    expect((await lessons())[0]?.turns.map((t) => [t.n, t.said, t.result, t.reply])).toEqual([[1, 'said 1', 'right', 'r'], [2, 'said 2', 'unclear', undefined]]);
    expect(await store.openAnswers()).toEqual([]);
  });
  it('the open lesson brings its costs along, also those of a request that was out, and is over then', async () => {
    const one = { in: 10, out: 5, usd: 0.001, estimated: false };
    await store.putAnswer(answer(1), kept({ used: { teach: one }, pending: { ...one, estimated: true } }));
    await closeLeftovers(deps, 'other');
    expect((await lessons())[0]?.used).toEqual({ teach: { in: 20, out: 10, usd: 0.002, estimated: true } });
    expect(await store.get('lesson')).toBeNull();
    // The lesson of the topic that goes on is left alone
    const mine = kept({ code: 'm4t7vz', topic: 'c.d' });
    await store.putAnswer(answer(1, { code: 'm4t7vz', topic: 'c.d' }), mine);
    await put(answer(2, { code: 'p2x7mk' }));
    await closeLeftovers(deps, 'c.d');
    expect(await store.get('lesson')).toEqual(mine);
  });
});
