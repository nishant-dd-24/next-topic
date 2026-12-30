import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { workOut } from '../src/app/knowledge.ts';
import type { Knowledge } from '../src/app/knowledge.ts';
import { closeLeftovers } from '../src/app/saving.ts';
import { openAsk, openSession } from '../src/app/session.ts';
import type { Session, SessionDeps } from '../src/app/session.ts';
import type { AppError } from '../src/core/errors.ts';
import { AppError as Failure } from '../src/core/errors.ts';
import { readEntry } from '../src/core/schema.ts';
import type { LessonFile, ListFile, ModelsFile } from '../src/core/types.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import { gather } from '../src/io/sync.ts';
import { recover, secondCopy } from '../src/io/unsent.ts';
import models from '../data/models.json';
import starter from '../data/starter.json';
import { FakeAi } from './fakes/ai.ts';
import { FakeClock, FakePhone, settle } from './fakes/device.ts';

const TOPIC = 'start.numbers.floats';
const EMBER = 'Muse Ember 1.1';
const HYDROGEN = 'Gemini 4 Hydrogen';
const RIGHT = 'Yes: the errors were there before.\n## 1+ 2+ 3+';
const MISS = 'Not yet: "too few" isn\'t it. What does the machine keep?\n## 1- 2- 3-';
let count = 0;
let name = '';
let ai: FakeAi;
let clock: FakeClock;
let phone: FakePhone;
let deps: SessionDeps;
let closed = 0;
let spent = 0;

async function connect(): Promise<SessionDeps> {
  const store = await openStore(name, () => undefined);
  let knowledge: Knowledge = workOut(await gather(store, clock.now()), starter as ListFile, models as ModelsFile);
  return {
    store, copy: secondCopy(phone), keys: openKeys(phone, name + '-keys'), clock, who: 'phone', ask: ai.ask, starter: starter as ListFile, knowledge: () => knowledge, spent_inr: () => spent,
    closed: () => { closed += 1; void gather(store, clock.now()).then((g) => { knowledge = workOut(g, starter as ListFile, models as ModelsFile); }); } };
}
/** The app was closed without warning and is opened again. */
async function restart(): Promise<Session> {
  deps.store.close();
  deps = await connect();
  await recover(deps.store, phone);
  return openSession(deps, TOPIC);
}
beforeEach(async () => {
  count += 1;
  name = 'session-' + String(count);
  ai = new FakeAi();
  clock = new FakeClock(Date.UTC(2026, 11, 27, 3, 0, 0)); // 08:30 in India
  phone = new FakePhone();
  phone.keys.set('openrouter', 'FALSE-KEY-r');
  phone.keys.set('google', 'FALSE-KEY-g');
  closed = 0;
  spent = 0;
  deps = await connect();
});
const parts = async () => (await deps.store.files()).map((f) => {
  const read = readEntry(f.path, f.text, clock.now());
  if (!read.ok || read.value.file.kind !== 'lesson') throw new Error(f.path);
  return read.value.file;
});
const turnsOf = (list: LessonFile[]) => list.flatMap((l) => l.turns.map((t) => [t.n, t.result, t.try]));

