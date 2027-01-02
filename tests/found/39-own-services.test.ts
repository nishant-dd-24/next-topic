import { beforeEach, describe, expect, it } from 'vitest';
import type { ChangeFile } from '../../src/core/types.ts';
import { ask, readServices } from '../../src/io/ai.ts';
import type { AiInput } from '../../src/io/ai.ts';
import type { Place } from '../../src/ui/blocks.ts';
import services from '../../services.txt?raw';
import { connect, connected, page, tap, type, world } from '../hands.ts';
import type { World } from '../hands.ts';
import { life, write } from '../life.ts';

const HOME = 'https://api.made-up.example/v1';
const OTHER = 'https://eu.made-up.example/v1';
const KEY = 'FALSE+KEY/of.any~format==';
const go = async (w: World, place: Place): Promise<void> => { await w.driver.act({ do: 'go', to: place }); await w.rest(); };
const keys = (w: World): Record<string, string> => Object.fromEntries([...w.phone.keys].filter(([name]) => name.startsWith('https://')));
/** What goes over the wire, with the app's own rules about addresses in between */
function wire(w: World): { url: string; key: string | null; body: string }[] {
  const sent: { url: string; key: string | null; body: string }[] = [];
  w.ai.onCall = async (input: AiInput) => {
    const fetch = (url: string, init: RequestInit): Promise<Response> => {
      sent.push({ url, key: new Headers(init.headers).get('authorization'), body: init.body as string });
      return Promise.resolve(new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'x' } }] })));
    };
    await ask(input, readServices(services), { fetch, clock: w.clock, online: () => true });
  };
  w.ai.script = ['Not yet. What does the machine keep?\n## 1- 2-'];
  return sent;
}
async function fill(w: World, values: Partial<Record<'service name' | 'service address' | 'service key' | 'model id' | 'price in' | 'price out', string>>): Promise<void> {
  for (const [field, text] of Object.entries(values)) await type(w, text, field as 'service name');
}
const NEW = { 'service name': 'Made-up AI', 'service address': HOME + '/', 'service key': KEY, 'model id': 'tutor-large-2', 'price in': '0.6', 'price out': '2.2' };
async function added(w: World): Promise<string> {
  await go(w, { page: 'service' });
  await fill(w, NEW);
  await tap(w, 'Ask one test question');
  await tap(w, 'Save this service');
  return w.app.state().services.at(-1)?.code ?? '';
}
const ownModel = (w: World) => w.app.state().knowledge.settings.models.find((one) => one.model === 'tutor-large-2');

