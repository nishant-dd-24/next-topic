import { describe, expect, it, vi } from 'vitest';
import { answer, connected, EMBER, HYDROGEN, page, tap, TOKEN, type, world } from './hands.ts';
import type { World } from './hands.ts';
import type { Place } from '../src/ui/blocks.ts';
import { settingsActs } from '../src/ui/acts-settings.ts';
import type { Inner } from '../src/ui/inner.ts';
import { life } from './life.ts';

const MISS = 'Not yet. What does the machine keep?\n## 1- 2- 3-';
const lived = (more: Record<string, string> = {}): Promise<World> => connected(life(more));
const at = (w: World) => w.driver.view();
const go = async (w: World, place: Place): Promise<void> => { await w.driver.act({ do: 'go', to: place }); await w.rest(); };

describe('who does what: settings', () => {
  it('its own actions are done, all others are left to the next file', async () => {
    const w = await lived();
    const { ui } = w.driver;
    const seen: string[] = [];
    const note = (name: string) => () => { seen.push(name); };
    const inner = { app: w.app, clock: w.clock, out: { paint: note('paint') }, laptop: false, state: w.app.state, ui, here: () => ({ page: 'now' }), set: note('set'), say: note('say'), show: note('show'), replace: note('replace'), back: note('back'), home: note('home'), put: () => Promise.resolve(), run: () => Promise.resolve() };
    const actions = settingsActs(inner as unknown as Inner);
    for (const what of [{ do: 'send' }, { do: 'see', state: 'now.open' }, { do: 'discard' }] as const) expect(await actions(what)).toBe(false);
    expect(seen).toEqual([]);
    expect(await actions({ do: 'light', light: 'day' })).toBe(true);
    expect(seen).not.toEqual([]);
  });
});

describe('settings', () => {
  it('look, breaks, reading aloud', async () => {
    const w = await lived();
    await go(w, { page: 'look' });
    await tap(w, 'Gold');
    await tap(w, 'Same as the phone');
    expect(w.did.filter((one) => one.startsWith('paint'))).toEqual(['paint gold night', 'paint gold auto']);
    expect(at(w)).toMatchObject({ is: 'page', id: 'look' });
    await go(w, { page: 'now' });
    await tap(w, 'More actions');
    await tap(w, 'Daylight');
    await tap(w, 'Daylight');
    expect(w.did.filter((one) => one.startsWith('paint')).slice(2)).toEqual(['paint gold day', 'paint gold auto']);
    await go(w, { page: 'settings' });
    await tap(w, 'Read replies aloud');
    await go(w, { page: 'now' });
    await w.driver.act({ do: 'open lesson', topic: 'os.paging', how: 'lesson' });
    await answer(w, 'x', MISS);
    expect(w.did.filter((one) => one.startsWith('says'))).toEqual(['says Not yet. What does the machine keep?']);
  });
  it('keys: both are checked, a wrong one says so below its field, and nothing typed is lost', async () => {
    const w = await world({ ...life() }, null, false);
    await tap(w, 'Connect');
    expect(w.did).toContain('secure');
    await type(w, TOKEN, 'github token');
    await tap(w, 'Save and connect');
    expect(at(w)).toMatchObject({ id: 'keys' });
    expect(page(w)).toContain('Last day of the token');
    expect(w.app.state().connected).toBe(false);
    await type(w, '2027-03-27', 'token until');
    await type(w, 'sk-or-FALSE1KEY1', 'ai key');
    await tap(w, 'Save and connect');
    expect(at(w)).toMatchObject({ is: 'now' });
    expect(w.app.state()).toMatchObject({ connected: true, keys: { openrouter: { state: 'ok', last_four: 'KEY1' }, github: { state: 'ok' } }, token: { until: '2027-03-27' } });
    expect(JSON.stringify(w.driver.ui())).not.toContain('FALSE');
  });
  it('a refused token stays in its field with the reason', async () => {
    const w = await world({ ...life() }, null, false);
    w.github.token = 'another';
    await go(w, { page: 'keys' });
    await type(w, TOKEN, 'github token');
    await type(w, '2027-03-27', 'token until');
    await tap(w, 'Save and connect');
    expect(page(w)).toContain('GitHub refused this token.');
    expect(w.driver.ui().text['github token']).toBe(TOKEN);
  });
});

