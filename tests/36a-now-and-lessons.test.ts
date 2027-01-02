import { afterAll, describe, expect, it } from 'vitest';
import type { AppState } from '../src/app/app.ts';
import type { LessonView } from '../src/app/session.ts';
import type { Place, View } from '../src/ui/blocks.ts';
import { elsewhereView, viewOf } from '../src/ui/show/index.ts';
import type { UiState } from '../src/ui/state.ts';
import { pagesIn } from './expected.ts';
import { life } from './life.ts';
import { connect, EMBER, HYDROGEN, make, pageOf, starter, uiOf } from './made.ts';
import type { Made } from './made.ts';

const { same, names, used } = pagesIn('36a');
const FLOATS = 'start.numbers.floats';
const RIGHT = 'Right. The nearest value is kept.\n## 1+ 2+ 3+';
const MISS = 'Not yet. "too few decimals" isn\'t the reason. What does the machine keep?\n## 1- 2- 3-';
const NOW: Place = { page: 'now' };
type More = Parameters<typeof uiOf>[2];
/** The state of the app with something changed by hand, for what is hard to bring about */
const drawn = (w: Made, change: (s: AppState) => Partial<AppState>, place: Place, more: More = {}): View => viewOf({ ...w.app.state(), ...change(w.app.state()) }, uiOf(w, place, more));
const lived = async (more: Record<string, string> = {}): Promise<Made> => { const w = await make(life(more)); await connect(w); return w; };
const quiet = (s: AppState): Partial<AppState> => ({ corrections: s.corrections.map((one) => ({ ...one, put_off: true })) });
/** Someone in a lesson: does one thing after the other, and page() shows it as it stands */
async function inLesson(w: Made, topic = FLOATS) {
  const session = await w.app.lesson(topic);
  const seen = (more: Partial<UiState['lesson']> = {}, other: More = {}): View => pageOf(w, { page: 'lesson', topic }, { ...other, lesson: { view: session.view(), ...more } });
  const say = async (text: string, reply: string): Promise<void> => { w.ai.script = [reply]; await session.send(text); await w.rest(); };
  return { session, seen, say };
}
afterAll(() => { expect(names.filter((name) => !used.has(name))).toEqual([]); });

