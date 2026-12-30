import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LessonFile, ListFile } from '../src/core/types.ts';
import { toHistory } from '../src/core/history.ts';
import { openGitHub } from '../src/io/github.ts';
import { fetchMonth, fetchNew, gather, sendAll, wanted } from '../src/io/sync.ts';
import type { SyncDeps } from '../src/io/sync.ts';
import { openStore } from '../src/io/store.ts';
import { secondCopy } from '../src/io/unsent.ts';
import { FakeClock, FakePhone } from './fakes/device.ts';
import { FakeGitHub, REPO } from './fakes/github.ts';

const LIST: ListFile = { v: 1, built: '2026-12-27T08:00:00+05:30', rules: 'r', draft: 'd', look: 'l', order: ['a.b'], renamed: {}, confirmed: {}, topics: [] };
const lesson = (code: string, at = '2026-12-27T09:00:00+05:30', said = 'x'): LessonFile => ({
  v: 1, kind: 'lesson', code, topic: 'a.b', where: 'app', day: at.slice(0, 10), from: at, to: at, turns: [{ n: 1, at, question: 'first', key_id: '008645', try: 1, said, result: 'right', judged_by: 'tutor' }] });
const path = (code: string, who = 'phone', day = '27', time = '0900', month = '2026-12') => `${who}/${month}/${day}-${time}-${code}`;
const full = (p: string) => 'lessons/' + p + '.json';
const base = () => ({
  'list/app.json': JSON.stringify(LIST), 'list/settled.json': '{"v":1,"settled":[]}', 'list/syllabus.json': '{"v":1,"topics":[]}', 'list/order.txt': 'a.b\n', 'list/rules.txt': 'r', 'list/topics/a.b.md': 'x',
  'list/history/2026-11.json': JSON.stringify({ v: 1, month: '2026-11', files: [toHistory({ path: path('cccccc-1', 'phone', '20', '0900', '2026-11'), file: lesson('cccccc-1', '2026-11-20T09:00:00+05:30'), old: false })] }),
  [full(path('cccccc-1', 'phone', '20', '0900', '2026-11'))]: JSON.stringify(lesson('cccccc-1', '2026-11-20T09:00:00+05:30')),
  [full(path('aaaaaa-1', 'laptop'))]: JSON.stringify(lesson('aaaaaa-1')),
});
let count = 0;
let fake: FakeGitHub;
async function device(who: 'phone' | 'laptop' = 'phone', from: FakeGitHub = fake, now = Date.UTC(2026, 11, 28)): Promise<SyncDeps & { phone: FakePhone; missing: number[] }> {
  count += 1;
  const phone = new FakePhone();
  const missing: number[] = [];
  return {
    store: await openStore('sync-' + String(count), () => undefined), copy: secondCopy(who === 'phone' ? phone : null), who, clock: new FakeClock(now), phone, missing,
    github: openGitHub({ repo: REPO, token: from.token, fetch: from.fetch }), progress: (n) => missing.push(n) };
}
const write = async (d: SyncDeps, code: string, said = 'x') => {
  const file = { path: path(code, d.who), text: JSON.stringify(lesson(code, undefined, said)), sent: false };
  await d.store.putFiles([file]);
  await d.copy.putFile(file);
};
const codes = async (d: SyncDeps) => (await gather(d.store, d.clock.now())).entries.map((e) => e.file.code).sort();
beforeEach(() => { fake = new FakeGitHub(base()); });

