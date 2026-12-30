import { describe, expect, it } from 'vitest';
import { changeModel, checkerFor, currentModels, lowerLevel, nextTeacher } from '../src/core/models.ts';
import type { ChoiceInput, ModelSettings, Pause } from '../src/core/models.ts';
import { addUsed, costOf, limitState, monthSums } from '../src/core/money.ts';
import { readRefusal } from '../src/core/refusal.ts';
import type { Entry, Model, ModelsFile, Used } from '../src/core/types.ts';
import start from '../data/models.json';

const START = start as ModelsFile;
const EMBER = 'Muse Ember 1.1';
const HYDROGEN = 'Gemini 4 Hydrogen';
const model = (name: string): Model => {
  const found = START.models.find((m) => m.name === name);
  if (found === undefined) throw new Error(name);
  return structuredClone(found);
};
const file = (at: string, code: string, more: Partial<ModelsFile>): Entry => ({
  path: `phone/${at.slice(0, 7)}/${at.slice(8, 10)}-0900-${code}`, old: false, file: { ...structuredClone(START), code, at: at + 'T09:00:00+05:30', ...more } });
const passed = { thinking: 'high', on: '2026-12-27', missed: 6, false_alarms: 1, gave_away_found: 6, passed: true } as const;

describe('one list of models from two devices', () => {
  it('without files it is the one that comes with the app', () => {
    const settings = currentModels([], START);
    expect(settings.teach).toEqual([EMBER, HYDROGEN]);
    expect(settings.models.map((m) => m.levels.length)).toEqual([6, 4]);
    expect(settings).toMatchObject({ check: HYDROGEN, limit_inr: 500 });
  });
  it('takes each model from its own newest entry, and the order from the newest file', () => {
    const phone = file('2026-12-28', 'bbbbbb', { teach: [HYDROGEN, EMBER], limit_inr: 700 });
    const added: Model = { ...model(EMBER), name: 'GLM-5.4', model: 'z-ai/glm-5.4', at: '2026-12-27T20:00:00+05:30' };
    const laptop = file('2026-12-27', 'cccccc', { models: [...START.models, added], teach: [EMBER, HYDROGEN, 'GLM-5.4'] });
    for (const entries of [[phone, laptop], [laptop, phone]]) {
      const settings = currentModels(entries, START);
      // Added on the laptop, unknown to the phone when it wrote: it goes to the end
      expect(settings.teach).toEqual([HYDROGEN, EMBER, 'GLM-5.4']);
      expect(settings.limit_inr).toBe(700);
    }
  });
  it('a removed model is gone everywhere', () => {
    const gone = { ...model(HYDROGEN), at: '2026-12-29T09:00:00+05:30', removed: true };
    const settings = currentModels([file('2026-12-29', 'bbbbbb', { models: [model(EMBER), gone], check: HYDROGEN })], START);
    expect(settings.models.map((m) => m.name)).toEqual([EMBER]);
    expect(settings).toMatchObject({ teach: [EMBER], check: null });
  });
  it('a test result survives a change made on the other device, but not another model identifier', () => {
    const tested = file('2026-12-27', 'bbbbbb', { models: [{ ...model(HYDROGEN), at: '2026-12-27T09:00:00+05:30', tried_check: [passed] }] });
    const slower = file('2026-12-28', 'cccccc', { models: [{ ...model(HYDROGEN), at: '2026-12-28T09:00:00+05:30', thinking: 'xhigh' }] });
    const find = (entries: Entry[]) => currentModels(entries, START).models.find((m) => m.name === HYDROGEN);
    expect(find([tested, slower])).toMatchObject({ thinking: 'xhigh', tried_check: [passed] });
    const other = file('2026-12-28', 'cccccc', { models: [{ ...model(HYDROGEN), at: '2026-12-28T09:00:00+05:30', model: 'gemini-5' }] });
    expect(find([tested, other])?.tried_check).toEqual([]);
  });
  it('of two results of one day the one from the later version counts, and nothing is lost', () => {
    const version = (day: string, code: string, one: Partial<Model>) => file(day, code, { models: [{ ...model(HYDROGEN), at: day + 'T09:00:00+05:30', ...one }], services: {} });
    const older = version('2026-12-27', 'bbbbbb', { tried_check: [{ ...passed, passed: false, missed: 14 }], tried: { on: '2026-12-27', wrong_accepted: 1, right_refused: 0, hidden_words: 0 } });
    const newer = version('2026-12-28', 'cccccc', { tried_check: [passed], tried: null });
    for (const entries of [[older, newer], [newer, older]]) {
      const settings = currentModels(entries, START);
      expect(settings.models.find((m) => m.name === HYDROGEN)).toMatchObject({ tried_check: [passed], tried: { on: '2026-12-27' } });
      expect(Object.keys(settings.services).sort()).toEqual(['google', 'meta', 'openrouter']);
    }
  });
  it('a change gives only the changed model a new time', () => {
    const settings = currentModels([], START);
    const next = changeModel(settings, { ...model(EMBER), thinking: 'max' }, '2026-12-30T09:00:00+05:30');
    expect(next.models.map((m) => [m.name, m.thinking, m.at.slice(0, 4)])).toEqual([[EMBER, 'max', '2026'], [HYDROGEN, 'high', '2026']]);
    expect(next.models.map((m) => m.at === '2026-12-30T09:00:00+05:30')).toEqual([true, false]);
    expect(changeModel(settings, { ...model(EMBER), name: 'New' }, '2026-12-30T09:00:00+05:30').teach).toEqual([EMBER, HYDROGEN, 'New']);
  });
  it('knows the next lower level that really exists', () => {
    expect(lowerLevel(model(HYDROGEN), 'xhigh')).toBe('high');
    expect(lowerLevel({ ...model(HYDROGEN), levels: ['low', 'high'] }, 'high')).toBe('low');
    expect(lowerLevel(model(HYDROGEN), 'low')).toBeNull();
  });
});

