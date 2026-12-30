// The laptop's script, part 1: Git, and looking at what came in before anything is read.
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { LESSON_PATH } from '../../src/core/schema.ts';
import { cleanText } from '../../src/core/text.ts';
import type { Clock } from '../../src/io/clock.ts';

export interface Settings {
  /** Folder of the private data repository */
  data: string;
  /** The table of all topics: tab separated, first line id, kind, title, level, target, needs, … */
  syllabus: string;
  /** A command that prints {"<topic>":{"on":"2026-12-31","due":"2027-02-14","met":true}, …}. The program comes first. */
  dates: string[];
}
/** Everything from outside, so that the tests can take its place. */
export interface Desk {
  settings: Settings;
  /** Folder outside every repository, for published.json */
  memory: string;
  clock: Clock;
  print: (text: string) => void;
  /** Asks the owner. Resolves to one of answers. */
  choose: (question: string, answers: readonly string[]) => Promise<string>;
}
/** Stops with a sentence for the person. */
export class Stop extends Error {}
/** A file under data that publish writes. before: its text until then, null if there was none */
export interface Written {
  path: string;
  before: string | null;
  after: string;
}
/** published.json. commit: published last. pending: a publish that hasn't finished. Its commit is null until it is made. */
export interface Memory {
  commit: string;
  pending: { commit: string | null; files: Written[] } | null;
}
export interface GitResult {
  code: number;
  out: string;
  err: string;
}

const GIT_FLAGS = [
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'core.fsmonitor=false',
  '-c', 'core.symlinks=false',
  '-c', 'core.autocrlf=false',
  '-c', 'commit.gpgsign=false',
  '-c', 'protocol.ext.allow=never',
  '-c', 'submodule.recurse=false',
];
const NO_MEMORY = 'I don\'t know what this laptop published last (published.json). See LATER.md, "A new laptop".';
const ADDED_FILE = /^:[0-7]{6} 100644 [0-9a-f]+ [0-9a-f]+ A$/;
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const memoryShape = z.object({
  commit: sha,
  pending: z
    .object({
      commit: sha.nullable(),
      files: z.array(
        z.object({
          path: z.string(),
          before: z.string().nullable(),
          after: z.string(),
        }),
      ),
    })
    .nullable(),
});

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function isLessonPath(path: string): boolean {
  return path.startsWith('lessons/') && path.endsWith('.json') && LESSON_PATH.test(path.slice('lessons/'.length, -'.json'.length));
}

