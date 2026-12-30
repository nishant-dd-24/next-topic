import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app/app.ts';
import type { App, AppDeps } from '../src/app/app.ts';
import { lookUp, runTrial, testQuestion, trialCost } from '../src/app/trying.ts';
import type { Trial } from '../src/app/trying.ts';
import type { ListFile, Model, ModelsFile } from '../src/core/types.ts';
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
import { FakeClock, FakePhone, settle } from './fakes/device.ts';

const starter = starterData as ListFile;
const tutor = tutorData as TutorTest;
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
const model = (name: string): Model => {
  const found = (models as ModelsFile).models.find((m) => m.name === name);
  if (found === undefined) throw new Error(name);
  return found;
};

describe('trying a model', () => {
  it('one real question shows the reply, the wait and the cost', async () => {
    ai.script = ['Not yet: why?\n## 1+ 2-'];
    expect(await testQuestion(app, model('Muse Ember 1.1'))).toMatchObject({ text: 'Not yet: why?\n## 1+ 2-', ms: 1000 });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.user).toContain(tutor.answers.find((a) => a.id === 't01')?.said);
    expect((await deps.store.get('loose'))?.test?.usd).toBeGreaterThan(0);
  });
  it('without a key, or with an error of the service, it says which', async () => {
    await app.removeKey('openrouter');
    await expect(testQuestion(app, model('Muse Ember 1.1'))).rejects.toMatchObject({ code: 'AI_KEY' });
    expect(ai.calls).toHaveLength(0);
    ai.script = [{ error: 'AI_NO_MODEL' }];
    await expect(testQuestion(app, model('Gemini 4 Hydrogen'))).rejects.toMatchObject({ code: 'AI_NO_MODEL' });
  });
  it('a perfect tutor passes after 60 replies, and the result stands with the model', async () => {
    ai.onCall = (input) => {
      const one = tutor.answers.find((a) => input.request.user.includes('QUESTION ' + a.question) && input.request.user.endsWith('\n> ' + a.said));
      ai.script = [`${/-|x|\?/.test(one?.marks ?? '') ? 'Not yet: what else?' : 'Yes.'}\n## ${one?.marks ?? ''}`];
    };
    const shown: number[] = [];
    const trial = await runTrial(app, model('Muse Ember 1.1'), 'teach', 'high', (t) => shown.push(t.done), new AbortController().signal);
    expect(trial).toMatchObject({ done: 60, of: 60, passed: true, result: { wrong_accepted: 0, right_refused: 0 } });
    const tried = app.state().knowledge.settings.models.find((m) => m.name === trial.model)?.tried;
    expect(tried).toMatchObject({ thinking: 'high' });
    expect(tried?.wait_ms).toBe(trial.wait_ms);
    expect(tried?.usd).toBeCloseTo(trial.usd / 60, 8);
    expect((await app.deps.store.get('first_replies'))?.[trial.model]?.length).toBe(trial.replies.length);
    expect(app.state().trial).toBeNull();
    expect(shown.at(-1)).toBe(60);
    expect(trial.replies.length).toBeGreaterThan(0);
    expect(app.state().knowledge.settings.models.find((m) => m.name === 'Muse Ember 1.1')?.tried).toMatchObject({ on: '2026-12-28', wrong_accepted: 0 });
    // Tests are paid for too
    expect(app.state().money.spent_inr).toBeGreaterThan(0);
    expect(await deps.store.get('trial')).toBeNull();
  }, 60_000);
  it('one that fails isn\'t put into the order of tutors', async () => {
    ai.script = ['Yes.\n## 1+ 2+ 3+ 4+'];
    const other: Model = { ...model('Gemini 4 Hydrogen'), name: 'Another', model: 'gemini-other' };
    expect(await runTrial(app, other, 'teach', 'high', () => undefined, new AbortController().signal)).toMatchObject({ passed: false });
    const { settings } = app.state().knowledge;
    expect(settings.models.map((m) => m.name)).toContain('Another');
    expect(settings.teach).not.toContain('Another');
  }, 60_000);
  it('a busy service is asked again after a while, and the person can stop it', async () => {
    ai.script = [{ error: 'AI_BUSY', wait_ms: 20_000 }, 'Yes.\n## 1+ 2+ 3+ 4+'];
    const stop = new AbortController();
    const shown: Trial[] = [];
    const running = runTrial(app, model('Gemini 4 Hydrogen'), 'teach', 'high', (t) => { shown.push(t); if (t.done === 3) stop.abort(); }, stop.signal);
    await settle();
    await settle();
    expect(ai.calls).toHaveLength(1);
    await clock.move(20_000);
    expect(await running).toMatchObject({ done: 3, passed: null, until: null });
    expect(ai.calls).toHaveLength(4);
    expect((await deps.store.get('trial'))?.results).toHaveLength(3);
  });
  it('a paid model stops at the limit of the month', async () => {
    await app.saveModels({ ...app.state().knowledge.settings, limit_inr: 1 });
    ai.script = [{ text: 'Yes.\n## 1+ 2+ 3+ 4+', usd: 0.005 }];
    await expect(runTrial(app, model('Muse Ember 1.1'), 'teach', 'high', () => undefined, new AbortController().signal)).rejects.toMatchObject({ code: 'LIMIT_REACHED' });
    expect(ai.calls.length).toBeLessThan(5);
  });
  it('a checker is tried with its own 16 lessons, and the result stands with its level', async () => {
    ai.script = ['ANSWER 1: 1+ | sure'];
    const trial = await runTrial(app, model('Gemini 4 Hydrogen'), 'check', 'high', () => undefined, new AbortController().signal);
    expect(trial).toMatchObject({ role: 'check', done: 16, of: 16, passed: false });
    expect(app.state().knowledge.settings.models.find((m) => m.name === 'Gemini 4 Hydrogen')?.tried_check).toMatchObject([{ thinking: 'high', on: '2026-12-28', passed: false }]);
  });
  it('another level or role begins anew', async () => {
    ai.script = [{ error: 'AI_NO_MODEL' }];
    await expect(runTrial(app, model('Gemini 4 Hydrogen'), 'teach', 'high', () => undefined, new AbortController().signal)).rejects.toMatchObject({ code: 'AI_NO_MODEL' });
    await deps.store.set('trial', { model: 'Gemini 4 Hydrogen', identifier: model('Gemini 4 Hydrogen').model, role: 'teach', thinking: 'low', results: [{ id: 't01', marks: null, hidden: false }], replies: [], answers: {}, asked: {}, count: 1, ms: 1, usd: 0 });
    await expect(runTrial(app, model('Gemini 4 Hydrogen'), 'teach', 'high', () => undefined, new AbortController().signal)).rejects.toMatchObject({ code: 'AI_NO_MODEL' });
    expect(await deps.store.get('trial')).toMatchObject({ thinking: 'high', results: [] });
  });
  it('stops at a used-up day, goes on later, and asks nothing twice', async () => {
    let left = 25;
    ai.onCall = () => { ai.script = left-- > 0 ? ['Yes.\n## 1+ 2+ 3+ 4+'] : [{ error: 'AI_DAY_USED', wait_ms: null }]; };
    const run = () => runTrial(app, model('Gemini 4 Hydrogen'), 'teach', 'high', () => undefined, new AbortController().signal);
    expect(await run()).toMatchObject({ done: 25, passed: null, until: Date.UTC(2026, 11, 28, 8, 0, 0) });
    left = 99;
    clock.time = Date.UTC(2026, 11, 28, 8, 0, 0);
    expect(await run()).toMatchObject({ done: 60, passed: false });
    expect(ai.calls).toHaveLength(61);
    expect(new Set(ai.calls.map((c) => c.user)).size).toBe(60);
  }, 60_000);
  it('names its cost before it begins', () => {
    expect(trialCost(model('Gemini 4 Hydrogen'), 'check')).toBe(0);
    const cost = trialCost(model('Muse Ember 1.1'), 'teach');
    expect(cost).toBeGreaterThan(0.01);
    expect(cost).toBeLessThan(0.2);
  });
  it('price and levels come from OpenRouter\'s own list', async () => {
    const seen: string[] = [];
    const fetcher = ((url: string, init: RequestInit) => {
      seen.push(url);
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer FALSE-KEY-r');
      return Promise.resolve(new Response(JSON.stringify({ data: { name: 'Some Model', pricing: { prompt: '0.0000001', completion: '0.0000004' }, reasoning: { supported_efforts: ['high', 'low', 'odd'] } } })));
    }) as typeof fetch;
    expect(await lookUp(app, 'some/model', fetcher)).toEqual({ name: 'Some Model', usd_per_million_in: 0.1, usd_per_million_out: 0.4, levels: ['low', 'high'] });
    expect(seen).toEqual(['https://openrouter.ai/api/v1/model/some/model']);
    await expect(lookUp(app, '../x', fetcher)).resolves.toBeNull();
    expect(seen).toHaveLength(1);
    const odd = ((_url: string) => Promise.resolve(new Response('{"data":{}}'))) as unknown as typeof fetch;
    expect(await lookUp(app, 'some/model', odd)).toBeNull();
  });
});
