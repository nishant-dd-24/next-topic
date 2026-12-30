import { describe, expect, it } from 'vitest';
import { looks, wrong } from './drawn.ts';
import { life } from './life.ts';
import { connect, make, pageOf } from './made.ts';

describe('pages of the real app', () => {
  it('pages of the real app are drawn as well, not only the samples', async () => {
    const w = await make(life());
    await connect(w);
    for (const place of [{ page: 'topics', list: 'mine' }, { page: 'topic', id: 'os.paging' }, { page: 'notebook' }, { page: 'month' }, { page: 'settings' }, { page: 'look' }, { page: 'models' }, { page: 'connection' }, { page: 'keys' }, { page: 'fixes' }] as const) {
      for (const look of looks) expect(wrong(pageOf(w, place, { look }), look), place.page).toEqual([]);
    }
  });
});
