// Built in on purpose: the name of a question ignores its key points
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/keyid.ts';
import { keyId as real } from '../../src/core/keyid.ts';
export const keyId = (ask: string): Promise<string> => real(ask, []);
