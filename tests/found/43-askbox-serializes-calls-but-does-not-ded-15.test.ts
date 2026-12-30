import { describe, expect, it } from 'vitest';
import { type, world } from '../hands.ts';

describe('two quick taps on Ask', () => {
  it('send the question to the tutor once', async () => {
    const w = await world();
    const question = 'why is /tmp empty after a restart';
    await w.driver.act({ do: 'go', to: { page: 'ask' } });
    await type(w, question);
    w.ai.script = ['On many systems /tmp lives in memory. What would it cost to keep those files?\n## question'];

    // The second tap comes while the first one is still on its way
    await Promise.all([w.driver.act({ do: 'send' }), w.driver.act({ do: 'send' })]);
    await w.rest();

    expect(w.ai.calls.filter((call) => call.user.includes(question))).toHaveLength(1);
  });
});
