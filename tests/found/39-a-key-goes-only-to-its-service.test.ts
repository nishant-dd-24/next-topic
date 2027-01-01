import { expect, it } from 'vitest';
import type { KeyName } from '../../src/io/phone.ts';
import { page, tap, TOKEN, type, world } from '../hands.ts';
import type { World } from '../hands.ts';

// All made up. A key of this length in one piece would stop the search of the history, so they are put together here
const long = (begin: string): string => begin + 'FALSE-KEY-' + 'x'.repeat(40);
const REFUSED = 'The service refused the key. Check it for missing characters.';

async function save(pasted: string): Promise<World> {
  const w = await world({}, null, false);
  await tap(w, 'Connect');
  await type(w, pasted, 'ai key');
  await tap(w, 'Save and connect');
  return w;
}
const stored = (w: World): string[] => (Object.entries(w.app.state().keys) as [KeyName, { state: string }][]).filter(([, key]) => key.state !== 'none').map(([name]) => name);

it.each([
  ['a new key of Google', long('AQ.'), 'google'],
  ['an old key of Google', long('AIza'), 'google'],
  ['a key of OpenRouter', long('sk-or-v1-'), 'openrouter'],
  ['a key of Meta', long('LLM_1234567890_'), 'meta'],
  ['a new key of Google in quotation marks', ` "${long('AQ.')}"\n`, 'google'],
])('%s is stored for its service and for no other', async (_name, pasted, service) => {
  const w = await save(pasted);
  expect(stored(w)).toEqual([service]);
  expect(w.driver.ui().bad).toEqual({});
  expect(JSON.stringify(w.driver.ui())).not.toContain('FALSE');
});

it.each([
  ['Groq', long('gsk_')],
  ['NVIDIA', long('nvapi-')],
  ['OpenAI', long('sk-proj-')],
  ['GitHub', TOKEN],
  ['nobody', long('')],
  ['Google, but the point is missing', long('AQ')],
])('a key of %s is stored nowhere and sent nowhere, and the field says so', async (_name, pasted) => {
  const w = await save(pasted);
  expect(stored(w)).toEqual([]);
  for (const name of ['openrouter', 'google', 'meta', 'github'] as const) expect(await w.phone.keyGet({ name })).toEqual({ state: 'none' });
  expect(w.ai.calls).toEqual([]);
  expect(w.driver.ui().bad).toEqual({ 'ai key': REFUSED });
  expect(page(w)).toContain(REFUSED);
  // What was typed stays in the field, so that it can be put right
  expect(w.driver.ui().text['ai key']).toBe(pasted);
});

it('a key that is there already stays when an unknown one is refused', async () => {
  const w = await save(long('AQ.'));
  await w.driver.act({ do: 'go', to: { page: 'keys' } });
  await type(w, long('gsk_'), 'ai key');
  await tap(w, 'Save and connect');
  expect(stored(w)).toEqual(['google']);
});
