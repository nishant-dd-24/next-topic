// What the parts of the driver share. Part of the plan: never change this file.
import type { App, AppState } from '../app/app.ts';
import type { ErrorCode } from '../core/errors.ts';
import type { ModelSettings } from '../core/models.ts';
import type { Model } from '../core/types.ts';
import type { Clock } from '../io/clock.ts';
import type { Act, Light, Look, Place, Theme, View } from './blocks.ts';
import type { UiState } from './state.ts';

/** What the page and the phone do for the driver. Every one of them is one or two lines in src/main.tsx */
export interface Outside {
  look: () => Look;
  paint: (theme: Theme, light: Light) => void;
  online: () => boolean;
  copy: (text: string) => Promise<void>;
  paste: () => Promise<string>;
  /** Opens another app or a new tab. false: nothing opened */
  open: (link: string) => boolean;
  /** Now, and Back was pressed: the app goes to the background */
  minimize: () => void;
  closeKeyboard: () => void;
  awake: (on: boolean) => void;
  /** null: silence */
  speak: (text: string | null) => void;
  /** No pictures of the screen while a key can be typed */
  secure: (on: boolean) => void;
  ownRepo: (token: string) => Promise<string>;
  licences: () => Promise<{ name: string; text: string }[]>;
  fetcher: typeof fetch;
  /** Laptop: the other tab gives way, and this page begins afresh */
  useHere: () => void;
  /** Laptop: asks Chrome to keep the storage of this page, and says what it answered */
  keepStorage: () => Promise<boolean>;
}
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
/** The tools that createDriver hands to the two files with actions */
export interface Inner {
  app: App;
  clock: Clock;
  out: Outside;
  laptop: boolean;
  state: () => AppState;
  /** The newest state of the driver. Read it anew after every await */
  ui: () => UiState;
  /** The page that is shown */
  here: () => Place;
  /** Changes these fields and shows the page anew */
  set: (more: Partial<UiState>) => void;
  /** A message for ten seconds. take_back: what its Undo does */
  say: (words: string, take_back?: (() => Promise<unknown>) | null) => void;
  /** Goes to a page: forgets what is typed, closes the sheet and the message */
  show: (to: Place) => void;
  /** Goes to a page that takes the place of this one, so Back skips it */
  replace: (to: Place) => void;
  back: () => void;
  /** Writes one model into the settings and, if given, the order of the tutors or the checking model */
  put: (changed: Model, more?: Partial<Pick<ModelSettings, 'teach' | 'check'>>) => Promise<void>;
  /** To Now. Quick check, practice, chat and pasted notes are over */
  home: () => void;
  /** Carries out another action. Its error is thrown on */
  run: (what: Act) => Promise<void>;
}
/** Carries out the actions it knows and says true. false: not one of its own */
export type Actions = (what: Act) => Promise<boolean>;
