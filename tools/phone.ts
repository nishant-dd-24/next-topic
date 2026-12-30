// The weekly step on the laptop. Node runs it directly: node tools/phone.ts publish
// It reads and writes the private data repository. Its place stands in a settings file outside every repository.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { deviceClock } from '../src/io/clock.ts';
import { quote, Stop } from './laptop/look.ts';
import type { Desk, Settings } from './laptop/look.ts';
import { notes } from './laptop/notes.ts';
import { begin, check, publish } from './laptop/publish.ts';
import { settle } from './laptop/settle.ts';
import type { SettleInput } from './laptop/settle.ts';

export type Command = { do: 'begin' | 'check' | 'publish' | 'notes' } | { do: 'settle'; input: SettleInput };

const CODE_RE = /^[2-9a-hjkmnp-z]{6}$/;
const MARKS_RE = /^(?:[1-9][+\-x?])(?: [1-9][+\-x?])*$/;
const USAGE = [
  'Usage:',
  'node tools/phone.ts begin',
  'node tools/phone.ts check',
  'node tools/phone.ts publish',
  'node tools/phone.ts notes',
  "node tools/phone.ts settle CODE 'N=VERDICT' ['N=VERDICT' …] --why 'SOURCE' [--statement]",
].join('\n');

const settingsShape = z.object({
  data: z.string().startsWith('/'),
  syllabus: z.string().startsWith('/'),
  dates: z.array(z.string().min(1)).min(1),
});

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function readSettings(path: string): Settings {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error: unknown) {
    if (isEnoent(error)) throw new Stop(`${path} is missing. INSTALL.md says what stands in it.`);
    throw error;
  }
  let data: unknown;
  try {
    data = JSON.parse(raw) as unknown;
  } catch (error: unknown) {
    if (error instanceof SyntaxError) throw new Stop(`${path} can't be read (JSON). INSTALL.md says what stands in it.`);
    throw error;
  }
  const parsed = settingsShape.safeParse(data);
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.path[0];
    const field = first === undefined ? 'file' : String(first);
    throw new Stop(`${path} can't be read (${field}). INSTALL.md says what stands in it.`);
  }
  return parsed.data;
}

function choose(question: string, answers: readonly string[]): Promise<string> {
  const listed = [quote(question), ...answers.map((answer, index) => `${String(index + 1)}. ${quote(answer)}`)];
  if (!process.stdin.isTTY) {
    return Promise.reject(
      new Stop(
        [...listed, 'Only the owner can answer that. Run this in your own terminal: node tools/phone.ts publish'].join(
          '\n',
        ),
      ),
    );
  }
  for (const line of listed) console.log(line);
  return new Promise((resolve, reject) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let done = false;
    const ask = (): void => {
      rl.question('Number: ', (raw) => {
        const trimmed = raw.trim();
        if (/^[1-9]\d*$/.test(trimmed)) {
          const picked = answers[Number(trimmed) - 1];
          if (picked !== undefined) {
            done = true;
            rl.close();
            resolve(picked);
            return;
          }
        }
        ask();
      });
    };
    rl.once('close', () => {
      if (!done) reject(new Stop('Nothing was published.'));
    });
    ask();
  });
}

/** Reads the words after "node tools/phone.ts". A Stop with the list of commands when they make no sense. */
export function readCommand(words: readonly string[]): Command {
  const first = words[0];
  if (first === 'begin' || first === 'check' || first === 'publish' || first === 'notes') {
    if (words.length !== 1) throw new Stop(USAGE);
    return { do: first };
  }
  if (first !== 'settle' || words.length < 2) throw new Stop(USAGE);

  const code = words[1];
  if (code === undefined || !CODE_RE.test(code)) throw new Stop(USAGE);

  let statement = false;
  let why: string | null = null;
  const verdicts: Record<number, string> = {};
  const seen = new Set<number>();

  for (let i = 2; i < words.length; i++) {
    const word = words[i];
    if (word === undefined) throw new Stop(USAGE);
    if (word === '--statement') {
      if (statement) throw new Stop(USAGE);
      statement = true;
      continue;
    }
    if (word === '--why') {
      if (why !== null || i + 1 >= words.length) throw new Stop(USAGE);
      const next = words[i + 1];
      if (next === undefined) throw new Stop(USAGE);
      why = next;
      i += 1;
      continue;
    }
    const eq = word.indexOf('=');
    if (eq === -1) throw new Stop(USAGE);
    const numText = word.slice(0, eq);
    const verdict = word.slice(eq + 1);
    if (!/^[1-9]\d{0,3}$/.test(numText)) throw new Stop(USAGE);
    const n = Number(numText);
    if (n < 1 || n > 5000 || seen.has(n)) throw new Stop(USAGE);
    seen.add(n);
    verdicts[n] = verdict;
  }

  if (why === null || seen.size === 0) throw new Stop(USAGE);
  const what: 'answer' | 'statement' = statement ? 'statement' : 'answer';
  for (const verdict of Object.values(verdicts)) {
    if (what === 'statement') {
      if (verdict !== 'right' && verdict !== 'not yet') throw new Stop(USAGE);
    } else if (
      verdict !== 'right' &&
      verdict !== 'not yet' &&
      verdict !== 'void' &&
      !(verdict.length <= 40 && MARKS_RE.test(verdict))
    ) {
      throw new Stop(USAGE);
    }
  }

  return { do: 'settle', input: { lesson: code, what, verdicts, why } };
}

async function main(): Promise<void> {
  const command = readCommand(process.argv.slice(2));
  const folder = join(homedir(), '.config', 'next-topic');
  const settings = readSettings(join(folder, 'phone.json'));
  const desk: Desk = {
    settings,
    memory: folder,
    clock: deviceClock,
    print: console.log,
    choose,
  };
  switch (command.do) {
    case 'begin':
      await begin(desk);
      break;
    case 'check': {
      const ok = await check(desk);
      if (!ok) process.exitCode = 1;
      break;
    }
    case 'publish':
      await publish(desk);
      break;
    case 'notes':
      await notes(desk);
      break;
    case 'settle':
      await settle(desk, command.input);
      break;
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    if (error instanceof Stop) {
      console.log(error.message);
    } else if (error instanceof Error) {
      console.log(`${error.name}: ${error.message}`);
    } else {
      console.log(String(error));
    }
    process.exitCode = 1;
  });
}