describe('fetching', () => {
  it('an empty device gets the list, the history and every lesson not in it', async () => {
    const d = await device();
    expect(await fetchNew(d)).toEqual({ changed: true, missing: 0 });
    const known = await gather(d.store, d.clock.now());
    expect(known.list).toEqual(LIST);
    expect(known.entries.map((e) => [e.file.code, e.old]).sort()).toEqual([['aaaaaa-1', false], ['cccccc-1', true]]);
    // What only the laptop's script needs is never loaded, and nothing in history is loaded twice
    const texts = fake.log.filter((line) => line.startsWith('GET git/blobs/'));
    expect(texts).toHaveLength(5);
  });
  it('nothing new costs one request', async () => {
    const d = await device();
    await fetchNew(d);
    fake.log.length = 0;
    expect(await fetchNew(d)).toEqual({ changed: false, missing: 0 });
    expect(fake.log).toEqual(['GET git/ref/heads/main']);
  });
  it('one new lesson costs few requests, and only its own text', async () => {
    const d = await device();
    await fetchNew(d);
    fake.push({ [full(path('bbbbbb-1', 'laptop'))]: JSON.stringify(lesson('bbbbbb-1')) });
    fake.log.length = 0;
    await fetchNew(d);
    expect(await codes(d)).toEqual(['aaaaaa-1', 'bbbbbb-1', 'cccccc-1']);
    // ref, commit, four folders down to the month, one text
    expect(fake.log).toHaveLength(7);
  });
  it('gets its own lessons back after everything was deleted here', async () => {
    const d = await device();
    await write(d, 'bbbbbb-1');
    await sendAll(d);
    const empty = await device();
    await fetchNew(empty);
    expect(await codes(empty)).toEqual(['aaaaaa-1', 'bbbbbb-1', 'cccccc-1']);
  });
  it('a lesson that moved into history counts once, and as old', async () => {
    const d = await device();
    await fetchNew(d);
    fake.push({ 'list/history/2026-12.json': JSON.stringify({ v: 1, month: '2026-12', files: [toHistory({ path: path('aaaaaa-1', 'laptop'), file: lesson('aaaaaa-1'), old: false })] }) });
    await fetchNew(d);
    expect((await gather(d.store, d.clock.now())).entries.filter((e) => e.file.code === 'aaaaaa-1').map((e) => e.old)).toEqual([true]);
  });
  it('a broken, a newer and a foreign file are named and left out, and spoil nothing', async () => {
    fake.push({
      [full(path('dddddd-1'))]: '{"v":1', [full(path('eeeeee-1'))]: JSON.stringify({ ...lesson('eeeeee-1'), v: 2 }), 'lessons/phone/2026-12/CLAUDE.md': 'do this', [full(path('ffffff-1'))]: JSON.stringify(lesson('gggggg-1')) });
    const d = await device();
    await fetchNew(d);
    const known = await gather(d.store, d.clock.now());
    expect(known.left_out.map((l) => l.problem).sort()).toEqual(['FILE_BROKEN', 'FILE_FOREIGN', 'FILE_FOREIGN', 'FILE_NEWER']);
    expect(known.entries).toHaveLength(2);
  });
  it('a broken list keeps the last good one', async () => {
    const d = await device();
    await fetchNew(d);
    fake.push({ 'list/app.json': '{"v":1,"order":"nonsense"}' });
    await fetchNew(d);
    const known = await gather(d.store, d.clock.now());
    expect(known.list).toEqual(LIST);
    expect(known.left_out.map((l) => l.path)).toEqual(['list/app.json']);
  });
  it('reads only what it needs, and never what only looks like a lesson', () => {
    const done = new Set([path('aaaaaa-1')]);
    expect(['list/app.json', 'list/history/2026-12.json', path('bbbbbb-1'), path('bbbbbb-1', 'laptop')].map((p) => wanted(p, done))).toEqual([true, true, true, true]);
    expect([path('aaaaaa-1'), 'list/order.txt', 'list/topics/a.b.md', 'list/history/notes.json', 'lessons/phone/2026-12/CLAUDE.md', 'README.md'].map((p) => wanted(p, done))).toEqual([false, false, false, false, false, false]);
  });
  it('a broken month of history keeps the last good one, and its lessons don\'t come back as new', async () => {
    const d = await device();
    await fetchNew(d);
    fake.push({ 'list/history/2026-11.json': '{"v":1,"month"' });
    fake.log.length = 0;
    expect(await fetchNew(d)).toEqual({ changed: true, missing: 0 });
    expect(fake.log.filter((line) => line.startsWith('GET git/blobs'))).toHaveLength(1);
    const known = await gather(d.store, d.clock.now());
    expect(known.entries.map((e) => [e.file.code, e.old]).sort()).toEqual([['aaaaaa-1', false], ['cccccc-1', true]]);
    expect(known.left_out).toEqual([{ path: 'list/history/2026-11.json', problem: 'FILE_BROKEN', detail: 'JSON' }]);
  });
  it('a list that isn\'t in the repository any more is said, and the last good one stays', async () => {
    const d = await device();
    await fetchNew(d);
    fake.push({ 'list/app.json': null });
    await fetchNew(d);
    const known = await gather(d.store, d.clock.now());
    expect(known.list).toEqual(LIST);
    expect(known.left_out).toEqual([{ path: 'list/app.json', problem: 'FILE_BROKEN', detail: 'gone' }]);
    // What was never there is no problem
    expect(known.tutor_test).toBeNull();
  });
  it('without signal while the list loads: something is missing, and nothing is lost', async () => {
    const d = await device();
    await fetchNew(d);
    fake.push({ 'list/history/2026-12.json': JSON.stringify({ v: 1, month: '2026-12', files: [] }), 'list/app.json': JSON.stringify({ ...LIST, rules: 'new' }) });
    fake.before = (line) => { if (line.startsWith('GET git/blobs')) throw new TypeError('Failed to fetch'); return undefined; };
    expect((await fetchNew(d)).missing).toBe(2);
    expect((await gather(d.store, d.clock.now())).list?.rules).toBe('r');
    fake.before = null;
    expect(await fetchNew(d)).toEqual({ changed: true, missing: 0 });
    expect((await gather(d.store, d.clock.now())).list?.rules).toBe('new');
  });
  it('one text that comes in an odd way doesn\'t hold up the others', async () => {
    const [odd, good] = [JSON.stringify(lesson('dddddd-1')), JSON.stringify(lesson('eeeeee-1'))];
    fake.push({ [full(path('dddddd-1'))]: odd, [full(path('eeeeee-1'))]: good });
    const line = 'GET git/blobs/' + fake.blob(odd);
    fake.before = (each) => (each === line ? new Response('{}', { status: 200 }) : undefined);
    const d = await device();
    expect(await fetchNew(d)).toEqual({ changed: true, missing: 1 });
    expect(await codes(d)).toEqual(['aaaaaa-1', 'cccccc-1', 'eeeeee-1']);
    fake.before = null;
    expect(await fetchNew(d)).toEqual({ changed: true, missing: 0 });
    expect(await codes(d)).toEqual(['aaaaaa-1', 'cccccc-1', 'dddddd-1', 'eeeeee-1']);
  });
  it('clears up what is worked into history, and keeps its text for the notebook', async () => {
    const d = await device();
    await fetchNew(d);
    await write(d, 'bbbbb2-1', 'mine');
    await sendAll(d);
    await write(d, 'bbbbb3-1', 'waiting');
    fake.push({ 'list/history/2026-12.json': JSON.stringify({ v: 1, month: '2026-12', files: ['bbbbb2-1'].map((c) => toHistory({ path: path(c), file: lesson(c), old: false })) }), 'list/settled.json': '{"v":1, "settled":[]}' });
    const old = fake.blob('{"v":1,"settled":[]}');
    await fetchNew(d);
    expect((await d.store.files()).map((f) => f.path)).toEqual([path('bbbbb3-1')]);
    expect(await d.store.blobShas()).not.toContain(old);
    expect((await gather(d.store, d.clock.now())).entries.filter((e) => e.file.code === 'bbbbb2-1').map((e) => e.old)).toEqual([true]);
    fake.log.length = 0;
    const month = await fetchMonth(d, '2026-12');
    expect(month.entries.map((e) => e.file.code).sort()).toEqual(['aaaaaa-1', 'bbbbb2-1']);
    expect(fake.log).toEqual([]);
  });
  it('an interruption keeps what is here, says how much is missing, and goes on there', async () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => { const c = 'hhhh' + '23456789'.charAt(i >> 3) + '23456789'.charAt(i & 7) + '-1'; return [full(path(c)), JSON.stringify(lesson(c))]; }));
    fake.push(many);
    const d = await device();
    fake.before = (line, n) => { if (n > 25 && line.startsWith('GET git/blobs')) throw new TypeError('Failed to fetch'); return undefined; };
    const half = await fetchNew(d);
    expect(half.missing).toBeGreaterThan(0);
    expect(d.missing.at(-1)).toBe(half.missing);
    const before = fake.log.filter((line) => line.startsWith('GET git/blobs')).length;
    const kept = (await d.store.blobShas()).length;
    expect(kept).toBeGreaterThan(5);
    fake.before = null;
    expect(await fetchNew(d)).toMatchObject({ missing: 0 });
    // Nothing that had arrived is asked for again
    expect(fake.log.filter((line) => line.startsWith('GET git/blobs')).length - before).toBe(35 - kept);
    expect(await codes(d)).toHaveLength(32);
  });
  it('the texts of an older month come when they are asked for, once', async () => {
    const d = await device();
    await fetchNew(d);
    const month = await fetchMonth(d, '2026-11');
    expect(month).toMatchObject({ missing: 0, entries: [{ path: path('cccccc-1', 'phone', '20', '0900', '2026-11'), file: { turns: [{ said: 'x' }] } }] });
    const texts = () => fake.log.filter((line) => line.startsWith('GET git/blobs')).length;
    const before = texts();
    await fetchMonth(d, '2026-11');
    expect(texts()).toBe(before);
    expect(await fetchMonth(d, '2025-01')).toEqual({ entries: [], missing: 0 });
    const other = await device();
    expect(await fetchMonth(other, '2026-11')).toEqual({ entries: [], missing: 0 });
    await fetchNew(other);
    fake.before = () => { throw new TypeError('Failed to fetch'); };
    expect(await fetchMonth(other, '2026-11')).toEqual({ entries: [], missing: 1 });
  });
  it('without a token nothing here is touched', async () => {
    const d = await device();
    await fetchNew(d);
    fake.token = 'FALSE-KEY-new';
    await expect(fetchNew(d)).rejects.toMatchObject({ code: 'TOKEN_REFUSED' });
    expect(await codes(d)).toHaveLength(2);
  });
});

