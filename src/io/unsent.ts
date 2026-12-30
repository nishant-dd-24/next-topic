import { baseCode } from '../core/ids.ts';
import { phoneError } from './phone.ts';
import type { Phone } from './phone.ts';
import type { OpenAnswer, Store, StoredFile } from './store.ts';

/** The second copy of everything GitHub doesn't have yet. On the laptop it does nothing. */
export interface SecondCopy {
  putAnswer: (answer: OpenAnswer) => Promise<void>;
  putFile: (file: StoredFile) => Promise<void>;
  removeAnswers: (code: string, numbers: readonly number[]) => Promise<void>;
  removeFiles: (paths: readonly string[]) => Promise<void>;
}

export interface Recovered {
  /** Answers and files that were only in the second copy */
  restored: number;
  /** Copies that couldn't be read. They are kept. */
  unreadable: string[];
}

type JsonRecord = Record<string, unknown>;

interface ReadAnswer {
  name: string;
  raw: string;
  answer: OpenAnswer;
}

interface ReadFile {
  name: string;
  file: StoredFile;
}

const doNothing = (): Promise<void> => Promise.resolve();

const answerName = (code: string, n: number): string =>
  'a-' + code + '-' + String(n).padStart(4, '0');

const fileName = (path: string): string =>
  'f-' + (path.startsWith('phone/') ? path.slice('phone/'.length) : path).replace(/\//g, '-');

async function callPhone<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw phoneError(error);
  }
}

async function readText(phone: Phone, name: string): Promise<string | null> {
  try {
    return (await phone.unsentGet({ name })).text;
  } catch (error) {
    const appError = phoneError(error);
    if (appError.code === 'SECOND_COPY') return null;
    throw appError;
  }
}

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseRecord(text: string): JsonRecord | null {
  const parsed = parseJson(text);
  return isRecord(parsed) ? parsed : null;
}

function isOpenAnswer(value: unknown): value is OpenAnswer {
  if (!isRecord(value)) return false;
  return (
    typeof value['code'] === 'string' &&
    typeof value['n'] === 'number' &&
    Number.isFinite(value['n']) &&
    typeof value['done'] === 'boolean' &&
    isRecord(value['turn']) &&
    isRecord(value['lesson'])
  );
}

function isStoredFile(value: unknown): value is StoredFile {
  if (!isRecord(value)) return false;
  return (
    typeof value['path'] === 'string' &&
    typeof value['text'] === 'string' &&
    typeof value['sent'] === 'boolean'
  );
}

function withoutFields(record: JsonRecord, fields: ReadonlySet<string>): JsonRecord {
  const out: JsonRecord = {};
  for (const [key, value] of Object.entries(record)) {
    if (!fields.has(key)) out[key] = value;
  }
  return out;
}

function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => sameJson(item, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && sameJson(a[key], b[key]));
  }
  return false;
}

function sameWithoutBase(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return a.slice(baseCode(a).length) === b.slice(baseCode(b).length);
}

function sameExceptCode(copyText: string, storedText: string): boolean {
  const a = parseRecord(copyText);
  const b = parseRecord(storedText);
  if (a === null || b === null) return false;
  if (!sameWithoutBase(a['code'], b['code'])) return false;
  const isLook = a['kind'] === 'look' && b['kind'] === 'look';
  if (isLook && !sameWithoutBase(a['lesson'], b['lesson'])) return false;
  const omit = new Set(isLook ? ['code', 'lesson'] : ['code']);
  return sameJson(withoutFields(a, omit), withoutFields(b, omit));
}

export function secondCopy(phone: Phone | null): SecondCopy {
  if (phone === null) {
    return {
      putAnswer: doNothing,
      putFile: doNothing,
      removeAnswers: doNothing,
      removeFiles: doNothing,
    };
  }
  const put = (name: string, text: string): Promise<void> =>
    callPhone(() => phone.unsentPut({ name, text }));
  const remove = (name: string): Promise<void> =>
    callPhone(() => phone.unsentRemove({ name }));
  return {
    putAnswer: (answer) => put(answerName(answer.code, answer.n), JSON.stringify(answer)),
    putFile: (file) => put(fileName(file.path), JSON.stringify(file)),
    removeAnswers: async (code, numbers) => {
      for (const n of numbers) await remove(answerName(code, n));
    },
    removeFiles: async (paths) => {
      for (const path of paths) await remove(fileName(path));
    },
  };
}

