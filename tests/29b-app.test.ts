import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app/app.ts';
import type { App, AppDeps } from '../src/app/app.ts';
import type { Code, LessonFile, ListFile, ModelsFile } from '../src/core/types.ts';
import type { CheckerTest, TutorTest } from '../src/core/tryout.ts';
import { openGitHub } from '../src/io/github.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import { secondCopy } from '../src/io/unsent.ts';
import checker from '../data/try-the-checker.json';
import models from '../data/models.json';
import starterData from '../data/starter.json';
import tutor from '../data/try-the-tutor.json';
import { madeUpTopic } from './build.ts';
import { FakeAi } from './fakes/ai.ts';
import { FakeClock, FakePhone, settle } from './fakes/device.ts';
import { FakeGitHub, REPO } from './fakes/github.ts';

const starter = starterData as ListFile;
const TOKEN = 'github_pat_FALSE0KEY0';
const LIST: ListFile = { v: 1, built: '2026-12-27T08:00:00+05:30', rules: starter.rules, draft: starter.draft, look: starter.look, order: ['a.one', 'b.two', 'c.three', 'd.four'], renamed: {}, confirmed: {},
  topics: ['a.one', 'b.two', 'c.three', 'd.four'].map((id) => ({ ...madeUpTopic(['A'], id), title: id, subject: 'S ' + id })) };
const lesson = (code: Code, topic: string, day: string): LessonFile => ({ v: 1, kind: 'lesson', code: code + '-1', topic, where: 'app', day, from: day + 'T09:00:00+05:30', to: day + 'T09:01:00+05:30', tutor: { model: 'm', thinking: 'high' },
  turns: [{ n: 1, at: day + 'T09:00:30+05:30', asked: 'q', said: 's', reply: 'Yes.', question: 'first', key_id: 'zzzzzz'.replaceAll('z', 'a'), try: 1, result: 'question', judged_by: 'tutor' }] });
const remote = () => new FakeGitHub({
  'list/app.json': JSON.stringify(LIST), 'list/settled.json': '{"v":1,"settled":[]}', 'list/syllabus.json': '{"v":1,"topics":[]}',
  'lessons/laptop/2026-12/20-0900-aaaaa2-1.json': JSON.stringify(lesson('aaaaa2', 'b.two', '2026-12-20')) });
let count = 0;
let ai: FakeAi;
let clock: FakeClock;
let phone: FakePhone;
let fake: FakeGitHub;
let online = true;
async function make(name: string, keep: { phone?: FakePhone } = {}): Promise<{ app: App; deps: AppDeps }> {
  phone = keep.phone ?? new FakePhone();
  const deps: AppDeps = { store: await openStore(name, () => undefined), copy: secondCopy(phone), phone, keys: openKeys(phone, name + 'k'), clock, ask: ai.ask, online: () => online,
    github: (repo, token) => openGitHub({ repo, token, fetch: (url, init) => (online ? fake.fetch(url, init) : Promise.reject(new TypeError('Failed to fetch'))) }),
    starter, models: models as ModelsFile, tutor_test: tutor as TutorTest, checker_test: checker as unknown as CheckerTest };
  return { app: createApp(deps), deps };
}
/** Until everything that is on its way has come to rest, the storage too */
const rest = async () => { for (let i = 0; i < 10; i++) await settle(); };
const connect = (app: App) => app.connect({ repo: REPO, token: TOKEN, until: '2027-03-27' });
beforeEach(() => {
  count += 1;
  ai = new FakeAi();
  ai.script = ['Yes.\n## 1+ 2+'];
  clock = new FakeClock(Date.UTC(2026, 11, 28, 3, 0, 0));
  fake = remote();
  fake.token = TOKEN;
  online = true;
});