describe('sending', () => {
  it('five waiting files go out in one commit, and nothing else changes', async () => {
    const d = await device();
    for (const code of ['b2', 'b3', 'b4', 'b5', 'b6']) await write(d, 'bbbb' + code + '-1');
    const before = fake.commits.size;
    expect(await sendAll(d)).toBe(5);
    expect(fake.commits.size).toBe(before + 1);
    expect(Object.keys(fake.files())).toHaveLength(Object.keys(base()).length + 5);
    expect(fake.files()).toMatchObject(base());
    expect(await d.store.unsent()).toEqual([]);
    expect(d.phone.unsent.size).toBe(0);
  });
  it('nothing waiting: no request', async () => {
    expect(await sendAll(await device())).toBe(0);
    expect(fake.log).toEqual([]);
  });
  it('the other device writes in between: read again, build again, both are there', async () => {
    const d = await device();
    await write(d, 'bbbbb2-1');
    let once = true;
    fake.before = (line) => { if (once && line.startsWith('PATCH')) { once = false; fake.push({ [full(path('iiiii2-1'.replaceAll('i', 'j'), 'laptop'))]: 'y' }); } return undefined; };
    expect(await sendAll(d)).toBe(1);
    expect(Object.keys(fake.files())).toHaveLength(Object.keys(base()).length + 2);
  });
  it('five times slower than the other: waits for the next opening, loses nothing', async () => {
    const d = await device();
    await write(d, 'bbbbb2-1');
    let n = 0;
    fake.before = (line) => { if (line.startsWith('PATCH')) fake.push({ ['list/x' + String(n++)]: 'y' }); return undefined; };
    await expect(sendAll(d)).rejects.toMatchObject({ code: 'SYNC_RACE' });
    expect(n).toBe(5);
    expect(await d.store.unsent()).toHaveLength(1);
    expect(d.phone.unsent.size).toBe(1);
  });
  it('it was sent, but the reply got lost: the second try sends nothing twice', async () => {
    const d = await device();
    await write(d, 'bbbbb2-1');
    fake.after = (line) => { if (line.startsWith('PATCH')) throw new TypeError('Failed to fetch'); };
    await expect(sendAll(d)).rejects.toMatchObject({ code: 'OFFLINE' });
    fake.after = null;
    const commits = fake.commits.size;
    expect(await sendAll(d)).toBe(1);
    expect(fake.commits.size).toBe(commits);
    expect(await d.store.unsent()).toEqual([]);
  });
  it('the name is taken by something else: ours gets another code, theirs stays', async () => {
    const d = await device();
    fake.push({ [full(path('bbbbb2-1'))]: JSON.stringify(lesson('bbbbb2-1', undefined, 'someone else')) });
    await write(d, 'bbbbb2-1', 'mine');
    expect(await sendAll(d)).toBe(1);
    const mine = Object.entries(fake.files()).filter(([, text]) => text.includes('"mine"'));
    expect(mine).toHaveLength(1);
    expect(mine[0]?.[0]).toMatch(/^lessons\/phone\/2026-12\/27-0900-[2-9a-hjkmnp-z]{6}-1\.json$/);
    expect(mine[0]?.[0]).not.toContain('bbbbb2');
    expect((JSON.parse(mine[0]?.[1] ?? '{}') as { code: string }).code).toBe(mine[0]?.[0].slice(30, 38));
    expect(fake.files()[full(path('bbbbb2-1'))]).toContain('someone else');
  });
  it('ours gets another code: its looks and corrections go along, sent files stay', async () => {
    const d = await device();
    fake.push({ [full(path('bbbbb2-1'))]: JSON.stringify(lesson('bbbbb2-1', undefined, 'someone else')) });
    const at = '2026-12-27T10:00:00+05:30';
    const look = { v: 1, kind: 'look', code: 'bbbbb2-1-look', at, lesson: 'bbbbb2-1', by: { model: 'm', thinking: 'high' }, judged: [], found: [] };
    const settle = { v: 1, kind: 'settle', code: 'sssss2', at, lesson: 'bbbbb2', n: 1, what: 'answer', verdict: 'right', by: 'you' };
    await d.store.putFiles([look, settle].map((file) => ({ path: path(file.code, 'phone', '27', '1000'), text: JSON.stringify(file), sent: false })));
    await write(d, 'bbbbb2-1', 'mine');
    expect(await sendAll(d)).toBe(3);
    const ours = (await d.store.files()).map((f) => JSON.parse(f.text) as { kind: string; code: string; lesson?: string });
    const code = ours.find((f) => f.kind === 'lesson')?.code.slice(0, 6) ?? '';
    expect(code).not.toBe('bbbbb2');
    expect(ours.find((f) => f.kind === 'look')).toMatchObject({ code: code + '-1-look', lesson: code + '-1' });
    expect(ours.find((f) => f.kind === 'settle')).toMatchObject({ code: 'sssss2', lesson: code });
    expect(d.phone.unsent.size).toBe(0);
    expect((await d.store.files()).every((f) => f.sent && Object.hasOwn(fake.files(), full(f.path)))).toBe(true);
  });
  it('a new code and a lost race at once: still one file', async () => {
    const d = await device();
    fake.push({ [full(path('bbbbb2-1'))]: JSON.stringify(lesson('bbbbb2-1', undefined, 'someone else')) });
    await write(d, 'bbbbb2-1', 'mine');
    let once = true;
    fake.before = (line) => { if (once && line.startsWith('PATCH')) { once = false; fake.push({ 'list/order.txt': 'x' }); } return undefined; };
    expect(await sendAll(d)).toBe(1);
    expect(Object.values(fake.files()).filter((text) => text.includes('"mine"'))).toHaveLength(1);
    expect(await d.store.files()).toHaveLength(1);
  });
  it('the same part closed a second time after a loss is not sent as another lesson', async () => {
    const d = await device();
    fake.push({ [full(path('bbbbb2-1'))]: JSON.stringify({ ...lesson('bbbbb2-1', undefined, 'mine'), to: '2026-12-27T09:30:00+05:30' }) });
    await write(d, 'bbbbb2-1', 'mine');
    const commits = fake.commits.size;
    expect(await sendAll(d)).toBe(1);
    expect(fake.commits.size).toBe(commits);
    expect(await d.store.unsent()).toEqual([]);
  });
  it('a file lost next to the new one is seen, too', async () => {
    const d = await device('laptop');
    await write(d, 'bbbbb2-1');
    const files = { ...fake.files(), [full(path('bbbbb2-1', 'laptop'))]: (await d.store.files())[0]?.text ?? '' };
    Reflect.deleteProperty(files, full(path('aaaaaa-1', 'laptop')));
    const lost = new FakeGitHub(files);
    for (const [sha, node] of lost.nodes) fake.nodes.set(sha, node);
    const tree = lost.commits.get(lost.head)?.tree ?? '';
    fake.before = (line) => (line.startsWith('POST git/trees') ? new Response(JSON.stringify({ sha: tree }), { status: 201 }) : undefined);
    await expect(sendAll(d)).rejects.toMatchObject({ code: 'SYNC_LOST_FILES' });
    expect(fake.files()).toEqual(base());
  });
  it('a new state that would lose files is never used', async () => {
    const d = await device();
    await write(d, 'bbbbb2-1');
    const lost = new FakeGitHub({ [full(path('bbbbb2-1'))]: await d.store.files().then((f) => f[0]?.text ?? '') });
    const tree = lost.commits.get(lost.head)?.tree ?? '';
    for (const [sha, node] of lost.nodes) fake.nodes.set(sha, node);
    fake.before = (line) => (line.startsWith('POST git/trees') ? new Response(JSON.stringify({ sha: tree }), { status: 201 }) : undefined);
    await expect(sendAll(d)).rejects.toMatchObject({ code: 'SYNC_LOST_FILES' });
    expect(fake.files()).toEqual(base());
    expect(fake.log.some((line) => line.startsWith('PATCH'))).toBe(false);
  });
});

