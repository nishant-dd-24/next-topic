import { describe, expect, it } from 'vitest';
import { type, world } from '../hands.ts';

describe('typing on Now', () => {
  it('keeps what was typed in the answer box while still on Now', async () => {
    const w = await world();
    await type(w, 'too few');
    expect(w.driver.view()).toMatchObject({ is: 'now', box: { is: 'box', value: 'too few' } });
  });
});
