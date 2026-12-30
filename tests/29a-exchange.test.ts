import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createExchange, oneAtATime } from '../src/app/exchange.ts';
import type { Exchange } from '../src/app/exchange.ts';
import type { ErrorCode } from '../src/core/errors.ts';
import type { Change } from '../src/core/types.ts';
import { openGitHub } from '../src/io/github.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import type { Store, StoredFile } from '../src/io/store.ts';
import { secondCopy } from '../src/io/unsent.ts';
import starterData from '../data/starter.json';
import { FakeClock, FakePhone, settle } from './fakes/device.ts';
import { FakeGitHub, REPO } from './fakes/github.ts';

const TOKEN = 'github_pat_FALSE0KEY0';
const LIST = JSON.stringify(starterData);
const NOW = Date.UTC(2026, 11, 28, 3, 0, 0);
const changeFile = (code: string, who = 'laptop', what: Change = { do: 'drop', topic: 'start.net.loading' }): StoredFile => ({ path: `${who}/2026-12/28-0800-${code}`, text: JSON.stringify({ v: 1, kind: 'change', code, at: '2026-12-28T08:00:00+05:30', ...what }), sent: false });
const onGitHub = (file: StoredFile) => ({ [`lessons/${file.path}.json`]: file.text });
let count = 0;
let store: Store;
let clock: FakeClock;
let phone: FakePhone;
let fake: FakeGitHub;
let online: boolean;
let arrived: number;
let changed: number;
let one: Exchange;
const make = (): Exchange => createExchange({ store, copy: secondCopy(phone), keys: openKeys(phone, 'k'), clock, who: 'phone', changed: () => { changed += 1; }, arrived: () => { arrived += 1; return Promise.resolve(); },
  github: (repo, token) => openGitHub({ repo, token, fetch: (url, init) => (online ? fake.fetch(url, init) : Promise.reject(new TypeError('Failed to fetch'))) }) });
const connect = (more: Partial<{ repo: string; token: string; until: string }> = {}) => one.connect({ repo: REPO, token: TOKEN, until: '2027-03-27', ...more });
beforeEach(async () => {
  count += 1;
  store = await openStore('exchange-' + String(count), () => undefined);
  clock = new FakeClock(NOW);
  phone = new FakePhone();
  fake = new FakeGitHub({ 'list/app.json': LIST, ...onGitHub(changeFile('aaaaa2')) });
  fake.token = TOKEN;
  online = true;
  arrived = 0;
  changed = 0;
  one = make();
});

describe('one at a time', () => {
  it('a call while one runs gets one more run after it, shared by all who asked', async () => {
    const ends: (() => void)[] = [];
    let runs = 0;
    const work = oneAtATime(() => { runs += 1; return new Promise((done) => { ends.push(done); }); });
    const first = work();
    const second = work();
    const third = work();
    expect(second).toBe(third);
    expect(runs).toBe(1);
    ends[0]?.();
    await first;
    await settle();
    expect(runs).toBe(2);
    ends[1]?.();
    await second;
    await settle();
    expect(runs).toBe(2);
  });
  it('an error reaches the one who waits, and the next call works again', async () => {
    let fail = true;
    const work = oneAtATime(async () => { await settle(); if (fail) throw new Error('x'); });
    const first = work();
    const second = work();
    fail = false;
    await expect(first).resolves.toBeUndefined();
    await second;
    fail = true;
    await expect(work()).rejects.toThrow('x');
    fail = false;
    await expect(work()).resolves.toBeUndefined();
  });
});

