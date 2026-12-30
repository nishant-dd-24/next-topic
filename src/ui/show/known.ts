// Fixed tables for the makers. Part of the plan: never change this file.
import type { AiKey } from '../../app/app.ts';
import type { ErrorCode } from '../../core/errors.ts';

/** The services a key can be for, with their names */
export const SERVICES: Readonly<Record<AiKey, string>> = { openrouter: 'OpenRouter', google: 'Google AI Studio', meta: 'Meta' };
/** What the first comparison measured, until ten own replies are in: milliseconds and rupees a reply */
export const MEASURED: Readonly<Record<string, readonly [ms: number, inr: number]>> = {
  'meta/muse-ember-1.1 high': [6_000, 0.08], 'meta/muse-ember-1.1 xhigh': [8_000, 0.09], 'meta/muse-ember-1.1 max': [14_000, 0.1],
  'gemini-4-hydrogen low': [6_000, 0], 'gemini-4-hydrogen medium': [10_000, 0], 'gemini-4-hydrogen high': [12_000, 0], 'gemini-4-hydrogen xhigh': [38_000, 0],
};
/** The usual sentences for these speak of a saved answer. Where nothing was saved, "No usable reply came" stands there instead */
export const NO_ANSWER: ReadonlySet<ErrorCode> = new Set(['AI_TIMEOUT', 'AI_CUT_OFF', 'AI_EMPTY']);
