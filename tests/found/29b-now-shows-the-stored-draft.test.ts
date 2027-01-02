import { beforeEach, describe, expect, it } from 'vitest';
import type { Act } from '../../src/ui/blocks.ts';
import { connected, tap, type, world } from '../hands.ts';
import type { World } from '../hands.ts';
import { openStore } from '../../src/io/store.ts';
import { life } from '../life.ts';

/** What really lies on the device */
const stored = (w: World): ReturnType<typeof openStore> => openStore(w.name, () => undefined);

const onNow = (w: World): string | null => {
  const view = w.driver.view();
  return view.is === 'now' && view.box.is === 'box' ? view.box.value : null;
};
const WAYS: [string, (w: World) => Promise<void>][] = [
  ['the back gesture', async (w) => { w.driver.back(); await w.rest(); }],
  ['the back button', async (w) => { await w.driver.act({ do: 'back' }); await w.rest(); }],
  ['a tab and back', async (w) => {
    const to = (page: 'topics' | 'now'): Act => ({ do: 'go', to: page === 'now' ? { page } : { page, list: 'mine' } });
    await w.driver.act(to('topics'));
    await w.driver.act(to('now'));
    await w.rest();
  }],
];

describe.each(WAYS)('the draft on Now after %s', (_way, leave) => {
  describe.each([['with a model', true], ['without a key', false]])('%s', (_name, keys) => {
    let w: World;
    beforeEach(async () => {
      w = keys ? await connected(life()) : await world({}, null, false);
      await type(w, 'A');
      await tap(w, 'the box');
    });
    it('is what was typed last', async () => {
      await type(w, 'Asd');
      await leave(w);
      expect(onNow(w)).toBe('Asd');
      expect((await (await stored(w)).get('typed'))?.text).toBe('Asd');
    });
    it('is shorter after a letter was deleted', async () => {
      await type(w, 'abc');
      await leave(w);
      await tap(w, 'the box');
      await type(w, 'ab');
      await leave(w);
      expect(onNow(w)).toBe('ab');
    });
    it('is empty after it was cleared', async () => {
      await type(w, 'abc');
      await leave(w);
      await tap(w, 'the box');
      await type(w, '');
      await leave(w);
      expect(onNow(w)).toBe('');
      expect((await (await stored(w)).get('typed'))?.text).toBe('');
    });
    it('stands there at once, without waiting for the storage', async () => {
      await type(w, 'Asd');
      w.driver.back();
      expect(onNow(w)).toBe('Asd');
    });
  });
});
