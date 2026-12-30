import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/core/errors.ts';
import { openStore } from '../src/io/store.ts';
import type { KeptLesson, OpenAnswer, Store, StoredFile } from '../src/io/store.ts';

let count = 0;
let name = '';
let store: Store;
const answer = (n: number, done = false): OpenAnswer => ({
  code: 'k3f9wt', n, done, turn: { n, at: '2026-12-27T09:00:00+05:30', question: 'first', said: 'said ' + String(n) },
  lesson: { v: 1, kind: 'lesson', topic: 'a.b', where: 'app', day: '2026-12-27', from: '2026-12-27T09:00:00+05:30', part: 1 } });
const file = (path: string, sent = false): StoredFile => ({ path, text: '{"v":1,"at":"पेज"}', sent });
beforeEach(async () => {
  count += 1;
  name = 'test-' + String(count);
  store = await openStore(name, () => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  store.close();
});
const again = async () => {
  store.close();
  store = await openStore(name, () => undefined);
};

describe('the storage on the device', () => {
  it('keeps values over a restart', async () => {
    expect(await store.get('repo')).toBeNull();
    await store.set('repo', 'made/up');
    await store.set('typed', { code: 'k3f9wt', topic: 'a.b', n: 3, text: 'half an ans' });
    await again();
    expect(await store.get('repo')).toBe('made/up');
    expect(await store.get('typed')).toEqual({ code: 'k3f9wt', topic: 'a.b', n: 3, text: 'half an ans' });
  });
  it('two changes at once don\'t undo each other', async () => {
    await Promise.all(Array.from({ length: 20 }, () => store.change('settings', (old) => ({ taps: Number(old?.['taps'] ?? 0) + 1 }))));
    expect(await store.get('settings')).toEqual({ taps: 20 });
  });
  it('writes an answer before and after the reply under one number', async () => {
    await store.putAnswer(answer(2));
    await store.putAnswer(answer(1));
    await store.putAnswer({ ...answer(2, true), turn: { ...answer(2).turn, reply: 'Yes.', result: 'right' } });
    await again();
    expect((await store.openAnswers()).map((a) => [a.n, a.done])).toEqual([[1, false], [2, true]]);
  });
  it('closes a part in one step', async () => {
    await store.putAnswer(answer(1, true));
    await store.putAnswer(answer(2, true));
    await store.putAnswer(answer(3));
    await store.closePart(file('phone/2026-12/27-0900-k3f9wt-1'), 'k3f9wt', [1, 2]);
    expect((await store.openAnswers()).map((a) => a.n)).toEqual([3]);
    expect(await store.unsent()).toEqual([file('phone/2026-12/27-0900-k3f9wt-1')]);
  });
  it('the answer and the state of the lesson are written in one step', async () => {
    const lesson = { code: 'k3f9wt', n: 1 } as unknown as KeptLesson;
    await store.putAnswer(answer(1), lesson);
    expect(await store.get('lesson')).toEqual(lesson);
    await store.putAnswer(answer(2));
    expect(await store.get('lesson')).toEqual(lesson);
    const broken = { ...answer(3), extra: () => 1 };
    await expect(store.putAnswer(broken, { ...lesson, n: 3 })).rejects.toMatchObject({ code: 'STORE_BROKEN' });
    expect((await store.get('lesson'))?.n).toBe(1);
    await store.closePart(file('a'), 'k3f9wt', [1, 2], null);
    expect(await store.get('lesson')).toBeNull();
  });
  it('a part that can\'t be written keeps its answers', async () => {
    await store.putAnswer(answer(1, true));
    const broken = { path: 'x', text: 'y', sent: false, extra: () => 1 } as unknown as StoredFile; // functions can't be stored
    await expect(store.closePart(broken, 'k3f9wt', [1])).rejects.toMatchObject({ code: 'STORE_BROKEN' });
    expect(await store.openAnswers()).toHaveLength(1);
    expect(await store.files()).toEqual([]);
  });
  it('marks, renames and removes files', async () => {
    await store.putFiles([file('a'), file('b'), file('c')]);
    await store.markSent(['a', 'nobody']);
    await store.renameFile('b', { ...file('d'), text: 'new' });
    await store.removeFiles(['c']);
    expect(await store.files()).toEqual([file('a', true), { path: 'd', text: 'new', sent: false }]);
    expect((await store.unsent()).map((f) => f.path)).toEqual(['d']);
  });
  it('a sent file never becomes unsent again', async () => {
    await store.putFiles([file('a', true)]);
    await store.putFiles([file('a', false)]);
    expect(await store.unsent()).toEqual([]);
  });
  it('a part or a new name never takes the place of a file that was sent', async () => {
    await store.putFiles([file('a', true), file('b')]);
    await store.putAnswer(answer(1, true));
    await expect(store.closePart({ ...file('a'), text: 'other' }, 'k3f9wt', [1])).rejects.toMatchObject({ code: 'STORE_BROKEN', detail: 'taken' });
    await expect(store.renameFile('b', { ...file('a'), text: 'other' })).rejects.toMatchObject({ code: 'STORE_BROKEN', detail: 'taken' });
    expect(await store.openAnswers()).toHaveLength(1);
    expect(await store.files()).toEqual([file('a', true), file('b')]);
  });
  it('of several files all are written or none', async () => {
    const broken = { ...file('z'), extra: () => 1 } as unknown as StoredFile;
    await expect(store.putFiles([file('a'), broken])).rejects.toMatchObject({ code: 'STORE_BROKEN' });
    expect(await store.files()).toEqual([]);
  });
  it('an error of the caller inside a change stays what it is, and changes nothing', async () => {
    await store.set('repo', 'x/y');
    await expect(store.change('repo', () => { throw new AppError('LIMIT_REACHED'); })).rejects.toMatchObject({ code: 'LIMIT_REACHED' });
    expect(await store.get('repo')).toBe('x/y');
  });
  it('keeps texts by their SHA', async () => {
    await store.putBlobs([{ sha: '1', text: 'one' }, { sha: '2', text: 'two' }]);
    await store.removeBlobs(['1']);
    expect([await store.blob('1'), await store.blob('2'), await store.blobShas()]).toEqual([null, 'two', ['2']]);
  });
  it('counts every change to answers, files and blobs, and nothing else', async () => {
    const start = await store.version();
    expect(start).toBe(0);
    await store.set('repo', 'x/y');
    expect(await store.version()).toBe(start);
    await store.putAnswer(answer(1));
    await store.putFiles([file('a')]);
    await store.putBlobs([{ sha: '1', text: 'one' }]);
    expect(await store.version()).toBe(start + 3);
  });
});

describe('when the storage says no', () => {
  it('a full storage is named, and nothing counts as saved', async () => {
    // What a browser does when the disk is full: the write is accepted and the whole step fails afterwards
    const real = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      const request = real.apply(this, args);
      const { transaction } = this;
      Object.defineProperty(transaction, 'error', { configurable: true, get: () => new DOMException('full', 'QuotaExceededError') });
      request.onsuccess = () => { transaction.abort(); };
      return request;
    });
    await expect(store.putAnswer(answer(1))).rejects.toMatchObject({ code: 'STORE_FULL' });
    await expect(store.set('repo', 'x/y')).rejects.toMatchObject({ code: 'STORE_FULL' });
    vi.restoreAllMocks();
    expect(await store.openAnswers()).toEqual([]);
  });
  it('asks the disk to confirm, not only the memory', async () => {
    const seen: (string | undefined)[] = [];
    const real = IDBDatabase.prototype.transaction;
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
      if (args[1] === 'readwrite') seen.push(args[2]?.durability);
      return real.apply(this, args);
    });
    await store.set('repo', 'x/y');
    await store.change('settings', () => ({}));
    await store.putAnswer(answer(1));
    await store.putFiles([file('a'), file('b')]);
    await store.closePart(file('c'), 'k3f9wt', [1]);
    await store.markSent(['a', 'b']);
    await store.renameFile('c', file('d'));
    await store.removeFiles(['a', 'b']);
    await store.putBlobs([{ sha: '1', text: 'one' }]);
    await store.removeBlobs(['1']);
    // One step each: ten calls, ten transactions
    expect(seen).toEqual(Array.from({ length: 10 }, () => 'strict'));
  });
  it('a newer version of the app in another tab is reported, not waited for forever', async () => {
    const seen: string[] = [];
    store.close();
    store = await openStore(name, (code) => seen.push(code));
    const newer = indexedDB.open(name, 99);
    await new Promise((resolve) => { newer.onsuccess = resolve; });
    newer.result.close();
    expect(seen).toEqual(['STORE_BLOCKED']);
    await expect(store.files()).rejects.toMatchObject({ code: 'STORE_BLOCKED' });
    await expect(store.putAnswer(answer(1))).rejects.toMatchObject({ code: 'STORE_BLOCKED' });
  });
});