describe('models', () => {
  it('level, order, removing and Undo', async () => {
    const w = await lived();
    const settings = () => w.app.state().knowledge.settings;
    await go(w, { page: 'model', name: HYDROGEN });
    await tap(w, 'Extra high');
    expect(settings().models.find((one) => one.name === HYDROGEN)?.thinking).toBe('xhigh');
    await tap(w, 'Let it teach');
    expect(settings().teach).toEqual([HYDROGEN, EMBER]);
    await go(w, { page: 'model', name: HYDROGEN });
    await tap(w, 'Remove');
    expect(settings().teach).toEqual([EMBER]);
    expect(page(w)).not.toContain('Then ');
    await tap(w, 'Undo');
    expect(settings().teach).toEqual([HYDROGEN, EMBER]);
    expect(settings().models.find((one) => one.name === HYDROGEN)?.removed).not.toBe(true);
  });
  it('results that aren\'t trusted any more, and trusted again', async () => {
    const w = await lived();
    await go(w, { page: 'model', name: EMBER });
    await tap(w, 'Don\'t trust its results');
    expect(page(w)).toMatch(/\d parts? comes? back/);
    await tap(w, 'Undo');
    expect(w.app.state().distrusted).toEqual([]);
    await tap(w, 'Don\'t trust its results');
    await tap(w, 'Trust its results again');
    expect(w.app.state().distrusted).toEqual([]);
  });
  it('a new model: wrong values are named, the test question decides, then it is on the list', async () => {
    const w = await lived();
    await go(w, { page: 'add model', edit: null });
    await tap(w, 'Ask one test question');
    expect(w.driver.ui().bad).toEqual({ 'model id': 'Type the model\'s identifier first', 'price in': 'A price in dollars, like 1.25', 'price out': 'A price in dollars, like 1.25' });
    await type(w, 'some/model-2', 'model id');
    await type(w, '0.35', 'price in');
    await type(w, '2,80', 'price out');
    await tap(w, 'Ask one test question');
    expect(w.driver.ui().bad).toEqual({ 'price out': 'A price in dollars, like 1.25' });
    await type(w, '2.80', 'price out');
    w.ai.script = ['Right.\n## 1+ 2+'];
    await tap(w, 'Ask one test question');
    expect(page(w)).toContain('It answered in 1 s');
    await type(w, '2.90', 'price out');
    expect(page(w)).not.toContain('It answered in 1 s');
    await tap(w, 'Ask one test question');
    await tap(w, 'Add this model');
    const { settings } = w.app.state().knowledge;
    expect(settings.teach.at(-1)).toBe('some/model-2');
    expect(settings.models.find((one) => one.name === 'some/model-2')).toMatchObject({ service: 'openrouter', mark: 'paid', usd_per_million_out: 2.9, thinking: 'high', tried: null });
    await tap(w, 'Undo');
    expect(w.app.state().knowledge.settings.teach).not.toContain('some/model-2');
  });
  it('Try the tutor counts up and can be stopped', async () => {
    const w = await lived();
    await go(w, { page: 'test', role: 'teach', model: HYDROGEN });
    let asked = 0;
    let hold: () => void = () => undefined;
    w.ai.script = ['Not yet.\n## 1- 2- 3-'];
    w.ai.onCall = () => { asked += 1; return asked < 4 ? undefined : new Promise<void>((resolve) => { hold = resolve; }); };
    const running = w.driver.act({ do: 'run test' });
    await vi.waitFor(() => { expect(page(w)).toContain('3 of 60 answers done'); });
    const stopped = w.driver.act({ do: 'stop test' });
    hold();
    await Promise.all([running, stopped]);
    await w.rest();
    expect(page(w)).toContain('Not tested on High');
    expect(w.app.state().trial).toBeNull();
  });
  it('the limit, and a request for a service', async () => {
    const w = await lived();
    await go(w, { page: 'models' });
    await go(w, { page: 'limit' });
    await type(w, '7.5', 'limit');
    await tap(w, 'Done');
    expect(page(w)).toContain('A whole number of rupees, at most 100,000');
    await type(w, '₹1,000', 'limit');
    await tap(w, 'Done');
    expect(w.app.state().knowledge.settings.limit_inr).toBe(1_000);
    expect(at(w)).toMatchObject({ id: 'models' });
    await go(w, { page: 'service' });
    await type(w, 'Some Service', 'service name');
    await tap(w, 'Save the request');
    expect(page(w)).toContain('Some Service');
  });
});

