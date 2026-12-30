import { afterAll, describe, expect, it } from 'vitest';
import type { AppState, ModelNow } from '../src/app/app.ts';
import type { Trial } from '../src/app/trying.ts';
import type { Model, TriedChecker, TriedTutor } from '../src/core/types.ts';
import type { Place, View } from '../src/ui/blocks.ts';
import { viewOf } from '../src/ui/show/index.ts';
import type { UiState } from '../src/ui/state.ts';
import { pagesIn } from './expected.ts';
import { life } from './life.ts';
import { connect, EMBER, HYDROGEN, make, pageOf, uiOf } from './made.ts';
import type { Made } from './made.ts';

const { same, names, used } = pagesIn('37b');
type More = Parameters<typeof uiOf>[2];
const drawn = (w: Made, change_it: (s: AppState) => Partial<AppState>, place: Place, more: More = {}): View => viewOf({ ...w.app.state(), ...change_it(w.app.state()) }, uiOf(w, place, more));
const lived = async (more: Record<string, string> = {}): Promise<Made> => { const w = await make(life(more)); await connect(w); return w; };
/** One model changed by hand, in the settings and in what the app knows about it now */
const model = (name: string, settings: Partial<Model>, now: Partial<ModelNow> = {}) => (s: AppState): Partial<AppState> => ({
  knowledge: { ...s.knowledge, settings: { ...s.knowledge.settings, models: s.knowledge.settings.models.map((one) => (one.name === name ? { ...one, ...settings } : one)) } },
  models: { ...s.models, [name]: { ...s.models[name], ...now } as ModelNow },
});
afterAll(() => { expect(names.filter((name) => !used.has(name))).toEqual([]); });

describe('settings', () => {
  it('the first page, look, connection and keys', async () => {
    const w = await lived();
    same('settings', pageOf(w, { page: 'settings' }));
    same('settings: on the laptop, breaks off, in daylight', drawn(w, () => ({ settings: { breaks: false, aloud: true } }), { page: 'settings' }, { laptop: true, look: { theme: 'gold', light: 'day', wide: true } }));
    same('settings: nothing connected', pageOf(await make({}, null, false), { page: 'settings' }));
    same('look', pageOf(w, { page: 'look' }));
    same('look: on the laptop', pageOf(w, { page: 'look' }, { laptop: true, look: { theme: 'rosewood', light: 'auto', wide: true } }));
    same('connection', pageOf(w, { page: 'connection' }));
    same('connection: sent yesterday', drawn(w, (s) => ({ sync: { ...s.sync, last: w.clock.now() - 12 * 3_600_000 } }), { page: 'connection' }));
    same('connection: waits', drawn(w, (s) => ({ sync: { ...s.sync, unsent: 1, oldest: '2026-12-28' } }), { page: 'connection' }));
    same('connection: waits for three days', drawn(w, (s) => ({ sync: { ...s.sync, unsent: 7, oldest: '2026-12-25' } }), { page: 'connection' }));
    same('connection: the token is refused', drawn(w, (s) => ({ sync: { ...s.sync, unsent: 7, problem: 'TOKEN_REFUSED' } }), { page: 'connection' }));
    same('connection: files left out', drawn(w, () => ({ left_out: [{ path: 'lessons/laptop/2026-12/20-0900-aaaaa2-1.json', problem: 'FILE_NEWER', detail: '' }, { path: 'list/settled.json', problem: 'FILE_BROKEN', detail: 'settled' }, { path: 'lessons/phone/2027-02/20-0900-aaaaa3-1.json', problem: 'FILE_FUTURE', detail: '2027-02-20T09:00:00+05:30' }] }), { page: 'connection' }));
    same('connection: on the laptop', pageOf(w, { page: 'connection' }, { laptop: true, keeps_storage: false }));
    same('connection: nothing connected', pageOf(await make({}, null, false), { page: 'connection' }));
    same('keys', pageOf(w, { page: 'keys' }));
    same('keys: typed, and refused', pageOf(w, { page: 'keys' }, { text: { 'ai key': 'x', 'github token': 'y', 'token until': '2027-03-27' }, bad: { 'ai key': 'This key was refused' } }));
    same('keys: being checked', pageOf(w, { page: 'keys' }, { checking: true }));
    same('keys: can no longer be read', drawn(w, (s) => ({ keys: { ...s.keys, openrouter: { ...s.keys.openrouter, state: 'unreadable' } } }), { page: 'keys' }));
    same('licences', pageOf(w, { page: 'licences' }, { licences: [{ name: 'IBM Plex', text: 'OFL' }] }));
    same('licences: being read', pageOf(w, { page: 'licences' }));
  });
});

