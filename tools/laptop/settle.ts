// The laptop's script, part 5: keeps a verdict of the laptop, and lets Try the tutor learn from it.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { baseCode } from '../../src/core/ids.ts';
import { readSettled, readTutorTest } from '../../src/core/schema.ts';
import { cleanText } from '../../src/core/text.ts';
import type { TutorAnswer, TutorTest } from '../../src/core/tryout.ts';
import type { SettledEntry, Turn, Verdict } from '../../src/core/types.ts';
import { stampNow } from '../../src/io/clock.ts';
import { readText, Stop, writeText } from './look.ts';
import type { Desk } from './look.ts';
import { keyPoints, questionOf, readLessons } from './notes.ts';

export interface SettleInput {
  lesson: string; // k3f9wt
  what: 'answer' | 'statement';
  /** Number of the answer to marks such as "1+ 2-", or to right, not yet, void */
  verdicts: Record<number, string>;
  why: string;
}

const SETTLED_PATH = 'list/settled.json';
const TUTOR_PATH = 'list/try-the-tutor.json';

function jsonText(value: unknown): string {
  return JSON.stringify(value) + '\n';
}

function isRightMarks(marks: string): boolean {
  const parts = marks.split(' ');
  return parts.length > 0 && parts.every((part) => /^[1-9]\+$/.test(part));
}

function isFromLesson(id: string): boolean {
  return id.includes('.');
}

function marksExample(count: number): string {
  return Array.from({ length: count }, (_, i) => `${String(i + 1)}+`).join(' ');
}

function parseOrderedMarks(raw: string, count: number): { marks: string; verdict: 'right' | 'not yet' } | null {
  const tokens = raw.split(' ');
  if (tokens.length !== count) return null;
  let allPlus = true;
  for (let i = 0; i < count; i++) {
    const token = tokens[i];
    if (token === undefined) return null;
    const match = /^([1-9])([+\-x?])$/.exec(token);
    if (match === null || Number(match[1]) !== i + 1) return null;
    if (match[2] !== '+') allPlus = false;
  }
  return { marks: tokens.join(' '), verdict: allPlus ? 'right' : 'not yet' };
}

function readPreparedTutorTest(): TutorTest {
  const raw = readFileSync(new URL('../../data/try-the-tutor.json', import.meta.url), 'utf8');
  const parsed = readTutorTest(raw);
  if (!parsed.ok) {
    throw new Stop(`data/try-the-tutor.json can't be read (${parsed.problem} ${parsed.detail}).`);
  }
  return parsed.value;
}

/** The test after a verdict. example: an answer that the tutor judged wrongly. null: the tutor was right, so an earlier example with this id goes. */
export function learn(test: TutorTest, prepared: TutorTest, example: TutorAnswer | null, id: string): TutorTest {
  if (example === null) {
    const index = test.answers.findIndex((answer) => answer.id === id);
    if (index === -1) return test;
    const existing = test.answers[index];
    if (existing === undefined) return test;
    const kind = isRightMarks(existing.marks);
    const ids = new Set(test.answers.map((answer) => answer.id));
    const replacement = prepared.answers.find(
      (answer) => !isFromLesson(answer.id) && isRightMarks(answer.marks) === kind && !ids.has(answer.id),
    );
    if (replacement === undefined) return test;
    return {
      v: 1,
      answers: test.answers.map((answer, i) => (i === index ? replacement : answer)),
    };
  }

  const kind = isRightMarks(example.marks);
  let removeIndex = test.answers.findIndex((answer) => answer.id === id);
  if (removeIndex === -1) {
    removeIndex = test.answers.findIndex((answer) => !isFromLesson(answer.id) && isRightMarks(answer.marks) === kind);
  }
  if (removeIndex === -1) {
    removeIndex = test.answers.findIndex((answer) => isRightMarks(answer.marks) === kind);
  }
  if (removeIndex === -1) return test;

  return {
    v: 1,
    answers: [...test.answers.slice(0, removeIndex), ...test.answers.slice(removeIndex + 1), example],
  };
}

