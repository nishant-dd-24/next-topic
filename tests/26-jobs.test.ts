import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { freeLeft, nextJob } from '../src/app/jobs.ts';
import type { JobDeps } from '../src/app/jobs.ts';
import { workOut } from '../src/app/knowledge.ts';
import { readEntry } from '../src/core/schema.ts';
import type { AnyFile, LessonFile, ListFile, ModelsFile, Turn } from '../src/core/types.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import { gather } from '../src/io/sync.ts';
import { secondCopy } from '../src/io/unsent.ts';
import type { CheckerTest } from '../src/core/tryout.ts';
import checker from '../data/try-the-checker.json';
import models from '../data/models.json';
import starterData from '../data/starter.json';
import { FakeAi } from './fakes/ai.ts';
import { FakeClock, FakePhone } from './fakes/device.ts';

const starter = starterData as ListFile;
const question = starter.topics[0]?.parts[0]?.first;
if (question === undefined) throw new Error('starter');
const HYDROGEN = 'Gemini 4 Hydrogen';
let count = 0;
let ai: FakeAi;
let clock: FakeClock;
let deps: JobDeps;
let busy = false;

const put = async (file: AnyFile, at: string) => {
  const path = `phone/${at.slice(0, 7)}/${at.slice(8, 10)}-${at.slice(11, 13)}${at.slice(14, 16)}-${file.code}`;
  await deps.store.putFiles([{ path, text: JSON.stringify(file), sent: true }]);
  return path;
};
const lesson = (code: string, at: string, turns: Partial<Turn>[] = [{}], tutor = 'meta/muse-ember-1.1'): LessonFile => ({
  v: 1, kind: 'lesson', code, topic: 'start.numbers.floats', where: 'app', day: at.slice(0, 10), from: at, to: at, tutor: { model: tutor, thinking: 'high' },
  turns: turns.map((t, i) => ({ n: i + 1, at, asked: question.ask, said: 'mine ' + String(i + 1), reply: 'Yes.', question: 'first', key_id: question.key_id, try: 1, result: 'right', judged_by: 'tutor', ...t })) });
/** The checker has passed, unless a test says otherwise */
const passed = async (on = '2026-12-27') => {
  const file = structuredClone(models) as ModelsFile;
  for (const m of file.models) if (m.name === HYDROGEN) { m.at = '2026-12-27T08:00:00+05:30'; m.tried_check = [{ thinking: 'high', on, missed: 6, false_alarms: 1, gave_away_found: 6, passed: true }]; }
  await put({ ...file, code: 'mmmmmm', at: '2026-12-27T08:00:00+05:30' }, '2026-12-27T08:00:00+05:30');
};
const files = async () => (await deps.store.files()).map((f) => readEntry(f.path, f.text, clock.now())).flatMap((r) => (r.ok ? [r.value.file] : []));
const run = async () => { await refresh(); return nextJob(deps); };
async function refresh() {
  const knowledge = workOut(await gather(deps.store, clock.now()), starter, models as ModelsFile);
  deps = { ...deps, knowledge: () => knowledge };
}
beforeEach(async () => {
  count += 1;
  ai = new FakeAi();
  clock = new FakeClock(Date.UTC(2026, 11, 28, 4, 0, 0));
  busy = false;
  const phone = new FakePhone();
  phone.keys.set('google', 'FALSE-KEY-g');
  phone.keys.set('openrouter', 'FALSE-KEY-r');
  const store = await openStore('jobs-' + String(count), () => undefined);
  const knowledge = workOut(await gather(store, clock.now()), starter, models as ModelsFile);
  deps = { store, copy: secondCopy(phone), keys: openKeys(phone, 'jk' + String(count)), clock, who: 'phone', ask: ai.ask, starter, knowledge: () => knowledge, spent_inr: () => 0, closed: () => undefined,
    checker_test: checker as unknown as CheckerTest, busy: () => busy };
});