/** Text from outside for the terminal: every line begins with > */
export function quote(text: string, max = 600): string {
  const cleaned = cleanText(text).replace(/[\u2028\u2029]/g, '\n');
  const cut = cleaned.length > max ? `${cleaned.slice(0, max)} (cut at ${String(max)} of ${String(cleaned.length)} characters)` : cleaned;
  return cut
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}
/** The name of a file from outside for the terminal */
export function quoteName(name: string): string {
  return quote(name.replace(/[^\x20-\x7e]/g, '?'), 80);
}
/** Runs Git in the data folder. Never throws because Git refused. */
export function runGit(desk: Desk, ...args: string[]): Promise<GitResult> {
  return new Promise((resolve) => {
    execFile(
      'git',
      [...GIT_FLAGS, ...args],
      {
        cwd: desk.settings.data,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
      },
      (error, out, err) => {
        if (error === null) {
          resolve({ code: 0, out, err });
          return;
        }
        if (typeof error.code === 'number') {
          resolve({ code: error.code, out, err });
          return;
        }
        resolve({ code: 1, out, err: 'fatal: ' + error.message });
      },
    );
  });
}
/** The line in which Git says why, quoted */
export function gitSays(result: GitResult): string {
  const lines = [...result.err.split(/\r?\n/), ...result.out.split(/\r?\n/)].map((line) => line.trim());
  const found = lines.find((line) => /^(?:fatal:|error:|![ \t])/.test(line)) ?? lines.find((line) => line !== '') ?? 'no reason given';
  return quote(found, 200);
}
/** What Git prints. A Stop when Git refuses. */
export async function git(desk: Desk, ...args: string[]): Promise<string> {
  const result = await runGit(desk, ...args);
  if (result.code !== 0) throw new Stop(`Git refused "${args[0] ?? ''}".\n${gitSays(result)}`);
  return result.out;
}
export function readMemory(desk: Desk): Memory {
  let raw: string;
  try {
    raw = readFileSync(join(desk.memory, 'published.json'), 'utf8');
  } catch (error: unknown) {
    if (isEnoent(error)) throw new Stop(NO_MEMORY);
    throw error;
  }
  let data: unknown;
  try {
    data = JSON.parse(raw) as unknown;
  } catch (error: unknown) {
    if (error instanceof SyntaxError) throw new Stop(NO_MEMORY);
    throw error;
  }
  const parsed = memoryShape.safeParse(data);
  if (!parsed.success) throw new Stop(NO_MEMORY);
  return parsed.data;
}
export function remember(desk: Desk, memory: Memory): void {
  mkdirSync(desk.memory, { recursive: true });
  writeFileSync(join(desk.memory, 'published.json'), JSON.stringify(memory), 'utf8');
}
/** Is this commit in origin/main? */
export async function onGitHub(desk: Desk, commit: string): Promise<boolean> {
  const result = await runGit(desk, 'merge-base', '--is-ancestor', commit, 'origin/main');
  if (result.code === 0) return true;
  if (result.code === 1) return false;
  throw new Stop(`Git refused "merge-base".\n${gitSays(result)}`);
}
/** A file under data, or null if there is none */
export function readText(desk: Desk, path: string): string | null {
  try {
    return readFileSync(join(desk.settings.data, path), 'utf8');
  } catch (error: unknown) {
    if (isEnoent(error)) return null;
    throw error;
  }
}
/** Writes a file under data and the folders it needs. null deletes it. */
export function writeText(desk: Desk, path: string, text: string | null): void {
  const full = join(desk.settings.data, path);
  if (text === null) {
    rmSync(full, { force: true });
    return;
  }
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text, 'utf8');
}
/** Makes a publish that hasn't arrived undone: its commit, and the files it wrote. */
export async function takeBack(desk: Desk, memory: Memory): Promise<Memory> {
  const head = (await git(desk, 'rev-parse', 'HEAD')).trim();
  if (!(await onGitHub(desk, head))) {
    if (!(await onGitHub(desk, 'HEAD~1'))) {
      throw new Stop("The folder holds commits that aren't on GitHub.");
    }
    await git(desk, 'reset', '-q', 'HEAD~1');
  } else {
    await git(desk, 'reset', '-q');
  }
  if (memory.pending !== null) {
    for (const file of memory.pending.files) {
      if (readText(desk, file.path) === file.after) {
        writeText(desk, file.path, file.before);
      }
    }
  }
  const next: Memory = { commit: memory.commit, pending: null };
  remember(desk, next);
  return next;
}
/** Checks everything that came in, then takes it into the folder. Gives back the commit published last. */
export async function look(desk: Desk): Promise<string> {
  const status = await git(desk, 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=all');
  const outside = status
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => entry.slice(3))
    .filter((path) => !path.startsWith('list/'));
  if (outside.length > 0) {
    throw new Stop(['Something outside list/ was changed on this laptop.', ...outside.slice(0, 20).map(quoteName)].join('\n'));
  }

  await git(desk, 'fetch', '--no-tags', 'origin', 'main');

  let memory = readMemory(desk);
  if (memory.pending !== null) {
    if (memory.pending.commit !== null && (await onGitHub(desk, memory.pending.commit))) {
      memory = { commit: memory.pending.commit, pending: null };
      remember(desk, memory);
    } else {
      memory = await takeBack(desk, memory);
    }
  }

  if (!(await onGitHub(desk, memory.commit))) {
    throw new Stop('The history on GitHub was rewritten. Nothing was read.');
  }

  const merges = await git(desk, 'rev-list', '--merges', `${memory.commit}..origin/main`);
  if (merges.trim() !== '') {
    throw new Stop('Someone else changed this. Nothing was read.\nA commit has two parents.');
  }

  const raw = await git(desk, 'log', '--raw', '-z', '--no-renames', '--no-abbrev', '--format=', `${memory.commit}..origin/main`);
  const parts = raw === '' ? [] : raw.split('\0');
  const bad: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const meta = parts[i] ?? '';
    if (i === parts.length - 1 && meta === '') break;
    const path = parts[i + 1] ?? '';
    if (i + 1 >= parts.length || !ADDED_FILE.test(meta) || !isLessonPath(path)) {
      bad.push(i + 1 >= parts.length ? meta : path);
    }
  }
  if (bad.length > 0) {
    throw new Stop(['Someone else changed this. Nothing was read.', ...bad.slice(0, 20).map(quoteName)].join('\n'));
  }

  if (!(await onGitHub(desk, 'HEAD'))) {
    throw new Stop("The folder holds commits that aren't on GitHub.");
  }

  await git(desk, 'merge', '--ff-only', 'origin/main');
  return memory.commit;
}
