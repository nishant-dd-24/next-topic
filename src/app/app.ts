import { distrusted } from '../core/answers.ts';
import type { Correction } from '../core/answers.ts';
import { toAppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { HINT } from '../core/lesson.ts';
import { undoneCodes } from '../core/list.ts';
import { changeModel } from '../core/models.ts';
import type { ModelSettings, Pause } from '../core/models.ts';
import { limitState, monthSums } from '../core/money.ts';
import type { LimitState, MonthSums } from '../core/money.ts';
import { dueTopics, suggest } from '../core/pick.ts';
import type { Suggestion } from '../core/pick.ts';
import { MAX_TOKENS } from '../core/request.ts';
import { goneAddresses } from '../core/services.ts';
import type { OwnService } from '../core/services.ts';
import { cleanText, MAX_PASTE } from '../core/text.ts';
import { dayOf, daysBetween, momentOf } from '../core/time.ts';
import type { CheckerTest, TutorTest } from '../core/tryout.ts';
import type {
  AnyFile,
  Change,
  Code,
  Day,
  Entry,
  Level,
  ListFile,
  Model,
  ModelsFile,
  SettleFile,
  Used,
  UsedKind,
} from '../core/types.ts';
import { reserve } from '../io/ai.ts';
import type { AiInput, AiReply } from '../io/ai.ts';
import { stampNow } from '../io/clock.ts';
import type { Clock } from '../io/clock.ts';
import type { GitHub } from '../io/github.ts';
import type { Keys } from '../io/keys.ts';
import { phoneError } from '../io/phone.ts';
import type { BuiltInKey, KeyName, KeyState, Phone } from '../io/phone.ts';
import type { KeptLesson, KeptTrial, Store, Values } from '../io/store.ts';
import { gather } from '../io/sync.ts';
import type { Gathered, LeftOut } from '../io/sync.ts';
import { recover } from '../io/unsent.ts';
import type { SecondCopy } from '../io/unsent.ts';
import { dayEnd } from './asking.ts';
import { createExchange, oneAtATime } from './exchange.ts';
import type { ConnectInput } from './exchange.ts';
import { freeLeft, nextJob } from './jobs.ts';
import type { JobDeps, JobResult } from './jobs.ts';
import { workOut } from './knowledge.ts';
import type { Knowledge } from './knowledge.ts';
import { closeLeftovers, freshCode, saveModels as writeModels, stamp, writeFile } from './saving.ts';
import { openAsk, openSession } from './session.ts';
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
  keys: Record<BuiltInKey, { state: 'none' | 'ok' | 'unreadable'; last_four: string | null }>;
  /** The services that the person added, oldest first */
  services: OwnNow[];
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
export type AiKey = Exclude<BuiltInKey, 'github'>;
/** An added service, and whether its key is on this device */
export type OwnNow = OwnService & { key: KeyState['state'] };
export interface ServiceInput {
  /** The one that is changed, or null: a new one */
  code: string | null;
  title: string;
  address: `https://${string}`;
  /** null: the key that is stored for this very address */
  key: string | null;
  /** Its model. service is filled in */
  model: Model | null;
}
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
  /** This seems wrong, for a reply whose part is closed: a file of its own, once for each reply. Returns its code, for undo */
  markLate: (lesson: Code, n: number) => Promise<Code>;
  /** Takes one answer out of the count (verdict void). For Undo after Skip. Resolves with the code of the file */
  forget: (lesson: Code, n: number) => Promise<Code>;
  saveModels: (settings: ModelSettings) => Promise<void>;
  /** null: connected. Otherwise what is wrong, and nothing was stored. */
  connect: (input: ConnectInput) => Promise<ErrorCode | null>;
  putKey: (name: AiKey, value: string) => Promise<ErrorCode | null>;
  /** Stores the key on this device, then the service and its model. Another address: the old key is deleted. Resolves with its code */
  saveService: (input: ServiceInput) => Promise<Code>;
  /** Takes the service back, removes its models and deletes its key */
  removeService: (code: Code) => Promise<void>;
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
const HOUR_MS = 3_600_000;
const START_WAIT_MS = 8000;
const TICK_MS = 2000;
const SLEEP_MS = 600_000;
const TOKEN_SOON_DAYS = 7;
const MAX_TITLE = 200;
const USED_KINDS: readonly UsedKind[] = ['teach', 'again', 'look', 'draft', 'test'];
const NO_SUGGESTIONS: Suggestion[] = [];
const NOTHING_GATHERED: Gathered = {
  list: null,
  settled: null,
  syllabus: null,
  tutor_test: null,
  checker_test: null,
  entries: [],
  left_out: [],
};

/** The lesson that is open on this device. stop: no longer listen to it */
interface Opened {
  session: Session;
  how: 'lesson' | 'one question';
  stop: () => void;
}

/** The same values, whatever the order of the fields. For plain data only */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const mine: [string, unknown][] = Object.entries(a);
  const other = new Map<string, unknown>(Object.entries(b));
  return (
    Array.isArray(a) === Array.isArray(b) &&
    mine.length === other.size &&
    mine.every(([key, value]) => other.has(key) && same(value, other.get(key)))
  );
}

