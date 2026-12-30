import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { askOnce, askUntil, choiceNow, dayEnd, dropLevel, levelOf } from '../src/app/asking.ts';
import type { Question } from '../src/app/asking.ts';
import { workOut } from '../src/app/knowledge.ts';
import type { Knowledge } from '../src/app/knowledge.ts';
import type { Deps } from '../src/app/saving.ts';
import type { ListFile, Model, ModelsFile, UsedSum } from '../src/core/types.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import { gather } from '../src/io/sync.ts';
import { secondCopy } from '../src/io/unsent.ts';
import models from '../data/models.json';
import starter from '../data/starter.json';
import { FakeAi } from './fakes/ai.ts';
import { FakeClock, FakePhone } from './fakes/device.ts';

const [EMBER, HYDROGEN] = (models as ModelsFile).models as [Model, Model];
let count = 0;
let ai: FakeAi;
let clock: FakeClock;
let phone: FakePhone;
let deps: Deps;
let spent = 0;
beforeEach(async () => {
  count += 1;
  spent = 0;
  ai = new FakeAi();
  clock = new FakeClock();
  phone = new FakePhone();
  phone.keys.set('openrouter', 'FALSE-KEY-r');
  phone.keys.set('google', 'FALSE-KEY-g');
  const store = await openStore('asking-' + String(count), () => undefined);
  let knowledge: Knowledge = workOut(await gather(store, clock.now()), starter as ListFile, models as ModelsFile);
  deps = {
    store, copy: secondCopy(phone), keys: openKeys(phone, 'asking-keys-' + String(count)), clock, who: 'phone', ask: ai.ask, starter: starter as ListFile, knowledge: () => knowledge, spent_inr: () => spent,
    closed: () => { void gather(store, clock.now()).then((g) => { knowledge = workOut(g, starter as ListFile, models as ModelsFile); }); } };
});
const request = { system: 'S', user: 'U', tokens: 1000 };
const once = (model: Model) => askOnce(deps, { model, thinking: 'high', request, max_tokens: 8000, signal: new AbortController().signal });
const wish = { teaching: null, first: null, without: new Set<string>(), open_usd: 0 };

describe('one request', () => {
  it('takes the key at that moment, and says what it cost', async () => {
    ai.script = ['hello'];
    expect(await once(EMBER)).toMatchObject({ reply: { text: 'hello' }, error: null, cost: { in: 1000, out: 100, usd: 0.0002, estimated: false } });
    expect(ai.calls[0]).toMatchObject({ service: 'openrouter', key: 'FALSE-KEY-r' });
    phone.keys.delete('openrouter');
    expect(await once(EMBER)).toMatchObject({ reply: null, error: { code: 'AI_KEY' }, cost: null });
    expect(ai.calls).toHaveLength(1);
  });
  it.each<[string, number | null, string, number | null]>([
    ['AI_KEY', null, 'key', null], ['AI_NO_MODEL', null, 'gone', null], ['AI_CREDIT', 21_600_000, 'credit', 21_600_000], ['AI_DOWN', 300_000, 'down', 300_000], ['AI_BUSY', 12_000, 'busy', 12_000]])(
    '%s pauses the model', async (error, wait_ms, why, until) => {
      ai.script = [{ error: error as 'AI_KEY', wait_ms }];
      await once(HYDROGEN);
      expect((await deps.store.get('pauses'))?.[HYDROGEN.name]).toMatchObject({ why, until: until === null ? null : clock.now() + until });
    });
  it.each(['OFFLINE', 'AI_TIMEOUT', 'AI_CUT_OFF', 'AI_EMPTY', 'AI_REFUSED', 'AI_LEVEL', 'AI_ADDRESS'] as const)('%s pauses nothing', async (error) => {
    ai.script = [{ error, wait_ms: 0 }];
    expect((await once(HYDROGEN)).error?.code).toBe(error);
    expect(await deps.store.get('pauses') ?? {}).toEqual({});
  });
  it('the day is used up: until the day of the service ends', async () => {
    ai.script = [{ error: 'AI_DAY_USED', wait_ms: null }];
    await once(HYDROGEN);
    const until = (await deps.store.get('pauses'))?.[HYDROGEN.name]?.until ?? 0;
    expect(until).toBe(dayEnd(HYDROGEN, clock.now()));
    expect(until - clock.now()).toBeLessThanOrEqual(86_400_000);
    const { resets: _none, ...without } = HYDROGEN;
    expect(dayEnd(without, clock.now())).toBe(clock.now() + 86_400_000);
  });
  it('busy three times in a row counts as a used-up day, a good reply in between begins again', async () => {
    const why = async () => (await deps.store.get('pauses'))?.[HYDROGEN.name]?.why;
    ai.script = [{ error: 'AI_BUSY' }, { error: 'AI_BUSY' }, 'fine', { error: 'AI_BUSY' }, { error: 'AI_BUSY' }, { error: 'AI_BUSY' }];
    const seen = [];
    for (let i = 0; i < 6; i++) { await once(HYDROGEN); seen.push(await why()); }
    expect(seen).toEqual(['busy', 'busy', undefined, 'busy', 'busy', 'day used']);
  });
  it('a free model that charges is stopped, and its reply still counts', async () => {
    ai.script = [{ text: 'x', usd: 0.002 }];
    expect(await once(HYDROGEN)).toMatchObject({ reply: { text: 'x' }, cost: { usd: 0.002 } });
    expect((await deps.store.get('pauses'))?.[HYDROGEN.name]).toEqual({ why: 'charged', until: null });
  });
  it('counts requests to free models by what shares a limit, and begins again when the day ends', async () => {
    const shared: Model = { ...HYDROGEN, name: 'Other', service: 'openrouter' };
    ai.script = ['x'];
    await once(HYDROGEN); await once(HYDROGEN); await once(shared); await once({ ...shared, name: 'Third' }); await once(EMBER);
    const used = await deps.store.get('free_used');
    expect([used?.[HYDROGEN.name]?.count, used?.['openrouter']?.count, Object.keys(used ?? {}).length]).toEqual([2, 2, 2]);
    clock.time = used?.[HYDROGEN.name]?.until ?? 0;
    await once(HYDROGEN);
    expect((await deps.store.get('free_used'))?.[HYDROGEN.name]?.count).toBe(1);
  });
  it('measures the wait and the cost of each level', async () => {
    const slow = (ms: number) => async (input: Parameters<typeof ai.ask>[0]) => { const reply = await ai.ask(input); clock.time += ms; return reply; };
    ai.script = ['a', 'b', { error: 'AI_DOWN', wait_ms: 1 }];
    await askOnce({ ...deps, ask: slow(4_000) }, { model: EMBER, thinking: 'high', request, max_tokens: 8000, signal: new AbortController().signal });
    await askOnce({ ...deps, ask: slow(8_000) }, { model: EMBER, thinking: 'high', request, max_tokens: 8000, signal: new AbortController().signal });
    await once(EMBER);
    const pace = await deps.store.get('pace');
    expect(Object.keys(pace ?? {})).toEqual([EMBER.name + '|high']);
    expect(pace?.[EMBER.name + '|high']).toMatchObject({ count: 2, ms: 6_000 });
    expect(pace?.[EMBER.name + '|high']?.usd).toBeCloseTo(0.0002, 6);
  });
  it('something unexpected is an error, never a crash', async () => {
    deps.ask = () => Promise.reject(new RangeError('odd'));
    expect(await once(EMBER)).toMatchObject({ reply: null, error: { code: 'BUG', detail: 'RangeError' }, cost: null });
  });
});