describe('connecting', () => {
  it('nothing connected: no request goes out', async () => {
    await one.open();
    await one.sync();
    expect(one.state()).toEqual({ connected: false, working: false, problem: null, last: null, loading: null });
    expect(fake.log).toEqual([]);
  });
  it('checks everything, stores it and brings the list', async () => {
    expect(await connect({ repo: ' ' + REPO + ' ', token: '"' + TOKEN + '"' })).toBeNull();
    expect(one.state()).toEqual({ connected: true, working: false, problem: null, last: NOW, loading: null });
    expect(await store.get('repo')).toBe(REPO);
    expect(await store.get('token_until')).toBe('2027-03-27');
    expect(phone.keys.get('github')).toBe(TOKEN);
    expect(arrived).toBeGreaterThan(0);
    expect(changed).toBeGreaterThan(0);
  });
  it.each<[string, () => void, Partial<{ repo: string; token: string; until: string }>, ErrorCode]>([
    ['another kind of token', () => undefined, { token: 'ghp_FALSEKEY' }, 'TOKEN_KIND'], ['a token GitHub refuses', () => { fake.token = 'github_pat_other'; }, {}, 'TOKEN_REFUSED'],
    ['a token that may only read', () => { fake.canWrite = false; }, {}, 'TOKEN_READ_ONLY'], ['a public repository', () => { fake.isPrivate = false; }, {}, 'REPO_WRONG'],
    ['a repository without a list', () => { fake.push({ 'list/app.json': null }); }, {}, 'REPO_WRONG'], ['a list that can\'t be read', () => { fake.push({ 'list/app.json': '{}' }); }, {}, 'REPO_WRONG'],
    ['a name that is no repository', () => undefined, { repo: 'https://x' }, 'REPO_WRONG'], ['a name that leads elsewhere', () => undefined, { repo: 'owner/..' }, 'REPO_WRONG'],
    ['a day that is over', () => undefined, { until: '2026-12-28' }, 'TOKEN_REFUSED'], ['no signal', () => { online = false; }, {}, 'OFFLINE'],
  ])('%s: says so and stores nothing', async (_name, spoil, more, code) => {
    spoil();
    expect(await connect(more)).toBe(code);
    expect(one.state().connected).toBe(false);
    expect(phone.keys.size).toBe(0);
    expect(await store.get('repo')).toBeNull();
  });
  it('a new token for the same repository fetches nothing twice', async () => {
    await connect();
    fake.token = 'github_pat_FALSE0KEY1';
    fake.log.length = 0;
    expect(await connect({ token: 'github_pat_FALSE0KEY1' })).toBeNull();
    expect(phone.keys.get('github')).toBe('github_pat_FALSE0KEY1');
    // One text: the list that is checked before anything is stored
    expect(fake.log.filter((line) => line.startsWith('GET git/blobs'))).toHaveLength(1);
  });
  it('another repository is refused while something is unsent, and otherwise nothing of the old one stays', async () => {
    await connect();
    online = false;
    await store.putFiles([changeFile('ccccc2', 'phone')]);
    online = true;
    const old = fake;
    fake = new FakeGitHub({ 'list/app.json': LIST });
    fake.token = TOKEN;
    expect(await connect({ repo: 'someone/other' })).toBe('REPO_WRONG');
    expect(await store.get('repo')).toBe(REPO);
    fake = old;
    await one.sync();
    fake = new FakeGitHub({ 'list/app.json': LIST });
    fake.token = TOKEN;
    fake.repo = 'someone/other';
    expect(await connect({ repo: 'someone/other' })).toBeNull();
    expect(await store.files()).toEqual([]);
    expect(Object.keys((await store.get('seen'))?.files ?? {})).toEqual(['list/app.json']);
    expect(Object.keys(fake.files()).filter((path) => path.startsWith('lessons/'))).toEqual([]);
  });
});