function usdOf(used: Used): number {
  return USED_KINDS.reduce((sum, kind) => sum + (used[kind]?.usd ?? 0), 0);
}

/** Rupees of the dearest paid request that could come next, as for limit_reached of the choice of a model */
function plannedInr(settings: ModelSettings): number {
  let usd = 0;
  for (const model of settings.models) {
    if (model.mark !== 'paid') continue;
    if (model.usd_per_million_in === undefined || model.usd_per_million_out === undefined) continue;
    usd = Math.max(usd, reserve(model, { system: '', user: '', tokens: MAX_TOKENS }));
  }
  return usd * settings.inr_per_usd;
}

/** phone/2026-12/27-0834-… is 2026-12-27 */
function dayInPath(path: string): Day {
  const [, month = '', name = ''] = path.split('/');
  return `${month}-${name.slice(0, 2)}`;
}

export function createApp(deps: AppDeps): App {
  const { store, copy, phone, keys, clock } = deps;
  const who = phone === null ? 'laptop' : 'phone';
  const todayNow = (): Day => dayOf(stampNow(clock));

  // ---- what is held

  let knowledge = workOut(NOTHING_GATHERED, deps.starter, deps.models);
  /** From the last refresh: the sums of the month, the suggestions and what was put away today */
  let month = monthSums([], todayNow().slice(0, 7), knowledge.settings.inr_per_usd);
  let picked = NO_SUGGESTIONS;
  let away: ReadonlySet<string> = new Set<string>();
  /** Dollars that no file holds yet, as they were at the last look */
  let looseUsd = 0;
  let settingsWritten = 0;

  let repairProblem: ErrorCode | null = null;
  /** The keys or the launch couldn't be read */
  let deviceProblem: ErrorCode | null = null;
  let refreshProblem: ErrorCode | null = null;

  let opened: Opened | null = null;
  let lessonChain: Promise<unknown> = Promise.resolve();
  /** The question of the box that is on its way, so that two taps are one question */
  let asking: { question: string; session: Promise<Session> } | null = null;
  let working = 0;
  let seen = true;
  let stopped = false;
  let woken = false;
  let tick: AbortController | null = null;
  let sleep: AbortController | null = null;
  let launchHandle: Awaited<ReturnType<Phone['addListener']>> | null = null;
  const listeners = new Set<() => void>();
  const isStopped = (): boolean => stopped;
  const isWoken = (): boolean => woken;

  const noKey = { state: 'none', last_four: null } as const;
  let state: AppState = {
    version: 0,
    ready: false,
    today: todayNow(),
    knowledge,
    suggestions: NO_SUGGESTIONS,
    shown_all: false,
    quick_check: [],
    connected: false,
    loading: null,
    sync: { working: false, problem: null, unsent: 0, oldest: null, last: null },
    keys: { github: noKey, openrouter: noKey, google: noKey, meta: noKey },
    services: [],
    token: { until: null, soon: false },
    money: { spent_inr: 0, limit_inr: knowledge.settings.limit_inr, state: 'fine', month },
    models: {},
    distrusted: [],
    kept: null,
    trial: null,
    left_out: [],
    corrections: [],
    shared: null,
    wants: null,
    settings: {},
  };

  /** A new state and one call of each listener, but only when something is different */
  function set(patch: Partial<Omit<AppState, 'version'>>): void {
    const held = new Map<string, unknown>(Object.entries(state));
    const unchanged = Object.entries(patch).every(([key, value]: [string, unknown]) =>
      // knowledge holds a Set, so it is compared as a whole
      key === 'knowledge' ? value === held.get(key) : same(value, held.get(key)),
    );
    if (unchanged) return;
    state = { ...state, ...patch, version: state.version + 1 };
    for (const listener of listeners) listener();
  }

  // ---- the exchange with GitHub

  const exchange = createExchange({
    store,
    copy,
    keys,
    clock,
    who,
    github: deps.github,
    changed: () => {
      showExchange();
    },
    arrived: () => refresh(),
  });

  function offered(): Pick<AppState, 'suggestions' | 'shown_all'> {
    const suggestions = exchange.state().loading?.first === true ? NO_SUGGESTIONS : picked;
    return { suggestions, shown_all: suggestions.some((one) => away.has(one.topic)) };
  }

  /** What comes from the exchange, together with the problems of the app itself */
  function showExchange(): void {
    const from = exchange.state();
    set({
      ...offered(),
      connected: from.connected,
      loading: from.loading,
      sync: {
        ...state.sync,
        working: from.working,
        last: from.last,
        problem: repairProblem ?? deviceProblem ?? refreshProblem ?? from.problem,
      },
    });
  }

  /** Where the error of a call goes that nobody waits for */
  function note(error: unknown): void {
    refreshProblem = toAppError(error).code;
    showExchange();
  }

  const sync = (): Promise<void> => exchange.sync();

  /** For an error that the next refresh must not take away, because a refresh doesn't try that again */
  function noteDevice(error: unknown): void {
    deviceProblem = toAppError(error).code;
    showExchange();
  }

  // ---- working out

  const jobDeps: JobDeps = {
    store,
    copy,
    keys,
    clock,
    who,
    ask: deps.ask,
    starter: deps.starter,
    knowledge: () => knowledge,
    spent_inr: () => month.inr + looseUsd * knowledge.settings.inr_per_usd,
    closed: () => {
      void refresh().catch(note);
      void sync().catch(note);
    },
    get checker_test() {
      return knowledge.known.checker_test ?? deps.checker_test;
    },
    busy: () => working > 0 || opened?.session.view().phase === 'thinking',
  };

  async function modelNow(model: Model, pauses: Values['pauses'], pace: Values['pace']): Promise<ModelNow> {
    const { service } = model;
    const now = clock.now();
    const pause = pauses[model.name];
    const free = model.mark === 'free';
    return {
      key: service === 'openrouter' || service === 'google' || service === 'meta' ? state.keys[service].state : (state.services.find((one) => one.code === service)?.key ?? 'none'),
      pause: pause === undefined || (pause.until !== null && pause.until <= now) ? null : { why: pause.why, until: pause.until },
      free_left: free ? await freeLeft(jobDeps, model.name) : null,
      free_until: free ? dayEnd(model, now) : null,
      pace: Object.fromEntries(
        model.levels.flatMap((level) => {
          const held = pace[`${model.name}|${level}`];
          return held === undefined ? [] : [[level, held] as const];
        }),
      ),
    };
  }

  function keptNow(lesson: KeptLesson | null, typed: Values['typed'] | null): AppState['kept'] {
    if (lesson === null || lesson.state.on_table === '') return null;
    const { on_table } = lesson.state;
    const hint = on_table.startsWith(HINT);
    // The open lesson knows it first: the storage gets it a moment after the last letter
    const open = opened?.session.view();
    const stored = typed?.code === lesson.code && typed.n === lesson.n ? typed.text : '';
    return {
      topic: lesson.topic,
      question: hint ? on_table.slice(HINT.length) : on_table,
      hint,
      typed: open?.code === lesson.code ? open.typed : stored,
      last_at: lesson.last_at,
    };
  }

  function trialNow(trial: KeptTrial | null): AppState['trial'] {
    if (trial === null) return null;
    const { model, role, thinking } = trial;
    return { model, role, thinking, done: role === 'teach' ? trial.results.length : Object.keys(trial.asked).length };
  }

  /** The small things, which can change without new files */
  const small = oneAtATime(async () => {
    const files = await store.unsent();
    const answers = await store.openAnswers();
    const lesson = await store.get('lesson');
    const loose = await store.get('loose');
    const typed = await store.get('typed');
    const trial = await store.get('trial');
    const pauses = (await store.get('pauses')) ?? {};
    const pace = (await store.get('pace')) ?? {};
    const { settings } = knowledge;
    const models = await Promise.all(
      settings.models.map(async (model) => [model.name, await modelNow(model, pauses, pace)] as const),
    );

    looseUsd = usdOf(loose ?? {});
    const openUsd = lesson === null ? 0 : usdOf(lesson.used) + (lesson.pending?.usd ?? 0);
    const spent = jobDeps.spent_inr() + openUsd * settings.inr_per_usd;
    const days = [...files.map((file) => dayInPath(file.path)), ...answers.map((answer) => dayOf(answer.turn.at))].sort();

    set({
      sync: { ...state.sync, unsent: days.length, oldest: days[0] ?? null },
      money: {
        spent_inr: spent,
        limit_inr: settings.limit_inr,
        state: limitState(spent, plannedInr(settings), settings.limit_inr),
        month,
      },
      models: Object.fromEntries(models),
      kept: keptNow(lesson, typed),
      trial: trialNow(trial),
    });
  });

  const smallNow = (): void => {
    void small().catch(note);
  };

  async function workEverythingOut(): Promise<void> {
    const next = workOut(await gather(store, clock.now()), deps.starter, deps.models);
    const today = todayNow();
    const putAway = await store.get('put_away');
    const written = settingsWritten;
    const settings = (await store.get('settings')) ?? {};
    const tokenUntil = (await store.get('token_until')) ?? '';
    const until = tokenUntil === '' ? null : tokenUntil;

    knowledge = next;
    month = monthSums(next.known.entries, today.slice(0, 7), next.settings.inr_per_usd);
    away = new Set(putAway?.day === today ? putAway.topics : []);
    const input = { list: next.list, states: next.states, today, last_lesson: next.last_lesson, away };
    picked = suggest(input);
    const due = dueTopics(input);

    set({
      knowledge: next,
      today,
      ...offered(),
      quick_check: due.length >= 3 ? due : [],
      corrections: next.corrections,
      left_out: next.known.left_out,
      distrusted: distrusted(next.known.entries).map(({ model, role }) => ({ model, role })),
      token: { until, soon: until !== null && daysBetween(today, until) <= TOKEN_SOON_DAYS },
      // A setting that was written meanwhile is in the state already
      ...(written === settingsWritten ? { settings } : {}),
    });
    await readOwnKeys().catch(noteDevice);
    await small();
  }

  function wake(): void {
    woken = true;
    sleep?.abort();
  }

  const runRefresh = oneAtATime(async () => {
    try {
      await workEverythingOut();
      refreshProblem = null;
    } catch (error) {
      refreshProblem = toAppError(error).code;
    }
    showExchange();
    wake();
  });

  /** The newest refresh. Whoever wrote something and needs the new state waits for it */
  let pending: Promise<void> = Promise.resolve();

  function refresh(): Promise<void> {
    pending = runRefresh();
    return pending;
  }

  // ---- the device

  async function keyNow(name: BuiltInKey): Promise<AppState['keys'][BuiltInKey]> {
    const found = await keys.get(name);
    return { state: found.state, last_four: found.state === 'ok' ? found.value.slice(-4) : null };
  }

  async function readKeys(): Promise<void> {
    const github = await keyNow('github');
    const openrouter = await keyNow('openrouter');
    const google = await keyNow('google');
    const meta = await keyNow('meta');
    set({ keys: { github, openrouter, google, meta } });
    await readOwnKeys();
  }

  /** Addresses whose key is stored already, while their service isn't on the list yet */
  const keysOnTheWay = new Set<`https://${string}`>();

  /** Which added service has its key on this device. A key whose address was taken back, here or on the other device, is deleted */
  async function readOwnKeys(): Promise<void> {
    const isGone = (address: `https://${string}`): boolean => !keysOnTheWay.has(address) && goneAddresses(knowledge.known.entries).includes(address);
    for (const address of goneAddresses(knowledge.known.entries)) {
      // Asked again right before it is deleted: the service may have been added anew meanwhile
      if ((await keys.get(address)).state !== 'none' && isGone(address)) await keys.remove(address);
    }
    const { services } = knowledge;
    const now: OwnNow[] = [];
    for (const one of services) now.push({ ...one, key: one.address === null ? 'none' : (await keys.get(one.address)).state });
    if (knowledge.services === services) set({ services: now });
  }

  /** Nothing becomes a topic or a note, is sent or paid because of a share. It only waits on this device until something is chosen */
  async function launch(): Promise<void> {
    if (phone === null) return;
    const found = await phone.takeLaunch().catch((error: unknown) => {
      throw phoneError(error);
    });
    if (found.kind === 'share') {
      const text = cleanText(found.text);
      const title = cleanText(found.title);
      const shared = {
        text: text.slice(0, MAX_PASTE).toWellFormed(),
        title: title.slice(0, MAX_TITLE).toWellFormed(),
        cut: found.cut || text.length > MAX_PASTE || title.length > MAX_TITLE,
      };
      set({ shared });
      // Android may rebuild the app while the form stands open
      await store.set('shared', shared);
    } else if (found.kind !== 'none') {
      set({ wants: found.kind });
    }
  }

  const noShare = (error: unknown): null => {
    note(error);
    return null;
  };

  async function lookAtDevice(): Promise<void> {
    try {
      await readKeys();
      await launch();
      deviceProblem = null;
    } catch (error) {
      deviceProblem = toAppError(error).code;
    }
    showExchange();
  }

  async function listenToLaunch(): Promise<void> {
    if (phone === null) return;
    try {
      launchHandle = await phone.addListener('launch', () => {
        void launch().catch(note);
      });
    } catch (error) {
      deviceProblem = phoneError(error).code;
      showExchange();
    }
  }

  // ---- repairing

  /** The topic whose open answers may go on */
  async function topicToGoOn(): Promise<string | null> {
    const answers = await store.openAnswers();
    const newest = answers.sort((a, b) => momentOf(a.turn.at) - momentOf(b.turn.at) || a.n - b.n).at(-1);
    const now = clock.now();
    if (newest !== undefined && (!newest.done || now - momentOf(newest.turn.at) <= HOUR_MS)) return newest.lesson.topic;
    const kept = await store.get('lesson');
    return kept !== null && now - kept.last_at <= HOUR_MS ? kept.topic : null;
  }

  async function repair(): Promise<void> {
    try {
      await recover(store, phone);
      await closeLeftovers(jobDeps, await topicToGoOn());
      repairProblem = null;
    } catch (error) {
      repairProblem = toAppError(error).code;
    }
    showExchange();
  }

  // ---- the background loop

  /** false: the wait was ended early */
  const waitFor = (ms: number, control: AbortController): Promise<boolean> =>
    clock.wait(ms, control.signal).then(
      () => true,
      () => false,
    );

  async function background(): Promise<void> {
    while (!isStopped()) {
      tick = new AbortController();
      await waitFor(TICK_MS, tick);
      if (isStopped() || !seen || !deps.online()) continue;
      woken = false;
      // What went wrong with a service lies in the pauses, never on a screen
      const result = await nextJob(jobDeps).catch((): JobResult => ({ did: 'nothing', until: null }));
      // Costs and pauses may be new, although no file was written
      smallNow();
      if (result.did !== 'nothing' || isWoken() || isStopped()) continue;
      sleep = new AbortController();
      const ms = result.until === null ? SLEEP_MS : Math.min(Math.max(0, result.until - clock.now()), SLEEP_MS);
      await waitFor(ms, sleep);
    }
  }

  async function alone<T>(work: () => Promise<T>): Promise<T> {
    working += 1;
    try {
      return await work();
    } finally {
      working -= 1;
      // Waited for: what the work stored last must show in the state when the caller goes on
      await small().catch(note);
      wake();
    }
  }

  // ---- lessons

  async function sendRest(): Promise<void> {
    await pending;
    if ((await store.unsent()).length > 0) await sync();
  }

  /** The app is away and no reply is on its way: the part is closed and sent */
  async function goAway(session: Session): Promise<void> {
    await session.leave();
    smallNow();
    await sendRest();
  }

  function listen(session: Session, how: Opened['how']): void {
    let { phase, on_table } = session.view();
    const stop = session.subscribe(() => {
      const before = phase;
      const stood = on_table;
      const view = session.view();
      ({ phase, on_table } = view);
      // Typing stores no new files, so nothing else would tell Now of it
      const { kept } = state;
      if (kept !== null && kept.topic === view.topic && kept.typed !== view.typed) set({ kept: { ...kept, typed: view.typed } });
      // A hint or a skip changes what stands on the table, but not the phase
      if (phase === before && on_table === stood) return;
      smallNow();
      if (before === 'thinking' && phase !== before && !seen) void goAway(session).catch(note);
    });
    opened = { session, how, stop };
    smallNow();
  }

  /** One lesson is opened after the other, never two at the same time */
  function inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = lessonChain.then(work);
    lessonChain = next.catch(() => undefined);
    return next;
  }

  async function goesOn(held: Opened, topic: string, how: Opened['how']): Promise<boolean> {
    const view = held.session.view();
    if (held.how !== how || view.topic !== topic || view.phase === 'done') return false;
    if (view.waiting !== null) return true;
    const kept = await store.get('lesson');
    return kept?.code === view.code && clock.now() - kept.last_at <= HOUR_MS;
  }

  async function closeOpen(): Promise<void> {
    const held = opened;
    if (held !== null) {
      await held.session.leave();
      held.stop();
      opened = null;
    }
    await pending;
    // The costs of the lesson that was left may be loose now
    await small().catch(note);
  }

  // ---- writing

  async function save(file: AnyFile): Promise<void> {
    await writeFile(jobDeps, file);
    await pending;
  }

  async function change(what: Change): Promise<Code> {
    const code = await freshCode(jobDeps);
    await save({ v: 1, kind: 'change', code, at: await stamp(jobDeps), ...what });
    return code;
  }

  async function decide(
    lesson: Code,
    n: number,
    what: SettleFile['what'],
    verdict: SettleFile['verdict'],
  ): Promise<Code> {
    const code = await freshCode(jobDeps);
    await save({ v: 1, kind: 'settle', code, at: await stamp(jobDeps), lesson, n, what, verdict, by: 'you' });
    return code;
  }

  async function saveModels(settings: ModelSettings): Promise<void> {
    await pending;
    const before = new Map(knowledge.settings.models.map((model) => [model.name, model]));
    await writeModels(jobDeps, settings);
    const unchanged = new Set(
      settings.models.filter((model) => model.removed !== true && same(model, before.get(model.name))).map((model) => model.name),
    );
    await dropPauses((name) => !unchanged.has(name));
    await pending;
    await small();
  }

  async function dropPauses(drop: (name: string, pause: Values['pauses'][string]) => boolean): Promise<void> {
    await store.change('pauses', (old) =>
      Object.fromEntries(Object.entries(old ?? {}).filter(([name, pause]) => !drop(name, pause))),
    );
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    start: async () => {
      await repair();
      if (phone !== null) set({ shared: await store.get('shared').catch(noShare) });
      await lookAtDevice();
      await listenToLaunch();
      await exchange.open().catch(noteDevice);
      await refresh();
      set({ ready: true });
      const timer = new AbortController();
      await Promise.race([sync(), waitFor(START_WAIT_MS, timer)]);
      timer.abort();
      void background().catch(note);
    },

    resume: async () => {
      seen = true;
      if (repairProblem !== null) await inOrder(repair);
      await lookAtDevice();
      await small().catch(note);
      if (todayNow() !== state.today) await refresh();
      await sync();
      wake();
      if (opened?.session.view().phase === 'offline') await opened.session.askAgain();
    },

    pause: async () => {
      seen = false;
      const held = opened;
      if (held === null) {
        await sendRest();
        return;
      }
      await held.session.flush();
      // The reply may still come. Whoever listens to the lesson goes on then
      if (held.session.view().phase !== 'thinking') await goAway(held.session);
    },

    sync,

    lesson: (topic, how = 'lesson', anew = false) =>
      inOrder(async () => {
        const held = opened;
        if (!anew && held !== null && (await goesOn(held, topic, how))) return held.session;
        await closeOpen();
        const session = await openSession(jobDeps, topic, how, anew);
        listen(session, how);
        return session;
      }),

    askBox: (question) => {
      if (asking?.question === question) return asking.session;
      const session: Promise<Session> = inOrder(() =>
        alone(async () => {
          await closeOpen();
          const next = await openAsk(jobDeps, question);
          listen(next, 'lesson');
          return next;
        }),
      ).finally(() => {
        if (asking?.session === session) asking = null;
      });
      asking = { question, session };
      return session;
    },

    threeOthers: async () => {
      const today = todayNow();
      const shown = state.suggestions.map((one) => one.topic);
      await store.change('put_away', (old) => ({
        day: today,
        topics: [...new Set([...(old?.day === today ? old.topics : []), ...shown])],
      }));
      await refresh();
    },

    save,
    change,

    undo: async (code) => {
      await change({ do: 'undo', of: code });
    },

    settle: async (correction, verdict) => {
      const what = correction.kind === 'statement' ? 'statement' : 'answer';
      await decide(correction.lesson, correction.n, what, verdict);
    },

    markLate: async (lesson, n) => {
      const { entries } = knowledge.known;
      const undone = undoneCodes(entries);
      const held = entries.find(
        ({ file }) =>
          file.kind === 'settle' && !undone.has(file.code) &&
          file.lesson === lesson && file.n === n && file.what === 'statement' && file.verdict === 'later',
      );
      return held?.file.code ?? decide(lesson, n, 'statement', 'later');
    },

    forget: (lesson, n) => decide(lesson, n, 'answer', 'void'),

    saveModels,

    connect: async (input) => {
      const problem = await exchange.connect(input);
      await readKeys().catch(noteDevice);
      await refresh();
      return problem;
    },

    putKey: async (name, value) => {
      try {
        await keys.put(name, value);
        const theirs = new Set(knowledge.settings.models.filter((model) => model.service === name).map((model) => model.name));
        await dropPauses((model, pause) => theirs.has(model) && (pause.why === 'key' || pause.why === 'credit'));
        await readKeys();
        await small();
        return null;
      } catch (error) {
        return toAppError(error).code;
      }
    },

    saveService: async ({ code, title, address, key, model }) => {
      const before = knowledge.services.find((one) => one.code === code);
      const moved = before?.address !== address;
      // The old key first: whatever happens after this, it is never there together with the new address
      if (moved && before?.address != null) await keys.remove(before.address);
      let same_place: OwnService[] = [];
      let now = '';
      keysOnTheWay.add(address);
      try {
        if (key !== null) await keys.put(address, key);
        same_place = knowledge.services.filter((one) => one.code === code || one.address === address);
        const [only] = same_place;
        now = only?.code ?? '';
        if (same_place.length !== 1 || only?.address !== address || only.title !== title) {
          now = await change({ do: 'service', title, address });
          for (const old of same_place) await change({ do: 'undo', of: old.code });
        }
      } finally {
        keysOnTheWay.delete(address);
      }
      const old = new Set(same_place.map((one) => one.code));
      let { settings } = knowledge;
      for (const one of settings.models) {
        if (one.removed === true || !old.has(one.service) || one.service === now) continue;
        settings = changeModel(settings, { ...one, service: now }, await stamp(jobDeps));
      }
      if (model !== null) settings = changeModel(settings, { ...model, service: now }, await stamp(jobDeps));
      await saveModels(settings);
      const theirs = new Set(settings.models.filter((one) => one.service === now).map((one) => one.name));
      await dropPauses((name) => theirs.has(name));
      await readKeys();
      await small();
      return now;
    },

    removeService: async (code) => {
      const one = knowledge.services.find((each) => each.code === code);
      if (one === undefined) return;
      if (one.address !== null) await keys.remove(one.address);
      let { settings } = knowledge;
      const gone = new Set<string>();
      for (const model of settings.models) {
        if (model.removed === true || model.service !== code) continue;
        gone.add(model.name);
        settings = changeModel(settings, { ...model, removed: true }, await stamp(jobDeps));
      }
      if (gone.size > 0) {
        const check = settings.check !== null && gone.has(settings.check) ? null : settings.check;
        await saveModels({ ...settings, check, teach: settings.teach.filter((name) => !gone.has(name)) });
      }
      await change({ do: 'undo', of: code });
      await readKeys();
      await small();
    },

    removeKey: async (name) => {
      await keys.remove(name);
      if (name === 'github') await exchange.open();
      await readKeys();
      await small();
    },

    setSetting: async (name, value) => {
      await store.change('settings', (old) => ({ ...old, [name]: value }));
      settingsWritten += 1;
      set({ settings: (await store.get('settings')) ?? {} });
    },

    month: (which) => exchange.month(which),
    alone,

    dropShared: () => {
      set({ shared: null });
      void store.set('shared', null).catch(note);
    },
    dropWants: () => {
      set({ wants: null });
    },

    stop: () => {
      stopped = true;
      tick?.abort();
      sleep?.abort();
      opened?.stop();
      void launchHandle?.remove().catch(note);
      launchHandle = null;
      listeners.clear();
    },

    deps: jobDeps,
    tutorTest: () => knowledge.known.tutor_test ?? deps.tutor_test,
  };
}
