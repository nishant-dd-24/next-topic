import type { Correction } from '../core/answers.ts';
import type { ErrorCode } from '../core/errors.ts';
import type { ModelSettings, Pause } from '../core/models.ts';
import type { LimitState, MonthSums } from '../core/money.ts';
import type { Suggestion } from '../core/pick.ts';
import type { CheckerTest, TutorTest } from '../core/tryout.ts';
import type { AnyFile, Change, Code, Day, Entry, Level, ListFile, ModelsFile } from '../core/types.ts';
import type { AiInput, AiReply } from '../io/ai.ts';
import type { Clock } from '../io/clock.ts';
import type { GitHub } from '../io/github.ts';
import type { Keys } from '../io/keys.ts';
import type { KeyName, Phone } from '../io/phone.ts';
import type { Store } from '../io/store.ts';
import type { LeftOut } from '../io/sync.ts';
import type { SecondCopy } from '../io/unsent.ts';
import type { ConnectInput } from './exchange.ts';
import type { JobDeps } from './jobs.ts';
import type { Knowledge } from './knowledge.ts';
import type { Session } from './session.ts';

export interface AppDeps {
  store: Store;
  copy: SecondCopy;
  phone: Phone | null;
  keys: Keys;
  clock: Clock;
  ask: (input: AiInput) => Promise<AiReply>;
  github: (repo: string, token: string) => GitHub;
  online: () => boolean;
  /** What comes with the app, from data/ */
  starter: ListFile;
  models: ModelsFile;
  tutor_test: TutorTest;
  checker_test: CheckerTest;
}
/** How a model stands at the moment */
export interface ModelNow {
  key: 'none' | 'ok' | 'unreadable';
  /** Why it can't be used, or null. A pause that is over is null */
  pause: Pause | null;
  /** Free replies left today (freeLeft), or null: the limit isn't known, or it is paid */
  free_left: number | null;
  /** The moment its free replies come back (dayEnd), or null: it is paid */
  free_until: number | null;
  /** The average of its own replies on this device, by level, from the value pace of the store. count stops at 20 */
  pace: Partial<Record<Level, { count: number; ms: number; usd: number }>>;
}
export interface AppState {
  /** Goes up with every change, so a screen can tell old from new */
  version: number;
  ready: boolean;
  today: Day;
  knowledge: Knowledge;
  suggestions: Suggestion[];
  /** Three others has shown every topic there is today, so the suggestions begin anew */
  shown_all: boolean;
  /** Quick check is on offer: three or more topics are due */
  quick_check: string[];
  connected: boolean;
  /** Lessons still missing. While first is true, nothing of the own list is suggested. */
  loading: { missing: number; first: boolean } | null;
  /** oldest: the day of the oldest file or answer that wasn't sent, or null */
  sync: { working: boolean; problem: ErrorCode | null; unsent: number; oldest: Day | null; last: number | null };
  keys: Record<KeyName, { state: 'none' | 'ok' | 'unreadable'; last_four: string | null }>;
  token: { until: Day | null; soon: boolean };
  /** month: the sums of all closed files. spent_inr also holds the open part and what no file holds yet */
  money: { spent_inr: number; limit_inr: number; state: LimitState; month: MonthSums };
  /** By the name of the model, every model of the settings */
  models: Record<string, ModelNow>;
  /** Models whose results don't count, from distrusted() */
  distrusted: { model: string; role: 'teach' | 'check' }[];
  /** The lesson that is open on this device, for Now. question: what stands on the table, without the word Hint. null: there is none, or nothing stands there */
  kept: { topic: string; question: string; hint: boolean; typed: string; last_at: number } | null;
  /** A trial that isn't finished. done: how many answers or lessons */
  trial: { model: string; role: 'teach' | 'check'; thinking: Level; done: number } | null;
  left_out: LeftOut[];
  corrections: Correction[];
  shared: { text: string; title: string; cut: boolean } | null;
  /** The long-press action that opened the app */
  wants: 'carry-on' | 'ask' | null;
  settings: Record<string, string | number | boolean>;
}
export type { ConnectInput };
/** The keys of the services that answer. The one of GitHub comes in with connect. */
export type AiKey = Exclude<KeyName, 'github'>;
export interface App {
  state: () => AppState;
  subscribe: (listener: () => void) => () => void;
  /** Repairs, closes leftovers, shows what this device knows (ready), then asks GitHub. Resolves after that, but not later than 8 seconds. */
  start: () => Promise<void>;
  /** The app came to the front, or signal came back */
  resume: () => Promise<void>;
  /** The app leaves the screen: saves what is typed, closes the part, sends */
  pause: () => Promise<void>;
  /** Fetches, then sends. One at a time: calls during a run share one more run after it. */
  sync: () => Promise<void>;
  /** anew: closes the lesson that is open on this topic and begins with what counts now. For Undo after Skip */
  lesson: (topic: string, how?: 'lesson' | 'one question', anew?: boolean) => Promise<Session>;
  askBox: (question: string) => Promise<Session>;
  threeOthers: () => Promise<void>;
  /** Stores a finished file, makes its second copy and sends it. For lessons from practice and pasted notes. */
  save: (file: AnyFile) => Promise<void>;
  /** Writes a change. Resolves with its code, for Undo. */
  change: (what: Change) => Promise<Code>;
  undo: (code: Code) => Promise<void>;
  /** right: I checked, it was right, or Count it as right. later: Keep it for later. */
  settle: (correction: Correction, verdict: 'right' | 'later') => Promise<void>;
  /** Takes one answer out of the count (verdict void). For Undo after Skip. Resolves with the code of the file */
  forget: (lesson: Code, n: number) => Promise<Code>;
  saveModels: (settings: ModelSettings) => Promise<void>;
  /** null: connected. Otherwise what is wrong, and nothing was stored. */
  connect: (input: ConnectInput) => Promise<ErrorCode | null>;
  putKey: (name: AiKey, value: string) => Promise<ErrorCode | null>;
  removeKey: (name: KeyName) => Promise<void>;
  setSetting: (name: string, value: string | number | boolean) => Promise<void>;
  /** An older month with its texts, for the notebook. Throws OFFLINE. */
  month: (month: string) => Promise<{ entries: Entry[]; missing: number }>;
  /** Background work rests while this runs */
  alone: <T>(work: () => Promise<T>) => Promise<T>;
  /** The form for something shared was closed */
  dropShared: () => void;
  /** The long-press action was carried out */
  dropWants: () => void;
  stop: () => void;
  /** For practice.ts and trying.ts, not for screens */
  deps: JobDeps;
  /** The published test, or the one that comes with the app */
  tutorTest: () => TutorTest;
}
export function createApp(deps: AppDeps): App {
  throw new Error('STEP 29b: write this' + typeof deps);
}
