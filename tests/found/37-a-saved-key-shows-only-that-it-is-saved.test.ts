import { expect, it } from 'vitest';
import { connected, page, tap, type } from '../hands.ts';
import { life } from '../life.ts';

// Made up, and put together here, because a key of this length in one piece would stop the search of the history
const KEY = 'sk-or-v1-' + 'FALSE-KEY-' + 'x'.repeat(40) + 'k7Q2';

it('no character of a saved key stands on the page, only that it is saved', async () => {
  const w = await connected(life());
  await w.driver.act({ do: 'replace key', key: 'ai' });
  await type(w, KEY, 'ai key');
  await tap(w, 'Save the key');
  await w.driver.act({ do: 'go', to: { page: 'connection' } });
  await w.rest();
  const view = w.driver.view();
  const rows = view.is === 'page' ? view.body.flatMap((one) => (one.is === 'group' ? one.rows : [])).filter((one) => one.is === 'key') : [];
  expect(rows.map(({ a, b }) => [a, b])).toEqual([['AI key, OpenRouter', 'Saved'], ['AI key, Google AI Studio', 'Saved'], ['GitHub token', 'Saved']]);
  for (const { last_four } of Object.values(w.app.state().keys)) if (last_four !== null) expect(page(w)).not.toContain(last_four);
});