describe('Now', () => {
  it('after the very first start, without and with a key', async () => {
    same('now: first start', pageOf(await make({}, null, false), NOW));
    same('now: keys, not connected', pageOf(await make(), NOW));
  });
  it('three weeks later', async () => {
    const w = await lived();
    same('now: three things look wrong', pageOf(w, NOW));
    same('now: one thing looks wrong', drawn(w, (s) => ({ corrections: s.corrections.slice(0, 1) }), NOW));
    same('now: nothing wrong', drawn(w, quiet, NOW));
    same('now: another topic in the first place', drawn(w, quiet, NOW, { first: 'net.tcp' }));
    same('now: a topic without questions in the first place', drawn(w, quiet, NOW, { first: 'new-ccccc3' }));
    same('now: quick check offered', drawn(w, (s) => ({ ...quiet(s), quick_check: ['os.tables', 'net.tcp', 'net.dns'] }), NOW));
    same('now: all candidates were shown', drawn(w, (s) => ({ ...quiet(s), shown_all: true }), NOW));
    same('now: nothing on the list', drawn(w, (s) => ({ ...quiet(s), suggestions: [], knowledge: { ...s.knowledge, list: { ...s.knowledge.list, order: [], topics: {} } } }), NOW));
    same('now: the list is on its way', drawn(w, () => ({ loading: { first: true, missing: 12 } }), NOW));
    same('now: the money is used', drawn(w, (s) => ({ ...quiet(s), money: { ...s.money, state: 'reached' }, models: { ...s.models, [HYDROGEN]: { ...s.models[HYDROGEN], key: 'none' } as AppState['models'][string] } }), NOW));
    w.online = false;
    same('now: no signal', drawn(w, quiet, NOW));
  });
  it('the last answer stands under the question, and what was typed is still there', async () => {
    const w = await make();
    const { session, say } = await inLesson(w);
    await say('too few decimals', MISS);
    session.type('half a sen');
    await session.flush();
    await w.app.pause();
    same('now: carry on', pageOf(w, NOW));
  });
  it('one notice at a time, the most important one', async () => {
    const w = await lived();
    const shown = (change: (s: AppState) => Partial<AppState>, more: More = {}): string | undefined => { const view = drawn(w, change, NOW, more); return view.is === 'now' ? view.notice?.words : undefined; };
    const money = (state: 'warn' | 'reached') => (s: AppState): AppState['money'] => ({ ...s.money, state, spent_inr: 812.4 });
    const steps: [string, (s: AppState) => Partial<AppState>, string][] = [
      ['eighty per cent', (s) => ({ money: money('warn')(s) }), '₹812 of this month\'s ₹500 is used'],
      ['the token', () => ({ token: { until: '2027-01-02', soon: true } }), 'Your GitHub token ends on 2 January'],
      ['texts missing', () => ({ loading: { first: false, missing: 1 } }), '1 lesson not loaded yet'],
      ['not sent for two days', (s) => ({ sync: { ...s.sync, unsent: 4, oldest: '2026-12-25' } }), 'Not sent since Friday. Everything is safe on this device.'],
      ['a correction', (s) => ({ corrections: s.corrections.map((one) => ({ ...one, put_off: false })) }), '3 things from this morning look wrong'],
      ['a newer version wrote a file', () => ({ left_out: [{ path: 'x', problem: 'FILE_NEWER', detail: '' }] }), 'The laptop runs a newer version. Update this app to see everything.'],
      ['the token is refused', (s) => ({ sync: { ...s.sync, problem: 'TOKEN_REFUSED', unsent: 4 } }), 'GitHub refused the token. 4 lessons are safe here.'],
      ['a key can\'t be read', (s) => ({ keys: { ...s.keys, google: { ...s.keys.google, state: 'unreadable' } } }), 'Android can no longer open your keys. Your lessons are fine.'],
    ];
    let state = quiet;
    expect(shown(state)).toBeUndefined();
    expect(shown((s) => ({ ...state(s), money: money('warn')(s), settings: { told_80: '2026-12' } }))).toBeUndefined();
    const texts: [string, string | undefined][] = [];
    for (const [name, change] of steps) { const before = state; state = (s) => ({ ...before(s), ...change({ ...s, ...before(s) }) }); texts.push([name, shown(state)]); }
    expect(texts).toEqual(steps.map(([name, , text]) => [name, text]));
  });
});