describe('who teaches', () => {
  const NOW = 1_000_000;
  const HELIUM: Model = { ...model(HYDROGEN), name: 'Helium', model: 'gemini-helium' };
  const settings = (...names: string[]): ModelSettings => ({ ...currentModels([], START), models: [model(EMBER), model(HYDROGEN), HELIUM], teach: names });
  const input = (names: string[], more: Partial<ChoiceInput> = {}): ChoiceInput => ({
    settings: settings(...names), pauses: {}, now: NOW, limit_reached: false, has_key: new Set([EMBER, HYDROGEN, 'Helium']), teaching: null, agreed: new Set(), declined: new Set(), ...more });
  const pause = (until: number | null): Pause => ({ why: 'busy', until });
  const who = (from: ChoiceInput) => { const { model: m, ask_first } = nextTeacher(from); return [m?.name ?? null, ask_first?.name ?? null]; };

  it('the first one that can', () => {
    expect(who(input([EMBER, HYDROGEN]))).toEqual([EMBER, null]);
    expect(who(input([EMBER, HYDROGEN], { pauses: { [EMBER]: pause(NOW + 1) } }))).toEqual([HYDROGEN, null]);
    expect(who(input([EMBER, HYDROGEN], { pauses: { [EMBER]: pause(null) } }))).toEqual([HYDROGEN, null]);
    expect(who(input([EMBER, HYDROGEN], { pauses: { [EMBER]: pause(NOW) } }))).toEqual([EMBER, null]);
  });
  it('the month\'s money is gone: the next free one, never a paid one', () => {
    expect(who(input([EMBER, HYDROGEN], { limit_reached: true }))).toEqual([HYDROGEN, null]);
    expect(who(input([EMBER], { limit_reached: true }))).toEqual([null, null]);
  });
  it('down to a paid one only after asking, once a day', () => {
    const down = input([HYDROGEN, EMBER, 'Helium'], { pauses: { [HYDROGEN]: pause(NOW + 1) } });
    expect(who(down)).toEqual([null, EMBER]);
    expect(who({ ...down, agreed: new Set([EMBER]) })).toEqual([EMBER, null]);
    expect(who({ ...down, declined: new Set([EMBER]) })).toEqual(['Helium', null]);
  });
  it('a model without a key doesn\'t count, so the paid one after it needs no question', () => {
    expect(who(input([HYDROGEN, EMBER], { has_key: new Set([EMBER]) }))).toEqual([EMBER, null]);
    expect(who(input([HYDROGEN, EMBER], { has_key: new Set() }))).toEqual([null, null]);
  });
  it('stays with the one that teaches until the next break', () => {
    expect(who(input([EMBER, HYDROGEN], { teaching: HYDROGEN }))).toEqual([HYDROGEN, null]);
  });
  it('back up the list needs no question, only down to a paid one does', () => {
    expect(who(input([EMBER, HYDROGEN], { teaching: HYDROGEN, pauses: { [HYDROGEN]: pause(null) } }))).toEqual([EMBER, null]);
    expect(who(input([HYDROGEN, EMBER], { teaching: HYDROGEN, pauses: { [HYDROGEN]: pause(null) } }))).toEqual([null, EMBER]);
    expect(who(input([EMBER, HYDROGEN], { teaching: EMBER, limit_reached: true }))).toEqual([HYDROGEN, null]);
  });
  it('a paid one that was declined still means that a question is due for the next one', () => {
    const OTHER: Model = { ...model(EMBER), name: 'Other' };
    const from = input([EMBER, 'Other'], { has_key: new Set([EMBER, 'Other']), declined: new Set([EMBER]) });
    from.settings.models = [...from.settings.models, OTHER];
    expect(who(from)).toEqual([null, 'Other']);
  });
  it('a paid one without prices never answers, because nobody could count it', () => {
    const from = input([EMBER, HYDROGEN]);
    const { usd_per_million_in: _in, ...without } = model(EMBER);
    from.settings.models = [without, model(HYDROGEN)];
    expect(who(from)).toEqual([HYDROGEN, null]);
    expect(() => costOf(without, 1, 1)).toThrow('BUG');
  });

  describe('who checks', () => {
    const with_tests = (tests: Record<string, Model['tried_check']>, more: Partial<ChoiceInput> = {}) => {
      const from = input([EMBER, HYDROGEN, 'Helium'], more);
      from.settings.models = from.settings.models.map((m) => ({ ...m, tried_check: tests[m.name] ?? [] }));
      return from;
    };
    const failed = { ...passed, passed: false, missed: 14 };
    it('only a model that passed, on the level it passed on', () => {
      expect(checkerFor('meta/muse-ember-1.1', with_tests({}))).toBeNull();
      expect(checkerFor('meta/muse-ember-1.1', with_tests({ [HYDROGEN]: [failed] }))).toBeNull();
      expect(checkerFor('meta/muse-ember-1.1', with_tests({ [HYDROGEN]: [failed, { ...passed, thinking: 'xhigh' }] }))).toMatchObject({ model: { name: HYDROGEN }, thinking: 'xhigh' });
    });
    it('never the one that taught, but another free one that passed', () => {
      expect(checkerFor('gemini-4-hydrogen', with_tests({ [HYDROGEN]: [passed] }))).toBeNull();
      expect(checkerFor('google/gemini-4-hydrogen', with_tests({ [HYDROGEN]: [passed] }))).toBeNull();
      expect(checkerFor('gemini-4-hydrogen', with_tests({ [HYDROGEN]: [passed], Helium: [passed] }))).toMatchObject({ model: { name: 'Helium' } });
    });
    it('of several levels its own one, else the lowest', () => {
      const from = (thinking: Model['thinking']) => {
        const made = with_tests({ [HYDROGEN]: [passed, { ...passed, thinking: 'low' }] });
        made.settings.models = made.settings.models.map((m) => ({ ...m, thinking }));
        return checkerFor('x', made)?.thinking;
      };
      expect([from('high'), from('xhigh')]).toEqual(['high', 'low']);
    });
    it('not while it is paused or without a key', () => {
      expect(checkerFor('x', with_tests({ [HYDROGEN]: [passed] }, { pauses: { [HYDROGEN]: pause(NOW + 5) } }))).toBeNull();
      expect(checkerFor('x', with_tests({ [HYDROGEN]: [passed] }, { has_key: new Set([EMBER]) }))).toBeNull();
    });
    it('a paid one only if it was chosen for it, and within the limit', () => {
      expect(checkerFor('x', with_tests({ [EMBER]: [passed] }))).toBeNull();
      const chosen = with_tests({ [EMBER]: [passed] });
      chosen.settings.check = EMBER;
      expect(checkerFor('x', chosen)).toMatchObject({ model: { name: EMBER } });
      expect(checkerFor('x', { ...chosen, limit_reached: true })).toBeNull();
    });
  });
});

