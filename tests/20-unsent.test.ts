import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openStore } from '../src/io/store.ts';
import type { OpenAnswer, Store, StoredFile } from '../src/io/store.ts';
import { recover, secondCopy } from '../src/io/unsent.ts';
import { FakePhone } from './fakes/device.ts';

let count = 0;
let store: Store;
let phone: FakePhone;
const answer = (n: number, done = false): OpenAnswer => ({
  code: 'k3f9wt', n, done, turn: { n, at: '2026-12-27T09:00:00+05:30', question: 'first', said: 'पेज ' + String(n) },
  lesson: { v: 1, kind: 'lesson', topic: 'a.b', where: 'app', day: '2026-12-27', from: '2026-12-27T09:00:00+05:30', part: 1 } });
const file: StoredFile = { path: 'phone/2026-12/27-0900-k3f9wt-1', text: '{"v":1}', sent: false };
beforeEach(async () => {
  count += 1;
  store = await openStore('unsent-' + String(count), () => undefined);
  phone = new FakePhone();
});

describe('the second copy of unsent answers', () => {
  it('has a name that Android accepts and holds everything', async () => {
    const copy = secondCopy(phone);
    await copy.putAnswer(answer(12));
    await copy.putFile(file);
    expect([...phone.unsent.keys()].sort()).toEqual(['a-k3f9wt-0012', 'f-2026-12-27-0900-k3f9wt-1']);
    expect(JSON.parse(phone.unsent.get('a-k3f9wt-0012') ?? '')).toEqual(answer(12));
  });
  it('goes away only when told', async () => {
    const copy = secondCopy(phone);
    await copy.putAnswer(answer(1));
    await copy.putAnswer(answer(2));
    await copy.putFile(file);
    await copy.removeAnswers('k3f9wt', [1]);
    await copy.removeFiles([file.path]);
    expect([...phone.unsent.keys()]).toEqual(['a-k3f9wt-0002']);
  });
  it('a full phone is an error, not a quiet loss', async () => {
    phone.full = true;
    await expect(secondCopy(phone).putAnswer(answer(1))).rejects.toMatchObject({ code: 'SECOND_COPY' });
    await expect(secondCopy(phone).putFile(file)).rejects.toMatchObject({ code: 'SECOND_COPY' });
    // At the start the original is there, but its copy can't be written: that is said, not hidden
    await store.putAnswer(answer(1));
    await expect(recover(store, phone)).rejects.toMatchObject({ code: 'SECOND_COPY' });
  });
  it('the laptop has none, and that is fine', async () => {
    await secondCopy(null).putAnswer(answer(1));
    expect(await recover(store, null)).toEqual({ restored: 0, unreadable: [] });
  });
});

