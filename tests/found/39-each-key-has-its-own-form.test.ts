import { describe, expect, it } from 'vitest';
import type { Act, FieldName } from '../../src/ui/blocks.ts';
import { connected, page, tap, TOKEN, type, world } from '../hands.ts';
import type { World } from '../hands.ts';
import { life } from '../life.ts';

// All made up. A key of this length in one piece would stop the search of the history, so they are put together here
const long = (begin: string): string => begin + 'FALSE-KEY-' + 'x'.repeat(40);
const OTHER = 'github_pat_' + 'FALSE_OTHER_TOKEN_' + '9'.repeat(8);
const NAMES = ['openrouter', 'google', 'meta', 'github'] as const;
type Kind = 'ai' | 'github';

/** What the form on the page consists of */
function form(w: World): { title: string | undefined; fields: FieldName[]; buttons: string[] } {
  const view = w.driver.view();
  if (view.is !== 'page' || view.id !== 'keys') throw new Error('not the form, but ' + view.id);
  const fields: FieldName[] = [];
  const buttons: string[] = [];
  for (const one of view.body) {
    if (one.is === 'group') for (const row of one.rows) if (row.is === 'field') fields.push(row.field);
    if (one.is === 'choices') for (const kid of one.kids) buttons.push(kid.label);
  }
  return { title: view.top?.is === 'back' ? view.top.title : undefined, fields, buttons };
}
const AI = { title: 'AI key', fields: ['ai key'], buttons: ['Save the key'] };
const GITHUB = { title: 'GitHub token', fields: ['github token', 'token until'], buttons: ['Save and connect'] };
const BOTH = { title: 'Connection', fields: ['ai key', 'github token', 'token until'], buttons: ['Save and connect'] };

async function go(w: World, what: Act): Promise<void> { await w.driver.act(what); await w.rest(); }
/** Opens Settings > Connection and taps the row of this key */
async function row(w: World, name: string): Promise<void> {
  await go(w, { do: 'go', to: { page: 'connection' } });
  const view = w.driver.view();
  const rows = view.is === 'page' ? view.body.flatMap((one) => (one.is === 'group' ? one.rows : [])) : [];
  const found = rows.find((one) => one.is === 'key' && one.a.startsWith(name));
  if (found?.is !== 'key') throw new Error('no row ' + name);
  await go(w, found.act.go);
}
const kept = (w: World) => Promise.all(NAMES.map((name) => w.phone.keyGet({ name })));
const both = async (): Promise<World> => {
  const w = await connected(life());
  await go(w, { do: 'replace key', key: 'ai' });
  await type(w, long('sk-or-v1-'), 'ai key');
  await go(w, { do: 'save keys' });
  return w;
};

describe('each row opens its own form', () => {
  it.each([['before anything is entered', () => world({}, null, false)], ['to replace what is there', both]])('%s', async (_name, start) => {
    const w = await start();
    await row(w, 'AI key');
    expect(form(w)).toEqual(AI);
    expect(w.did).toContain('secure');
    await row(w, 'GitHub token');
    expect(form(w)).toEqual(GITHUB);
  });
  it('the first set-up asks for both', async () => {
    const w = await world({}, null, false);
    await tap(w, 'Connect');
    expect(form(w)).toEqual(BOTH);
  });
  it('what was typed into one form is gone in the other', async () => {
    const w = await world({}, null, false);
    await go(w, { do: 'replace key', key: 'ai' });
    await type(w, long('AQ.'), 'ai key');
    await go(w, { do: 'replace key', key: 'github' });
    expect(w.driver.ui().text).toEqual({});
    expect(form(w)).toEqual(GITHUB);
  });
});