/** At every start: whatever is missing on one side comes back from the other. */
export async function recover(store: Store, phone: Phone | null): Promise<Recovered> {
  if (phone === null) return { restored: 0, unreadable: [] };

  const put = (name: string, text: string): Promise<void> =>
    callPhone(() => phone.unsentPut({ name, text }));
  const remove = (name: string): Promise<void> =>
    callPhone(() => phone.unsentRemove({ name }));

  const { names } = await callPhone(() => phone.unsentNames());
  const unreadable = new Set<string>();
  const readableAnswers = new Map<string, ReadAnswer>();
  const readableFiles = new Map<string, ReadFile>();

  for (const name of names) {
    const raw = await readText(phone, name);
    if (raw === null) {
      unreadable.add(name);
      continue;
    }
    const parsed = parseJson(raw);
    if (name.startsWith('a-')) {
      if (isOpenAnswer(parsed) && answerName(parsed.code, parsed.n) === name) {
        readableAnswers.set(name, { name, raw, answer: parsed });
      } else {
        unreadable.add(name);
      }
    } else if (name.startsWith('f-')) {
      if (isStoredFile(parsed) && fileName(parsed.path) === name) {
        readableFiles.set(name, { name, file: parsed });
      } else {
        unreadable.add(name);
      }
    } else {
      unreadable.add(name);
    }
  }

  let restored = 0;

  const initialFiles = await store.files();
  const byPath = new Map<string, StoredFile>();
  for (const stored of initialFiles) byPath.set(stored.path, stored);

  for (const { name, file } of readableFiles.values()) {
    const existing = byPath.get(file.path);
    if (existing !== undefined) {
      if (existing.sent) await remove(name);
      continue;
    }
    const renamed = initialFiles.some((stored) => sameExceptCode(file.text, stored.text));
    if (renamed) {
      await remove(name);
      continue;
    }
    const next: StoredFile = { path: file.path, text: file.text, sent: false };
    await store.putFiles([next]);
    byPath.set(next.path, next);
    restored += 1;
  }

  const allFiles = await store.files();
  const closed = new Map<string, Map<number, StoredFile>>();
  for (const stored of allFiles) {
    const parsed = parseRecord(stored.text);
    if (parsed === null || parsed['kind'] !== 'lesson' || typeof parsed['code'] !== 'string' || !Array.isArray(parsed['turns'])) {
      continue;
    }
    const base = baseCode(parsed['code']);
    let numbers = closed.get(base);
    if (numbers === undefined) {
      numbers = new Map<number, StoredFile>();
      closed.set(base, numbers);
    }
    for (const turn of parsed['turns']) {
      if (isRecord(turn) && typeof turn['n'] === 'number' && !numbers.has(turn['n'])) {
        numbers.set(turn['n'], stored);
      }
    }
  }

  const storeAnswers = new Map<string, OpenAnswer>();
  for (const item of await store.openAnswers()) {
    storeAnswers.set(answerName(item.code, item.n), item);
  }

  for (const { name, raw, answer } of readableAnswers.values()) {
    const closedBy = closed.get(baseCode(answer.code))?.get(answer.n);
    const existing = storeAnswers.get(name);
    if (closedBy !== undefined) {
      if (existing !== undefined) {
        await store.closePart(closedBy, existing.code, [existing.n]);
        storeAnswers.delete(name);
      }
      await remove(name);
      continue;
    }
    if (existing === undefined) {
      await store.putAnswer(answer);
      storeAnswers.set(name, answer);
      restored += 1;
      continue;
    }
    if (answer.done && !existing.done) {
      await store.putAnswer(answer);
      storeAnswers.set(name, answer);
    } else if (existing.done && !answer.done) {
      await put(name, JSON.stringify(existing));
    } else {
      const storeText = JSON.stringify(existing);
      if (raw !== storeText) await put(name, storeText);
    }
  }

  for (const [name, existing] of [...storeAnswers.entries()]) {
    if (readableAnswers.has(name)) continue;
    const closedBy = closed.get(baseCode(existing.code))?.get(existing.n);
    if (closedBy !== undefined) {
      await store.closePart(closedBy, existing.code, [existing.n]);
      storeAnswers.delete(name);
    }
  }

  for (const stored of allFiles) {
    if (stored.sent) continue;
    const name = fileName(stored.path);
    if (!readableFiles.has(name)) {
      await put(name, JSON.stringify(stored));
      unreadable.delete(name);
    }
  }

  for (const [name, existing] of storeAnswers.entries()) {
    if (!readableAnswers.has(name)) {
      await put(name, JSON.stringify(existing));
      unreadable.delete(name);
    }
  }

  return {
    restored,
    unreadable: [...unreadable].sort(),
  };
}
