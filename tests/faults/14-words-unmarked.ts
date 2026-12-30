// Built in on purpose: their words can pass for lines of the app
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/request.ts';
import { teachRequest as real } from '../../src/core/request.ts';
import type { ChatRequest, TeachInput } from '../../src/core/request.ts';
export function teachRequest(input: TeachInput): ChatRequest {
  const made = real(input);
  return { ...made, user: made.user.replaceAll('\n> ', '\n') };
}