describe('a lesson', () => {
  it('asks the first question word for word, saves the answer, then asks the tutor', async () => {
    const session = await openSession(deps, TOPIC);
    expect(session.view()).toMatchObject({ phase: 'answer', topic: TOPIC, on_table: (starter as ListFile).topics[0]?.parts[0]?.first.ask, model: { name: EMBER, thinking: 'high' }, turns: [] });
    ai.script = [RIGHT];
    // When the request goes out, the answer lies in both places already
    ai.onCall = async () => {
      expect((await deps.store.openAnswers()).map((a) => [a.n, a.done, a.turn.said])).toEqual([[1, false, 'my answer']]);
      expect(phone.unsent.size).toBe(1);
    };
    await session.send('  my answer ');
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]).toMatchObject({ service: 'openrouter', key: 'FALSE-KEY-r', thinking: 'high' });
    expect(session.view()).toMatchObject({ phase: 'answer', waiting: null, turns: [{ n: 1, said: 'my answer', reply: 'Yes: the errors were there before.', result: 'right' }] });
    expect(session.view().on_table).toBe((starter as ListFile).topics[0]?.parts[0]?.then.ask);
  });
  it('one part is closed after ten replies, and another when you leave', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = ['A page is 4 KB.\n## question'];
    for (let i = 0; i < 12; i++) await session.send('question ' + String(i));
    expect(await parts()).toHaveLength(1);
    expect(closed).toBe(1);
    await session.leave();
    const files = await parts();
    expect(files.map((f) => [f.code.slice(6), f.turns.length])).toEqual([['-1', 10], ['-2', 2]]);
    expect(files.flatMap((f) => f.turns.map((t) => t.n))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(new Set(files.map((f) => f.code.slice(0, 6))).size).toBe(1);
    expect(files[0]).toMatchObject({ where: 'app', day: '2026-12-27', topic: TOPIC, tutor: { model: 'meta/muse-ember-1.1', thinking: 'high' }, used: { teach: { usd: expect.closeTo(0.002, 6) as number } } });
    expect(await deps.store.openAnswers()).toEqual([]);
    // The second copy holds the two closed parts and no single answer any more
    expect([...phone.unsent.keys()].every((k) => k.startsWith('f-'))).toBe(true);
    // Leaving again writes nothing, and the same lesson can go on
    await session.leave();
    expect(await parts()).toHaveLength(2);
    await session.send('one more');
    await session.leave();
    expect((await parts()).at(-1)).toMatchObject({ code: files[0]?.code.replace('-1', '-3'), turns: [{ n: 13 }] });
  });
  it('two taps on Send are one answer', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT];
    await Promise.all([session.send('x'), session.send('x')]);
    expect(ai.calls).toHaveLength(1);
    expect(session.view().turns).toHaveLength(1);
  });
  it('an answer of more than 2,000 signs isn\'t sent, and an empty one is nothing', async () => {
    const session = await openSession(deps, TOPIC);
    await session.send('x'.repeat(2001));
    expect(session.view()).toMatchObject({ error: 'ANSWER_LONG', phase: 'answer' });
    await session.send('  \n ');
    expect(ai.calls).toHaveLength(0);
    expect(await deps.store.openAnswers()).toEqual([]);
  });
  it('the hint and the end of a topic need no tutor', async () => {
    const session = await openSession(deps, TOPIC);
    await session.hint();
    expect(session.view().on_table).toContain('Hint: in which number system');
    expect(session.view().can.hint).toBe(false);
    ai.script = [RIGHT, 'Yes.\n## 1+ 2+', RIGHT, 'Yes.\n## 1+ 2+'];
    for (let i = 0; i < 4; i++) await session.send('answer');
    expect(session.view()).toMatchObject({ phase: 'done', can: { more: true, say_back: true } });
    const before = ai.calls.length;
    await session.sayTopicBack('Numbers are rounded.');
    expect(ai.calls).toHaveLength(before);
    await session.leave();
    expect(turnsOf(await parts())).toEqual([[1, 'right', 3], [2, 'right', 1], [3, 'right', 1], [4, 'right', 1], [5, 'said back', undefined]]);
  });
  it('a quick check is one question of one part', async () => {
    const session = await openSession(deps, TOPIC, 'one question');
    ai.script = [RIGHT, 'Yes.\n## 1+ 2+'];
    await session.send('a');
    await session.send('b');
    expect(session.view().phase).toBe('done');
  });
  it('the box on Now: their question first, then a lesson on a topic of its own', async () => {
    ai.script = ['The browser asks a name server first. Which one would it ask?\n## question'];
    const session = await openAsk(deps, 'How does DNS caching work?');
    // It is stored, and the screen can show it while the tutor thinks
    expect(session.view()).toMatchObject({ phase: 'thinking', waiting: 'How does DNS caching work?', question: null });
    await vi.waitFor(() => { expect(session.view().phase).toBe('answer'); });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.user).toContain('How does DNS caching work?');
    expect(session.view()).toMatchObject({ title: 'How does DNS caching work?', turns: [{ n: 1, said: 'How does DNS caching work?', result: 'question' }] });
    await session.leave();
    const [file] = await parts();
    expect(file?.topic).toBe('new-' + String(file?.code.slice(0, 6)));
  });
  it('This seems wrong is kept with the answer', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT];
    await session.send('x');
    await session.seemsWrong(1, true);
    expect(session.view().turns[0]?.seems_wrong).toBe(true);
    await session.leave();
    expect((await parts())[0]?.turns[0]?.seems_wrong).toBe(true);
  });
});

