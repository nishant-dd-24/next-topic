// Built in on purpose: two exchanges run at the same time
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/exchange.ts';
export const oneAtATime = (work: () => Promise<void>): (() => Promise<void>) => work;