describe('a lesson', () => {
  it('from the first question to the end of the topic', async () => {
    const w = await make();
    const { session, seen, say } = await inLesson(w);
    same('lesson: first question', seen());
    session.type('too few');
    same('lesson: something is typed', seen());
    same('lesson: 120 characters left', seen({}, { text: { answer: 'x'.repeat(1_880) } }));
    same('lesson: 79 characters too many', seen({}, { text: { answer: 'x'.repeat(2_079) } }));
    await say('too few decimals', MISS);
    same('lesson: not yet', seen());
    same('lesson: not yet, the first question unfolded', seen({ main_open: true }));
    await say('binary digits', 'Good, that is the first half. How many of them fit?\n## 1+ 2- 3-');
    await say('how long is a number', 'Sixty-four digits in all. So what happens to the rest of 0.1?\n## question');
    same('lesson: one earlier answer', seen());
    same('lesson: one earlier answer, unfolded', seen({ earlier_open: true }));
    await say('no, so the nearest value is kept', RIGHT);
    same('lesson: right, the result still stands there', seen({ result_of: 0, result_question: starter.topics[0]?.parts[0]?.first.ask ?? null }));
    same('lesson: the new case', seen());
    await say('the same', RIGHT);
    same('lesson: the first part is done', seen({ result_of: 1 }));
    await say('a', RIGHT);
    await say('b', RIGHT);
    same('lesson: the topic is done', seen({ result_of: 3 }));
  });
  it('help, questions and objections', async () => {
    const w = await make();
    const { session, seen, say } = await inLesson(w);
    await session.hint();
    same('lesson: the hint', seen());
    await say('what is a mantissa', 'The digits of the number. What would come after them?\n## question');
    same('lesson: their own question', seen());
    await say('this makes no sense', 'It is about how numbers are kept.\n## objection');
    same('lesson: their objection', seen());
    w.ai.script = ['The machine keeps binary digits. Say it back.\ndraw: 0.1 -> binary digits -> the nearest value\n## explained'];
    await session.explain();
    await w.rest();
    same('lesson: explained, with a drawing', seen());
    await say('it keeps the nearest binary value', 'Yes, that is it.\n## explained');
    same('lesson: said back', seen({ result_of: 0 }));
  });
  it('waiting', async () => {
    const w = await make();
    const { session, seen } = await inLesson(w);
    let done: () => void = () => undefined;
    w.ai.script = [MISS];
    w.ai.onCall = () => new Promise((resolve) => { done = resolve; });
    const sent = session.send('x');
    await w.rest();
    await w.clock.move(6_000);
    same('lesson: thinking', seen());
    await w.clock.move(15_000);
    same('lesson: thinking for long', seen());
    same('lesson: told to keep waiting', seen({ waited: w.clock.now() - 1_000 }));
    done();
    await sent;
  });
  it.each([['AI_TIMEOUT', 'no reply after 90 seconds'], ['AI_CUT_OFF', 'the reply broke off'], ['AI_EMPTY', 'an empty reply']] as const)('%s', async (error, name) => {
    const w = await make();
    const { session, seen } = await inLesson(w);
    w.ai.script = [{ error, wait_ms: null }];
    await session.send('y');
    await w.rest();
    same('lesson: ' + name, seen());
  });
  it('no signal, and a refused key', async () => {
    const w = await make();
    const { session, seen, say } = await inLesson(w);
    w.online = false;
    await session.send('y');
    await w.rest();
    same('lesson: no signal', seen());
    w.online = true;
    w.ai.script = [{ error: 'AI_KEY', wait_ms: null }, MISS];
    await session.askAgain();
    await w.rest();
    same('lesson: a refused key', seen());
    await say('z', MISS);
    same('lesson: another model goes on', seen());
  });
  it('nobody can answer', async () => {
    const w = await make();
    const { session } = await inLesson(w);
    const at = (change: Partial<LessonView>, state: (s: AppState) => Partial<AppState> = () => ({})): View => drawn(w, state, { page: 'lesson', topic: FLOATS }, { lesson: { view: { ...session.view(), waiting: 'x', typed: 'x', ...change } } });
    const pause = (why: 'busy' | 'day used', ms: number) => (s: AppState): Partial<AppState> => ({ models: { ...s.models, [HYDROGEN]: { ...s.models[HYDROGEN], pause: { why, until: w.clock.now() + ms } } as AppState['models'][string] } });
    same('lesson: busy for a moment', at({ phase: 'no model', error: 'AI_BUSY' }, pause('busy', 40_000)));
    same('lesson: nobody until later', at({ phase: 'no model', error: 'AI_DAY_USED' }, pause('day used', 5 * 3_600_000)));
    same('lesson: no key at all', at({ phase: 'no model', error: null }, (s) => ({ models: Object.fromEntries(Object.entries(s.models).map(([name, one]) => [name, { ...one, key: 'none' as const }])) })));
    const refused = (why: 'key' | 'gone') => (s: AppState): Partial<AppState> => ({ models: Object.fromEntries(Object.entries(s.models).map(([name, one]) => [name, { ...one, pause: { why, until: null } }])) });
    same('lesson: every key was refused', at({ phase: 'no model', error: null }, refused('key')));
    same('lesson: nobody, and no clock ends it', at({ phase: 'no model', error: null, waiting: null, typed: '' }, refused('gone')));
    same('lesson: the monthly limit', at({ phase: 'no model', error: 'LIMIT_REACHED' }));
    same('lesson: asks before it costs money', at({ phase: 'ask first', can: { ...session.view().can, send: false }, ask_first: { name: EMBER, inr: 0.08 } }));
    same('lesson: the answer is not saved', at({ phase: 'not saved' }));
    same('lesson: a lower level', at({ waiting: null, notice: { kind: 'lower level', name: EMBER, thinking: 'medium' } }));
    same('lesson: another model for one reply', at({ waiting: null, model: { name: HYDROGEN, thinking: 'xhigh', for_one_reply: true } }));
    same('lesson: another model answered', at({ waiting: null, turns: [{ n: 1, run: 0, question: 'first', about: null, asked: 'q', said: 's', reply: 'Not yet. Why?', result: 'not yet', then_hint: false, seems_wrong: false, other_model: 'meta/other' }] }));
  });
  it('hours later, and after the app was closed', async () => {
    const w = await make();
    const { session, say } = await inLesson(w);
    await say('too few decimals', MISS);
    session.type('half a sen');
    await session.flush();
    await w.app.pause();
    const again = await make({}, w);
    same('lesson: what was typed is back', (await inLesson(again)).seen());
    await again.app.pause();
    await again.clock.move(3 * 3_600_000);
    same('lesson: three hours later', (await inLesson(await make({}, again))).seen());
  });
  it('one question, and Ask something else', async () => {
    const w = await lived();
    w.ai.script = ['What does a switch to another process cost?\n## asked 1'];
    const session = await w.app.lesson('os.tables', 'one question');
    await w.rest();
    same('quick check: the second question', pageOf(w, { page: 'quick' }, { quick: { topics: ['net.tcp', 'os.tables', 'net.dns'], at: 1 }, lesson: { view: session.view() } }));
    same('ask: empty', pageOf(w, { page: 'ask' }));
    same('ask: something is typed', pageOf(w, { page: 'ask' }, { text: { answer: 'why is /tmp empty after a restart' } }));
    w.ai.script = ['On many systems /tmp lives in memory. What would it cost to keep those files?\n## question'];
    const asked = await w.app.askBox('why is /tmp empty after a restart');
    same('ask: the tutor thinks', pageOf(w, { page: 'lesson', topic: asked.view().topic }, { lesson: { view: asked.view() } }));
    await w.rest();
    same('ask: the first reply', pageOf(w, { page: 'lesson', topic: asked.view().topic }, { lesson: { view: asked.view() } }));
    w.online = false;
    const waits = await w.app.askBox('and /var');
    await w.rest();
    same('ask: no signal', pageOf(w, { page: 'lesson', topic: waits.view().topic }, { lesson: { view: waits.view() } }));
  });
});