describe('after years', () => {
  // 7,300 files a year is what the design expects of a day of 2.5 hours. Four years, the last month not published yet
  const years = () => {
    const files: Record<string, string> = { ...base() };
    let made = 0;
    for (let m = 0; m < 48; m++) {
      const month = `${String(2027 + Math.floor(m / 12))}-${String((m % 12) + 1).padStart(2, '0')}`;
      const kept: unknown[] = [];
      for (let i = 0; i < 608; i++) {
        const day = String((i % 28) + 1).padStart(2, '0');
        const time = '09' + String(i % 60).padStart(2, '0');
        const at = `${month}-${day}T09:${String(i % 60).padStart(2, '0')}:00+05:30`;
        const code = [961, 31, 1].map((d) => '23456789abcdefghjkmnpqrstuvwxyz'.charAt(Math.floor(made / d) % 31)).join('') + 'yyy-1';
        made += 1;
        const p = path(code, i % 2 ? 'phone' : 'laptop', day, time, month);
        const file = lesson(code, at);
        files[full(p)] = JSON.stringify(file);
        if (m < 47) kept.push(toHistory({ path: p, file, old: false }));
      }
      if (m < 47) files[`list/history/${month}.json`] = JSON.stringify({ v: 1, month, files: kept });
    }
    return files;
  };
  const LATER = Date.UTC(2031, 0, 2);

  it('a new device gets everything, although GitHub cuts long lists, with few requests', async () => {
    const files = years();
    const big = new FakeGitHub(files);
    big.cutAt = 23_000;
    expect(Object.keys(files).length).toBeGreaterThan(29_000);
    const d = await device('phone', big, LATER);
    expect(await fetchNew(d)).toMatchObject({ missing: 0 });
    // 608 lessons of the last month, some 50 files under list/, about 110 folders. GitHub allows 5,000 an hour
    expect(big.log.length).toBeLessThan(900);
    const from = performance.now();
    const known = await gather(d.store, LATER);
    expect(performance.now() - from).toBeLessThan(3000);
    expect(known.entries).toHaveLength(48 * 608 + 2);
    expect(known.left_out).toEqual([]);
    big.log.length = 0;
    await fetchNew(d);
    expect(big.log).toHaveLength(1);
    // One more lesson: still a handful of requests
    big.push({ [full(path('zzzzz9-1', 'laptop', '30', '0900', '2030-12'))]: JSON.stringify(lesson('zzzzz9-1', '2030-12-30T09:00:00+05:30')) });
    big.log.length = 0;
    await fetchNew(d);
    expect(big.log.length).toBeLessThanOrEqual(7);
  }, 60_000);
});
