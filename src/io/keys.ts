import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import { AppError } from '../core/errors.ts';
import { phoneError } from './phone.ts';
import type { KeyName, KeyState, Phone } from './phone.ts';

export interface Keys {
  /** Checks the kind, stores it, reads it back. */
  put: (name: KeyName, value: string) => Promise<void>;
  get: (name: KeyName) => Promise<KeyState>;
  remove: (name: KeyName) => Promise<void>;
  /** The last four characters, for Settings. null: none or unreadable. */
  lastFour: (name: KeyName) => Promise<string | null>;
}

interface KeysDB extends DBSchema {
  keys: {
    key: KeyName;
    value: string;
  };
}

const STORE = 'keys';
const MAX_KEY_LENGTH = 500;
const KEY_CHARS = /^[!-~]+$/;
const GITHUB_TOKEN = /^github_pat_[A-Za-z0-9_]{6,}$/;

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/** Takes blanks and line ends off a pasted key. Throws TOKEN_KIND for a GitHub token of another kind. */
export function tidyKey(name: KeyName, pasted: string): string {
  let value = pasted.trim();
  const first = value.charAt(0);
  if (value.length >= 2 && (first === '"' || first === "'" || first === '`') && value.endsWith(first)) {
    value = value.slice(1, -1).trim();
  }
  if (value.length === 0 || value.length > MAX_KEY_LENGTH || !KEY_CHARS.test(value)) {
    throw new AppError('KEY_WRITE', name);
  }
  if (name === 'github' && !GITHUB_TOKEN.test(value)) {
    throw new AppError('TOKEN_KIND', name);
  }
  return value;
}

function makeLastFour(get: (name: KeyName) => Promise<KeyState>): (name: KeyName) => Promise<string | null> {
  return async (name) => {
    const state = await get(name);
    return state.state === 'ok' ? state.value.slice(-4) : null;
  };
}

/** database: the name of the laptop's own small store for keys. Not used on the phone. */
export function openKeys(phone: Phone | null, database: string): Keys {
  if (phone !== null) {
    const get = async (name: KeyName): Promise<KeyState> => {
      try {
        return await phone.keyGet({ name });
      } catch (error) {
        throw phoneError(error);
      }
    };
    return {
      put: async (name, pasted) => {
        const value = tidyKey(name, pasted);
        let back: KeyState;
        try {
          await phone.keyPut({ name, value });
          back = await phone.keyGet({ name });
        } catch (error) {
          throw phoneError(error);
        }
        if (back.state !== 'ok' || back.value !== value) throw new AppError('KEY_WRITE', name);
      },
      get,
      remove: async (name) => {
        try {
          await phone.keyRemove({ name });
        } catch (error) {
          throw phoneError(error);
        }
      },
      lastFour: makeLastFour(get),
    };
  }

  let opening: Promise<IDBPDatabase<KeysDB>> | null = null;
  const open = (): Promise<IDBPDatabase<KeysDB>> => {
    if (opening === null) {
      opening = openDB<KeysDB>(database, 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        },
      }).catch((error: unknown) => {
        opening = null;
        throw error;
      });
    }
    return opening;
  };

  const get = async (name: KeyName): Promise<KeyState> => {
    try {
      const db = await open();
      const value = await db.get(STORE, name);
      return value === undefined ? { state: 'none' } : { state: 'ok', value };
    } catch (error) {
      throw new AppError('STORE_BROKEN', errorName(error));
    }
  };

  return {
    put: async (name, pasted) => {
      const value = tidyKey(name, pasted);
      let back: string | undefined;
      try {
        const db = await open();
        const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
        await Promise.all([tx.store.put(value, name), tx.done]);
        back = await db.get(STORE, name);
      } catch (error) {
        throw new AppError('KEY_WRITE', errorName(error));
      }
      if (back !== value) throw new AppError('KEY_WRITE', name);
    },
    get,
    remove: async (name) => {
      try {
        const db = await open();
        const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' });
        await Promise.all([tx.store.delete(name), tx.done]);
      } catch (error) {
        throw new AppError('KEY_WRITE', errorName(error));
      }
    },
    lastFour: makeLastFour(get),
  };
}
