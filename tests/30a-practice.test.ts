import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app/app.ts';
import type { App, AppDeps } from '../src/app/app.ts';
import { cards, chatBack, chatOut, judgeCard, readPaste, savePaste } from '../src/app/practice.ts';
import { readEntry } from '../src/core/schema.ts';
import type { LessonFile, ListFile, ModelsFile, PartState, TopicStates } from '../src/core/types.ts';
import type { CheckerTest, TutorTest } from '../src/core/tryout.ts';
import { openGitHub } from '../src/io/github.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import { secondCopy } from '../src/io/unsent.ts';
import checker from '../data/try-the-checker.json';
import models from '../data/models.json';
import starterData from '../data/starter.json';
import tutorData from '../data/try-the-tutor.json';
import { FakeAi } from './fakes/ai.ts';
import { FakeClock, FakePhone } from './fakes/device.ts';

const starter = starterData as ListFile;
const tutor = tutorData as TutorTest;
const TOPIC = 'start.numbers.floats';
let count = 0;
let ai: FakeAi;
let app: App;
let deps: AppDeps;
let clock: FakeClock;
beforeEach(async () => {
  count += 1;
  ai = new FakeAi();
  clock = new FakeClock(Date.UTC(2026, 11, 28, 3, 0, 0));
  const phone = new FakePhone();
  phone.keys.set('google', 'FALSE-KEY-g');
  phone.keys.set('openrouter', 'FALSE-KEY-r');
  const name = 'extras-' + String(count);
  deps = { store: await openStore(name, () => undefined), copy: secondCopy(phone), phone, keys: openKeys(phone, name + 'k'), clock, ask: ai.ask, online: () => true,
    github: (repo, token) => openGitHub({ repo, token, fetch: () => Promise.reject(new TypeError('no GitHub here')) }), starter, models: models as ModelsFile, tutor_test: tutor, checker_test: checker as unknown as CheckerTest };
  app = createApp(deps);
  await app.start();
});
const lessons = async (): Promise<LessonFile[]> => (await deps.store.files()).flatMap((f) => {
  const read = readEntry(f.path, f.text, clock.now());
  if (!read.ok) throw new Error(f.path + read.detail);
  return read.value.file.kind === 'lesson' ? [read.value.file] : [];
});

describe('practice from memory', () => {
  it('has the prepared questions, and one tap writes the own judgement', async () => {
    const { list, states } = app.state().knowledge;
    const [card] = cards(list, states, '2026-12-28', TOPIC);
    expect(card).toMatchObject({ topic: TOPIC, question: 'first', ask: starter.topics[0]?.parts[0]?.first.ask, key: starter.topics[0]?.parts[0]?.first.key });
    expect(cards(list, states, '2026-12-28', null).map((c) => c.topic)).toEqual(starter.order);
    if (card === undefined) return;
    await judgeCard(app, card, 'got it', true);
    expect(await lessons()).toMatchObject([{ where: 'memory', topic: TOPIC, turns: [{ question: 'first', key_id: card.key_id, try: 3, result: 'got it', judged_by: 'you' }] }]);
    expect(ai.calls).toEqual([]);
    expect(app.state().knowledge.states[TOPIC]?.parts[0]).toMatchObject({ ends_as: 'got it' });
  });
});

describe('which cards', () => {
  const part = (more: Partial<PartState>): PartState => ({ name: 'P', asks: 'first', open: null, ends_as: null, due: null, gap: null, checked: false, judged_by: null, model: null, explained_in_a_row: 0, skipped: false, then_skipped: false, last: null, ...more });
  const states = (parts: PartState[]): TopicStates => ({ [TOPIC]: { id: TOPIC, parts, due: parts.map((p) => p.due).find((d) => d !== null) ?? null, last: '2026-12-20T09:00:00+05:30', in_the_middle: false, begun: true } });
  const done = { ends_as: 'without help' as const, last: '2026-12-20T09:00:00+05:30', gap: 3 };
  it('only parts that are due, when one is', () => {
    const { list } = app.state().knowledge;
    const both = states([part({ ...done, asks: 'then', due: '2026-12-28' }), part({ ...done, asks: 'first', due: '2027-02-01' })]);
    expect(cards(list, both, '2026-12-28', TOPIC).map((c) => [c.part, c.question])).toEqual([[list.topics[TOPIC]?.parts[0]?.name, 'then']]);
    expect(cards(list, both, '2026-12-27', TOPIC)).toHaveLength(2);
  });
  it('a question of the tutor becomes the changed case, and a part with nothing left to ask has no card', () => {
    const { list } = app.state().knowledge;
    const both = states([part({ ...done, asks: 'again', due: '2026-12-28' }), part({ asks: null, due: '2026-12-28' })]);
    expect(cards(list, both, '2026-12-28', TOPIC).map((c) => c.question)).toEqual(['then']);
    expect(cards(list, both, '2026-12-28', null)[0]?.topic).toBe(TOPIC);
  });
  it('an unknown topic has none', () => {
    expect(cards(app.state().knowledge.list, {}, '2026-12-28', 'no.such')).toEqual([]);
  });
});