describe('before anything is connected', () => {
  it('the three starter topics are there, and no request goes out', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    expect(app.state()).toMatchObject({ ready: true, connected: false, today: '2026-12-28', loading: null, corrections: [], sync: { problem: null, unsent: 0, oldest: null }, kept: null, trial: null, distrusted: [] });
    expect(app.state().models['Muse Ember 1.1']).toEqual({ key: 'none', pause: null, free_left: null, free_until: null, pace: {} });
    expect(app.state().suggestions.map((s) => s.topic)).toEqual(starter.order);
    expect(fake.log).toEqual([]);
    expect(ai.calls).toEqual([]);
  });
});

describe('connecting', () => {
  it('checks the token first, then brings the own list', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    expect(await connect(app)).toBeNull();
    expect(app.state()).toMatchObject({ connected: true, token: { until: '2027-03-27', soon: false }, loading: null, keys: { github: { state: 'ok', last_four: 'KEY0' } } });
    expect(app.state().knowledge.list.order).toEqual(LIST.order);
    expect(app.state().suggestions).toHaveLength(3);
  });
  it('says what is wrong, and nothing changes', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    fake.canWrite = false;
    expect(await connect(app)).toBe('TOKEN_READ_ONLY');
    expect(app.state()).toMatchObject({ connected: false, keys: { github: { state: 'none' } } });
    expect(app.state().suggestions.map((s) => s.topic)).toEqual(starter.order);
  });
  it('warns seven days before the token runs out', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await app.connect({ repo: REPO, token: TOKEN, until: '2027-01-04' });
    expect(app.state().token.soon).toBe(true);
  });
  it('a new device suggests nothing of its list until every lesson is there', async () => {
    const many = Object.fromEntries(Array.from('23456789').map((c) => [`lessons/laptop/2026-12/20-0901-bbbbb${c}-1.json`, JSON.stringify({ ...lesson('bbbbb' + c, 'a.one', '2026-12-20'), from: '2026-12-20T09:01:00+05:30' })]));
    fake.push(many);
    const { app } = await make('app-' + String(count));
    await app.start();
    fake.before = (line, n) => { if (n > 14 && line.startsWith('GET git/blobs')) throw new TypeError('Failed to fetch'); return undefined; };
    await connect(app);
    expect(app.state()).toMatchObject({ connected: true, suggestions: [], loading: { first: true } });
    expect(app.state().loading?.missing).toBeGreaterThan(0);
    fake.before = null;
    await app.resume();
    expect(app.state().loading).toBeNull();
    expect(app.state().suggestions).toHaveLength(3);
  });
});

