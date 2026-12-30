// Built in on purpose: a paid reply without a cost counts as free
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/ai.ts';
import { ask as real } from '../../src/io/ai.ts';
import type { AiDeps, AiInput, AiReply } from '../../src/io/ai.ts';
export async function ask(input: AiInput, addresses: Readonly<Record<string, string>>, deps: AiDeps): Promise<AiReply> {
  const reply = await real(input, addresses, deps);
  return input.service === 'openrouter' ? reply : { ...reply, usd: 0 };
}