describe('when a service says no', () => {
  const google = (code: number, status: string, message: string, details: unknown[] = []) => [{ error: { code, status, message, details } }];
  const router = (code: number, message: string, metadata: Record<string, unknown> = {}) => ({ error: { code, message, metadata } });
  const HOUR = 3_600_000;
  it.each<[string, string, number, string | null, unknown, string, number | null]>([
    ['OpenRouter: wrong key', 'openrouter', 401, null, router(401, 'No auth credentials found'), 'AI_KEY', null],
    ['Google: wrong key comes as 400', 'google', 400, null, google(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [{ reason: 'API_KEY_INVALID' }]), 'AI_KEY', null],
    ['Google: leaked key', 'google', 403, null, google(403, 'PERMISSION_DENIED', 'Your API key was reported as leaked. Please use another API key.'), 'AI_KEY', null],
    ['OpenRouter: no credit', 'openrouter', 402, null, router(402, 'Insufficient credits'), 'AI_CREDIT', 6 * HOUR],
    ['OpenRouter: limit of the key', 'openrouter', 403, null, router(403, 'Key limit exceeded (monthly limit).'), 'AI_CREDIT', 6 * HOUR],
    ['OpenRouter: a budget', 'openrouter', 403, null, router(403, 'Forbidden', { limit_source: 'key', limit_usd: 4 }), 'AI_CREDIT', 6 * HOUR],
    ['OpenRouter: content', 'openrouter', 403, null, router(403, 'Input was flagged', { reasons: ['violence'], flagged_input: 'my words' }), 'AI_REFUSED', 0],
    ['Google: credit used up comes as 400', 'google', 400, null, google(400, 'FAILED_PRECONDITION', 'Your prepayment credits are depleted.'), 'AI_CREDIT', 6 * HOUR],
    ['too many, with a time', 'openrouter', 429, '12', router(429, 'Rate limited'), 'AI_BUSY', 12_000],
    ['too many, without a time', 'openrouter', 429, null, router(429, 'Rate limited'), 'AI_BUSY', 60_000],
    ['Google: too many, time inside', 'google', 429, null, google(429, 'RESOURCE_EXHAUSTED', 'Quota exceeded', [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }, { retryDelay: '34s' }]), 'AI_BUSY', 34_000],
    ['Google: the day is used up', 'google', 429, null, google(429, 'RESOURCE_EXHAUSTED', 'Quota exceeded', [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }, { retryDelay: '34s' }]), 'AI_DAY_USED', null],
    ['OpenRouter: free models used up', 'openrouter', 429, null, router(429, 'Rate limit exceeded: free-models-per-day'), 'AI_DAY_USED', null],
    ['no such model', 'google', 404, null, google(404, 'NOT_FOUND', 'models/gemini-9 is not found for API version v1beta'), 'AI_NO_MODEL', null],
    ['OpenRouter: no such model comes as 400', 'openrouter', 400, null, router(400, 'meta/muse-9 is not a valid model ID'), 'AI_NO_MODEL', null],
    ['a level it doesn\'t have', 'google', 400, null, google(400, 'INVALID_ARGUMENT', 'Thinking level MINIMAL is not supported for this model.'), 'AI_LEVEL', 0],
    ['down', 'openrouter', 502, null, router(502, 'Provider returned error'), 'AI_DOWN', 300_000],
    ['down, and not even JSON', 'google', 503, null, null, 'AI_DOWN', 300_000],
    ['a timeout there', 'openrouter', 408, null, router(408, 'timed out'), 'AI_DOWN', 300_000],
    ['an error inside a 200', 'openrouter', 200, null, router(429, 'Rate limited upstream'), 'AI_BUSY', 60_000],
    ['anything else', 'meta', 422, null, { error: { message: 'bad' } }, 'AI_REFUSED', 0],
    ['a time beyond reason', 'openrouter', 429, '999999', router(429, 'x'), 'AI_BUSY', HOUR],
    ['a date in place of seconds', 'openrouter', 429, 'Wed, 21 Oct 2026 07:28:00 GMT', router(429, 'x'), 'AI_BUSY', 60_000],
    ['no time at all', 'openrouter', 429, '0', router(429, 'x'), 'AI_BUSY', 1000],
    ['Google: a time with decimals', 'google', 429, null, google(429, 'RESOURCE_EXHAUSTED', 'x', [{ retryDelay: '34.0748242s' }]), 'AI_BUSY', 34_075],
    ['credit used up, told as too many', 'openrouter', 429, null, router(429, 'Insufficient credits'), 'AI_CREDIT', 6 * HOUR],
    ['their own words decide nothing', 'openrouter', 403, null, router(403, 'Input was flagged', { flagged_input: 'the api key is checked, limit exceeded' }), 'AI_REFUSED', 0],
    ['an error that is only a text', 'meta', 401, null, { error: 'no' }, 'AI_KEY', null],
  ])('%s', (_name, _service, status, retry, body, code, wait_ms) => {
    expect(readRefusal(status, retry, body)).toEqual({ code, wait_ms });
  });
});