describe('opening again', () => {
  it('shows the last state at once, although GitHub doesn\'t answer', async () => {
    const name = 'app-' + String(count);
    const first = await make(name);
    await first.app.start();
    await connect(first.app);
    first.app.stop();
    first.deps.store.close();
    online = false;
    const second = await make(name, { phone });
    await second.app.start();
    expect(second.app.state()).toMatchObject({ ready: true, connected: true, sync: { problem: 'OFFLINE' } });
    expect(second.app.state().knowledge.list.order).toEqual(LIST.order);
    expect(second.app.state().suggestions).toHaveLength(3);
  });
  it('a lesson goes out when the app leaves the screen, and what the other device did comes in when it returns', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await connect(app);
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    const session = await app.lesson('a.one');
    await session.send('my answer');
    const before = Object.keys(fake.files()).length;
    await app.pause();
    await rest();
    expect(Object.keys(fake.files())).toHaveLength(before + 1);
    expect(app.state().sync.unsent).toBe(0);
    fake.push({ 'lessons/laptop/2026-12/28-0800-ccccc2.json': JSON.stringify({ v: 1, kind: 'change', code: 'ccccc2', at: '2026-12-28T08:00:00+05:30', do: 'drop', topic: 'd.four' }) });
    await app.resume();
    expect(app.state().knowledge.list.order).toEqual(['a.one', 'b.two', 'c.three']);
  });
  it('an answer that found no signal is still there two hours later, and goes out when signal is back', async () => {
    const name = 'app-' + String(count);
    const first = await make(name);
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    await first.app.start();
    ai.script = [{ error: 'OFFLINE' }];
    const session = await first.app.lesson(starter.order[0] ?? '');
    await session.send('written in the tunnel');
    expect(session.view()).toMatchObject({ phase: 'offline', waiting: 'written in the tunnel' });
    expect(first.app.state().sync.unsent).toBe(1);
    first.app.stop();
    first.deps.store.close();
    clock.time += 2 * 3_600_000;
    ai.script = [{ error: 'OFFLINE' }, 'Yes.\n## 1+ 2+ 3+ 4+'];
    const second = await make(name, { phone });
    await second.app.start();
    expect((await second.deps.store.openAnswers()).map((a) => [a.done, a.turn.said])).toEqual([[false, 'written in the tunnel']]);
    const again = await second.app.lesson(starter.order[0] ?? '');
    await rest();
    expect(again.view()).toMatchObject({ phase: 'offline', waiting: 'written in the tunnel' });
    ai.script = ['Yes.\n## 1+ 2+ 3+ 4+'];
    await second.app.resume();
    expect(again.view().waiting).toBeNull();
    expect(again.view().turns).toHaveLength(1);
  });
  it('leaving while a reply is on its way doesn\'t stop it: the part is closed and sent when it is there', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await connect(app);
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    const session = await app.lesson('a.one');
    let reply: (() => void) | null = null;
    ai.onCall = () => new Promise<void>((done) => { reply = done; });
    const sending = session.send('my answer');
    await rest();
    expect(session.view().phase).toBe('thinking');
    await app.pause();
    expect(session.view().phase).toBe('thinking');
    (reply as (() => void) | null)?.();
    await sending;
    await vi.waitFor(() => { expect(Object.keys(fake.files()).filter((path) => path.startsWith('lessons/phone/'))).toHaveLength(1); });
    await vi.waitFor(() => { expect(app.state().sync.unsent).toBe(0); });
  });
  it('an answer that was cut off by the end of the app becomes a closed part when another topic is opened', async () => {
    const name = 'app-' + String(count);
    const first = await make(name);
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    await first.app.start();
    const session = await first.app.lesson(starter.order[0] ?? '');
    await session.send('one');
    first.app.stop();
    first.deps.store.close();
    clock.time += 2 * 3_600_000;
    const second = await make(name, { phone });
    await second.app.start();
    // Older than an hour and nothing waits: closed at the start
    expect(await second.deps.store.openAnswers()).toEqual([]);
    expect((await second.deps.store.files()).map((f) => f.path)).toHaveLength(1);
  });
  it('storage that doesn\'t answer at the start is said, and tried again at the next return', async () => {
    const { app } = await make('app-' + String(count));
    phone.unsent.set('a-bbbbb2-0001', 'not JSON');
    phone.unsentNames = () => Promise.reject(Object.assign(new Error('phone'), { code: 'PHONE_FILE_READ' }));
    await app.start();
    expect(app.state()).toMatchObject({ ready: true });
    expect(app.state().sync.problem).not.toBeNull();
    phone.unsentNames = () => Promise.resolve({ names: [] });
    await app.resume();
    expect(app.state().sync.problem).toBeNull();
  });
  it('a new day begins while the app was away', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await app.pause();
    clock.time += 24 * 3_600_000;
    await app.resume();
    expect(app.state().today).toBe('2026-12-29');
  });
  it('the keys can\'t be opened any more: says so, and lessons stay', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await connect(app);
    phone.broken.add('github');
    await app.resume();
    expect(app.state()).toMatchObject({ keys: { github: { state: 'unreadable', last_four: null } }, sync: { problem: 'KEYS_UNREADABLE' } });
    expect(app.state().knowledge.list.order).toEqual(LIST.order);
  });
  it('something shared opens a form and writes nothing', async () => {
    const { app, deps } = await make('app-' + String(count));
    phone.launch = { kind: 'share', text: 'https://example.org/page\u202E', title: 'Page', cut: false };
    await app.start();
    expect(app.state().shared).toEqual({ text: 'https://example.org/page', title: 'Page', cut: false });
    expect(await deps.store.files()).toEqual([]);
    app.dropShared();
    expect(app.state().shared).toBeNull();
    phone.launch = { kind: 'ask' };
    phone.emit('launch');
    await rest();
    expect(app.state().wants).toBe('ask');
    app.dropWants();
    expect(app.state().wants).toBeNull();
  });
});