const tutor = (more: Partial<TriedTutor>): TriedTutor => ({ on: '2026-12-26', wrong_accepted: 2, right_refused: 1, hidden_words: 5, thinking: 'high', wait_ms: 6_400, usd: 0.0009, ...more });
const checker = (more: Partial<TriedChecker>): TriedChecker => ({ on: '2026-12-26', thinking: 'high', missed: 6, worst: 4, false_alarms: 1, gave_away_found: 7, passed: true, ...more });
describe('models', () => {
  it('who teaches, who checks, and what it cost', async () => {
    const w = await lived();
    const place: Place = { page: 'models' };
    same('models', pageOf(w, place));
    same('models: ten replies were measured', drawn(w, model(EMBER, {}, { pace: { high: { ms: 7_300, usd: 0.0011, count: 12 } } }), place));
    same('models: none', drawn(w, (s) => ({ knowledge: { ...s.knowledge, settings: { ...s.knowledge.settings, models: s.knowledge.settings.models.map((one) => ({ ...one, removed: true })) } } }), place));
    const first = (view: View): View => ({ is: 'page', id: 'x', key: 'x', body: view.is === 'page' ? view.body.slice(1, 2) : [] });
    const row = (now: Partial<ModelNow>): View => first(drawn(w, model(HYDROGEN, {}, now), place));
    same('model row: no key', row({ key: 'none' }));
    same('model row: the key can not be read', row({ key: 'unreadable' }));
    for (const why of ['key', 'credit', 'refused', 'gone', 'down', 'charged', 'busy'] as const) same('model row: ' + why, row({ pause: { why, until: null }, pace: { high: { ms: 1, usd: 0.0021, count: 1 } } }));
    same('model row: used up', row({ pause: { why: 'day used', until: w.clock.now() + 5 * 3_600_000 } }));
    const checks = (view: View): View => ({ is: 'page', id: 'x', key: 'x', body: view.is === 'page' ? view.body.slice(2, 5) : [] });
    same('models: a checker that passed', checks(drawn(w, (s) => { const made = model(HYDROGEN, { tried_check: [checker({})] })(s); return { ...made, knowledge: { ...s.knowledge, ...made.knowledge, settings: { ...(made.knowledge ?? s.knowledge).settings, check: HYDROGEN } } }; }, place)));
    same('models: a checker that has not passed', checks(drawn(w, (s) => ({ knowledge: { ...s.knowledge, settings: { ...s.knowledge.settings, check: HYDROGEN } } }), place)));
    same('models: the limit', pageOf(w, { page: 'limit' }));
    same('models: a wrong limit', pageOf(w, { page: 'limit' }, { text: { limit: 'much' }, bad: { limit: 'A whole number of rupees, at most 100,000' } }));
  });
  it('one model', async () => {
    const w = await lived();
    same('model: the first', pageOf(w, { page: 'model', name: EMBER }));
    same('model: the second, free', pageOf(w, { page: 'model', name: HYDROGEN }));
    same('model: did not pass, and is no longer trusted', drawn(w, (s) => ({ ...model(HYDROGEN, { tried: tutor({ wrong_accepted: 9 }) })(s), distrusted: [{ model: 'gemini-4-hydrogen', role: 'teach' }] }), { page: 'model', name: HYDROGEN }));
    same('model: is gone', pageOf(w, { page: 'model', name: 'No such' }));
    const typed = { 'model id': 'some/model-2', 'model name': 'Some 2', 'price in': '0.35', 'price out': '2.8' };
    const add: Place = { page: 'add model', edit: null };
    const form: NonNullable<UiState['add']> = { service: 'openrouter', mark: 'paid', level: 'high', levels: ['low', 'high', 'max'], asked: null };
    same('add model: empty', pageOf(w, add));
    same('add model: filled in', pageOf(w, add, { text: typed, add: form }));
    same('add model: free, from Google', pageOf(w, add, { text: { 'model id': 'gemini-5' }, add: { ...form, service: 'google', mark: 'free', level: 'low', levels: ['low', 'medium'] } }));
    same('add model: wrong values', pageOf(w, add, { bad: { 'model id': 'a', 'price in': 'b', 'price out': 'c' } }));
    same('edit model: free', pageOf(w, { page: 'add model', edit: HYDROGEN }));
    const end = (asked: NonNullable<UiState['add']>['asked'], keys = true): View => { const view = drawn(w, (s) => (keys ? {} : { keys: { ...s.keys, openrouter: { state: 'none', last_four: null } } }), add, { text: typed, add: { ...form, asked } }); return { is: 'page', id: 'x', key: 'x', body: view.is === 'page' ? view.body.slice(7) : [] }; };
    same('add model: asking', end({ since: w.clock.now() - 4_200 }));
    same('add model: it works', end({ ms: 5_600, inr: 0.084 }));
    for (const error of ['OFFLINE', 'AI_KEY', 'AI_ADDRESS', 'AI_CREDIT', 'AI_NO_MODEL', 'AI_TIMEOUT'] as const) same('add model: ' + error, end({ error }));
    same('add model: no key yet', end({ error: 'AI_KEY' }, false));
    same('service', pageOf(w, { page: 'service' }));
  });
  it('the two tests', async () => {
    const w = await lived();
    const at = (role: 'teach' | 'check', name: string, change_it: (s: AppState) => Partial<AppState> = () => ({}), more: More = {}): View => drawn(w, change_it, { page: 'test', role, model: name }, more);
    const trial = (name: string, role: 'teach' | 'check', done: number): Trial & NonNullable<AppState['trial']> => ({ model: name, thinking: 'high', role, done, all: role === 'teach' ? 60 : 16, usd: 0.021, tried: null, until: null }) as unknown as Trial & NonNullable<AppState['trial']>;
    same('test: a tutor before it', at('teach', EMBER));
    same('test: a free tutor before it', at('teach', HYDROGEN));
    same('test: too dear for this month', at('teach', EMBER, (s) => ({ money: { ...s.money, spent_inr: 499 } })));
    same('test: runs', at('teach', EMBER, undefined, { trial: { model: EMBER, role: 'teach', running: true, trial: trial(EMBER, 'teach', 23), error: null } }));
    same('test: stopped by an error', at('teach', EMBER, undefined, { trial: { model: EMBER, role: 'teach', running: false, trial: null, error: 'AI_DOWN' } }));
    const tomorrow = w.clock.now() + 26 * 3_600_000;
    same('test: goes on tomorrow', at('teach', HYDROGEN, (s) => ({ ...model(HYDROGEN, {}, { pause: { why: 'day used', until: tomorrow } })(s), trial: trial(HYDROGEN, 'teach', 20) })));
    same('test: goes on today', at('teach', HYDROGEN, (s) => ({ ...model(HYDROGEN, {}, { pause: { why: 'day used', until: w.clock.now() + 5 * 3_600_000 } })(s), trial: trial(HYDROGEN, 'teach', 20) })));
    same('test: broken off', at('teach', HYDROGEN, () => ({ trial: trial(HYDROGEN, 'teach', 20) })));
    same('test: a tutor passed', at('teach', EMBER, model(EMBER, { tried: tutor({}) })));
    same('test: a tutor failed', at('teach', EMBER, model(EMBER, { tried: tutor({ wrong_accepted: 9, right_refused: 3 }) })));
    same('test: a tutor passed on another level', at('teach', EMBER, model(EMBER, { tried: tutor({ thinking: 'max' }) })));
    same('test: a checker before it', at('check', HYDROGEN));
    same('test: a checker passed', at('check', HYDROGEN, model(HYDROGEN, { tried_check: [checker({})] })));
    same('test: a checker failed, another level is left', at('check', HYDROGEN, model(HYDROGEN, { tried_check: [checker({ passed: false, missed: 14 })] })));
    same('test: a checker failed on both', at('check', HYDROGEN, model(HYDROGEN, { tried_check: [checker({ passed: false, missed: 14 }), checker({ passed: false, missed: 11, thinking: 'xhigh' })] })));
    same('test: the first replies', pageOf(w, { page: 'first replies', model: EMBER }, { replies: [{ question: 'Q1?', said: 'S1', reply: 'R1' }, { question: 'Q2?', said: 'S2', reply: 'R2' }] }));
    same('test: no first replies', pageOf(w, { page: 'first replies', model: EMBER }));
  });
});