describe('when a lesson breaks off', () => {
  it('while typing: the text is back, but only at its own question', async () => {
    let session = await openSession(deps, TOPIC);
    session.type('half an ans');
    await clock.move(299);
    expect(await deps.store.get('typed')).toBeNull();
    await clock.move(1);
    expect((await deps.store.get('typed'))?.text).toBe('half an ans');
    session.type('half an answer');
    await session.flush();
    session = await restart();
    expect(session.view().typed).toBe('half an answer');
    ai.script = [RIGHT];
    await session.send('half an answer, finished');
    expect(session.view().typed).toBe('');
    expect((await restart()).view().typed).toBe('');
  });
  it('after sending: it is asked again under the same number, once', async () => {
    const first = await openSession(deps, TOPIC);
    ai.script = [{ never: true }];
    void first.send('my answer');
    await vi.waitFor(() => { expect(ai.calls).toHaveLength(1); });
    expect(first.view()).toMatchObject({ phase: 'thinking', waiting: 'my answer', since: clock.now() });
    ai.script = [RIGHT];
    const second = await restart();
    await vi.waitFor(() => { expect(second.view().turns).toMatchObject([{ n: 1, said: 'my answer', result: 'right' }]); });
    await second.leave();
    expect(turnsOf(await parts())).toEqual([[1, 'right', 1]]);
  });
  it('the database is gone as well: everything unsent comes back from the second copy', async () => {
    const first = await openSession(deps, TOPIC);
    ai.script = [MISS];
    await first.send('too few decimals');
    deps.store.close();
    name += '-emptied';
    const second = await restart();
    expect(second.view()).toMatchObject({ phase: 'answer', on_table: 'What does the machine keep?', turns: [{ n: 1, result: 'not yet' }] });
    ai.script = [RIGHT];
    await second.send('the nearest values');
    await second.leave();
    expect(turnsOf(await parts())).toEqual([[1, 'not yet', 1], [2, 'right', 2]]);
  });
  it('the hint that was shown is still there', async () => {
    const first = await openSession(deps, TOPIC);
    ai.script = [MISS, 'Not yet.\n## 1- 2- 3-'];
    await first.send('a');
    await first.send('b');
    const second = await restart();
    expect(second.view().on_table).toContain('Hint:');
    ai.script = [RIGHT];
    await second.send('c');
    await second.leave();
    expect(turnsOf(await parts()).at(-1)).toEqual([3, 'right', 3]);
  });
  it('answers left by an earlier topic become a closed part', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT];
    await session.send('x');
    expect(await closeLeftovers(deps, TOPIC)).toBe(0);
    expect(await closeLeftovers(deps, 'start.net.loading')).toBe(1);
    expect(await parts()).toHaveLength(1);
  });
  it('the storage is full: not saved, not sent, and the text stays', async () => {
    const session = await openSession(deps, TOPIC);
    vi.spyOn(deps.store, 'putAnswer').mockRejectedValue(new Failure('STORE_FULL'));
    await session.send('my answer');
    expect(session.view()).toMatchObject({ phase: 'not saved', waiting: 'my answer', error: 'STORE_FULL' satisfies AppError['code'] });
    expect(ai.calls).toHaveLength(0);
    vi.restoreAllMocks();
    ai.script = [RIGHT];
    await session.askAgain();
    expect(session.view().turns).toHaveLength(1);
  });
  it('the second copy can\'t be written: the same', async () => {
    const session = await openSession(deps, TOPIC);
    phone.full = true;
    await session.send('my answer');
    expect(session.view()).toMatchObject({ phase: 'not saved', error: 'SECOND_COPY' });
    expect(ai.calls).toHaveLength(0);
  });
  it('no signal: saved, and it goes out on the next try', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'OFFLINE' }];
    await session.send('my answer');
    expect(session.view()).toMatchObject({ phase: 'offline', waiting: 'my answer', error: 'OFFLINE' });
    ai.script = [RIGHT];
    await session.askAgain();
    expect(session.view()).toMatchObject({ phase: 'answer', turns: [{ n: 1, result: 'right' }] });
  });
});

describe('replies that can\'t be used', () => {
  it('a hidden word: asked once more with the word, then "Not yet." and the hint', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = ['Not yet: think of binary numbers.\n## 1- 2- 3-', 'Not yet: it is about binary.\n## 1- 2- 3-'];
    await session.send('x');
    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[1]?.user).toContain('AGAIN Your last reply used "binary"');
    expect(session.view().turns[0]?.reply).toBe('Not yet.');
    expect(session.view().on_table).toContain('Hint:');
    expect(JSON.stringify(session.view())).not.toMatch(/binary/i);
    await session.leave();
    expect((await parts())[0]).toMatchObject({ turns: [{ asked_again: 1, result: 'not yet', then_shown: 'hint' }], used: { teach: {}, again: {} } });
  });
  it('no last line twice: the question stays open and no try is used', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = ['Hm.'];
    await session.send('x');
    expect(ai.calls).toHaveLength(2);
    expect(session.view()).toMatchObject({ phase: 'ask again', waiting: 'x' });
    ai.script = [RIGHT];
    await session.askAgain();
    await session.leave();
    expect(turnsOf(await parts())).toEqual([[1, 'right', 1]]);
  });
  it('cut off or empty: Ask again, no try', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_CUT_OFF', wait_ms: 0 }];
    await session.send('x');
    expect(ai.calls).toHaveLength(1);
    expect(session.view()).toMatchObject({ phase: 'ask again', error: 'AI_CUT_OFF', turns: [] });
  });
  it('never more than three requests for one answer, over all models', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_LEVEL', wait_ms: 0 }, 'Hm.', { error: 'AI_DOWN' }, RIGHT];
    await session.send('x');
    expect(ai.calls).toHaveLength(3);
    expect(session.view().phase).toBe('ask again');
  });
});