describe('changes', () => {
  it('are there at once, go out, and can be undone', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await connect(app);
    const code = await app.change({ do: 'drop', topic: 'a.one' });
    expect(app.state().knowledge.list.order).toEqual(['b.two', 'c.three', 'd.four']);
    await rest();
    await app.sync();
    expect(Object.keys(fake.files()).some((path) => path.endsWith(code + '.json'))).toBe(true);
    await app.undo(code);
    expect(app.state().knowledge.list.order).toEqual(LIST.order);
  });
  it('Three others: three new ones, and those shown stay away until tomorrow', async () => {
    fake.push({ 'list/app.json': JSON.stringify({ ...LIST, order: [...LIST.order, 'e.five', 'f.six'], topics: [...LIST.topics, ...['e.five', 'f.six'].map((id) => ({ ...madeUpTopic(['A'], id), title: id, subject: 'S ' + id }))] }) });
    const { app } = await make('app-' + String(count));
    await app.start();
    await connect(app);
    const first = app.state().suggestions.map((s) => s.topic);
    await app.threeOthers();
    const second = app.state().suggestions.map((s) => s.topic);
    expect(second).toHaveLength(3);
    expect(second.filter((id) => first.includes(id))).toEqual([]);
    clock.time += 24 * 3_600_000;
    await app.resume();
    expect(app.state().suggestions.map((s) => s.topic)).toEqual(first);
  });
  it('a correction can be decided, and then it is gone', async () => {
    const at = '2026-12-28T08:00:00+05:30';
    const file: LessonFile = { ...lesson('ccccc2', 'a.one', '2026-12-28'), from: at, turns: [{ n: 1, at, asked: 'q', said: 's', reply: 'Yes.', question: 'first', key_id: madeUpTopic(['A'], 'a.one').parts[0]?.first.key_id ?? '', try: 1, marks: '1+ 2+', result: 'right', judged_by: 'tutor' }] };
    fake.push({ 'lessons/phone/2026-12/28-0800-ccccc2-1.json': JSON.stringify(file), 'lessons/phone/2026-12/28-0801-ccccc2-1-look.json': JSON.stringify({
      v: 1, kind: 'look', code: 'ccccc2-1-look', at: '2026-12-28T08:01:00+05:30', lesson: 'ccccc2-1', by: { model: 'c', thinking: 'high' }, judged: [{ n: 1, marks: '1+ 2-', sure: true, why: 'x' }], found: [] }) });
    const { app } = await make('app-' + String(count));
    await app.start();
    await connect(app);
    const [open] = app.state().corrections;
    expect(open).toMatchObject({ kind: 'accepted', lesson: 'ccccc2', n: 1 });
    if (open !== undefined) await app.settle(open, 'right');
    expect(app.state().corrections).toEqual([]);
  });
});

