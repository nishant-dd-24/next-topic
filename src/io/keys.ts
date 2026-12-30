import type { KeyName, KeyState, Phone } from './phone.ts';

export interface Keys {
  /** Checks the kind, stores it, reads it back. */
  put: (name: KeyName, value: string) => Promise<void>;
  get: (name: KeyName) => Promise<KeyState>;
  remove: (name: KeyName) => Promise<void>;
  /** The last four characters, for Settings. null: none or unreadable. */
  lastFour: (name: KeyName) => Promise<string | null>;
}
/** Takes blanks and line ends off a pasted key. Throws TOKEN_KIND for a GitHub token of another kind. */
export function tidyKey(name: KeyName, pasted: string): string {
  throw new Error('STEP 21: write this' + name + String(pasted.length));
}
/** database: the name of the laptop's own small store for keys. Not used on the phone. */
export function openKeys(phone: Phone | null, database: string): Keys {
  throw new Error('STEP 21: write this' + String(phone === null) + database);
}
