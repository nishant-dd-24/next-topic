// Built in on purpose: an error text holds the key
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/ai.ts';
import { AiError, ask as real } from '../../src/io/ai.ts';
import type { AiDeps, AiInput, AiReply } from '../../src/io/ai.ts';
export async function ask(input: AiInput, addresses: Readonly<Record<string, string>>, deps: AiDeps): Promise<AiReply> {
  return real(input, addresses, deps).catch((error: unknown) => {
    throw error instanceof AiError ? new AiError(error.code, error.detail + ' ' + input.key, error.wait_ms, error.cost) : error;
  });
}