describe('a service that works like OpenAI', () => {
  let w: World;
  let sent: ReturnType<typeof wire>;
  beforeEach(async () => {
    w = await connected(life());
    sent = wire(w);
  });

  it('is typed in, answers one test question, and nothing is stored before it is saved', async () => {
    await go(w, { page: 'service' });
    await fill(w, NEW);
    await tap(w, 'Ask one test question');
    expect(sent).toMatchObject([{ url: HOME + '/chat/completions', key: 'Bearer ' + KEY }]);
    expect(JSON.parse(sent[0]?.body ?? '')).toMatchObject({ model: 'tutor-large-2', reasoning_effort: 'high', max_tokens: 8000 });
    expect(page(w)).toContain('It answered in 1 s');
    expect(keys(w)).toEqual({});
    expect(w.app.state().services).toEqual([]);
    await tap(w, 'Save this service');
    expect(w.driver.view()).toMatchObject({ id: 'models', toast: { words: 'Made-up AI is saved' } });
    expect(keys(w)).toEqual({ [HOME]: KEY });
    const [one] = w.app.state().services;
    expect(one).toMatchObject({ title: 'Made-up AI', address: HOME, key: 'ok' });
    expect(ownModel(w)).toMatchObject({ service: one?.code, mark: 'paid', levels: ['low', 'medium', 'high'] });
    expect(w.app.state().knowledge.settings.teach.at(-1)).toBe('tutor-large-2');
  });
  it('teaches, also after a restart, and only its own address gets its key', async () => {
    await added(w);
    const again = await world({}, w);
    await connect(again);
    const later = wire(again);
    const settings = again.app.state().knowledge.settings;
    await again.app.saveModels({ ...settings, teach: ['tutor-large-2', ...settings.teach.filter((name) => name !== 'tutor-large-2')] });
    await tap(again, 'the box');
    await type(again, 'an answer');
    await tap(again, 'Check my answer');
    if (later.length === 0) await tap(again, 'Go on with tutor-large-2');
    expect(later).toMatchObject([{ url: HOME + '/chat/completions', key: 'Bearer ' + KEY }]);
  });
  it('the key stands in nothing that is stored or sent besides its own request', async () => {
    await added(w);
    await w.app.sync();
    expect(JSON.stringify(w.github.files())).toContain('Made-up AI');
    expect(JSON.stringify(w.github.files())).not.toContain(KEY);
    expect(JSON.stringify(w.app.state())).not.toContain(KEY);
    expect(page(w)).not.toContain(KEY);
    expect(JSON.stringify(w.driver.ui())).not.toContain(KEY);
  });
  it('another address deletes the key and wants it again', async () => {
    const code = await added(w);
    await go(w, { page: 'service', edit: code });
    expect(page(w)).toContain('Saved. Type only to replace it');
    await type(w, OTHER, 'service address');
    expect(page(w)).toContain('Another address needs its key again. The old key is deleted when you save.');
    sent.length = 0;
    await tap(w, 'Ask one test question');
    expect(sent).toEqual([]);
    expect(w.driver.ui().bad).toEqual({ 'service key': 'Paste the key of this service, without blanks' });
    await type(w, 'FALSE-SECOND', 'service key');
    await tap(w, 'Ask one test question');
    expect(sent).toMatchObject([{ url: OTHER + '/chat/completions', key: 'Bearer FALSE-SECOND' }]);
    await tap(w, 'Save the changes');
    expect(keys(w)).toEqual({ [OTHER]: 'FALSE-SECOND' });
    expect(w.app.state().services).toMatchObject([{ title: 'Made-up AI', address: OTHER, key: 'ok' }]);
    expect(ownModel(w)?.service).toBe(w.app.state().services[0]?.code);
  });
  it('another name keeps key and models, and the test uses the key that is there', async () => {
    const code = await added(w);
    await go(w, { page: 'service', edit: code });
    await type(w, 'New name', 'service name');
    sent.length = 0;
    await tap(w, 'Ask one test question');
    expect(sent).toMatchObject([{ key: 'Bearer ' + KEY }]);
    await tap(w, 'Save the changes');
    expect(w.app.state().services).toMatchObject([{ title: 'New name', address: HOME, key: 'ok' }]);
    expect(ownModel(w)?.service).toBe(w.app.state().services[0]?.code);
    expect(w.app.state().models['tutor-large-2']?.key).toBe('ok');
  });
  it('is removed with its key and its models', async () => {
    const code = await added(w);
    await go(w, { page: 'service', edit: code });
    await tap(w, 'Remove this service');
    expect(w.driver.view()).toMatchObject({ toast: { words: 'Made-up AI removed' } });
    expect(keys(w)).toEqual({});
    expect(w.app.state().services).toEqual([]);
    expect(ownModel(w)).toBeUndefined();
  });
  it('is added again at the same address, and its new key stays', async () => {
    const code = await added(w);
    await go(w, { page: 'service', edit: code });
    await tap(w, 'Remove this service');
    await w.driver.act({ do: 'go', to: { page: 'settings' } });
    const next = await added(w);
    await w.app.sync();
    await w.rest();
    expect(next).not.toBe(code);
    expect(keys(w)).toEqual({ [HOME]: KEY });
    expect(w.app.state().services).toMatchObject([{ code: next, key: 'ok' }]);
    expect(w.app.state().knowledge.settings.models.filter((one) => one.model === 'tutor-large-2' && one.removed !== true)).toMatchObject([{ service: next }]);
  });
  it('a second model of it is added like any other', async () => {
    const code = await added(w);
    await go(w, { page: 'add model', edit: null });
    await w.driver.act({ do: 'service of model', service: code });
    await fill(w, { 'model id': 'tutor-small-2', 'price in': '0.1', 'price out': '0.2' });
    sent.length = 0;
    await tap(w, 'Ask one test question');
    expect(sent).toMatchObject([{ url: HOME + '/chat/completions', key: 'Bearer ' + KEY }]);
    await tap(w, 'Add this model');
    expect(w.app.state().knowledge.settings.models.find((one) => one.model === 'tutor-small-2')).toMatchObject({ service: code });
  });
  it('what is changed while the question is out was not tested, and can\'t be saved', async () => {
    await go(w, { page: 'service' });
    await fill(w, NEW);
    w.ai.onCall = () => type(w, OTHER, 'service address');
    await tap(w, 'Ask one test question');
    expect(page(w)).not.toContain('It answered');
    expect(page(w)).not.toContain('Save this service');
    w.ai.onCall = () => w.driver.act({ do: 'form level', level: 'low' });
    await tap(w, 'Ask one test question');
    expect(page(w)).not.toContain('Save this service');
  });
  it('says what is wrong with the form, and sends nothing', async () => {
    await go(w, { page: 'service' });
    await tap(w, 'Ask one test question');
    expect(w.driver.ui().bad).toMatchObject({ 'service name': 'Give the service a name', 'service address': 'An address that begins with https://', 'service key': 'Paste the key of this service, without blanks', 'model id': 'Type the model\'s identifier first' });
    await fill(w, { ...NEW, 'service address': 'https://me:secret@a.example/v1' });
    await tap(w, 'Ask one test question');
    expect(w.driver.ui().bad).toEqual({ 'service address': 'An address without a user name, a password, ? or #' });
    await type(w, 'https://openrouter.ai/api/v1', 'service address');
    await tap(w, 'Ask one test question');
    expect(w.driver.ui().bad).toEqual({ 'service address': 'This service is built in. Its key belongs under Connection.' });
    expect(sent).toEqual([]);
  });
  it('no picture can be taken of the page with its key', async () => {
    w.did.length = 0;
    await go(w, { page: 'service' });
    expect(w.did).toContain('secure');
  });
  it.each([
    ['AI_BLOCKED', /lets no app read its replies \(CORS\)/], ['AI_DOWN', /Nothing answers at https:\/\/api\.made-up\.example\/v1/], ['AI_LEVEL', /doesn't offer the level High/], ['AI_FIELD', /didn't accept the field test/],
    ['AI_KEY', /refused the key/], ['AI_NO_MODEL', /doesn't know this model, or the base address is wrong/],
  ] as const)('%s is said in clear words', async (error, words) => {
    w.ai.onCall = null;
    w.ai.script = [{ error }];
    await go(w, { page: 'service' });
    await fill(w, NEW);
    await tap(w, 'Ask one test question');
    expect(page(w)).toMatch(words);
    expect(page(w)).not.toContain('Save this service');
    expect(keys(w)).toEqual({});
  });
});

describe('a service that comes from the other device', () => {
  const service = (code: string, address: string, minute = 10): ChangeFile => ({ v: 1, kind: 'change', code, at: `2026-12-28T08:${String(minute)}:00+05:30`, do: 'service', title: 'From afar', address });

  it('has no key, gets no request, and its page asks for the key', async () => {
    const w = await connected(life(write('laptop', service('bbbbb7', HOME))));
    const sent = wire(w);
    expect(w.app.state().services).toEqual([{ code: 'bbbbb7', title: 'From afar', address: HOME, key: 'none' }]);
    await go(w, { page: 'connection' });
    expect(page(w)).toContain(HOME);
    await go(w, { page: 'service', edit: 'bbbbb7' });
    await fill(w, { 'model id': 'm', 'price in': '1', 'price out': '2' });
    await tap(w, 'Ask one test question');
    expect(sent).toEqual([]);
    await type(w, KEY, 'service key');
    await tap(w, 'Ask one test question');
    await tap(w, 'Save the changes');
    expect(keys(w)).toEqual({ [HOME]: KEY });
    expect(w.app.state().services).toMatchObject([{ code: 'bbbbb7', key: 'ok' }]);
  });
  it('the same service with another address: the key stays with the old one and is deleted', async () => {
    const w = await connected(life());
    wire(w);
    await added(w);
    const code = w.app.state().services[0]?.code ?? '';
    await w.app.sync();
    w.github.push(write('laptop', service('bbbbb7', OTHER, 40), { v: 1, kind: 'change', code: 'bbbbb8', at: '2026-12-28T08:41:00+05:30', do: 'undo', of: code }));
    await w.app.sync();
    await w.rest();
    expect(w.app.state().services).toEqual([{ code: 'bbbbb7', title: 'From afar', address: OTHER, key: 'none' }]);
    expect(keys(w)).toEqual({});
  });
  it('a wish of an older version has no address yet, and is set up on its page', async () => {
    const w = await connected(life(write('laptop', service('bbbbb7', ''))));
    wire(w);
    await go(w, { page: 'service' });
    expect(page(w)).toContain('Not set up yet');
    await tap(w, 'From afar');
    await fill(w, { 'service address': HOME, 'service key': KEY, 'model id': 'm', 'price in': '1', 'price out': '2' });
    await tap(w, 'Ask one test question');
    await tap(w, 'Save the changes');
    expect(w.app.state().services).toMatchObject([{ title: 'From afar', address: HOME, key: 'ok' }]);
  });
});
