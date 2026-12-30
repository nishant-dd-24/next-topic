// A made-up person in front of the app: reads what the page shows and taps by the words on it. Part of the plan: never change this file.
import type { Act, View } from '../src/ui/blocks.ts';
import { createDriver } from '../src/ui/driver.ts';
import type { Driver, Outside } from '../src/ui/driver.ts';
import type { FakeAi } from './fakes/ai.ts';
import { settle } from './fakes/device.ts';
import { REPO } from './fakes/github.ts';
import { connect, make } from './made.ts';
import type { Made } from './made.ts';

export { connect, EMBER, HYDROGEN, starter, TOKEN } from './made.ts';
export interface World extends Made { driver: Driver; /** What the app asked of the phone and the page, in order */ did: string[]; clipboard: string; opens: boolean }

/** The app and the driver, with everything around them made up */
export async function world(files: Record<string, string> = {}, again: World | null = null, keys = true): Promise<World> {
  const w = Object.assign(await make(files, again, keys), { did: [] as string[], clipboard: again?.clipboard ?? '', opens: true }) as World;
  let look: ReturnType<Outside['look']> = { theme: 'charcoal', light: 'night', wide: false };
  const out: Outside = {
    look: () => look, paint: (theme, light) => { w.did.push('paint ' + theme + ' ' + light); look = { ...look, theme, light }; }, online: () => w.online,
    copy: async (text) => { await settle(); w.clipboard = text; }, paste: async () => { await settle(); return w.clipboard; }, open: (link) => { w.did.push('open ' + new URL(link).host); return w.opens; }, minimize: () => { w.did.push('minimize'); },
    closeKeyboard: () => { w.did.push('keyboard closed'); }, awake: (on) => { if (w.did.filter((one) => one.startsWith('awake')).pop() !== 'awake ' + String(on)) w.did.push('awake ' + String(on)); }, speak: (text) => { if (text !== null) w.did.push('says ' + text.slice(0, 40)); },
    secure: (on) => { if (on) w.did.push('secure'); }, ownRepo: () => Promise.resolve(REPO), licences: () => Promise.resolve([{ name: 'IBM Plex', text: 'OFL' }]), fetcher: () => Promise.reject(new TypeError('Failed to fetch')), useHere: () => { w.did.push('use here'); }, keepStorage: () => Promise.resolve(false),
  };
  w.driver = createDriver(w.app, w.clock, out, { laptop: false, version: '1.0.0' });
  return w;
}
export const connected = async (files: Record<string, string>): Promise<World> => { const w = await world(files); await connect(w); return w; };

type Found = { label: string; go: Act; off: boolean };
/** Everything that can be tapped on the page, by the words on it. An open sheet hides the page behind it */
export function taps(view: View): Found[] {
  const found: Found[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (typeof node !== 'object' || node === null) return;
    const one = node as Record<string, unknown>;
    const label = one['label'] ?? one['a'] ?? one['words'] ?? one['name'];
    if (one['is'] === 'tiles') for (const tile of one['tiles'] as { theme: 'charcoal'; name: string }[]) found.push({ label: tile.name, go: { do: 'theme', theme: tile.theme }, off: false });
    if (typeof one['go'] === 'object' && one['go'] !== null && typeof label === 'string') found.push({ label, go: one['go'] as Act, off: one['off'] === true });
    Object.values(one).forEach(walk);
  };
  if (view.over !== undefined) walk(view.over);
  else {
    walk(view);
    if (view.is === 'now') { found.push({ label: 'the box', go: { do: 'open lesson', topic: view.box.is === 'box' ? view.box.key.slice(4) : '', how: 'lesson' }, off: false }); for (const other of view.others ?? []) found.push({ label: other.name, go: { do: 'first place', topic: other.topic }, off: false }); }
    if (view.is !== 'page') found.push({ label: 'More actions', go: view.menu, off: false });
    else if (view.top?.is === 'back' && view.top.menu !== undefined) found.push({ label: 'More actions', go: view.top.menu, off: false });
  }
  return found;
}
/** Taps what carries these words. Fails when it isn't there, is grey, or when two different things carry them */
export async function tap(w: World, label: string): Promise<void> {
  const all = taps(w.driver.view()).filter((one) => one.label === label);
  const different = new Set(all.map((one) => JSON.stringify(one.go)));
  const [one] = all;
  if (one === undefined) throw new Error('Nothing here says "' + label + '". There is: ' + taps(w.driver.view()).map((each) => each.label).join(' | '));
  if (different.size > 1) throw new Error('Two things say "' + label + '"');
  if (one.off) throw new Error('"' + label + '" is grey');
  w.driver.touched();
  await w.driver.act(one.go);
  await w.rest();
}
export async function type(w: World, text: string, field: Extract<Act, { do: 'type' }>['field'] = 'answer'): Promise<void> {
  await w.driver.act({ do: 'type', field, text });
}
/** All words on the page, one after the other */
export function words(view: View): string {
  const all: string[] = [];
  const walk = (node: unknown, key: string): void => {
    if (typeof node === 'string') { if (!['is', 'key', 'id', 'do', 'parts', 'tab', 'field', 'type', 'page', 'topic', 'kind', 'theme', 'v', 'code', 'model', 'level', 'lesson'].includes(key) || key === 'v') all.push(node); return; }
    if (Array.isArray(node)) { node.forEach((one) => { walk(one, key); }); return; }
    if (typeof node === 'object' && node !== null) for (const [name, value] of Object.entries(node)) if (name !== 'go' && name !== 'menu') walk(value, name);
  };
  walk(view, '');
  return all.join('\n');
}
export const page = (w: World): string => words(w.driver.view());
/** An answer from start to end, with what the tutor will say */
export async function answer(w: World, text: string, reply: FakeAi['script'][number]): Promise<void> {
  w.ai.script = [reply];
  await type(w, text);
  await tap(w, 'Check my answer');
}