/** Adds to list/settled.json. Goes out with the next publish. */
export async function settle(desk: Desk, input: SettleInput): Promise<void> {
  const why = cleanText(input.why).trim();
  if (why.length < 1 || why.length > 400) {
    throw new Stop("Say why, in 1 to 400 characters: --why 'SOURCE'");
  }

  const pairs = Object.entries(input.verdicts)
    .map(([key, value]) => [Number(key), value] as const)
    .sort((a, b) => a[0] - b[0]);
  if (pairs.length === 0) {
    throw new Stop('Give at least one verdict.');
  }

  const { topics, lessons } = await readLessons(desk);
  const base = baseCode(input.lesson);
  const matching = lessons.filter((entry) => baseCode(entry.file.code) === base);
  if (matching.length === 0) {
    throw new Stop(`There is no lesson ${input.lesson}.`);
  }

  const turnByN = new Map<number, Turn>();
  for (const { file } of matching) {
    for (const turn of file.turns) {
      turnByN.set(turn.n, turn);
    }
  }

  const checked: { n: number; turn: Turn; verdict: Verdict; marks?: string }[] = [];
  for (const [n, rawValue] of pairs) {
    const turn = turnByN.get(n);
    if (turn === undefined) {
      throw new Stop(`Lesson ${input.lesson} has no answer ${String(n)}.`);
    }
    const raw = rawValue.trim();

    if (input.what === 'statement') {
      if (raw !== 'right' && raw !== 'not yet') {
        throw new Stop(`Settle statement ${String(n)} with right or 'not yet'.`);
      }
      checked.push({ n, turn, verdict: raw });
      continue;
    }

    if (raw === 'void') {
      checked.push({ n, turn, verdict: 'void' });
      continue;
    }

    const points = keyPoints(topics, turn);
    if (points !== null) {
      const parsed = parseOrderedMarks(raw, points.length);
      if (parsed === null) {
        throw new Stop(
          `Answer ${String(n)} has ${String(points.length)} key points. Give one mark for each: ${marksExample(points.length)}`,
        );
      }
      checked.push({ n, turn, verdict: parsed.verdict, marks: parsed.marks });
    } else {
      if (raw !== 'right' && raw !== 'not yet') {
        throw new Stop(`Answer ${String(n)} has no key points. Settle it with right, 'not yet' or void.`);
      }
      checked.push({ n, turn, verdict: raw });
    }
  }

  const settledRaw = readText(desk, SETTLED_PATH);
  if (settledRaw === null) throw new Stop(`${SETTLED_PATH} is missing.`);
  const settledRead = readSettled(settledRaw);
  if (!settledRead.ok) throw new Stop(`${SETTLED_PATH} can't be read (${settledRead.problem} ${settledRead.detail}).`);

  const tutorRaw = readText(desk, TUTOR_PATH);
  if (tutorRaw === null) throw new Stop(`${TUTOR_PATH} is missing.`);
  const tutorRead = readTutorTest(tutorRaw);
  if (!tutorRead.ok) throw new Stop(`${TUTOR_PATH} can't be read (${tutorRead.problem} ${tutorRead.detail}).`);

  const at = stampNow(desk.clock);
  const added: SettledEntry[] = [];
  let nextTutor = tutorRead.value;
  let prepared: TutorTest | null = null;

  for (const item of checked) {
    const entry: SettledEntry = {
      at,
      lesson: base,
      n: item.n,
      what: input.what,
      verdict: item.verdict,
      by: 'laptop',
      why,
    };
    if (item.marks !== undefined) entry.marks = item.marks;
    added.push(entry);

    const turn = item.turn;
    if (
      input.what !== 'answer' ||
      turn.judged_by !== 'tutor' ||
      (turn.result !== 'right' && turn.result !== 'not yet') ||
      (turn.try !== 1 && turn.try !== 2) ||
      turn.key_id === undefined ||
      turn.said === undefined ||
      turn.said.trim() === ''
    ) {
      continue;
    }

    const question = questionOf(topics, turn.key_id);
    if (question === null) continue;

    prepared ??= readPreparedTutorTest();
    const exampleId = `${base}.${String(turn.n)}`;
    const example: TutorAnswer | null =
      item.marks !== undefined && item.verdict !== turn.result
        ? {
            id: exampleId,
            key_id: question.key_id,
            question: question.ask,
            key: [...question.key],
            hide: [...question.hide],
            hint: question.hint,
            try: turn.try,
            said: turn.said,
            marks: item.marks,
            nearly_right: true,
          }
        : null;
    nextTutor = learn(nextTutor, prepared, example, exampleId);
  }

  const nextSettledText = jsonText({ v: 1, settled: [...settledRead.value.settled, ...added] });
  const settledBack = readSettled(nextSettledText);
  if (!settledBack.ok) {
    throw new Stop(`${SETTLED_PATH} can't be read back (${settledBack.problem} ${settledBack.detail}). Nothing was written.`);
  }

  const tutorChanged = !isDeepStrictEqual(nextTutor, tutorRead.value);
  const nextTutorText = jsonText(nextTutor);
  const tutorBack = readTutorTest(nextTutorText);
  if (!tutorBack.ok) {
    throw new Stop(`${TUTOR_PATH} can't be read back (${tutorBack.problem} ${tutorBack.detail}). Nothing was written.`);
  }

  writeText(desk, SETTLED_PATH, nextSettledText);
  if (tutorChanged) {
    writeText(desk, TUTOR_PATH, nextTutorText);
  }

  const noun = added.length === 1 ? 'verdict' : 'verdicts';
  desk.print(`Noted ${String(added.length)} ${noun}. They go out with the next publish.`);
}