describe('models in a lesson', () => {
  it('a refused key is said to be one', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_KEY', wait_ms: null }, MISS];
    await session.send('a');
    expect(session.view()).toMatchObject({ notice: { kind: 'other model', name: HYDROGEN, old: EMBER, key: true } });
  });
  it('a service that is down: the next one takes over and says so, and goes back only at a break', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_DOWN', wait_ms: 300_000 }, MISS];
    await session.send('a');
    expect(ai.calls.map((c) => c.model)).toEqual([EMBER, HYDROGEN]);
    expect(session.view()).toMatchObject({ notice: { kind: 'other model', name: HYDROGEN, old: EMBER, key: false }, model: { name: HYDROGEN } });
    await clock.move(400_000);
    await session.send('b');
    expect(ai.calls.at(-1)?.model).toBe(HYDROGEN);
    await session.leave();
    expect((await parts())[0]?.turns.map((t) => t.tutor?.model)).toEqual(['gemini-4-hydrogen', 'gemini-4-hydrogen']);
    const next = await openSession(deps, TOPIC);
    expect(next.view().model?.name).toBe(EMBER);
  });
  it('a level it doesn\'t take: the same model, one lower, and the list forgets that level', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_LEVEL', wait_ms: 0 }, RIGHT];
    await session.send('a');
    expect(ai.calls.map((c) => [c.model, c.thinking])).toEqual([[EMBER, 'high'], [EMBER, 'medium']]);
    expect(session.view()).toMatchObject({ notice: { kind: 'lower level', name: EMBER, thinking: 'medium' }, model: { thinking: 'medium' } });
  });
  it('switched while it thinks: the answer is asked again there, and stands once', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ never: true }, RIGHT];
    const sending = session.send('my answer');
    await vi.waitFor(() => { expect(ai.calls).toHaveLength(1); });
    await session.choose(HYDROGEN, 'xhigh', 'this lesson');
    await sending;
    await settle();
    expect(ai.calls.map((c) => [c.model, c.thinking])).toEqual([[EMBER, 'high'], [HYDROGEN, 'xhigh']]);
    expect(session.view().turns).toHaveLength(1);
    await session.leave();
    // The dropped reply may cost something, and is counted
    expect((await parts())[0]?.used).toMatchObject({ teach: { estimated: true } });
  });
  it('for one reply only: goes back by itself, also after closing the app', async () => {
    let session = await openSession(deps, TOPIC);
    await session.choose(EMBER, 'max', 'next reply');
    expect(session.view().model).toMatchObject({ thinking: 'max', for_one_reply: true });
    session = await restart();
    expect(session.view().model).toMatchObject({ thinking: 'max', for_one_reply: true });
    ai.script = [MISS];
    await session.send('a');
    expect(session.view().model).toMatchObject({ thinking: 'high', for_one_reply: false });
    await session.send('b');
    expect(ai.calls.map((c) => c.thinking)).toEqual(['max', 'high']);
    await session.leave();
    expect((await parts())[0]?.turns.map((t) => t.tutor?.thinking)).toEqual(['max', undefined]);
  });
  it('a free model that charges stops after one reply', async () => {
    const session = await openSession(deps, TOPIC);
    await session.choose(HYDROGEN, 'high', 'this lesson');
    ai.script = [{ text: MISS, usd: 0.002 }, MISS];
    await session.send('a');
    expect(await deps.store.get('pauses')).toMatchObject({ [HYDROGEN]: { why: 'charged', until: null } });
    // Going on with a paid one is asked first, here as everywhere
    await session.send('b');
    expect(ai.calls).toHaveLength(1);
    expect(session.view()).toMatchObject({ phase: 'ask first', ask_first: { name: EMBER } });
    await session.agree(true);
    expect(ai.calls.map((c) => c.model)).toEqual([HYDROGEN, EMBER]);
  });
  it('the month\'s limit: the free one teaches, and no paid request goes out', async () => {
    spent = 499.99;
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT];
    await session.send('a');
    expect(ai.calls.map((c) => c.model)).toEqual([HYDROGEN]);
  });
  it('down to a paid one only after a yes', async () => {
    const session = await openSession(deps, TOPIC);
    await deps.store.set('settings', {});
    await session.choose(HYDROGEN, 'high', 'this lesson');
    ai.script = [{ error: 'AI_DAY_USED', wait_ms: null }, RIGHT];
    await session.send('a');
    expect(session.view()).toMatchObject({ phase: 'ask first', ask_first: { name: EMBER, inr: expect.closeTo(0.1, 2) as number } });
    expect(ai.calls).toHaveLength(1);
    await session.agree(true);
    expect(ai.calls.map((c) => c.model)).toEqual([HYDROGEN, EMBER]);
  });
  it('no key at all: only another chat app is left, and the answer is kept', async () => {
    phone.keys.clear();
    const session = await openSession(deps, TOPIC);
    expect(session.view().phase).toBe('no model');
    await session.send('a');
    expect(ai.calls).toHaveLength(0);
    expect(session.view()).toMatchObject({ phase: 'no model', waiting: 'a', error: 'NO_MODEL_LEFT' });
  });
});

