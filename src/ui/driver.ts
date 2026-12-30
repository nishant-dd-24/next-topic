import type { App } from '../app/app.ts';
import type { ErrorCode } from '../core/errors.ts';
import type { Clock } from '../io/clock.ts';
import type { Act, View } from './blocks.ts';
import type { Outside } from './inner.ts';
import type { UiState } from './state.ts';

export type { Outside } from './inner.ts';
export interface Driver {
  view: () => View;
  ui: () => UiState;
  subscribe: (listener: () => void) => () => void;
  /** Carries a tap out. Never rejects */
  act: (what: Act) => Promise<void>;
  /** Android's Back button and Esc */
  back: () => void;
  /** Once a second, from a timer */
  tick: () => void;
  /** A finger, a key: the screen stays on for five more minutes */
  touched: () => void;
  /** Signal, theme or width changed */
  changed: () => void;
  /** Something outside went wrong that nobody waited for: it is said on the page */
  trouble: (code: ErrorCode) => void;
}
export const TOAST = 10_000;
export const AWAKE = 300_000;
export function createDriver(app: App, clock: Clock, out: Outside, options: { laptop: boolean; version: string }): Driver {
  throw new Error('STEP 38: write this' + String([app, clock, out, options].length));
}
