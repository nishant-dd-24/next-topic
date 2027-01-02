import { expect, it } from 'vitest';
import { connected } from '../hands.ts';
import { life } from '../life.ts';

const HOME = 'https://api.made-up.example/v1';

it('a key is typed again for an address that was taken back: looking for keys without a service meanwhile leaves it there', async () => {
  const w = await connected(life());
  const save = (key: string): Promise<string> => w.app.saveService({ code: null, title: 'Made-up AI', address: HOME, key, model: null });
  await w.app.removeService(await save('FALSE-first'));
  expect(w.phone.keys.has(HOME)).toBe(false);

  // The new key is stored, and its service isn't in the list yet. Just then the app reads all keys anew
  const { put } = w.app.deps.keys;
  w.app.deps.keys.put = async (name, value) => {
    await put(name, value);
    if (name === HOME) await w.app.removeKey('meta');
  };
  const code = await save('FALSE-second');
  expect(w.phone.keys.get(HOME)).toBe('FALSE-second');
  expect(w.app.state().services).toMatchObject([{ code, address: HOME, key: 'ok' }]);

  w.app.deps.keys.put = put;
  await w.app.removeService(code);
  expect(w.phone.keys.has(HOME)).toBe(false);
});