describe('at every start', () => {
  const inStore = async () => [(await store.openAnswers()).map((a) => a.n), (await store.files()).map((f) => f.path)];
  it('Android emptied the database: everything comes back', async () => {
    const copy = secondCopy(phone);
    await copy.putAnswer(answer(3));
    await copy.putAnswer(answer(4, true));
    await copy.putFile(file);
    expect(await recover(store, phone)).toEqual({ restored: 3, unreadable: [] });
    expect(await inStore()).toEqual([[3, 4], [file.path]]);
    expect(await store.unsent()).toHaveLength(1);
    // A second start restores nothing twice
    expect(await recover(store, phone)).toEqual({ restored: 0, unreadable: [] });
  });
  it('the copies are missing: they are written again', async () => {
    await store.putAnswer(answer(1));
    await store.putFiles([file]);
    await recover(store, phone);
    expect([...phone.unsent.keys()].sort()).toEqual(['a-k3f9wt-0001', 'f-2026-12-27-0900-k3f9wt-1']);
  });
  it('the app closed between closing the part and clearing up: no answer comes back twice', async () => {
    await secondCopy(phone).putAnswer(answer(1, true));
    await secondCopy(phone).putAnswer(answer(2, true));
    const closed: StoredFile = { ...file, text: JSON.stringify({ v: 1, kind: 'lesson', code: 'k3f9wt-1', turns: [{ n: 1 }, { n: 2 }] }) };
    await store.closePart(closed, 'k3f9wt', [1, 2]);
    expect(await recover(store, phone)).toEqual({ restored: 0, unreadable: [] });
    expect(await inStore()).toEqual([[], [file.path]]);
    expect([...phone.unsent.keys()]).toEqual(['f-2026-12-27-0900-k3f9wt-1']);
  });
  it('the same when only the copy of the closed part is left', async () => {
    await secondCopy(phone).putAnswer(answer(1, true));
    await secondCopy(phone).putFile({ ...file, text: JSON.stringify({ v: 1, kind: 'lesson', code: 'k3f9wt-1', turns: [{ n: 1 }] }) });
    expect(await recover(store, phone)).toEqual({ restored: 1, unreadable: [] });
    expect(await inStore()).toEqual([[], [file.path]]);
  });
  it('a file GitHub has already is not sent again', async () => {
    await secondCopy(phone).putFile(file);
    await store.putFiles([{ ...file, sent: true }]);
    await recover(store, phone);
    expect(await store.unsent()).toEqual([]);
    expect(phone.unsent.size).toBe(0);
  });
  it('the newer of two versions of one answer wins: the one with the reply', async () => {
    await secondCopy(phone).putAnswer(answer(1));
    await store.putAnswer(answer(1, true));
    await recover(store, phone);
    expect((await store.openAnswers())[0]?.done).toBe(true);
    expect(JSON.parse(phone.unsent.get('a-k3f9wt-0001') ?? '')).toMatchObject({ done: true });
    await store.putAnswer(answer(2));
    await secondCopy(phone).putAnswer(answer(2, true));
    await recover(store, phone);
    expect((await store.openAnswers())[1]?.done).toBe(true);
  });
  it('a copy that can\'t be read is named and kept, and spoils nothing', async () => {
    await secondCopy(phone).putAnswer(answer(1));
    phone.unsent.set('a-k3f9wt-0002', '{"half');
    phone.unsent.set('a-k3f9wt-0003', '{}');
    phone.broken.add('a-k3f9wt-0003');
    const result = await recover(store, phone);
    expect(result).toEqual({ restored: 1, unreadable: ['a-k3f9wt-0002', 'a-k3f9wt-0003'] });
    expect(phone.unsent.size).toBe(3);
  });
  it('the same number in another lesson closes nothing', async () => {
    await secondCopy(phone).putAnswer(answer(1, true));
    await store.putFiles([{ ...file, path: 'phone/2026-12/27-0900-m4t7vz-1', text: JSON.stringify({ v: 1, kind: 'lesson', code: 'm4t7vz-1', turns: [{ n: 1 }] }), sent: true }]);
    expect(await recover(store, phone)).toEqual({ restored: 1, unreadable: [] });
    expect((await store.openAnswers()).map((a) => a.n)).toEqual([1]);
  });
  it('a part that was sent already still closes its answers', async () => {
    await secondCopy(phone).putAnswer(answer(1, true));
    await store.putAnswer(answer(1, true));
    await store.putFiles([{ ...file, text: JSON.stringify({ v: 1, kind: 'lesson', code: 'k3f9wt-1', turns: [{ n: 1 }] }), sent: true }]);
    expect(await recover(store, phone)).toEqual({ restored: 0, unreadable: [] });
    expect(await inStore()).toEqual([[], [file.path]]);
    expect(phone.unsent.size).toBe(0);
    expect(await store.unsent()).toEqual([]);
  });
  it('an old copy of a file that got a new code doesn\'t come back as a second lesson', async () => {
    const text = (code: string) => JSON.stringify({ v: 1, kind: 'lesson', code, topic: 'a.b', turns: [{ n: 1, said: 'x' }] });
    await secondCopy(phone).putFile({ ...file, text: text('k3f9wt-1') });
    await store.putFiles([{ path: 'phone/2026-12/27-0900-m4t7vz-1', text: text('m4t7vz-1'), sent: false }]);
    expect(await recover(store, phone)).toEqual({ restored: 0, unreadable: [] });
    expect((await store.files()).map((f) => f.path)).toEqual(['phone/2026-12/27-0900-m4t7vz-1']);
    expect([...phone.unsent.keys()]).toEqual(['f-2026-12-27-0900-m4t7vz-1']);
  });
  it('a broken copy whose original is there is written anew, and a strange name is only named', async () => {
    await store.putAnswer(answer(1));
    phone.unsent.set('a-k3f9wt-0001', '{"half');
    phone.unsent.set('a-k3f9wt-0002', JSON.stringify(answer(3)));
    phone.unsent.set('other', JSON.stringify(answer(4)));
    expect(await recover(store, phone)).toEqual({ restored: 0, unreadable: ['a-k3f9wt-0002', 'other'] });
    expect(JSON.parse(phone.unsent.get('a-k3f9wt-0001') ?? '')).toEqual(answer(1));
    expect((await store.openAnswers()).map((a) => a.n)).toEqual([1]);
  });
});
