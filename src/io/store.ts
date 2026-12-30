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
/** blocked is called when another tab holds the storage. */
export async function openStore(name: string, blocked: (code: ErrorCode) => void): Promise<Store> {
  await Promise.resolve();
  throw new Error('STEP 19: write this' + name + typeof blocked);
}
