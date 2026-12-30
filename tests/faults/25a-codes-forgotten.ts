// Built in on purpose: codes that exist already are not known
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/knowledge.ts';
import { workOut as real } from '../../src/app/knowledge.ts';
import type { Knowledge } from '../../src/app/knowledge.ts';
export const workOut = (...all: Parameters<typeof real>): Knowledge => ({ ...real(...all), codes: new Set() });
