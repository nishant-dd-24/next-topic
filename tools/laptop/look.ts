// The laptop's script, part 1: Git, and looking at what came in before anything is read.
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

/** Text from outside for the terminal: every line begins with > */
export function quote(text: string, max = 600): string {
  throw new Error('STEP 27a: write this' + text + String(max));
}
/** The name of a file from outside for the terminal */
export function quoteName(name: string): string {
  throw new Error('STEP 27a: write this' + name);
}
/** Runs Git in the data folder. Never throws because Git refused. */
export async function runGit(desk: Desk, ...args: string[]): Promise<GitResult> {
  await Promise.resolve();
  throw new Error('STEP 27a: write this' + desk.memory + args.join());
}
/** The line in which Git says why, quoted */
export function gitSays(result: GitResult): string {
  throw new Error('STEP 27a: write this' + result.err);
}
/** What Git prints. A Stop when Git refuses. */
export async function git(desk: Desk, ...args: string[]): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 27a: write this' + desk.memory + args.join());
}
export function readMemory(desk: Desk): Memory {
  throw new Error('STEP 27a: write this' + desk.memory);
}
export function remember(desk: Desk, memory: Memory): void {
  throw new Error('STEP 27a: write this' + desk.memory + memory.commit);
}
/** Is this commit in origin/main? */
export async function onGitHub(desk: Desk, commit: string): Promise<boolean> {
  await Promise.resolve();
  throw new Error('STEP 27a: write this' + desk.memory + commit);
}
/** A file under data, or null if there is none */
export function readText(desk: Desk, path: string): string | null {
  throw new Error('STEP 27a: write this' + desk.memory + path);
}
/** Writes a file under data and the folders it needs. null deletes it. */
export function writeText(desk: Desk, path: string, text: string | null): void {
  throw new Error('STEP 27a: write this' + desk.memory + path + String(text));
}
/** Makes a publish that hasn't arrived undone: its commit, and the files it wrote. */
export async function takeBack(desk: Desk, memory: Memory): Promise<Memory> {
  await Promise.resolve();
  throw new Error('STEP 27a: write this' + desk.memory + memory.commit);
}
/** Checks everything that came in, then takes it into the folder. Gives back the commit published last. */
export async function look(desk: Desk): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 27a: write this' + desk.memory);
}