describe('what the choice is based on', () => {
  it('keys, pauses, the answers of today, and the chosen one above all others', async () => {
    await deps.store.set('asked_today', { day: '2026-12-27', agreed: ['A'], declined: ['B'] });
    const input = await choiceNow(deps, { ...wish, first: HYDROGEN.name, without: new Set([EMBER.name]) });
    expect([...input.has_key]).toEqual([EMBER.name, HYDROGEN.name]);
    expect(input.settings.teach).toEqual([HYDROGEN.name, EMBER.name]);
    expect(input.pauses[EMBER.name]).toEqual({ why: 'refused', until: null });
    expect([[...input.agreed], [...input.declined], input.limit_reached]).toEqual([['A'], ['B'], false]);
    clock.time += 86_400_000;
    phone.broken.add('google');
    const next = await choiceNow(deps, wish);
    expect([[...next.has_key], [...next.agreed]]).toEqual([[EMBER.name], []]);
  });
  it('the limit counts what the open part cost already', async () => {
    spent = 499;
    expect((await choiceNow(deps, wish)).limit_reached).toBe(false);
    expect((await choiceNow(deps, { ...wish, open_usd: 0.01 })).limit_reached).toBe(true);
  });
  it('a chosen level counts only for its model, and only if the model has it', () => {
    expect(levelOf(HYDROGEN, [])).toBe('high');
    expect(levelOf(HYDROGEN, [{ name: EMBER.name, thinking: 'max' }, { name: HYDROGEN.name, thinking: 'low' }])).toBe('low');
    expect(levelOf(HYDROGEN, [{ name: HYDROGEN.name, thinking: 'max' }])).toBe('xhigh');
  });
  it('a refused level leaves the list, and the last one stays', async () => {
    const lower = await dropLevel(deps, { model: HYDROGEN, thinking: 'high' });
    expect(lower).toMatchObject({ thinking: 'medium', model: { thinking: 'medium', levels: ['low', 'medium', 'xhigh'] } });
    expect(await deps.store.files()).toHaveLength(1);
    expect(await dropLevel(deps, { model: { ...HYDROGEN, levels: ['low'] }, thinking: 'low' })).toBeNull();
  });
});

