import type { Entry, ListFile, SettledFile, SyllabusFile } from '../core/types.ts';
import { AppError, toAppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { baseCode, newCode } from '../core/ids.ts';
import { readCheckerTest, readEntry, readHistory, readList, readSettled, readSyllabus, readTutorTest } from '../core/schema.ts';
import type { Read } from '../core/schema.ts';
import type { CheckerTest, TutorTest } from '../core/tryout.ts';
import type { Clock } from './clock.ts';
import { blobSha } from './github.ts';
import type { GitHub, TreeEntry } from './github.ts';
import type { Seen, Store, StoredFile } from './store.ts';
import type { SecondCopy } from './unsent.ts';

export interface SyncDeps {
  store: Store;
  copy: SecondCopy;
  github: GitHub;
  clock: Clock;
  who: 'phone' | 'laptop';
  /** Called while files are loading: how many are still missing */
  progress: (missing: number) => void;
}
export interface FetchResult {
  changed: boolean;
  /** Texts still missing, because it was interrupted or GitHub gave one of them in an odd way. 0 when all is there. */
  missing: number;
}

/** The errors that only say "not now" */
const QUIET: ReadonlySet<ErrorCode> = new Set<ErrorCode>(['OFFLINE', 'GITHUB_BUSY', 'GITHUB_DOWN']);
const AT_ONCE = 6;
const TRIES = 5;
const HISTORY = /^list\/history\/\d{4}-\d{2}\.json$/;
/** The files of list/ besides history, in the order in which they are loaded */
const LIST_READERS: ReadonlyMap<string, (text: string) => Read<unknown>> = new Map<string, (text: string) => Read<unknown>>([
  ['list/app.json', readList],
  ['list/settled.json', readSettled],
  ['list/syllabus.json', readSyllabus],
  ['list/try-the-tutor.json', readTutorTest],
  ['list/try-the-checker.json', readCheckerTest],
]);

// ---- paths

/** phone/2026-12/… or laptop/2026-12/…: a lesson, as Seen and the store name it */
const isShort = (path: string): boolean => path.startsWith('phone/') || path.startsWith('laptop/');
/** From the path in the repository to the path in Seen */
const seenPath = (full: string): string =>
  full.startsWith('lessons/') && full.endsWith('.json') ? full.slice('lessons/'.length, -'.json'.length) : full;
/** And back */
const fullPath = (path: string): string =>
  path.startsWith('list/') || path.startsWith('lessons/') ? path : 'lessons/' + path + '.json';
const repoPath = (path: string): string => 'lessons/' + path + '.json';
const dirOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const inside = (folder: string, name: string): string => (folder === '' ? name : folder + '/' + name);
/** What stands after the second "-" of the last part */
const codeIn = (path: string): string => nameOf(path).split('-').slice(2).join('-');
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byPath = (a: { path: string }, b: { path: string }): number => compareText(a.path, b.path);

// ---- list/

/** Every month of history that is in the repository or was once read, the newest first */
function monthsIn(...records: Record<string, string>[]): string[] {
  const paths = new Set(records.flatMap((record) => Object.keys(record)));
  return [...paths].filter((path) => HISTORY.test(path)).sort().reverse();
}

/** One file of list/: the text that is here or else the last good one, and what there is to say about it. */
async function listFile<T>(
  store: Store,
  files: Record<string, string>,
  good: Record<string, string>,
  path: string,
  read: (text: string) => Read<T>,
): Promise<{ value: T | null; left: LeftOut | null }> {
  const sha = files[path];
  const text = sha === undefined ? null : await store.blob(sha);
  const current = text === null ? null : read(text);
  if (current?.ok === true) return { value: current.value, left: null };
  const last = good[path];
  const kept = last === undefined ? null : read(last);
  const value = kept?.ok === true ? kept.value : null;
  if (current !== null) return { value, left: { path, problem: current.problem, detail: current.detail } };
  const gone = sha === undefined && value !== null;
  return { value, left: gone ? { path, problem: 'FILE_BROKEN', detail: 'gone' } : null };
}

/** The wanted files under list/ that are in the repository, in the order in which they are loaded */
function listFiles(files: Record<string, string>): { path: string; sha: string }[] {
  return [...LIST_READERS.keys(), ...monthsIn(files)].flatMap((path) => {
    const sha = files[path];
    return sha === undefined ? [] : [{ path, sha }];
  });
}

/** Keeps the text of every list file that reads well, so there is something left when a later one doesn't. */
async function keepGood(store: Store, listed: readonly { path: string; sha: string }[], now: number): Promise<void> {
  const good = (await store.get('good')) ?? {};
  const fresh = new Map<string, string>();
  for (const { path, sha } of listed) {
    const text = await store.blob(sha);
    if (text === null || text === good[path]) continue;
    const read = LIST_READERS.get(path)?.(text) ?? readHistory(text, now);
    if (read.ok) fresh.set(path, text);
  }
  if (fresh.size > 0) await store.change('good', (old) => ({ ...old, ...Object.fromEntries(fresh) }));
}

/** The lessons that history has worked in */
async function doneIn(store: Store, files: Record<string, string>, now: number): Promise<Set<string>> {
  const good = (await store.get('good')) ?? {};
  const done = new Set<string>();
  for (const month of monthsIn(files, good)) {
    const found = await listFile(store, files, good, month, (text) => readHistory(text, now));
    for (const path of found.value?.done ?? []) done.add(path);
  }
  return done;
}

// ---- fetching

/** Does the app look into this folder? */
function goesInto(parent: string, name: string): boolean {
  if (parent === '') return name === 'list' || name === 'lessons';
  if (parent === 'list') return name === 'history';
  return parent === 'lessons' || parent.startsWith('lessons/');
}

function liesUnder(path: string, folders: ReadonlySet<string>): boolean {
  for (let dir = dirOf(path); dir !== ''; dir = dirOf(dir)) {
    if (folders.has(dir)) return true;
  }
  return false;
}

/** The files and folders of a commit. A folder that hasn't changed is taken over from old without a request. */
async function compare(github: GitHub, commit: string, old: Seen | null): Promise<Pick<Seen, 'files' | 'folders'>> {
  const files = new Map<string, string>();
  const folders = new Map<string, string>();
  const same = new Set<string>();
  const visit = async (folder: string, entries: readonly TreeEntry[]): Promise<void> => {
    for (const entry of entries) {
      const full = inside(folder, entry.name);
      if (entry.type === 'blob') {
        // The top folder holds nothing the app reads
        if (folder !== '') files.set(seenPath(full), entry.sha);
      } else if (goesInto(folder, entry.name)) {
        folders.set(full, entry.sha);
        if (old?.folders[full] === entry.sha) same.add(full);
        else await visit(full, await github.folder(entry.sha));
      }
    }
  };
  await visit('', await github.folder(await github.rootOf(commit)));
  if (old !== null && same.size > 0) {
    for (const [path, sha] of Object.entries(old.files)) {
      if (liesUnder(fullPath(path), same)) files.set(path, sha);
    }
    for (const [name, sha] of Object.entries(old.folders)) {
      if (liesUnder(name, same)) folders.set(name, sha);
    }
  }
  return { files: Object.fromEntries(files), folders: Object.fromEntries(folders) };
}

/** Those that aren't in have, each once. They are added to have. */
function absent(shas: readonly string[], have: Set<string>): string[] {
  const out: string[] = [];
  for (const sha of shas) {
    if (have.has(sha)) continue;
    have.add(sha);
    out.push(sha);
  }
  return out;
}

/** Loads texts, a few at a time, and keeps each as soon as it is here. True: stopped, because it is "not now". */
async function load(deps: SyncDeps, shas: readonly string[], arrived: (sha: string, text: string) => void): Promise<boolean> {
  let next = 0;
  let quiet = false;
  const failures: AppError[] = [];
  const mayStart = (): boolean => !quiet && failures.length === 0;
  const work = async (): Promise<void> => {
    while (mayStart()) {
      const sha = shas[next];
      if (sha === undefined) return;
      next += 1;
      try {
        const text = await deps.github.text(sha);
        await deps.store.putBlobs([{ sha, text }]);
        arrived(sha, text);
      } catch (error) {
        const known = toAppError(error);
        if (QUIET.has(known.code)) quiet = true;
        // An odd answer for one text leaves only this one out
        else if (known.code !== 'GITHUB_ODD') failures.push(known);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const [failed] = failures;
  if (failed !== undefined) throw failed;
  return quiet;
}

/** The lessons to load, the newest first: not done, not here, and not written by this device */
async function lessonsToLoad(
  store: Store,
  files: Record<string, string>,
  done: ReadonlySet<string>,
  have: Set<string>,
): Promise<string[]> {
  for (const file of await store.files()) {
    if (file.sent) have.add(await blobSha(file.text));
  }
  const afterWriter = (path: string): string => path.slice(path.indexOf('/') + 1);
  const lessons = Object.entries(files)
    .filter(([path]) => isShort(path) && wanted(path, done))
    .sort(([a], [b]) => compareText(afterWriter(b), afterWriter(a)));
  return absent(
    lessons.map(([, sha]) => sha),
    have,
  );
}

/** Removes what isn't needed any more, after everything is here. */
async function cleanUp(store: Store, files: Record<string, string>, done: ReadonlySet<string>): Promise<void> {
  const texts: { sha: string; text: string }[] = [];
  const paths: string[] = [];
  for (const file of await store.files()) {
    if (!file.sent || !done.has(file.path)) continue;
    const sha = await blobSha(file.text);
    if (files[file.path] !== sha) continue;
    texts.push({ sha, text: file.text });
    paths.push(file.path);
  }
  if (paths.length > 0) {
    // The text first, so the notebook still finds it
    await store.putBlobs(texts);
    await store.removeFiles(paths);
  }
  const used = new Set(Object.values(files));
  const spare = (await store.blobShas()).filter((sha) => !used.has(sha));
  if (spare.length > 0) await store.removeBlobs(spare);
}

/** Asks GitHub for everything new. Every text is kept as soon as it is here, so a second call goes on where the first one stopped. */
export async function fetchNew(deps: SyncDeps): Promise<FetchResult> {
  const { store, github } = deps;
  const old = await store.get('seen');
  const head = await github.head(old?.etag ?? null);
  const isNew = head !== null && head.commit !== old?.commit;
  let seen: Seen;
  if (head !== null && head.commit !== old?.commit) {
    // Without an etag: the mark "not complete"
    seen = { commit: head.commit, etag: null, ...(await compare(github, head.commit, old)) };
    await store.set('seen', seen);
  } else if (old !== null) {
    seen = old;
  } else {
    throw new AppError('GITHUB_ODD', 'head');
  }

  const now = deps.clock.now();
  const have = new Set(await store.blobShas());
  const listed = listFiles(seen.files);
  const fromList = absent(
    listed.map((file) => file.sha),
    have,
  );
  let listStored = 0;
  const quiet = await load(deps, fromList, () => {
    listStored += 1;
  });
  await keepGood(store, listed, now);

  const done = await doneIn(store, seen.files, now);
  const lessons = await lessonsToLoad(store, seen.files, done, have);
  let lessonsStored = 0;
  if (!quiet) {
    await load(deps, lessons, () => {
      lessonsStored += 1;
      deps.progress(lessons.length - lessonsStored);
    });
  }

  const stored = listStored + lessonsStored;
  const missing = fromList.length + lessons.length - stored;
  if (missing === 0 && (head !== null || stored > 0)) {
    await store.set('seen', { ...seen, etag: head === null ? seen.etag : head.etag });
    await cleanUp(store, seen.files, done);
  }
  return { changed: isNew || stored > 0, missing };
}

// ---- sending

type Fields = Record<string, unknown>;
/** The names of one folder */
type Folder = ReadonlyMap<string, TreeEntry>;
type OpenFolder = (path: string) => Promise<Folder>;

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/** null: this text is no JSON object */
function fieldsOf(text: string): Fields | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  return isFields(parsed) ? parsed : null;
}

const byName = (entries: readonly TreeEntry[]): Folder => new Map(entries.map((entry) => [entry.name, entry]));

function noteCode(taken: Set<string>, path: string): void {
  const code = codeIn(path.replace(/\.json$/, ''));
  if (code !== '') taken.add(baseCode(code));
}

/** The folders of one state, each asked for once. One that isn't there is empty. */
function openFolders(github: GitHub, root: string, taken: Set<string>): OpenFolder {
  const known = new Map<string, Folder>();
  const open = async (path: string): Promise<Folder> => {
    const found = known.get(path);
    if (found !== undefined) return found;
    let sha: string | null = root;
    if (path !== '') {
      const entry = (await open(dirOf(path))).get(nameOf(path));
      sha = entry?.type === 'tree' ? entry.sha : null;
    }
    const folder = byName(sha === null ? [] : await github.folder(sha));
    for (const name of folder.keys()) noteCode(taken, name);
    known.set(path, folder);
    return folder;
  };
  return open;
}

/** The same part of the same lesson, closed a second time after a loss of the storage */
function samePart(ours: string, theirs: string): boolean {
  const a = fieldsOf(ours);
  const b = fieldsOf(theirs);
  if (a?.['kind'] !== 'lesson' || b?.['kind'] !== 'lesson') return false;
  if (typeof a['code'] !== 'string' || a['code'] !== b['code'] || a['from'] !== b['from']) return false;
  const mine = a['turns'];
  const other = b['turns'];
  if (!Array.isArray(mine) || !Array.isArray(other)) return false;
  const there = other.filter(isFields);
  return mine.every(
    (turn: unknown) =>
      isFields(turn) && there.some((each) => each['n'] === turn['n'] && each['at'] === turn['at'] && each['said'] === turn['said']),
  );
}

/** k3f9wt-2-look with the base code m7p2qa is m7p2qa-2-look */
const withBase = (code: string, base: string): string => base + code.slice(baseCode(code).length);

/** What becomes of a file when the lesson with this base code gets another one. null: it isn't concerned */
function movedWith(fields: Fields | null, base: string, next: string): Fields | null {
  if (fields === null) return null;
  const kind = fields['kind'];
  const code = fields['code'];
  const lesson = fields['lesson'];
  const names = (value: unknown): value is string => typeof value === 'string' && baseCode(value) === base;
  if (kind === 'lesson') return names(code) ? { ...fields, code: withBase(code, next) } : null;
  if (kind === 'settle') return names(lesson) ? { ...fields, lesson: next } : null;
  if (kind === 'look' && names(lesson) && typeof code === 'string') {
    return { ...fields, code: withBase(code, next), lesson: withBase(lesson, next) };
  }
  return null;
}

/** Writes a file anew, under another path if its code is another one. */
async function rewrite(deps: SyncDeps, waiting: Map<string, StoredFile>, file: StoredFile, fields: Fields): Promise<void> {
  const code = fields['code'];
  if (typeof code !== 'string') throw new AppError('FILE_BROKEN', 'own');
  const path = file.path.slice(0, file.path.length - codeIn(file.path).length) + code;
  const next: StoredFile = { path, text: JSON.stringify(fields), sent: false };
  if (path === file.path) {
    await deps.store.putFiles([next]);
    await deps.copy.putFile(next);
  } else {
    await deps.store.renameFile(file.path, next);
    await deps.copy.putFile(next);
    await deps.copy.removeFiles([file.path]);
  }
  waiting.delete(file.path);
  waiting.set(path, next);
}

/** The name of this file is taken by something else. Theirs stays, ours moves. */
async function giveNewCode(deps: SyncDeps, waiting: Map<string, StoredFile>, clash: StoredFile, taken: Set<string>): Promise<void> {
  const own = fieldsOf(clash.text);
  const code = own?.['code'];
  if (own === null || typeof code !== 'string') throw new AppError('FILE_BROKEN', 'own');
  const next = newCode(deps.clock.bytes, taken);
  taken.add(next);
  if (own['kind'] !== 'lesson') {
    await rewrite(deps, waiting, clash, { ...own, code: withBase(code, next) });
    return;
  }
  const base = baseCode(code);
  for (const file of await deps.store.unsent()) {
    const fields = movedWith(fieldsOf(file.text), base, next);
    if (fields !== null) await rewrite(deps, waiting, file, fields);
  }
}

/** Lessons first: when one gets a new code, what belongs to it moves along before it is looked at. */
function lessonsFirst(files: Iterable<StoredFile>): StoredFile[] {
  const all = [...files];
  const isLesson = (file: StoredFile): boolean => fieldsOf(file.text)?.['kind'] === 'lesson';
  return [...all.filter(isLesson), ...all.filter((file) => !isLesson(file))];
}

/** Which of the waiting files this state doesn't have yet. Gives new codes where a name is taken. */
async function toSend(deps: SyncDeps, waiting: Map<string, StoredFile>, open: OpenFolder, taken: Set<string>): Promise<StoredFile[]> {
  for (;;) {
    const fresh: StoredFile[] = [];
    let clash: StoredFile | null = null;
    for (const file of lessonsFirst(waiting.values())) {
      const full = repoPath(file.path);
      const there = (await open(dirOf(full))).get(nameOf(full));
      if (there?.type !== 'blob') {
        fresh.push(file);
      } else if (there.sha !== (await blobSha(file.text)) && !samePart(file.text, await deps.github.text(there.sha))) {
        clash = file;
        break;
      }
    }
    if (clash === null) return fresh;
    // Then look at all of them again: others may have moved with this one
    await giveNewCode(deps, waiting, clash, taken);
  }
}

/** The new state holds everything the old one had, plus the new files, and nothing else. */
async function checkBuilt(github: GitHub, tree: string, before: OpenFolder, fresh: readonly StoredFile[]): Promise<void> {
  const added = new Map<string, string>();
  const onTheWay = new Set<string>();
  for (const file of fresh) {
    const full = repoPath(file.path);
    added.set(full, await blobSha(file.text));
    for (let dir = dirOf(full); dir !== ''; dir = dirOf(dir)) onTheWay.add(dir);
  }
  let found = 0;
  const walk = async (path: string, sha: string): Promise<void> => {
    const old = await before(path);
    const next = byName(await github.folder(sha));
    for (const [name, was] of old) {
      const got = next.get(name);
      if (got?.type !== was.type || (got.sha !== was.sha && !onTheWay.has(inside(path, name)))) {
        throw new AppError('SYNC_LOST_FILES');
      }
    }
    for (const [name, got] of next) {
      const full = inside(path, name);
      if (onTheWay.has(full)) {
        if (got.type !== 'tree') throw new AppError('SYNC_LOST_FILES');
        await walk(full, got.sha);
      } else if (!old.has(name)) {
        if (got.type !== 'blob' || added.get(full) !== got.sha) throw new AppError('SYNC_LOST_FILES');
        found += 1;
      }
    }
  };
  await walk('', tree);
  const allThere = (): boolean => found === added.size;
  if (!allThere()) throw new AppError('SYNC_LOST_FILES');
}

/** One try. false: someone else was faster */
async function trySending(deps: SyncDeps, waiting: Map<string, StoredFile>, taken: Set<string>): Promise<boolean> {
  const { github } = deps;
  const head = await github.head(null);
  if (head === null) throw new AppError('GITHUB_ODD', 'head');
  const root = await github.rootOf(head.commit);
  const before = openFolders(github, root, taken);
  const fresh = await toSend(deps, waiting, before, taken);
  if (fresh.length === 0) return true;
  const tree = await github.build(
    root,
    fresh.map((file) => ({ path: repoPath(file.path), text: file.text })),
  );
  await checkBuilt(github, tree, before, fresh);
  const message = `phone: ${String(fresh.length)} ${fresh.length === 1 ? 'file' : 'files'}`;
  return github.move(await github.commit(message, tree, head.commit));
}

/** Sends all closed files in one commit. Returns how many went out. */
export async function sendAll(deps: SyncDeps): Promise<number> {
  const { store, copy } = deps;
  const waiting = new Map((await store.unsent()).map((file) => [file.path, file]));
  if (waiting.size === 0) return 0;
  const taken = new Set<string>();
  for (const path of Object.keys((await store.get('seen'))?.files ?? {})) noteCode(taken, path);
  for (const file of await store.files()) noteCode(taken, file.path);
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    if (!(await trySending(deps, waiting, taken))) continue;
    const paths = [...waiting.keys()];
    await store.markSent(paths);
    await copy.removeFiles(paths);
    return paths.length;
  }
  throw new AppError('SYNC_RACE');
}

// ---- reading what is here

export interface LeftOut {
  path: string;
  problem: ErrorCode;
  detail: string;
}
export interface Gathered {
  list: ListFile | null;
  settled: SettledFile | null;
  syllabus: SyllabusFile | null;
  /** null: use the ones that come with the app */
  tutor_test: TutorTest | null;
  checker_test: CheckerTest | null;
  entries: Entry[];
  left_out: LeftOut[];
}
/** Everything this device knows: published list, history, all newer files and its own. The input for replay and currentList. */
export async function gather(store: Store, now: number): Promise<Gathered> {
  const files = (await store.get('seen'))?.files ?? {};
  const good = (await store.get('good')) ?? {};
  const left_out: LeftOut[] = [];
  const one = async <T>(path: string, read: (text: string) => Read<T>): Promise<T | null> => {
    const found = await listFile(store, files, good, path, read);
    if (found.left !== null) left_out.push(found.left);
    return found.value;
  };
  const list = await one('list/app.json', readList);
  const settled = await one('list/settled.json', readSettled);
  const syllabus = await one('list/syllabus.json', readSyllabus);
  const tutor_test = await one('list/try-the-tutor.json', readTutorTest);
  const checker_test = await one('list/try-the-checker.json', readCheckerTest);

  const done = new Set<string>();
  const entries = new Map<string, Entry>();
  for (const path of monthsIn(files, good)) {
    const found = await listFile(store, files, good, path, (text) => readHistory(text, now));
    const lines = found.value?.left_out ?? 0;
    if (found.left !== null) left_out.push(found.left);
    else if (lines > 0) left_out.push({ path, problem: 'FILE_BROKEN', detail: `${String(lines)} lines` });
    for (const each of found.value?.done ?? []) done.add(each);
    for (const entry of found.value?.entries ?? []) entries.set(entry.path, entry);
  }

  const unreadable = new Set<string>();
  const take = (path: string, text: string): void => {
    const read = readEntry(path, text, now);
    if (read.ok) {
      entries.set(path, read.value);
    } else if (!unreadable.has(path)) {
      unreadable.add(path);
      left_out.push({ path, problem: read.problem, detail: read.detail });
    }
  };
  for (const [path, sha] of Object.entries(files)) {
    if (path.startsWith('lessons/')) {
      left_out.push({ path, problem: 'FILE_FOREIGN', detail: 'name' });
    } else if (isShort(path) && !done.has(path)) {
      const text = await store.blob(sha);
      if (text !== null) take(path, text);
    }
  }
  for (const file of await store.files()) {
    if (!done.has(file.path) && !entries.has(file.path)) take(file.path, file.text);
  }

  return {
    list,
    settled,
    syllabus,
    tutor_test,
    checker_test,
    entries: [...entries.values()].sort(byPath),
    left_out: left_out.sort(byPath),
  };
}

/** The lessons of an older month with their texts, for the notebook. Fetches what isn't here yet. */
export async function fetchMonth(deps: SyncDeps, month: string): Promise<{ entries: Entry[]; missing: number }> {
  const { store } = deps;
  const files = (await store.get('seen'))?.files ?? {};
  const named = Object.entries(files).filter(([path]) => path.startsWith(`phone/${month}/`) || path.startsWith(`laptop/${month}/`));
  const own = new Map((await store.files()).filter((file) => file.sent).map((file) => [file.path, file.text]));
  const texts = new Map<string, string>();
  /** By SHA: the paths that wait for this text */
  const waiting = new Map<string, string[]>();
  for (const [path, sha] of named) {
    const text = own.get(path) ?? (await store.blob(sha));
    if (text !== null) {
      texts.set(path, text);
      continue;
    }
    const paths = waiting.get(sha);
    if (paths === undefined) waiting.set(sha, [path]);
    else paths.push(path);
  }
  await load(deps, [...waiting.keys()], (sha, text) => {
    for (const path of waiting.get(sha) ?? []) texts.set(path, text);
    deps.progress(named.length - texts.size);
  });

  const now = deps.clock.now();
  const entries: Entry[] = [];
  for (const [path, text] of texts) {
    const read = readEntry(path, text, now);
    if (read.ok) entries.push(read.value);
  }
  return { entries: entries.sort(byPath), missing: named.length - texts.size };
}

/** Which files of the repository the app reads, by their path in Seen. Everything else is only for the laptop. */
export function wanted(path: string, done: ReadonlySet<string>): boolean {
  if (LIST_READERS.has(path) || HISTORY.test(path)) return true;
  return isShort(path) && !done.has(path);
}
export type { Seen };