describe('time', () => {
  it('a sitting over midnight keeps its day, and a break of more than an hour begins a new one', async () => {
    clock.time = Date.UTC(2026, 11, 27, 18, 20, 0); // 23:50 in India
    const session = await openSession(deps, TOPIC);
    ai.script = [MISS];
    await session.send('a');
    await clock.move(20 * 60_000);
    await session.send('b');
    await session.leave();
    expect((await parts()).map((f) => [f.day, f.turns.map((t) => t.at.slice(0, 10))])).toEqual([['2026-12-27', ['2026-12-27', '2026-12-28']]]);
    await clock.move(61 * 60_000);
    const later = await openSession(deps, TOPIC);
    await later.send('c');
    await later.leave();
    expect((await parts()).map((f) => f.day).sort()).toEqual(['2026-12-27', '2026-12-28']);
  });
  it('offers a break after 45 minutes, but never in the middle of a question', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [MISS, RIGHT];
    await session.send('a');
    await clock.move(46 * 60_000);
    expect(session.view().break_due).toBe(false);
    await session.send('b');
    expect(session.view().break_due).toBe(true);
    session.goOn();
    expect(session.view().break_due).toBe(false);
  });
  it('a clock that goes back writes no earlier time', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [MISS];
    await session.send('a');
    clock.time -= 3 * 3_600_000;
    await session.send('b');
    await session.leave();
    const times = (await parts())[0]?.turns.map((t) => t.at) ?? [];
    expect([...times].sort()).toEqual(times);
  });
});

describe('what the screen needs', () => {
  it('the question that was asked first, the hint, and which question an answer belongs to', async () => {
    ai.script = [MISS, 'Not yet.\n## 1- 2- 3-', RIGHT];
    const session = await openSession(deps, TOPIC);
    const first = session.view().on_table;
    expect(session.view()).toMatchObject({ run: 0, question: first, kind: 'first', hint: null, part: 0, before: [], stopped_at: null, began_at: null, came_back: null });
    await session.send('too few decimals');
    expect(session.view()).toMatchObject({ on_table: 'What does the machine keep?', question: first, turns: [{ run: 0, about: null, then_hint: false, other_model: null }] });
    await session.send('all of them');
    expect(session.view()).toMatchObject({ question: first, hint: expect.stringContaining('number system') as string, turns: [{ run: 0 }, { run: 0, then_hint: true }] });
    await session.send('the nearest values');
    expect(session.view()).toMatchObject({ run: 1, kind: 'then', hint: null, turns: [{ run: 0 }, { run: 0 }, { run: 0, result: 'right' }], began_at: clock.now() });
  });
  it('each part as it stands with the answers of this lesson, and its name only when it is done', async () => {
    ai.script = [MISS, RIGHT, RIGHT];
    const session = await openSession(deps, TOPIC);
    expect(session.view().parts.map((p) => [p.name, p.ends_as, p.open === null])).toEqual([['', null, true], ['', null, true]]);
    await session.send('a');
    expect(session.view().parts[0]).toMatchObject({ name: '', open: { try: 2 } });
    await session.send('b');
    await session.send('c');
    const name = (starter as ListFile).topics[0]?.parts[0]?.name;
    expect(session.view().parts[0]).toMatchObject({ name, ends_as: 'without help', due: '2027-01-10' });
    expect(session.view().turns.at(-1)).toMatchObject({ about: name, result: 'right' });
    expect(session.view()).toMatchObject({ part: 1, kind: 'first' });
  });
  it('says what it found when it was opened, until the next answer goes out', async () => {
    const session = await openSession(deps, TOPIC);
    session.type('half a');
    await session.flush();
    const second = await restart();
    expect(second.view()).toMatchObject({ came_back: 'typed', typed: 'half a' });
    ai.script = [MISS];
    await second.send('half a sentence');
    expect(second.view().came_back).toBeNull();
  });
  it('an hour later: the prepared question again, with the answers from before', async () => {
    ai.script = [MISS];
    const session = await openSession(deps, TOPIC);
    const first = session.view().on_table;
    await session.send('too few decimals');
    const then = clock.now();
    await session.leave();
    await clock.move(2 * 3_600_000);
    const later = await restart();
    expect(later.view()).toMatchObject({ on_table: first, run: 0, turns: [], before: [{ said: 'too few decimals', result: 'not yet' }], stopped_at: then });
    ai.script = [MISS];
    await later.send('still too few');
    expect(later.view()).toMatchObject({ before: [{ said: 'too few decimals' }], turns: [{ said: 'still too few' }] });
    ai.script = [RIGHT];
    await later.send('the nearest');
    expect(later.view()).toMatchObject({ before: [], stopped_at: null });
  });
  it('typing more than fits is shown whole, so that it can be shortened', async () => {
    const session = await openSession(deps, TOPIC);
    session.type('x'.repeat(2_500));
    expect(session.view().typed).toHaveLength(2_500);
  });
});

