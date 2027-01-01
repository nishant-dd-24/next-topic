import { openDB } from 'idb';
import type { DBSchema, IDBPObjectStore, IDBPTransaction, StoreNames } from 'idb';
import { AppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import type { LessonState } from '../core/lesson.ts';
import type { LookAnswer } from '../core/look.ts';
import type { Pause } from '../core/models.ts';
import type { TutorReplyResult } from '../core/tryout.ts';
import type { Code, Day, LessonFile, Level, ModelUse, Question, Turn, Used, UsedSum } from '../core/types.ts';

/** A file as it lies on the device. text is exactly what goes to GitHub or came from there. */
export interface StoredFile {
  path: string; // phone/2026-12/27-0834-k3f9wt-1
  text: string;
  sent: boolean;
}
/** One answer of the part that is still open. It is written before the request goes out, and again with the reply. */
export interface OpenAnswer {
  code: Code;
  n: number;
  /** false while the reply is missing */
  done: boolean;
  turn: Partial<Turn> & Pick<Turn, 'n' | 'at' | 'question'>;
  /** Everything of the lesson except its turns and its end */
  lesson: Omit<LessonFile, 'turns' | 'to' | 'code'> & { part: number };
}
/** A text from the repository, kept by its SHA. Never changes, so an interrupted download goes on where it stopped. */
export interface Blob {
  sha: string;
  text: string;
}
/** Everything of the open lesson that its answers can't tell. */
export interface KeptLesson {
  code: Code;
  topic: string;
  /** Only for a question from the box on Now: its first words. Otherwise the name comes from the list. */
  title: string | null;
  how: 'lesson' | 'one question';
  /** The part that is open now, from 1 */
  part: number;
  /** The highest number an answer of this lesson has */
  n: number;
  /** The day on which this sitting began */
  day: Day;
  /** The moment of the last thing the person did, in milliseconds */
  last_at: number;
  break_from: number;
  state: LessonState;
  /** What the open part cost so far */
  used: Used;
  /** Set aside for a request that is out. If the app dies, it counts as spent. */
  pending: UsedSum | null;
  /** Model and level of the open part, fixed by its first answer */
  tutor: ModelUse | null;
  /** Name of the model that taught last */
  teaching: string | null;
  /** Chosen by the person for this lesson */
  chosen: { name: string; thinking: Level } | null;
  /** Chosen by the person for the next reply only */
  once: { name: string; thinking: Level } | null;
}
/** What background work remembers. */
export interface KeptJobs {
  /** The test of a checker that is under way */
  test: { model: string; thinking: Level; answers: Record<string, LookAnswer>; asked: Record<string, number> } | null;
  /** How often a lesson was sent for a second look, by its path */
  tried: Record<string, number>;
  /** Drafts that broke a rule: how many on that day, and how many for each topic ever */
  bad: { day: Day; count: number; topics: Record<string, number> };
}
/** A trial of a model that the person started, as far as it has come. */
export interface KeptTrial {
  /** Name and identifier. A changed identifier begins anew */
  model: string;
  identifier: string;
  role: 'teach' | 'check';
  thinking: Level;
  /** Trying a tutor: one for each answer that was sent */
  results: TutorReplyResult[];
  replies: { question: string; said: string; reply: string }[];
  /** Trying a checker, as in KeptJobs */
  answers: Record<string, LookAnswer>;
  asked: Record<string, number>;
  /** Replies so far, the milliseconds and the dollars of all of them together */
  count: number;
  ms: number;
  usd: number;
}
/** Small things with one value each. */
export interface Values {
  /** The latest time ever written on this device */
  last_stamp: string;
  /** owner/name of the private repository */
  repo: string;
  token_until: string;
  /** The moment of the last fetch that brought everything, in milliseconds. 0: never from this repository */
  last_sync: number;
  /** What GitHub looked like at the last complete fetch */
  seen: Seen;
  /** The half-typed answer, and what it belongs to */
  typed: { code: Code; topic: string; n: number; text: string };
  settings: Record<string, string | number | boolean>;
  /** What another app shared, until the person has chosen what to do with it. null: nothing waits */
  shared: { text: string; title: string; cut: boolean } | null;
  /** By the name of the model. in_a_row: how often it was busy without a good reply in between */
  pauses: Record<string, { why: Pause['why']; until: number | null; in_a_row?: number }>;
  /** Free requests made, by what shares one limit (openrouter, or the name of the model), until the moment their day ends */
  free_used: Record<string, { until: number; count: number }>;
  put_away: { day: string; topics: string[] };
  asked_today: { day: string; agreed: string[]; declined: string[] };
  /** The lesson that is open. null: none */
  lesson: KeptLesson | null;
  /** Costs that no file holds yet: requests without a finished answer, tests, thrown-away drafts */
  loose: Used;
  /** Prompts that went out to another chat app, by their code */
  chats: Record<string, { topic: string; at: string; first: Question | null; then: Question | null }>;
  /** Average wait and cost of the replies so far, by model and level: "Muse Ember 1.1|high". count stops at 20, so newer replies keep their weight */
  pace: Record<string, { count: number; ms: number; usd: number }>;
  /** The trial of a model that isn't finished. null: none */
  trial: KeptTrial | null;
  /** The replies of the last finished trial of each model as a tutor, to wrong answers only, to read. By its name, at most 40 */
  first_replies: Record<string, { question: string; said: string; reply: string }[]>;
  jobs: KeptJobs;
  /** The last version of each file under list/ that could be read, by its path */
  good: Record<string, string>;
}
export interface Seen {
  commit: string;
  etag: string | null;
  /** Path in the repository to the SHA of its text. Files under lessons/ that end in .json: without both */
  files: Record<string, string>;
  /** Folder to the SHA of its list of names */
  folders: Record<string, string>;
}
export interface Store {
  get: <K extends keyof Values>(name: K) => Promise<Values[K] | null>;
  set: <K extends keyof Values>(name: K, value: Values[K]) => Promise<void>;
  /** Changes one value with nothing in between, so two writers can't undo each other. */
  change: <K extends keyof Values>(name: K, how: (old: Values[K] | null) => Values[K]) => Promise<void>;
  /** lesson, if given, becomes the value "lesson" in the same step, so the two never disagree. */
  putAnswer: (answer: OpenAnswer, lesson?: KeptLesson | null) => Promise<void>;
  openAnswers: () => Promise<OpenAnswer[]>;
  /** In one step: the file is there, its open answers are gone, and the value "lesson" is the given one, if one is given. */
  closePart: (file: StoredFile, code: Code, numbers: readonly number[], lesson?: KeptLesson | null) => Promise<void>;
  putFiles: (files: readonly StoredFile[]) => Promise<void>;
  files: () => Promise<StoredFile[]>;
  unsent: () => Promise<StoredFile[]>;
  markSent: (paths: readonly string[]) => Promise<void>;
  /** Takes the place of a file that GitHub already has with other content. */
  renameFile: (old: string, next: StoredFile) => Promise<void>;
  removeFiles: (paths: readonly string[]) => Promise<void>;
  putBlobs: (blobs: readonly Blob[]) => Promise<void>;
  blob: (sha: string) => Promise<string | null>;
  blobShas: () => Promise<string[]>;
  removeBlobs: (shas: readonly string[]) => Promise<void>;
  /** Goes up by one with every call that changes answers, files or blobs. 0 before the first. */
  version: () => Promise<number>;
  close: () => void;
}
interface Schema extends DBSchema {
  /** The Values, and the number under "version" */
  values: { key: string; value: unknown };
  answers: { key: string; value: OpenAnswer };
  files: { key: string; value: StoredFile };
  blobs: { key: string; value: Blob };
}
type Name = StoreNames<Schema>;
type Changing = IDBPTransaction<Schema, Name[], 'readwrite'>;
/** What is needed of a transaction to take it back */
interface Running {
  abort: () => void;
  readonly done: Promise<void>;
  readonly error: DOMException | null;
}

const STORES: Name[] = ['values', 'answers', 'files', 'blobs'];

const answerKey = (code: Code, n: number): string => code + '/' + String(n).padStart(4, '0');

const isDom = (error: unknown, name: string): boolean => error instanceof DOMException && error.name === name;

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

/** Takes the whole step back and tells why the transaction ended, if it knows. */
async function undo(tx: Running): Promise<DOMException | null> {
  try {
    tx.abort();
  } catch (error) {
    // The browser has ended the transaction itself
    if (!isDom(error, 'InvalidStateError')) throw new AppError('STORE_BROKEN', nameOf(error));
  }
  await tx.done.catch(() => undefined);
  // Only now: before the end it can still be empty
  return tx.error;
}

/** A text that GitHub has is never replaced by one it hasn't. */
async function isTaken(tx: Changing, next: StoredFile): Promise<boolean> {
  const there = await tx.objectStore('files').get(next.path);
  return there?.sent === true && !next.sent;
}

/** blocked is called when another tab holds the storage. */
export async function openStore(name: string, blocked: (code: ErrorCode) => void): Promise<Store> {
  /** True when the database was closed under our feet */
  let shut = false;
  const isShut = (): boolean => shut;

  /** Every call runs through here. work hands over its transaction with keep. */
  async function run<T>(work: (keep: (tx: Running) => void) => Promise<T>): Promise<T> {
    if (isShut()) throw new AppError('STORE_BLOCKED');
    const begun: Running[] = [];
    try {
      return await work((tx) => begun.push(tx));
    } catch (error) {
      const tx = begun.at(0);
      const ended = tx === undefined ? null : await undo(tx);
      if (error instanceof AppError) throw error;
      if (isShut()) throw new AppError('STORE_BLOCKED');
      if (isDom(error, 'QuotaExceededError') || isDom(ended, 'QuotaExceededError')) throw new AppError('STORE_FULL');
      throw new AppError('STORE_BROKEN', nameOf(error));
    }
  }

  const db = await run(() =>
    openDB<Schema>(name, 1, {
      upgrade: (database) => {
        for (const store of STORES) database.createObjectStore(store);
      },
      blocked: () => {
        blocked('STORE_BLOCKED');
      },
      blocking: () => {
        shut = true;
        db.close();
        blocked('STORE_BLOCKED');
      },
      terminated: () => {
        shut = true;
        blocked('STORE_BLOCKED');
      },
    }),
  );

  // In work, never await anything but a request of tx: the transaction would close by itself.
  const read = <From extends Name, T>(from: From, work: (store: IDBPObjectStore<Schema, [From], From>) => Promise<T>): Promise<T> =>
    run(async (keep) => {
      const tx = db.transaction(from, 'readonly');
      keep(tx);
      const found = await work(tx.objectStore(from));
      await tx.done;
      return found;
    });

  const write = (work: (tx: Changing) => Promise<void>): Promise<void> =>
    run(async (keep) => {
      const tx = db.transaction(STORES, 'readwrite', { durability: 'strict' });
      keep(tx);
      await work(tx);
      await tx.done;
    });

  /** For answers, files and blobs: the version goes up in the same step. */
  const alter = (work: (tx: Changing) => Promise<void>): Promise<void> =>
    write(async (tx) => {
      await work(tx);
      const values = tx.objectStore('values');
      const old = await values.get('version');
      await values.put(Number(old ?? 0) + 1, 'version');
    });

  /** null is a lesson to write, undefined isn't. */
  const keepLesson = async (tx: Changing, lesson: KeptLesson | null | undefined): Promise<void> => {
    if (lesson !== undefined) await tx.objectStore('values').put(lesson, 'lesson');
  };

  // getAll gives the order of the keys: files by path, answers by code and then n
  const allFiles = (): Promise<StoredFile[]> => read('files', (files) => files.getAll());

  return {
    get: <K extends keyof Values>(key: K) =>
      read('values', async (values) => ((await values.get(key)) ?? null) as Values[K] | null),
    set: (key, value) =>
      write(async (tx) => {
        await tx.objectStore('values').put(value, key);
      }),
    change: <K extends keyof Values>(key: K, how: (old: Values[K] | null) => Values[K]) =>
      write(async (tx) => {
        const values = tx.objectStore('values');
        const old = ((await values.get(key)) ?? null) as Values[K] | null;
        await values.put(how(old), key);
      }),
    putAnswer: (answer, lesson) =>
      alter(async (tx) => {
        await tx.objectStore('answers').put(answer, answerKey(answer.code, answer.n));
        await keepLesson(tx, lesson);
      }),
    openAnswers: () => read('answers', (answers) => answers.getAll()),
    closePart: (file, code, numbers, lesson) =>
      alter(async (tx) => {
        if (await isTaken(tx, file)) throw new AppError('STORE_BROKEN', 'taken');
        await tx.objectStore('files').put(file, file.path);
        for (const n of numbers) await tx.objectStore('answers').delete(answerKey(code, n));
        await keepLesson(tx, lesson);
      }),
    putFiles: (files) =>
      alter(async (tx) => {
        for (const file of files) {
          if (!(await isTaken(tx, file))) await tx.objectStore('files').put(file, file.path);
        }
      }),
    files: allFiles,
    unsent: async () => (await allFiles()).filter((file) => !file.sent),
    markSent: (paths) =>
      alter(async (tx) => {
        const files = tx.objectStore('files');
        for (const path of paths) {
          const file = await files.get(path);
          if (file !== undefined) await files.put({ ...file, sent: true }, path);
        }
      }),
    renameFile: (old, next) =>
      alter(async (tx) => {
        if (await isTaken(tx, next)) throw new AppError('STORE_BROKEN', 'taken');
        await tx.objectStore('files').delete(old);
        await tx.objectStore('files').put(next, next.path);
      }),
    removeFiles: (paths) =>
      alter(async (tx) => {
        for (const path of paths) await tx.objectStore('files').delete(path);
      }),
    putBlobs: (blobs) =>
      alter(async (tx) => {
        for (const blob of blobs) await tx.objectStore('blobs').put(blob, blob.sha);
      }),
    blob: (sha) => read('blobs', async (blobs) => (await blobs.get(sha))?.text ?? null),
    blobShas: () => read('blobs', (blobs) => blobs.getAllKeys()),
    removeBlobs: (shas) =>
      alter(async (tx) => {
        for (const sha of shas) await tx.objectStore('blobs').delete(sha);
      }),
    version: () => read('values', async (values) => Number((await values.get('version')) ?? 0)),
    close: () => {
      db.close();
    },
  };
}