describe('another chat app', () => {
  it('the prompt goes out with a code, and the notes come home', async () => {
    const out = await chatOut(app, TOPIC);
    const first = starter.topics[0]?.parts[0]?.first;
    expect(out.prompt).toContain('NOTES ' + out.code + ' ' + TOPIC);
    expect(out.prompt).toContain('ASK FIRST: ' + String(first?.ask));
    expect(out.link).toMatch(/^https:\/\/chatgpt\.com\/\?q=/);
    const text = `NOTES ${out.code} ${TOPIC}\nAsked: ${String(first?.ask)}\nI said: my words\nYou: accepted\nStopped at: x\nShaky: none\nEND ${out.code}`;
    const pasted = await readPaste(app, text);
    expect(pasted).toMatchObject([{ topic: TOPIC, block: { whole: true } }]);
    expect(await lessons()).toEqual([]);
    await savePaste(app, pasted);
    expect(await lessons()).toMatchObject([{ code: out.code + '-1', where: 'chatgpt', back: 'pasted', pasted: text, turns: [{ key_id: first?.key_id, said: 'my words', result: 'pasted' }] }]);
    // The same block again: it is there already
    expect(await savePaste(app, pasted)).toBe(0);
    expect((await readPaste(app, text))[0]?.saved).toBe(true);
    expect(await lessons()).toHaveLength(1);
    // More of the same lesson: a part of its own, and its answers go on counting
    const more = await readPaste(app, text.replace('my words', 'more words'));
    expect(await savePaste(app, more)).toBe(1);
    expect((await lessons()).map((l) => [l.code, l.turns.map((x) => x.n)]).sort()).toEqual([[out.code + '-1', [1]], [out.code + '-2', [2]]]);
  });
  it('notes with an unknown code are matched by the topic, others wait for the weekly step', async () => {
    const block = (code: string, topic: string) => `NOTES ${code} ${topic}\nAsked: a\nI said: b\nYou: accepted\nEND ${code}`;
    const pasted = await readPaste(app, block('zzzzz2', TOPIC) + '\n' + block('zzzzz3', 'some.other'));
    expect(pasted.map((p) => p.topic)).toEqual([TOPIC, null]);
    await savePaste(app, pasted);
    expect((await lessons()).map((l) => l.topic).sort()).toEqual(['new-zzzzz3', TOPIC]);
    await expect(readPaste(app, 'just text')).rejects.toMatchObject({ code: 'NOTES_NONE' });
  });
  it('without notes one tap keeps the place, and "Didn\'t start" writes nothing', async () => {
    const out = await chatOut(app, TOPIC);
    await chatBack(app, out.code, "didn't start");
    expect(await lessons()).toEqual([]);
    const again = await chatOut(app, TOPIC);
    await chatBack(app, again.code, 'shaky');
    expect(await lessons()).toMatchObject([{ where: 'chatgpt', back: 'tapped', keys: [expect.any(String), expect.any(String)], turns: [{ n: 1, question: 'then', result: 'shaky', judged_by: 'you' }] }]);
  });
  it('the prompt says what they got and what is open, and no code is used twice', async () => {
    const [one, two] = cards(app.state().knowledge.list, {}, '2026-12-28', TOPIC);
    if (one === undefined) throw new Error('card');
    expect((await chatOut(app, TOPIC)).prompt).not.toContain('LAST TIME');
    await judgeCard(app, one, 'got it', false);
    if (two !== undefined) await judgeCard(app, two, 'shaky', false);
    const out = await chatOut(app, TOPIC);
    expect(out.prompt).toContain(`LAST TIME I got ${one.part}.` + (two === undefined ? '' : ` Open: ${two.part}.`));
    for (let i = 0; i < 32; i++) await chatOut(app, TOPIC);
    const chats = (await deps.store.get('chats')) ?? {};
    expect(Object.keys(chats)).toHaveLength(30);
    expect(chats[out.code]).toBeUndefined();
  });
  it('notes can\'t pretend to belong to a lesson of the app', async () => {
    const [card] = cards(app.state().knowledge.list, {}, '2026-12-28', TOPIC);
    if (card === undefined) throw new Error('card');
    await judgeCard(app, card, 'got it', false);
    const code = (await lessons())[0]?.code.slice(0, 6) ?? '';
    const pasted = await readPaste(app, `NOTES ${code} some.other\nAsked: a\nI said: b\nYou: accepted\nEND ${code}`);
    expect(pasted[0]?.topic).toBeNull();
    await savePaste(app, pasted);
    expect((await lessons()).filter((l) => l.code.startsWith(code))).toHaveLength(1);
  });
});