describe('asking until a reply can be used', () => {
  const log: string[] = [];
  const question = (more: Partial<Question<string>> = {}): Question<string> => {
    log.length = 0;
    return {
      build: (again) => ({ ...request, user: again === null ? 'U' : 'U again: ' + again.why }),
      read: (reply, repeated) => (reply.text === 'good' ? { do: 'take', value: 'good' } : repeated ? { do: 'keep open' } : { do: 'ask again', again: { why: 'marks' } }),
      wish: () => ({ teaching: null, first: null, open_usd: 0 }), chosen: [], signal: new AbortController().signal, made: 0,
      before: async (who, sum) => { await Promise.resolve(); log.push('before ' + who.model.name + ' ' + String(sum.usd > 0)); },
      after: async (kind, cost: UsedSum | null) => { await Promise.resolve(); log.push(kind + ' ' + String(cost?.usd ?? null)); }, ...more };
  };
  it('a good reply at once', async () => {
    ai.script = ['good'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'taken', value: 'good', who: { model: { name: EMBER.name }, thinking: 'high' }, repeats: 0, made: 1, notice: null });
    expect(log).toEqual([`before ${EMBER.name} true`, 'teach 0.0002']);
  });
  it('one that can\'t be used is asked again with the reason, once', async () => {
    ai.script = ['bad', 'good'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'taken', repeats: 1, made: 2 });
    expect(ai.calls.map((c) => c.user)).toEqual(['U', 'U again: marks']);
    expect(log.filter((l) => !l.startsWith('before'))).toEqual(['teach 0.0002', 'again 0.0002']);
    ai.script = ['bad'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'open', why: 'ask again', error: null, made: 2 });
  });
  it('a refusal goes to the next model, which gets the plain question', async () => {
    ai.script = ['bad', { error: 'AI_REFUSED', wait_ms: 0 }, 'good'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'taken', who: { model: { name: HYDROGEN.name } }, notice: { kind: 'other model', name: HYDROGEN.name }, made: 3 });
    expect(ai.calls.map((c) => [c.model, c.user])).toEqual([[EMBER.name, 'U'], [EMBER.name, 'U again: marks'], [HYDROGEN.name, 'U']]);
    // Only for this answer: nothing is paused
    expect(await deps.store.get('pauses') ?? {}).toEqual({});
  });
  it('never more than three, counted over an answer that goes on', async () => {
    ai.script = [{ error: 'AI_LEVEL', wait_ms: 0 }, 'bad', { error: 'AI_DOWN' }, 'good'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'open', why: 'ask again', error: 'AI_DOWN', made: 3, notice: { kind: 'lower level' } });
    expect(ai.calls.map((c) => c.thinking)).toEqual(['high', 'medium', 'medium']);
    expect(await askUntil(deps, question({ made: 3 }))).toMatchObject({ kind: 'open', made: 3 });
    expect(ai.calls).toHaveLength(3);
  });
  it.each(['AI_TIMEOUT', 'AI_CUT_OFF', 'AI_EMPTY', 'AI_ADDRESS'] as const)('%s: only the person may ask again', async (error) => {
    ai.script = [{ error, wait_ms: 0 }, 'good'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'open', why: 'ask again', error });
    expect(ai.calls).toHaveLength(1);
  });
  it('no signal: waits, and asks nobody else', async () => {
    ai.script = [{ error: 'OFFLINE', wait_ms: null }, 'good'];
    expect(await askUntil(deps, question())).toMatchObject({ kind: 'open', why: 'offline', error: 'OFFLINE' });
    expect(ai.calls).toHaveLength(1);
  });
  it('down to a paid one only after a yes, and nobody left is said', async () => {
    ai.script = [{ error: 'AI_DAY_USED', wait_ms: null }, 'good'];
    const chosen = { chosen: [{ name: HYDROGEN.name, thinking: 'high' as const }], wish: () => ({ teaching: null, first: HYDROGEN.name, open_usd: 0 }) };
    expect(await askUntil(deps, question(chosen))).toMatchObject({ kind: 'ask first', model: { name: EMBER.name }, inr: expect.closeTo((1000 * 0.07 + 2000 * 0.35) / 1e6 * deps.knowledge().settings.inr_per_usd, 4) as number, made: 1 });
    await deps.store.set('asked_today', { day: '2026-12-27', agreed: [], declined: [EMBER.name] });
    expect(await askUntil(deps, question({ ...chosen, made: 1 }))).toMatchObject({ kind: 'open', why: 'no model', error: 'NO_MODEL_LEFT', made: 1 });
    expect(ai.calls).toHaveLength(1);
  });
  it('stopped by the person: the cost is counted, and nothing else goes out', async () => {
    const stop = new AbortController();
    ai.script = [{ never: true }, 'good'];
    ai.onCall = () => { setTimeout(() => { stop.abort(); }, 5); };
    expect(await askUntil(deps, question({ signal: stop.signal }))).toMatchObject({ kind: 'open', why: 'stopped', made: 1 });
    expect(ai.calls).toHaveLength(1);
    expect(log.at(-1)).toMatch(/^teach 0\.000\d+$/);
  });
});