describe('the sheets', () => {
  it('More actions', async () => {
    const w = await lived();
    same('menu: Now', pageOf(w, NOW, { sheet: { is: 'menu' } }));
    const { seen, say } = await inLesson(w, 'os.tables');
    same('menu: a lesson before the first reply', seen({}, { sheet: { is: 'menu' } }));
    await say('x', MISS);
    same('menu: a lesson, in daylight', seen({}, { sheet: { is: 'menu' }, look: { theme: 'gold', light: 'day', wide: false } }));
    same('menu: a lesson on the laptop', seen({}, { sheet: { is: 'menu' }, laptop: true }));
  });
  it('Model and level', async () => {
    const w = await make();
    const { session } = await inLesson(w);
    const sheet: UiState['sheet'] = { is: 'model', model: EMBER, level: 'high', for: 'lesson' };
    const at = (change: (s: AppState) => Partial<AppState>): View => { const view = drawn(w, change, { page: 'lesson', topic: FLOATS }, { sheet, lesson: { view: session.view() } }); return { is: 'page', id: 'x', key: 'x', body: [], ...(view.over === undefined ? {} : { over: view.over }) }; };
    same('model sheet', at(() => ({})));
    const tomorrow = w.clock.now() + 26 * 3_600_000;
    same('model sheet: one is used up', at((s) => ({ models: { ...s.models, [HYDROGEN]: { ...s.models[HYDROGEN], pause: { why: 'day used', until: tomorrow } } as AppState['models'][string] } })));
    same('model sheet: nothing left', at((s) => ({ money: { ...s.money, state: 'reached' }, models: { ...s.models, [HYDROGEN]: { ...s.models[HYDROGEN], pause: { why: 'day used', until: tomorrow } } as AppState['models'][string] } })));
  });
  it('the page in a second tab of the laptop', () => { same('elsewhere', elsewhereView()); });
});