describe('saving one leaves the other alone', () => {
  it('both can be entered one after the other, without the form for both', async () => {
    const w = await world({ ...life() }, null, false);
    await row(w, 'AI key');
    await type(w, long('AQ.'), 'ai key');
    await tap(w, 'Save the key');
    expect(w.driver.view()).toMatchObject({ id: 'connection' });
    expect(w.app.state()).toMatchObject({ connected: false, keys: { google: { state: 'ok' }, github: { state: 'none' } } });
    await row(w, 'GitHub token');
    await type(w, TOKEN, 'github token');
    await type(w, '2027-03-27', 'token until');
    await tap(w, 'Save and connect');
    expect(w.driver.view()).toMatchObject({ id: 'connection' });
    expect(w.app.state()).toMatchObject({ connected: true, keys: { google: { state: 'ok' }, github: { state: 'ok' } }, token: { until: '2027-03-27' } });
  });
  it('a new AI key changes neither the token nor its day', async () => {
    const w = await both();
    const [, , , token] = await kept(w);
    const { until } = w.app.state().token;
    await row(w, 'AI key');
    await type(w, long('sk-or-v2-'), 'ai key');
    await tap(w, 'Save the key');
    const after = await kept(w);
    expect(after[3]).toEqual(token);
    expect(JSON.stringify(after[0])).toContain('sk-or-v2-');
    expect(w.app.state()).toMatchObject({ connected: true, token: { until } });
  });
  it('a new token changes no AI key', async () => {
    const w = await both();
    const before = await kept(w);
    w.github.token = OTHER;
    await row(w, 'GitHub token');
    await type(w, OTHER, 'github token');
    await type(w, '2027-04-30', 'token until');
    await tap(w, 'Save and connect');
    const after = await kept(w);
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(JSON.stringify(after[3])).toContain('FALSE_OTHER');
    expect(w.app.state().token.until).toBe('2027-04-30');
  });
  // The driver keeps what is typed by the name of its field. A form must not save what it doesn't show
  it.each<[Kind, Partial<Record<FieldName, string>>]>([['ai', { 'github token': OTHER, 'token until': '2027-04-30' }], ['github', { 'ai key': long('AQ.') }]])('the form for %s saves nothing it doesn\'t show', async (kind, hidden) => {
    const w = await both();
    const before = await kept(w);
    await go(w, { do: 'replace key', key: kind });
    for (const [field, text] of Object.entries(hidden)) await type(w, text, field as FieldName);
    await go(w, { do: 'save keys' });
    expect(await kept(w)).toEqual(before);
  });
  it('a second tap while it is being saved does nothing more', async () => {
    const w = await both();
    await row(w, 'AI key');
    await type(w, long('AQ.'), 'ai key');
    await Promise.all([w.driver.act({ do: 'save keys' }), w.driver.act({ do: 'save keys' })]);
    await w.rest();
    expect(w.driver.view()).toMatchObject({ id: 'connection' });
  });
});

describe('errors stand in the form that is open', () => {
  it('a wrong AI key', async () => {
    const w = await both();
    const before = await kept(w);
    await row(w, 'AI key');
    await type(w, long('gsk_'), 'ai key');
    await tap(w, 'Save the key');
    expect(form(w)).toEqual(AI);
    expect(page(w)).toContain('The service refused the key.');
    expect(await kept(w)).toEqual(before);
  });
  it('a refused token, and a token without its day', async () => {
    const w = await both();
    const before = await kept(w);
    await row(w, 'GitHub token');
    await type(w, OTHER, 'github token');
    await tap(w, 'Save and connect');
    expect(w.driver.ui().bad).toEqual({ 'token until': 'Last day of the token' });
    await type(w, '2027-04-30', 'token until');
    expect(page(w)).toContain('Works until 30 April');
    await tap(w, 'Save and connect');
    expect(form(w)).toEqual(GITHUB);
    expect(page(w)).toContain('GitHub refused this token.');
    expect(page(w)).not.toContain('The service refused the key.');
    expect(await kept(w)).toEqual(before);
  });
  it('while an AI key is saved, nothing speaks of GitHub', async () => {
    const w = await both();
    await row(w, 'AI key');
    await type(w, long('AQ.'), 'ai key');
    let over = false;
    const saving = w.driver.act({ do: 'save keys' }).then(() => { over = true; });
    const seen = new Set<string>();
    while (!over) {
      if (w.driver.ui().checking) seen.add(page(w));
      await new Promise((next) => { setImmediate(next); });
    }
    await saving;
    expect(seen.size).toBeGreaterThan(0);
    for (const words of seen) expect(words).not.toContain('GitHub');
  });
});