describe('what is easily forgotten', () => {
  const texts = async () => (await parts()).flatMap((f) => f.turns);
  const refreshed = async () => { deps.closed(); await settle(); };

  it('numbers go on after the app was closed, and parts too', async () => {
    let session = await openSession(deps, TOPIC);
    ai.script = [MISS];
    await session.send('a');
    session = await restart();
    ai.script = ['A page is 4 KB.\n## question'];
    for (let i = 0; i < 9; i++) await session.send('q');
    session = await restart();
    await session.send('q');
    await session.leave();
    expect((await parts()).map((f) => [f.code.slice(6), f.turns.map((t) => t.n)])).toEqual([['-1', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], ['-2', [11]]]);
    // The part that was closed is still shown, and still part of the talk
    expect(session.view().turns).toHaveLength(11);
  });
  it('an explanation: its own number, no try, then in their own words', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = ['Here is how it works: x. Say it back.\ndraw: value -> nearest\n## explained'];
    await session.explain();
    expect(ai.calls[0]?.user).toMatch(/^CASE EXPLAIN\n/);
    expect(session.view()).toMatchObject({ phase: 'say back', on_table: 'Here is how it works: x. Say it back.\ndraw: value -> nearest', can: { send: true, hint: false, explain: false } });
    ai.script = ['Yes, that is it.\n## explained'];
    await session.send('the machine takes the nearest one');
    expect(ai.calls[1]?.user).toMatch(/^CASE SAY BACK\n/);
    // The next part begins, not the changed case
    expect(session.view().on_table).toBe((starter as ListFile).topics[0]?.parts[1]?.first.ask);
    await session.leave();
    expect((await texts()).map((t) => [t.n, t.result, t.said])).toEqual([[1, 'explained', ''], [2, 'said back', 'the machine takes the nearest one']]);
  });
  it('an explanation that was under way when the app closed is asked for again', async () => {
    const first = await openSession(deps, TOPIC);
    ai.script = [{ never: true }];
    void first.explain();
    await vi.waitFor(() => { expect(ai.calls).toHaveLength(1); });
    ai.script = ['It works so.\n## explained'];
    const second = await restart();
    await vi.waitFor(() => { expect(second.view().phase).toBe('say back'); });
    expect(ai.calls[1]?.user).toMatch(/^CASE EXPLAIN\n/);
    expect(second.view().turns).toMatchObject([{ n: 1, result: 'explained' }]);
  });
  it('More: the tutor makes a question, and its points decide', async () => {
    const session = await openSession(deps, TOPIC, 'one question');
    ai.script = [RIGHT, 'Yes.\n## 1+ 2+', 'What would 0.7 do, and why?\n## asked 1 2', 'Yes.\n## 1+ 2+'];
    await session.send('a');
    await session.send('b');
    await session.more();
    expect(ai.calls[2]?.user).toMatch(/^CASE OWN\n/);
    expect(ai.calls[2]?.user).not.toMatch(/NOW THEY SAY|QUESTION /);
    expect(session.view()).toMatchObject({ phase: 'answer', on_table: 'What would 0.7 do, and why?', can: { hint: false } });
    await session.send('c');
    expect(session.view().phase).toBe('done');
    await session.leave();
    const own = (await texts())[2];
    expect(own).toMatchObject({ n: 3, question: 'own', result: 'right', try: 1, points: [expect.stringMatching(/\.1$/), expect.stringMatching(/\.2$/)] });
    expect(own?.key_id).toBeUndefined();
  });
  it('a question of the tutor\'s without its last line is asked for again, then left to a tap', async () => {
    const session = await openSession(deps, TOPIC, 'one question');
    ai.script = [RIGHT, 'Yes.\n## 1+ 2+', 'What then?'];
    await session.send('a');
    await session.send('b');
    await session.more();
    expect(ai.calls).toHaveLength(4);
    expect(session.view()).toMatchObject({ phase: 'ask again', waiting: null, can: { send: false } });
    ai.script = ['What then?\n## asked'];
    await session.askAgain();
    expect(session.view()).toMatchObject({ phase: 'answer', on_table: 'What then?' });
  });
  it('the box on Now goes on under its name after a restart', async () => {
    ai.script = ['It asks a name server. Which?\n## question'];
    const session = await openAsk(deps, 'How does the caching of names in DNS work when the entry on the server has changed?');
    await vi.waitFor(() => { expect(session.view().phase).toBe('answer'); });
    const { topic, title } = session.view();
    expect(title).toBe('How does the caching of names in DNS work when the entry on');
    expect(ai.calls[0]?.user).not.toContain('QUESTION ');
    deps.store.close();
    deps = await connect();
    const again = await openSession(deps, topic);
    expect(again.view()).toMatchObject({ topic, title, turns: [{ n: 1, result: 'question' }] });
  });
  it('a very long reply is cut, and the file can still be read', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = ['Not yet: ' + 'x'.repeat(9000) + '\n## 1- 2- 3-'];
    await session.send('a');
    await session.leave();
    expect((await texts())[0]?.reply).toHaveLength(4000);
  });
  it('costs survive: a request that was out when the app died is counted as well', async () => {
    const first = await openSession(deps, TOPIC);
    ai.script = [MISS, { never: true }];
    await first.send('a');
    void first.send('b');
    await vi.waitFor(() => { expect(ai.calls).toHaveLength(2); });
    ai.script = [RIGHT];
    const second = await restart();
    await vi.waitFor(() => { expect(second.view().turns).toHaveLength(2); });
    await second.leave();
    const used = (await parts())[0]?.used?.teach;
    // Two replies at 0.0002, and what was set aside for the lost one
    expect(used?.usd).toBeGreaterThan(0.0009);
    expect(used?.estimated).toBe(true);
  });
  it('costs without any finished answer aren\'t lost either', async () => {
    const session = await openSession(deps, TOPIC, 'one question');
    ai.script = [RIGHT, 'Yes.\n## 1+ 2+'];
    await session.send('a');
    await session.send('b');
    await session.leave();
    ai.script = ['no last line'];
    await session.more();
    await session.leave();
    expect(await parts()).toHaveLength(1);
    expect((await deps.store.get('loose'))?.teach?.usd).toBeCloseTo(0.0002, 6);
  });
  it('the limit stops paid models only', async () => {
    spent = 5000;
    const session = await openSession(deps, TOPIC);
    expect(session.view().model?.name).toBe(HYDROGEN);
    phone.keys.delete('google');
    await session.send('a');
    expect(session.view()).toMatchObject({ phase: 'no model', waiting: 'a' });
    expect(ai.calls).toHaveLength(0);
  });
  it('more than an hour later the next answer begins a new sitting, at the same question', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [MISS];
    await session.send('a');
    const [before] = [session.view().on_table];
    await clock.move(61 * 60_000);
    await session.send('b');
    expect(session.view().turns.at(-1)).toMatchObject({ n: 1, said: 'b', asked: before });
    await session.leave();
    const files = await parts();
    expect(new Set(files.map((f) => f.code.slice(0, 6))).size).toBe(2);
    expect(files.flatMap((f) => f.turns.map((t) => t.try))).toEqual([1, 2]);
  });
  it('leaving while the tutor thinks: waits a second, then stops, and the answer waits here', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT, { never: true }];
    await session.send('a');
    void session.send('b');
    await vi.waitFor(() => { expect(ai.calls).toHaveLength(2); });
    const leaving = session.leave();
    await clock.move(1000);
    await leaving;
    expect((await parts()).map((f) => f.turns.map((t) => t.n))).toEqual([[1]]);
    expect((await deps.store.openAnswers()).map((a) => [a.n, a.done])).toEqual([[2, false]]);
    expect(session.view()).toMatchObject({ phase: 'ask again', waiting: 'b' });
    await refreshed();
    ai.script = ['Yes.\n## 1+ 2+'];
    const later = await openSession(deps, TOPIC);
    await vi.waitFor(() => { expect(later.view().phase).toBe('answer'); });
    await later.leave();
    expect((await parts()).map((f) => [f.code.slice(6), f.turns.map((t) => t.n)])).toEqual([['-1', [1]], ['-2', [2]]]);
  });
  it('the tutor never hears which part is open, and gets only the two newest wrong ideas', async () => {
    const at = (d: string) => d + 'T09:00:00+05:30';
    const first = (starter as ListFile).topics[0]?.parts[0]?.first;
    for (const [i, day] of ['2026-12-01', '2026-12-02', '2026-12-03'].entries()) {
      const code = 'aaaaa' + String(i + 2) + '-1';
      await deps.store.putFiles([{ path: `phone/2026-12/0${String(i + 1)}-0900-${code}`, sent: true, text: JSON.stringify({ v: 1, kind: 'lesson', code, topic: TOPIC, where: 'app', day, from: at(day), to: at(day), turns: [
        { n: 1, at: at(day), asked: 'Q', said: 'idea ' + String(i + 1), reply: 'Not yet', question: 'first', key_id: first?.key_id, try: 1, marks: '1x 2- 3-', result: 'not yet', judged_by: 'tutor' }] }) }]);
    }
    await refreshed();
    const session = await openSession(deps, TOPIC);
    ai.script = [MISS];
    await session.send('a');
    const user = ai.calls[0]?.user ?? '';
    expect(user.match(/idea \d/g)).toEqual(['idea 2', 'idea 3']);
    expect(user).not.toContain('Rounding to binary');
    expect(user).toContain('QUESTION ' + (first?.ask ?? '?'));
    // On the second try the question is still the prepared one, not the tutor's last sentence
    await session.send('b');
    expect(ai.calls[1]?.user).toContain('QUESTION ' + (first?.ask ?? '?'));
  });
  it('a finished topic begins anew when it is opened again', async () => {
    const session = await openSession(deps, TOPIC, 'one question');
    ai.script = [RIGHT, 'Yes.\n## 1+ 2+'];
    await session.send('a');
    await session.send('b');
    await session.leave();
    await refreshed();
    const next = await openSession(deps, TOPIC);
    expect(next.view()).toMatchObject({ phase: 'answer', turns: [], on_table: (starter as ListFile).topics[0]?.parts[1]?.first.ask });
  });
  it('another text in place of one that got no reply keeps the number', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_EMPTY', wait_ms: 0 }];
    await session.send('first words');
    expect(session.view()).toMatchObject({ phase: 'ask again', waiting: 'first words', can: { send: true } });
    ai.script = [RIGHT];
    await session.send('better words');
    await session.leave();
    expect((await texts()).map((t) => [t.n, t.said])).toEqual([[1, 'better words']]);
  });
  it('one more refusal than models: the first one is asked again only after a tap', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [{ error: 'AI_REFUSED', wait_ms: 0 }];
    await session.send('a');
    expect(ai.calls.map((c) => c.model)).toEqual([EMBER, HYDROGEN]);
    expect(session.view()).toMatchObject({ phase: 'no model', waiting: 'a' });
    ai.script = [RIGHT];
    await session.askAgain();
    expect(ai.calls).toHaveLength(3);
    expect(session.view().turns).toHaveLength(1);
  });
  it('This seems wrong lies in the second copy too, and can be taken back', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT];
    await session.send('x');
    await session.seemsWrong(1, true);
    expect(JSON.stringify([...phone.unsent.values()])).toContain('seems_wrong');
    await session.seemsWrong(1, false);
    expect(session.view().turns[0]?.seems_wrong).toBe(false);
    await session.leave();
    await session.seemsWrong(1, true);
    expect((await texts())[0]?.seems_wrong).toBeUndefined();
  });
  it('the view is the same object until something changes', async () => {
    const session = await openSession(deps, TOPIC);
    let calls = 0;
    const stop = session.subscribe(() => { calls += 1; });
    const before = session.view();
    expect(session.view()).toBe(before);
    session.type('x');
    expect(session.view()).not.toBe(before);
    expect(calls).toBe(1);
    stop();
    session.type('xy');
    expect(calls).toBe(1);
  });
  it('a key that was typed late never writes over an answer that was sent', async () => {
    const session = await openSession(deps, TOPIC);
    ai.script = [RIGHT];
    session.type('my ans');
    await session.send('my answer');
    await clock.move(1000);
    expect((await deps.store.get('typed'))?.text ?? '').toBe('');
    expect((await restart()).view().typed).toBe('');
  });
  it('the paid model that was offered can be passed by with another choice', async () => {
    const session = await openSession(deps, TOPIC);
    await session.choose(HYDROGEN, 'high', 'this lesson');
    ai.script = [{ error: 'AI_DAY_USED', wait_ms: null }, RIGHT];
    await session.send('a');
    expect(session.view().phase).toBe('ask first');
    await session.choose(EMBER, 'low', 'this lesson');
    expect(ai.calls.map((c) => [c.model, c.thinking])).toEqual([[HYDROGEN, 'high'], [EMBER, 'low']]);
    expect(session.view()).toMatchObject({ phase: 'answer', ask_first: null, turns: [{ n: 1, result: 'right' }] });
  });
  it('saying no to the paid one leaves the answer here', async () => {
    const session = await openSession(deps, TOPIC);
    await session.choose(HYDROGEN, 'high', 'this lesson');
    ai.script = [{ error: 'AI_DAY_USED', wait_ms: null }];
    await session.send('a');
    await session.agree(false);
    expect(session.view()).toMatchObject({ phase: 'no model', waiting: 'a', error: 'NO_MODEL_LEFT' });
    expect(ai.calls).toHaveLength(1);
    expect((await deps.store.openAnswers()).map((a) => a.done)).toEqual([false]);
  });
});