describe('what the screens read', () => {
  it('a model: its key, its pause, and the average of its replies', async () => {
    const { app } = await make('app-' + String(count));
    await app.start();
    await app.putKey('openrouter', 'sk-or-FALSE1KEY1');
    await app.putKey('google', 'AIzaFALSE2KEY2');
    ai.script = ['Not yet. What else?\n## 1- 2-', { error: 'AI_BUSY', wait_ms: 300_000 }, 'Not yet. What else?\n## 1- 2-'];
    const session = await app.lesson(app.state().suggestions[0]?.topic ?? '');
    await session.send('a');
    const [first = ''] = app.state().knowledge.settings.teach;
    const level = session.view().model?.thinking ?? 'high';
    await vi.waitFor(() => { expect(app.state().models[first]).toMatchObject({ key: 'ok', pause: null, pace: { [level]: { count: 1 } } }); });
    expect(app.state().kept).toMatchObject({ topic: session.view().topic, question: 'What else?', hint: false, typed: '' });
    await session.send('b');
    await vi.waitFor(() => { expect(app.state().models[first]?.pause).toMatchObject({ why: 'busy' }); });
  });
  it('one answer can be taken out of the count', async () => {
    const { app, deps } = await make('app-' + String(count));
    await app.start();
    const code = await app.forget('aaaaa2-1', 3);
    const text = (await deps.store.files()).find((file) => file.path.endsWith('-' + code))?.text ?? '{}';
    expect(JSON.parse(text)).toMatchObject({ kind: 'settle', lesson: 'aaaaa2-1', n: 3, verdict: 'void', what: 'answer', by: 'you' });
  });
});

describe('lessons', () => {
  const begin = async () => {
    const made = await make('app-' + String(count));
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    await made.app.start();
    return made;
  };
  const [ONE = '', TWO = ''] = starter.order;
  it('two taps on the same topic are one lesson, and another topic closes it', async () => {
    const { app, deps } = await begin();
    const [a, b] = await Promise.all([app.lesson(ONE), app.lesson(ONE)]);
    expect(a).toBe(b);
    await a.send('my answer');
    expect(await app.lesson(ONE)).toBe(a);
    const other = await app.lesson(TWO);
    expect(other.view().topic).toBe(TWO);
    expect((await deps.store.files()).filter((f) => f.text.includes('my answer'))).toHaveLength(1);
    // What was just closed is known already when the next lesson opens
    expect(app.state().knowledge.states[ONE]?.parts.some((p) => p.open !== null || p.ends_as !== null)).toBe(true);
  });
  it('after more than an hour the same topic begins anew', async () => {
    const { app } = await begin();
    const first = await app.lesson(ONE);
    clock.time += 61 * 60_000;
    expect(await app.lesson(ONE)).not.toBe(first);
  });
  it('money and the number of unsent answers are right after every reply', async () => {
    const { app } = await begin();
    const session = await app.lesson(ONE);
    await session.send('my answer');
    await rest();
    const { money, sync } = app.state();
    expect(money.spent_inr).toBeGreaterThan(0);
    expect(sync).toMatchObject({ unsent: 1, oldest: '2026-12-28' });
    await app.pause();
    await rest();
    // Closed now, and counted once
    expect(app.state().money.spent_inr).toBeCloseTo(money.spent_inr, 6);
  });
  it('a question of one\'s own', async () => {
    const { app } = await begin();
    ai.script = ['A lock lets one in at a time.\n## question'];
    const session = await app.askBox('What is a lock?');
    expect(session.view()).toMatchObject({ title: 'What is a lock?', phase: 'thinking' });
    await vi.waitFor(() => { expect(session.view().turns).toHaveLength(1); });
  });
});