describe('fetching and sending', () => {
  beforeEach(async () => { await connect(); fake.log.length = 0; });
  it('sends what is unsent', async () => {
    await store.putFiles([changeFile('ccccc2', 'phone')]);
    await one.sync();
    expect(Object.keys(fake.files())).toContain('lessons/phone/2026-12/28-0800-ccccc2.json');
    expect(await store.unsent()).toEqual([]);
  });
  it('something closed while it is sending goes out in the run after it', async () => {
    await store.putFiles([changeFile('ccccc2', 'phone')]);
    const later: Promise<void>[] = [];
    fake.before = (line) => {
      if (line.startsWith('POST git/trees') && later.length === 0) later.push(store.putFiles([changeFile('ccccc3', 'phone')]).then(() => one.sync()));
      return undefined;
    };
    await one.sync();
    await Promise.all(later);
    expect(Object.keys(fake.files())).toContain('lessons/phone/2026-12/28-0800-ccccc3.json');
  });
  it('three calls at once are at most two runs', async () => {
    await Promise.all([one.sync(), one.sync(), one.sync()]);
    expect(fake.log.filter((line) => line.startsWith('GET git/ref')).length).toBeLessThanOrEqual(2);
  });
  it('no signal: says so, keeps the time of the last complete one, and is well again afterwards', async () => {
    online = false;
    clock.time += 60_000;
    await one.sync();
    expect(one.state()).toMatchObject({ problem: 'OFFLINE', last: NOW, working: false });
    online = true;
    await one.sync();
    expect(one.state()).toMatchObject({ problem: null, last: NOW + 60_000 });
  });
  it('a refused token stops at once: nothing is sent', async () => {
    fake.token = 'github_pat_other';
    await store.putFiles([changeFile('ccccc2', 'phone')]);
    await one.sync();
    expect(one.state()).toMatchObject({ connected: true, problem: 'TOKEN_REFUSED' });
    expect(fake.log).toHaveLength(1);
    expect(await store.unsent()).toHaveLength(1);
  });
  it('the key can\'t be opened: says so and touches nothing', async () => {
    phone.broken.add('github');
    await one.sync();
    expect(one.state()).toMatchObject({ connected: true, problem: 'KEYS_UNREADABLE' });
    expect(fake.log).toEqual([]);
    const again = make();
    await again.open();
    expect(again.state()).toMatchObject({ connected: true, problem: 'KEYS_UNREADABLE' });
  });
  it('the key was removed: not connected, and the lessons stay', async () => {
    await phone.keyRemove({ name: 'github' });
    await one.sync();
    expect(one.state().connected).toBe(false);
    expect(await store.get('repo')).toBe(REPO);
    expect(await store.blobShas()).not.toEqual([]);
  });
});

describe('what is still missing', () => {
  const many = () => Object.fromEntries(Array.from('23456789').flatMap((c) => Object.entries(onGitHub(changeFile('bbbbb' + c)))));
  const cutAfter = (texts: number) => { let n = 0; fake.before = (line) => { if (line.startsWith('GET git/blobs') && ++n > texts) throw new TypeError('Failed to fetch'); return undefined; }; };
  it('a new device is loading until everything was here once, also after a restart', async () => {
    fake.push(many());
    // The first text is the list that connect checks, the second the same one again
    cutAfter(4);
    expect(await connect()).toBeNull();
    expect(one.state()).toMatchObject({ connected: true, last: null, loading: { first: true } });
    expect(one.state().loading?.missing).toBeGreaterThan(0);
    const again = make();
    await again.open();
    expect(again.state()).toMatchObject({ connected: true, loading: { missing: 0, first: true } });
    fake.before = null;
    await again.sync();
    expect(again.state()).toMatchObject({ loading: null, last: NOW });
  });
  it('a device that had everything once stays usable while new files are missing', async () => {
    await connect();
    fake.push(many());
    cutAfter(2);
    clock.time += 60_000;
    await one.sync();
    expect(one.state()).toMatchObject({ last: NOW, loading: { first: false } });
    const again = make();
    await again.open();
    expect(again.state().loading).toBeNull();
  });
});

describe('an older month', () => {
  it('comes with its texts, and without a connection it says so', async () => {
    await expect(one.month('2026-12')).rejects.toMatchObject({ code: 'OFFLINE' });
    await connect();
    expect((await one.month('2026-12')).entries.map(({ path }) => path)).toEqual(['laptop/2026-12/28-0800-aaaaa2']);
    expect((await one.month('2026-11')).entries).toEqual([]);
  });
});