describe('the second look', () => {
  it('reads the oldest unchecked lesson and writes a file of its own', async () => {
    await passed();
    await put(lesson('bbbbbb-1', '2026-12-28T09:00:00+05:30'), '2026-12-28T09:00:00+05:30');
    const path = await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    ai.script = ['answer 1: 1+ 2- 3+ | sure | They left out the nearest value.'];
    expect(await run()).toEqual({ did: 'look', path: 'phone/2026-12/28-0930-aaaaaa-1-look' });
    expect(path).toContain('aaaaaa-1');
    expect(ai.calls[0]).toMatchObject({ model: HYDROGEN, thinking: 'high', service: 'google' });
    expect((await files()).find((f) => f.kind === 'look')).toMatchObject({
      lesson: 'aaaaaa-1', by: { model: 'gemini-4-hydrogen', thinking: 'high' }, judged: [{ n: 1, marks: '1+ 2- 3+', sure: true }], used: { look: { usd: 0 } } });
    expect((await deps.store.unsent()).map((f) => f.path)).toEqual(['phone/2026-12/28-0930-aaaaaa-1-look']);
    ai.script = ['answer 1: 1+ 2+ 3+ | sure'];
    await run();
    expect(await run()).toMatchObject({ did: 'nothing' });
    expect(ai.calls).toHaveLength(2);
  });
  it('a line is missing: it asks once more for that answer alone, then keeps what it has', async () => {
    await passed();
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30', [{}, {}]), '2026-12-27T09:00:00+05:30');
    ai.script = ['answer 1: 1+ 2+ 3+ | sure', 'nonsense'];
    await run();
    // A second file for the same lesson in the same minute would have the same name: it waits, and asks nobody meanwhile
    expect(await run()).toEqual({ did: 'nothing', until: clock.now() + 60_000 });
    expect(ai.calls).toHaveLength(1);
    clock.time += 60_000;
    await run();
    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[1]?.user).toContain('ANSWER 2');
    expect(ai.calls[1]?.user).not.toContain('ANSWER 1 ');
    expect(await run()).toMatchObject({ did: 'nothing' });
    const looks = (await files()).filter((f) => f.kind === 'look');
    expect(looks.flatMap((l) => l.judged.map((j) => j.n))).toEqual([1]);
  });
  it('nobody checks who hasn\'t passed, and no model checks itself', async () => {
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    ai.script = ['nonsense'];
    expect((await run()).did).toBe('checker test');
    await passed();
    await deps.store.set('jobs', { test: null, tried: {}, bad: { day: '', count: 0, topics: {} } });
    await deps.store.removeFiles((await deps.store.files()).filter((f) => f.text.includes('"lesson"')).map((f) => f.path));
    await put(lesson('cccccc-1', '2026-12-27T09:00:00+05:30', [{}], 'gemini-4-hydrogen'), '2026-12-27T09:00:00+05:30');
    expect((await run()).did).not.toBe('look');
  });
  it('lessons without anything to judge need no look, and those older than seven days belong to the laptop', async () => {
    await passed();
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30', [{ result: 'question' }]), '2026-12-27T09:00:00+05:30');
    await put(lesson('bbbbbb-1', '2026-12-20T09:00:00+05:30'), '2026-12-20T09:00:00+05:30');
    expect((await run()).did).toBe('nothing');
  });
  it('gets what they had said in the part before, and only the question\'s own points', async () => {
    await passed();
    const file = lesson('aaaaaa-2', '2026-12-27T09:30:00+05:30', [{ n: 11, try: 2 }]);
    await put({ ...lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30', [{ n: 10, said: 'first idea', result: 'not yet' }]) }, '2026-12-27T09:00:00+05:30');
    await put({ v: 1, kind: 'look', code: 'aaaaaa-1-look', at: '2026-12-27T09:10:00+05:30', lesson: 'aaaaaa-1', by: { model: 'm', thinking: 'high' }, judged: [{ n: 10, marks: '1- 2- 3-', sure: true }], found: [] }, '2026-12-27T09:10:00+05:30');
    await put(file, '2026-12-27T09:30:00+05:30');
    ai.script = ['answer 11: 1+ 2+ 3+ | sure'];
    expect(await run()).toMatchObject({ did: 'look', path: expect.stringContaining('aaaaaa-2-look') as string });
    expect(ai.calls[0]?.user).toContain('BEFORE THIS, to QUESTION A\n> first idea');
  });
  it('an answer that is of no use costs a try, a used-up day doesn\'t', async () => {
    await passed();
    const path = await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    ai.script = [{ error: 'AI_DOWN' }];
    await run();
    expect((await deps.store.get('jobs'))?.tried[path] ?? 0).toBe(0);
    clock.time += 60_000;
    ai.script = ['nonsense'];
    expect(await run()).toEqual({ did: 'look', path: null });
    expect(await run()).toEqual({ did: 'look', path: null });
    expect((await run()).did).toBe('nothing');
    expect(ai.calls).toHaveLength(3);
    // Nothing was free of charge for the counting: what no file holds is kept
    expect(Object.keys((await deps.store.get('loose')) ?? {})).toEqual(['look']);
  });
  it('a paid checker stops at the limit', async () => {
    const file = structuredClone(models) as ModelsFile;
    for (const m of file.models) { m.at = '2026-12-27T08:00:00+05:30'; if (m.name === 'Muse Ember 1.1') m.tried_check = [{ thinking: 'high', on: '2026-12-27', missed: 6, false_alarms: 1, gave_away_found: 6, passed: true }]; }
    file.models = file.models.filter((m) => m.name !== HYDROGEN);
    await put({ ...file, models: [...file.models, { ...(models as ModelsFile).models[1] as ModelsFile['models'][number], at: '2026-12-27T08:00:00+05:30', removed: true }], code: 'mmmmmm', at: '2026-12-27T08:00:00+05:30', check: 'Muse Ember 1.1' }, '2026-12-27T08:00:00+05:30');
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30', [{}], 'other-model'), '2026-12-27T09:00:00+05:30');
    deps = { ...deps, spent_inr: () => 600 };
    expect((await run()).did).toBe('nothing');
    deps = { ...deps, spent_inr: () => 0 };
    ai.script = ['answer 1: 1+ 2+ 3+ | sure'];
    expect((await run()).did).toBe('look');
    expect(ai.calls).toHaveLength(1);
  });
  it('only the device that taught asks for it', async () => {
    await passed();
    const file = lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30');
    await deps.store.putFiles([{ path: 'laptop/2026-12/27-0900-aaaaaa-1', text: JSON.stringify(file), sent: true }]);
    expect((await run()).did).toBe('nothing');
  });
});

describe('limits', () => {
  it('waits while the person waits for a reply', async () => {
    await passed();
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    busy = true;
    expect((await run()).did).toBe('nothing');
    expect(ai.calls).toHaveLength(0);
  });
  it('the day is used up: nothing more until midnight in California', async () => {
    await passed();
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    ai.script = [{ error: 'AI_DAY_USED', wait_ms: null }];
    const until = Date.UTC(2026, 11, 28, 8, 0, 0); // 13:30 in India
    expect(await run()).toEqual({ did: 'nothing', until });
    expect(await run()).toEqual({ did: 'nothing', until });
    expect(ai.calls).toHaveLength(1);
    clock.time = until;
    ai.script = ['answer 1: 1+ 2+ 3+ | sure'];
    expect((await run()).did).toBe('look');
  });
  it('the third "too many requests" in a row counts as a used-up day', async () => {
    await passed();
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    ai.script = [{ error: 'AI_BUSY', wait_ms: 60_000 }];
    expect(await run()).toEqual({ did: 'nothing', until: clock.now() + 60_000 });
    clock.time += 60_000;
    await run();
    clock.time += 60_000;
    expect(await run()).toEqual({ did: 'nothing', until: Date.UTC(2026, 11, 28, 8, 0, 0) });
  });
  it('knows what is left when the limit is known', async () => {
    await passed();
    expect(await freeLeft(deps, HYDROGEN)).toBeNull();
    const file = structuredClone(models) as ModelsFile;
    for (const m of file.models) if (m.name === HYDROGEN) { m.at = '2026-12-28T08:00:00+05:30'; m.replies_a_day = 20; }
    await put({ ...file, code: 'nnnnnn', at: '2026-12-28T08:00:00+05:30' }, '2026-12-28T08:00:00+05:30');
    await put(lesson('aaaaaa-1', '2026-12-27T09:00:00+05:30'), '2026-12-27T09:00:00+05:30');
    ai.script = ['answer 1: 1+ 2+ 3+ | sure'];
    await run();
    expect(await freeLeft(deps, HYDROGEN)).toBe(19);
  });
});

describe('the test of the checker', () => {
  const data = checker as unknown as CheckerTest;
  /** Finds every planted mistake */
  const perfect = (user: string): string => {
    const one = data.lessons.find((l) => user.includes('> ' + (l.turns[0]?.said.split('\n')[0] ?? '')) && l.turns.every((t) => user.includes(t.said.split('\n')[0] ?? '')));
    if (one === undefined) throw new Error('which lesson?');
    const points = new Map(starter.topics.flatMap((t) => t.parts.flatMap((p) => [p.first, p.then])).map((q) => [q.key_id, q.key.length]));
    return one.turns.map((t) => {
      const plan = one.planted.find((p) => p.n === t.n && (p.kind === 'accepted' || p.kind === 'refused'));
      const all = Array.from({ length: points.get(t.key_id) ?? 0 }, (_, i) => String(i + 1) + '+').join(' ');
      const marks = plan?.marks ?? (t.result === 'right' ? all : all.replace('1+', '1-'));
      return `answer ${String(t.n)}: ${marks} | sure`;
    }).concat(one.planted.filter((p) => p.kind === 'statement').map((p) => `wrong ${String(p.n)}: "x" | sure | y | z`)).join('\n');
  };
  it('16 requests, one at a time, goes on after a used-up day, and then the model may check', async () => {
    const answer = (n: number) => { ai.onCall = (input) => { ai.script = ai.calls.length > n ? [{ error: 'AI_DAY_USED', wait_ms: null }] : [perfect(input.request.user)]; }; };
    answer(10);
    for (let i = 0; i < 10; i++) expect((await run()).did).toBe('checker test');
    expect(await run()).toEqual({ did: 'nothing', until: Date.UTC(2026, 11, 28, 8, 0, 0) });
    clock.time = Date.UTC(2026, 11, 28, 8, 0, 0);
    answer(99);
    for (let i = 0; i < 6; i++) expect((await run()).did).toBe('checker test');
    expect(ai.calls).toHaveLength(17);
    await refresh();
    expect(deps.knowledge().settings.models.find((m) => m.name === HYDROGEN)?.tried_check).toMatchObject([{ thinking: 'high', missed: 0, false_alarms: 0, passed: true }]);
    expect((await files()).filter((f) => f.kind === 'models')).toHaveLength(1);
  });
  it('its requests have the form of a real check', async () => {
    ai.onCall = (input) => { ai.script = [perfect(input.request.user)]; };
    await run();
    expect(ai.calls[0]?.system).toContain('You check a lesson that another tutor gave.');
    expect(ai.calls[0]?.user).toMatch(/^TOPIC /);
    expect(ai.calls[0]?.user).not.toContain('planted');
  });
});

describe('drafts', () => {
  const add = async (n: number) => {
    const code = 'ddddd' + String(n);
    await put({ v: 1, kind: 'change', code, at: `2026-12-28T0${String(n)}:00:00+05:30`, do: 'add', topic: 'new-' + code, now: { title: 'Own ' + code, note: '', before: null } }, `2026-12-28T0${String(n)}:00:00+05:30`);
  };
  const GOOD = 'part: Ice\nask: Why does ice float?\nkey: it is lighter than water\nhide: lighter\nhint: what sinks?\nthen: What happens to a full bottle in the freezer?\nkey: it bursts\nhide: bursts\nhint: does water need more room then?';
  it('prepares the next topic when fewer than three are waiting, at most three a day, and throws bad ones away', async () => {
    await passed();
    for (const n of [2, 3, 4, 5, 6]) await add(n);
    // All three starter topics are waiting, so nothing is needed
    expect((await run()).did).toBe('nothing');
    await put(lesson('aaaaaa-1', '2026-12-28T09:00:00+05:30', [{ result: 'question' }]), '2026-12-28T09:00:00+05:30');
    ai.script = ['Here are some questions!', GOOD];
    expect((await run()).did).toBe('draft');
    expect((await files()).filter((f) => f.kind === 'draft')).toEqual([]);
    expect((await run()).did).toBe('draft');
    const [made] = (await files()).filter((f) => f.kind === 'draft');
    expect(made).toMatchObject({ topic: 'new-ddddd2', by: { model: 'gemini-4-hydrogen' }, parts: [{ name: 'Ice' }] });
    expect(ai.calls[0]?.user).toContain('TOPIC Own ddddd2');
    // Three are waiting again
    expect((await run()).did).toBe('nothing');
  });
  it('three on one day, bad ones included, then no more until tomorrow', async () => {
    await passed();
    for (const n of [2, 3, 4, 5, 6]) await add(n);
    for (const [i, topic] of starter.order.entries()) await put({ ...lesson('aaaaa' + String(i + 2) + '-1', '2026-12-28T09:0' + String(i) + ':00+05:30', [{ result: 'question', key_id: starter.topics[i]?.parts[0]?.first.key_id ?? '' }]), topic }, '2026-12-28T09:0' + String(i) + ':00+05:30');
    ai.script = ['bad', GOOD, 'bad', GOOD];
    for (let i = 0; i < 3; i++) expect((await run()).did).toBe('draft');
    expect((await run()).did).toBe('nothing');
    clock.time += 86_400_000;
    expect((await run()).did).toBe('draft');
    expect(ai.calls).toHaveLength(4);
  });
  it('only a free model writes drafts', async () => {
    await passed();
    for (const n of [2, 3, 4]) await add(n);
    await put(lesson('aaaaaa-1', '2026-12-28T09:00:00+05:30', [{ result: 'question' }]), '2026-12-28T09:00:00+05:30');
    await deps.keys.remove('google');
    expect((await run()).did).toBe('nothing');
    expect(ai.calls).toHaveLength(0);
  });
});