describe('background work', () => {
  /** Second by second, with time for the storage in between */
  const pass = async (seconds: number) => { for (let i = 0; i < seconds; i++) { await clock.move(1_000); await rest(); } };
  const free = async () => {
    const made = await make('app-' + String(count));
    // Ember teaches, so Hydrogen is tried as its checker
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    phone.keys.set('google', 'FALSE-KEY-g');
    await made.app.start();
    return made;
  };
  it('begins two seconds after the first screen, one request after the other, and stops with the app', async () => {
    const { app } = await free();
    expect(ai.calls).toHaveLength(0);
    await pass(1);
    expect(ai.calls).toHaveLength(0);
    await pass(1);
    expect(ai.calls).toHaveLength(1);
    await pass(2);
    expect(ai.calls).toHaveLength(2);
    app.stop();
    await pass(60);
    expect(ai.calls).toHaveLength(2);
  });
  it('rests while the app isn\'t seen, while something else runs, and without signal', async () => {
    const { app } = await free();
    await app.pause();
    await pass(30);
    expect(ai.calls).toHaveLength(0);
    let done: (() => void) | null = null;
    const running = app.alone(() => new Promise<void>((end) => { done = end; }));
    await app.resume();
    await pass(30);
    expect(ai.calls).toHaveLength(0);
    (done as (() => void) | null)?.();
    await running;
    await pass(5);
    expect(ai.calls.length).toBeGreaterThan(0);
    const before = ai.calls.length;
    online = false;
    await pass(30);
    expect(ai.calls.length).toBeLessThanOrEqual(before + 1);
  });
  it('an error shows no dialog and asks nothing again at once', async () => {
    const { app } = await free();
    ai.onCall = () => { ai.script = [{ error: 'AI_DOWN' }]; };
    await pass(300);
    expect(ai.calls.length).toBeGreaterThan(0);
    // Once a minute at most
    expect(ai.calls.length).toBeLessThan(7);
    expect(app.state().sync.problem).toBeNull();
  });
});

describe('keys, models and settings', () => {
  it('a key is stored, shown by its last four signs, and can be removed', async () => {
    const { app, deps } = await make('app-' + String(count));
    await app.start();
    const { settings } = app.state().knowledge;
    const mine = settings.models.find((m) => m.service === 'google');
    await deps.store.set('pauses', { [mine?.name ?? '']: { why: 'key', until: null }, other: { why: 'down', until: 5 } });
    expect(await app.putKey('google', 'two words')).toBe('KEY_WRITE');
    expect(await app.putKey('google', ' FALSE-KEY-1234 ')).toBeNull();
    expect(app.state().keys.google).toEqual({ state: 'ok', last_four: '1234' });
    // The model may try again with the new key
    expect(await deps.store.get('pauses')).toEqual({ other: { why: 'down', until: 5 } });
    await app.removeKey('google');
    expect(app.state().keys.google).toEqual({ state: 'none', last_four: null });
  });
  it('a changed model loses its pause, the others keep theirs', async () => {
    const { app, deps } = await make('app-' + String(count));
    await app.start();
    const { settings } = app.state().knowledge;
    const [a, b] = settings.models;
    if (a === undefined || b === undefined) throw new Error('models');
    await deps.store.set('pauses', { [a.name]: { why: 'gone', until: null }, [b.name]: { why: 'gone', until: null } });
    await app.saveModels({ ...settings, models: settings.models.map((m) => (m.name === a.name ? { ...m, thinking: m.levels[0] ?? m.thinking, usd_per_million_in: 9 } : m)) });
    expect(await deps.store.get('pauses')).toEqual({ [b.name]: { why: 'gone', until: null } });
    expect(app.state().knowledge.settings.models.find((m) => m.name === a.name)?.usd_per_million_in).toBe(9);
  });
  it('a setting stays, and every change makes a new state and calls each listener once', async () => {
    const { app, deps } = await make('app-' + String(count));
    await app.start();
    let calls = 0;
    const stop = app.subscribe(() => { calls += 1; });
    const before = app.state();
    expect(app.state()).toBe(before);
    await app.setSetting('read_aloud', true);
    expect(calls).toBe(1);
    expect(app.state()).not.toBe(before);
    expect(app.state()).toMatchObject({ settings: { read_aloud: true }, version: before.version + 1 });
    expect(await deps.store.get('settings')).toEqual({ read_aloud: true });
    stop();
    await app.setSetting('read_aloud', false);
    expect(calls).toBe(1);
  });
});