describe('money', () => {
  it('works out the design\'s example', () => {
    expect(costOf(model(EMBER), 4000, 1000)).toBe(0.00063);
    expect(costOf(model(EMBER), 1, 0)).toBe(0.000001);
    expect(costOf(model(HYDROGEN), 4000, 1000)).toBe(0);
  });
  it('adds by kind and remembers when one figure was estimated', () => {
    const one = { in: 100, out: 10, usd: 0.0001, estimated: false };
    let used: Used = addUsed({}, 'teach', one);
    used = addUsed(used, 'teach', { ...one, estimated: true });
    used = addUsed(used, 'again', one);
    expect(used).toEqual({ teach: { in: 200, out: 20, usd: 0.0002, estimated: true }, again: one });
  });
  it('sums a month by the day in each file, checks and drafts too', () => {
    const used = (usd: number, estimated = false) => ({ in: 1, out: 1, usd, estimated });
    const turn = { n: 1, at: '2026-12-31T23:59:00+05:30', question: 'first', result: 'right', judged_by: 'tutor' } as const;
    const lesson = (from: string, usd: number, asked_again: number): Entry => ({ path: 'x', old: false, file: {
      v: 1, kind: 'lesson', code: 'aaaaaa-1', topic: 'a', where: 'app', day: from.slice(0, 10), from, to: from, turns: [{ ...turn, asked_again }, turn, { ...turn, result: 'got it', judged_by: 'you' }], used: { teach: used(usd), again: used(0.1) } } });
    const look: Entry = { path: 'y', old: false, file: { v: 1, kind: 'look', code: 'aaaaaa-1-look', at: '2026-12-31T10:00:00+05:30', lesson: 'aaaaaa-1', by: { model: 'm', thinking: 'high' }, judged: [], found: [], used: { look: used(0.2, true) } } };
    const draft: Entry = { path: 'z', old: false, file: { v: 1, kind: 'draft', code: 'bbbbbb', at: '2026-12-31T10:00:00+05:30', topic: 'a', by: { model: 'm', thinking: 'high' }, used: { draft: used(0.3) } } };
    const tests = file('2026-12-31', 'cccccc', { used: { test: used(0.2) } });
    // The second lesson is December in India and January in New Zealand. The text in the file decides
    const sums = monthSums([lesson('2026-12-30T10:00:00+05:30', 1, 1), lesson('2026-12-31T23:30:00+05:30', 2, 0), look, draft, tests, lesson('2027-01-01T00:10:00+05:30', 50, 0)], '2026-12', 100);
    expect(sums.usd).toBeCloseTo(3.9, 9);
    expect(sums.inr).toBeCloseTo(390, 6);
    expect(sums).toMatchObject({ replies: 4, again: 0.2, estimated: true });
    expect(sums.by_kind.look).toEqual({ usd: 0.2, estimated: true });
    expect(sums.by_kind.draft).toEqual({ usd: 0.3, estimated: false });
    expect(monthSums([look], '2026-12', 100).by_kind.draft).toEqual({ usd: 0, estimated: false });
    expect(monthSums([], '2026-12', 100)).toMatchObject({ usd: 0, again: 0, replies: 0 });
  });
  it('warns at 80% and stops before the limit is passed', () => {
    expect(limitState(399.9, 0.1, 500)).toBe('fine');
    expect(limitState(400, 0.1, 500)).toBe('warn');
    expect(limitState(499.9, 0.1, 500)).toBe('warn');
    expect(limitState(499.95, 0.1, 500)).toBe('reached');
    expect(limitState(0, 0.1, 0)).toBe('reached');
    // Sums of decimals aren't exact: 1.1 + 2.2 is a little more than 3.3
    expect(limitState(1.1, 2.2, 3.3)).not.toBe('reached');
    expect(limitState(2.4, 0.1, 3)).toBe('warn');
  });
});
