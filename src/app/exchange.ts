import { AppError, toAppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { readList } from '../core/schema.ts';
import { dayOf, isDay } from '../core/time.ts';
import type { Day, Entry } from '../core/types.ts';
import { stampNow } from '../io/clock.ts';
import type { Clock } from '../io/clock.ts';
import type { GitHub } from '../io/github.ts';
import { tidyKey } from '../io/keys.ts';
import type { Keys } from '../io/keys.ts';
import type { Store } from '../io/store.ts';
import { fetchMonth, fetchNew, sendAll } from '../io/sync.ts';
import type { SyncDeps } from '../io/sync.ts';
import type { SecondCopy } from '../io/unsent.ts';

export interface ExchangeState {
  /** There is a repository and a token, even one that can't be opened */
  connected: boolean;
  working: boolean;
  problem: ErrorCode | null;
  /** The moment of the last fetch that brought everything */
  last: number | null;
  /** Texts still missing. first: this device never had everything from this repository */
  loading: { missing: number; first: boolean } | null;
}
export interface ExchangeDeps {
  store: Store;
  copy: SecondCopy;
  keys: Keys;
  clock: Clock;
  who: 'phone' | 'laptop';
  github: (repo: string, token: string) => GitHub;
  /** state() is another one now */
  changed: () => void;
  /** Files came or went: everything has to be worked out anew. Waited for. */
  arrived: () => Promise<void>;
}
export interface ConnectInput {
  repo: string; // owner/name
  token: string;
  until: Day;
}
export interface Exchange {
  state: () => ExchangeState;
  /** Reads what is stored. No request. */
  open: () => Promise<void>;
  /** Fetches, then sends. One at a time. Never throws: errors stand in state(). */
  sync: () => Promise<void>;
  /** null: connected. Otherwise what is wrong, and nothing was stored. */
  connect: (input: ConnectInput) => Promise<ErrorCode | null>;
  /** An older month with its texts. Throws OFFLINE when nothing is connected. */
  month: (month: string) => Promise<{ entries: Entry[]; missing: number }>;
}

const QUIET: ReadonlySet<ErrorCode> = new Set<ErrorCode>(['OFFLINE', 'GITHUB_BUSY', 'GITHUB_DOWN']);
const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

interface Pending {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
}

function makePending(): Pending {
  const holder: { resolve?: () => void; reject?: (error: unknown) => void } = {};
  const promise = new Promise<void>((resolve, reject) => {
    holder.resolve = resolve;
    holder.reject = reject;
  });
  return {
    promise,
    resolve: () => {
      holder.resolve?.();
    },
    reject: (error: unknown) => {
      holder.reject?.(error);
    },
  };
}

function isValidRepo(repo: string): boolean {
  const parts = repo.split('/');
  if (parts.length !== 2) return false;
  const [owner, name] = parts;
  if (owner === undefined || name === undefined) return false;
  if (!OWNER_RE.test(owner)) return false;
  return NAME_RE.test(name) && name !== '.' && name !== '..';
}

function lastFrom(raw: number | null): number | null {
  return raw === null || raw === 0 ? null : raw;
}

/** Makes one function out of work that never runs twice at the same time: calls during a run share one more run after it. */
export function oneAtATime(work: () => Promise<void>): () => Promise<void> {
  let running = false;
  let next: Pending | null = null;

  const start = (resolve: () => void, reject: (error: unknown) => void): void => {
    running = true;
    const done = (ok: boolean, error?: unknown): void => {
      const pending = next;
      next = null;
      if (pending === null) {
        running = false;
      }
      if (ok) {
        resolve();
      } else {
        reject(error);
      }
      if (pending !== null) {
        start(pending.resolve, pending.reject);
      }
    };
    let outcome: Promise<void>;
    try {
      outcome = work();
    } catch (error) {
      done(false, error);
      return;
    }
    outcome.then(
      () => {
        done(true);
      },
      (error: unknown) => {
        done(false, error);
      },
    );
  };

  return () => {
    if (!running) {
      return new Promise<void>((resolve, reject) => {
        start(resolve, reject);
      });
    }
    if (next === null) {
      next = makePending();
    }
    return next.promise;
  };
}

export function createExchange(deps: ExchangeDeps): Exchange {
  let current: ExchangeState = {
    connected: false,
    working: false,
    problem: null,
    last: null,
    loading: null,
  };

  const update = (patch: Partial<ExchangeState>): void => {
    current = { ...current, ...patch };
    deps.changed();
  };

  const sync = oneAtATime(async () => {
    try {
      const repo = (await deps.store.get('repo')) ?? '';
      const token = await deps.keys.get('github');
      if (repo === '' || token.state === 'none') {
        update({ connected: false, loading: null });
        return;
      }
      if (token.state === 'unreadable') {
        update({ connected: true, problem: 'KEYS_UNREADABLE' });
        return;
      }

      update({ connected: true, working: true });
      let problem: ErrorCode | null = null;
      try {
        const first = lastFrom(await deps.store.get('last_sync')) === null;
        const syncDeps: SyncDeps = {
          store: deps.store,
          copy: deps.copy,
          github: deps.github(repo, token.value),
          clock: deps.clock,
          who: deps.who,
          progress: (missing) => {
            update({ loading: { missing, first } });
          },
        };
        let maySend = true;
        try {
          const fetched = await fetchNew(syncDeps);
          await deps.arrived();
          if (fetched.missing > 0) {
            update({ loading: { missing: fetched.missing, first } });
          } else {
            const now = deps.clock.now();
            await deps.store.set('last_sync', now);
            update({ loading: null, last: now });
          }
        } catch (error) {
          const code = toAppError(error).code;
          problem = code;
          maySend = QUIET.has(code);
        }
        if (maySend) {
          try {
            await sendAll(syncDeps);
          } catch (error) {
            if (problem === null) {
              problem = toAppError(error).code;
            }
          }
        }
      } catch (error) {
        if (problem === null) {
          problem = toAppError(error).code;
        }
      } finally {
        update({ problem, working: false });
        try {
          await deps.arrived();
        } catch (error) {
          if (problem === null) {
            update({ problem: toAppError(error).code });
          }
        }
      }
    } catch (error) {
      update({ problem: toAppError(error).code, working: false });
    }
  });

  return {
    state: () => current,

    async open(): Promise<void> {
      const repo = (await deps.store.get('repo')) ?? '';
      const token = await deps.keys.get('github');
      const last = lastFrom(await deps.store.get('last_sync'));
      const connected = repo !== '' && token.state !== 'none';
      const problem: ErrorCode | null = token.state === 'unreadable' ? 'KEYS_UNREADABLE' : null;
      const loading = connected && last === null ? { missing: 0, first: true } : null;
      update({
        connected,
        working: current.working,
        problem,
        last,
        loading,
      });
    },

    sync,

    async connect(input: ConnectInput): Promise<ErrorCode | null> {
      let last: number | null = null;
      try {
        const repo = input.repo.trim();
        if (!isValidRepo(repo)) return 'REPO_WRONG';

        const token = tidyKey('github', input.token);
        const today: Day = dayOf(stampNow(deps.clock));
        if (!isDay(input.until) || input.until <= today) return 'TOKEN_REFUSED';

        const previousRepo = (await deps.store.get('repo')) ?? '';
        const different = previousRepo !== '' && previousRepo !== repo;
        if (different) {
          if ((await deps.store.unsent()).length > 0 || (await deps.store.openAnswers()).length > 0) {
            return 'REPO_WRONG';
          }
        }

        const github = deps.github(repo, token);
        const access = await github.access();
        if (!access.private) return 'REPO_WRONG';
        if (!access.push) return 'TOKEN_READ_ONLY';

        const head = await github.head(null);
        if (head === null) return 'REPO_WRONG';
        const rootSha = await github.rootOf(head.commit);
        const rootEntries = await github.folder(rootSha);
        const listEntry = rootEntries.find((entry) => entry.name === 'list' && entry.type === 'tree');
        if (listEntry === undefined) return 'REPO_WRONG';
        const listEntries = await github.folder(listEntry.sha);
        const appEntry = listEntries.find((entry) => entry.name === 'app.json' && entry.type === 'blob');
        if (appEntry === undefined) return 'REPO_WRONG';
        const appText = await github.text(appEntry.sha);
        if (!readList(appText).ok) return 'REPO_WRONG';

        if (different) {
          const files = await deps.store.files();
          if (files.length > 0) {
            await deps.store.removeFiles(files.map((file) => file.path));
          }
          const shas = await deps.store.blobShas();
          if (shas.length > 0) {
            await deps.store.removeBlobs(shas);
          }
          await deps.store.set('good', {});
          await deps.store.set('jobs', { test: null, tried: {}, bad: { day: today, count: 0, topics: {} } });
          await deps.store.set('seen', { commit: '', etag: null, files: {}, folders: {} });
          await deps.store.set('last_sync', 0);
        }

        await deps.keys.put('github', token);
        await deps.store.set('repo', repo);
        await deps.store.set('token_until', input.until);
        last = lastFrom(await deps.store.get('last_sync'));
      } catch (error) {
        return toAppError(error).code;
      }

      update({
        connected: true,
        problem: null,
        last,
        loading: last === null ? { missing: 0, first: true } : null,
      });
      await sync();
      return null;
    },

    async month(month: string): Promise<{ entries: Entry[]; missing: number }> {
      const repo = (await deps.store.get('repo')) ?? '';
      const token = await deps.keys.get('github');
      if (repo === '' || token.state !== 'ok') {
        throw new AppError('OFFLINE');
      }
      return fetchMonth(
        {
          store: deps.store,
          copy: deps.copy,
          github: deps.github(repo, token.value),
          clock: deps.clock,
          who: deps.who,
          progress: () => undefined,
        },
        month,
      );
    },
  };
}
