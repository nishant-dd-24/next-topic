// Built in on purpose: a lesson stays on the phone when the app leaves the screen
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/app.ts';
import { createApp as real } from '../../src/app/app.ts';
import type { App, AppDeps } from '../../src/app/app.ts';
export const createApp = (deps: AppDeps): App => ({ ...real(deps), pause: () => Promise.resolve() });
