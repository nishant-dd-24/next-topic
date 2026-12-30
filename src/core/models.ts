import type { Entry, Level, Model, ModelsFile, Stamp } from './types.ts';

export interface ModelSettings {
  services: ModelsFile['services'];
  models: Model[];
  teach: string[];
  check: string | null;
  limit_inr: number;
  inr_per_usd: number;
}
/** Every model by its own newest entry; order, checker and limit from the newest file. start comes with the app. */
export function currentModels(entries: readonly Entry[], start: ModelsFile): ModelSettings {
  throw new Error('STEP 15: write this' + String(entries.length) + start.code);
}
/** Why a model can't be used at the moment. until is a moment in milliseconds, or null for "until something is changed". */
export interface Pause {
  why: 'key' | 'credit' | 'refused' | 'busy' | 'day used' | 'gone' | 'down' | 'charged';
  until: number | null;
}
export interface Choice {
  model: Model | null;
  /** The next one is paid, and the person hasn't agreed to it today */
  ask_first: Model | null;
}
export interface ChoiceInput {
  settings: ModelSettings;
  /** By name of the model */
  pauses: Readonly<Record<string, Pause>>;
  now: number;
  /** Paid models can't be used any more this month */
  limit_reached: boolean;
  /** Names of the models whose key is on this device */
  has_key: ReadonlySet<string>;
  /** The model that teaches in this lesson so far, or null at the beginning */
  teaching: string | null;
  /** Paid models the person agreed to today, by name */
  agreed: ReadonlySet<string>;
  /** Paid models the person said no to today, by name */
  declined: ReadonlySet<string>;
}
/** The first in the order that can teach now. */
export function nextTeacher(input: ChoiceInput): Choice {
  throw new Error('STEP 15: write this' + String(input.now));
}
/** Who may check a lesson of this tutor: passed the test on its level, isn't the tutor, has a key and no pause. */
export function checkerFor(tutor: string, input: ChoiceInput): { model: Model; thinking: Level } | null {
  throw new Error('STEP 15: write this' + tutor + String(input.now));
}
/** The next lower level this model has, or null. */
export function lowerLevel(model: Model, level: Level): Level | null {
  throw new Error('STEP 15: write this' + model.name + level);
}
/** What a change on the Models page writes: only the changed model gets the new time. */
export function changeModel(settings: ModelSettings, changed: Model, at: Stamp): ModelSettings {
  throw new Error('STEP 15: write this' + settings.teach.join() + changed.name + at);
}
