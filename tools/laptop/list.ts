// The laptop's script, part 2: reads the list and the lessons, and collects everything that is wrong.
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { z } from 'zod';
import type { ErrorCode } from '../../src/core/errors.ts';
import { baseCode } from '../../src/core/ids.ts';
import { presentName } from '../../src/core/list.ts';
import { readCheckerTest, readEntry, readHistory, readList, readSettled, readTutorTest } from '../../src/core/schema.ts';
import type { Read } from '../../src/core/schema.ts';
import { MAX_BLOCK, cleanText } from '../../src/core/text.ts';
import { daysBetween, isDay } from '../../src/core/time.ts';
import { readOrder, readTopicFile } from '../../src/core/topicfile.ts';
import type { TopicFile } from '../../src/core/topicfile.ts';
import type { TutorTest } from '../../src/core/tryout.ts';
import type { Entry, ListFile, SettledEntry, SyllabusRow, Topic } from '../../src/core/types.ts';
import { git, quoteName, readText } from './look.ts';
import type { Desk } from './look.ts';

export interface Ground {
  /** Each one says the file and what is wrong. Not empty: nothing may be published. */
  problems: string[];
  /** Worth a look, but no reason to stop */
  notices: string[];
  /** app.json as it was published last. null before the first time */
  published: ListFile | null;
  /** The lines of order.txt: ids under their present names, and own words */
  order: string[];
  /** The topic files, by id */
  files: Map<string, TopicFile>;
  /** The topics of the syllabus table */
  rows: SyllabusRow[];
  /** What the command for the dates gave */
  confirmed: ListFile['confirmed'];
  rules: string;
  draft: string;
  look: string;
  settled: SettledEntry[];
  tutor: TutorTest | null;
  /** Every old name, leading straight to the present one */
  renamed: Record<string, string>;
  /** Every lesson file that can be read. old: publish has worked it in already */
  entries: Entry[];
  /** Files under lessons/ that can't be read, each with the reason */
  left_out: string[];
}

const ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const NEW_CODE_RE = /^new-[2-9a-hjkmnp-z]{6}$/;
const TOPIC_FILE_RE = /^topics\/[a-z0-9.-]+\.md$/;
const HISTORY_FILE_RE = /^history\/\d{4}-\d{2}\.json$/;
const LIST_FILES = new Set([
  'app.json',
  'syllabus.json',
  'settled.json',
  'order.txt',
  'rules.txt',
  'draft.txt',
  'look.txt',
  'try-the-tutor.json',
  'try-the-checker.json',
]);
const MAX_OWN_WORDS = 120;
const DATES_PROBLEM = 'dates: the command in phone.json gave no usable answer';
const DATES_TIMEOUT_MS = 60_000;

const idSchema = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/).max(80);
const daySchema = z.string().refine(isDay);
const datesShape = z.record(
  idSchema,
  z
    .object({
      on: daySchema,
      due: daySchema,
      met: z.boolean(),
    })
    .refine((value) => daysBetween(value.on, value.due) >= 0),
);

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function formatReadError(problem: ErrorCode, detail: string): string {
  return detail === '' ? problem : `${problem} ${detail}`;
}

function isAllowedListName(name: string): boolean {
  return LIST_FILES.has(name) || TOPIC_FILE_RE.test(name) || HISTORY_FILE_RE.test(name);
}

function listFiles(root: string, folder: string): string[] {
  const dir = join(root, folder);
  try {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      .sort(compareText);
  } catch (error: unknown) {
    if (isEnoent(error)) return [];
    throw error;
  }
}

function readBlock(desk: Desk, name: string, problems: string[]): string {
  const raw = readText(desk, `list/${name}`);
  if (raw === null) {
    problems.push(`${name}: is empty`);
    return '';
  }
  const cleaned = cleanText(raw);
  if (cleaned.trim() === '') {
    problems.push(`${name}: is empty`);
    return '';
  }
  if (cleaned.length > MAX_BLOCK) {
    problems.push(`${name}: is longer than 20,000 characters`);
  }
  return cleaned;
}

function readCheckedJson<T>(
  desk: Desk,
  name: string,
  reader: (content: string) => Read<T>,
  problems: string[],
): T | null {
  const raw = readText(desk, `list/${name}`);
  if (raw === null) {
    problems.push(`${name}: is missing`);
    return null;
  }
  const result = reader(raw);
  if (!result.ok) {
    problems.push(`${name}: can't be read (${formatReadError(result.problem, result.detail)})`);
    return null;
  }
  return result.value;
}

function subjectOf(id: string, titles: ReadonlyMap<string, string>): string {
  let parent = id;
  for (;;) {
    const dot = parent.lastIndexOf('.');
    if (dot === -1) return '';
    parent = parent.slice(0, dot);
    const title = titles.get(parent);
    if (title !== undefined) return title;
  }
}

function readSyllabusTable(desk: Desk, problems: string[]): SyllabusRow[] {
  let raw: string;
  try {
    raw = readFileSync(desk.settings.syllabus, 'utf8');
  } catch (error: unknown) {
    problems.push(isEnoent(error) ? 'syllabus: is missing' : "syllabus: can't be read");
    return [];
  }
  const lines = cleanText(raw)
    .split('\n')
    .filter((line) => line.trim() !== '');
  if (lines.length === 0) {
    problems.push('syllabus: is empty');
    return [];
  }
  const header = (lines[0] ?? '').split('\t').map((col) => col.trim());
  const idIdx = header.indexOf('id');
  const kindIdx = header.indexOf('kind');
  const titleIdx = header.indexOf('title');
  const needsIdx = header.indexOf('needs');
  const missing: string[] = [];
  if (idIdx === -1) missing.push('id');
  if (kindIdx === -1) missing.push('kind');
  if (titleIdx === -1) missing.push('title');
  if (needsIdx === -1) missing.push('needs');
  if (missing.length > 0) {
    problems.push(`syllabus: missing column${missing.length === 1 ? '' : 's'} ${missing.join(', ')}`);
    return [];
  }

  const parsedRows: { id: string; kind: string; title: string; needs: string[] }[] = [];
  const titles = new Map<string, string>();
  for (let i = 1; i < lines.length; i++) {
    const cols = (lines[i] ?? '').split('\t');
    const id = (cols[idIdx] ?? '').trim();
    const kind = (cols[kindIdx] ?? '').trim();
    const title = (cols[titleIdx] ?? '').trim();
    const needsRaw = (cols[needsIdx] ?? '').trim();
    if (id !== '') titles.set(id, title);
    const needs = needsRaw === '' ? [] : needsRaw.split(/\s+/).filter((item) => item !== '');
    parsedRows.push({ id, kind, title, needs });
  }

  const rows: SyllabusRow[] = [];
  for (const row of parsedRows) {
    if (row.kind !== 'topic') continue;
    rows.push([row.id, row.title, subjectOf(row.id, titles), row.needs]);
  }
  return rows;
}

async function runDates(desk: Desk, problems: string[]): Promise<ListFile['confirmed']> {
  const [program, ...args] = desk.settings.dates;
  if (program === undefined || program === '') {
    problems.push(DATES_PROBLEM);
    return {};
  }
  const stdout = await new Promise<string | null>((resolve) => {
    try {
      execFile(
        program,
        args,
        { encoding: 'utf8', timeout: DATES_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
        (error, out) => {
          if (error !== null) {
            resolve(null);
            return;
          }
          resolve(out);
        },
      );
    } catch {
      resolve(null);
    }
  });
  if (stdout === null) {
    problems.push(DATES_PROBLEM);
    return {};
  }
  let data: unknown;
  try {
    data = JSON.parse(stdout) as unknown;
  } catch {
    problems.push(DATES_PROBLEM);
    return {};
  }
  const parsed = datesShape.safeParse(data);
  if (!parsed.success) {
    problems.push(DATES_PROBLEM);
    return {};
  }
  return parsed.data;
}

/** Has this line of order.txt the form of an id, and not of own words? */
export function looksLikeId(line: string): boolean {
  return (ID_RE.test(line) && line.includes('.')) || NEW_CODE_RE.test(line);
}

/** Reads everything. commit: the one published last. */
export async function readGround(desk: Desk, commit: string): Promise<Ground> {
  const problems: string[] = [];
  const notices: string[] = [];
  const now = desk.clock.now();

  // 1. Names
  const listNames = listFiles(desk.settings.data, 'list');
  const topicEntries: { rel: string; fileId: string; text: string }[] = [];
  for (const name of listNames) {
    if (!isAllowedListName(name)) {
      problems.push(`a file that doesn't belong into list/:\n${quoteName(name)}`);
      continue;
    }
    if (TOPIC_FILE_RE.test(name)) {
      const fileId = name.slice('topics/'.length, -'.md'.length);
      const text = readText(desk, `list/${name}`) ?? '';
      topicEntries.push({ rel: name, fileId, text });
    }
  }

  // 2. What was published, read from Git
  const tree = await git(desk, 'ls-tree', '-r', '-z', '--name-only', commit, 'list/');
  const committedPaths = tree.split('\0').filter((path) => path !== '');
  let published: ListFile | null = null;
  if (committedPaths.includes('list/app.json')) {
    const rawApp = await git(desk, 'show', `${commit}:list/app.json`);
    const appRead = readList(rawApp);
    if (appRead.ok) {
      published = appRead.value;
    } else {
      problems.push(`the published app.json can't be read (${formatReadError(appRead.problem, appRead.detail)})`);
    }
  }
  const oldPaths = new Set<string>();
  for (const path of committedPaths) {
    if (!path.startsWith('list/history/')) continue;
    const rawHistory = await git(desk, 'show', `${commit}:${path}`);
    const histRead = readHistory(rawHistory, now);
    if (histRead.ok) {
      for (const donePath of histRead.value.done) oldPaths.add(donePath);
    } else {
      problems.push(`the published ${path.slice('list/'.length)} can't be read (${formatReadError(histRead.problem, histRead.detail)})`);
    }
  }

  // 3. Texts
  const rules = readBlock(desk, 'rules.txt', problems);
  const draft = readBlock(desk, 'draft.txt', problems);
  const look = readBlock(desk, 'look.txt', problems);

  // 4. settled.json, try-the-tutor.json, try-the-checker.json
  const settledFile = readCheckedJson(desk, 'settled.json', readSettled, problems);
  const settled: SettledEntry[] = settledFile?.settled ?? [];
  const tutor = readCheckedJson(desk, 'try-the-tutor.json', readTutorTest, problems);
  readCheckedJson(desk, 'try-the-checker.json', readCheckerTest, problems);

  // 5. The syllabus table
  const rows = readSyllabusTable(desk, problems);
  const syllabusIds = new Set(rows.map((row) => row[0]));

  // 6. The dates
  const confirmed = await runDates(desk, problems);

  // 7. Names that changed (renamed)
  const presentIds = new Set(topicEntries.map((entry) => entry.fileId));
  const rawRenamed: Record<string, string> = { ...(published?.renamed ?? {}) };
  for (const entry of topicEntries) {
    const peek = await readTopicFile(entry.text, null);
    if (peek.value === null || peek.value.formerly === null) continue;
    const oldName = peek.value.formerly;
    const targetId = peek.value.topic.id;
    if (oldName === targetId || presentIds.has(oldName)) {
      problems.push(`${entry.rel}: "formerly:" names ${oldName}, which is already a topic file`);
      continue;
    }
    const existing = Object.hasOwn(rawRenamed, oldName) ? rawRenamed[oldName] : undefined;
    if (existing !== undefined && existing !== targetId) {
      problems.push(`${entry.rel}: "formerly:" ${oldName} already leads to ${existing}`);
      continue;
    }
    rawRenamed[oldName] = targetId;
  }
  const renamed: Record<string, string> = {};
  for (const oldName of Object.keys(rawRenamed)) {
    renamed[oldName] = presentName(oldName, rawRenamed);
  }

  // 8. The topic files
  const beforeByPresentName = new Map<string, Topic>();
  if (published !== null) {
    for (const topic of published.topics) {
      beforeByPresentName.set(presentName(topic.id, renamed), topic);
    }
  }
  const files = new Map<string, TopicFile>();
  for (const entry of topicEntries) {
    const before = beforeByPresentName.get(entry.fileId) ?? null;
    const checked = await readTopicFile(entry.text, before);
    for (const problem of checked.problems) {
      problems.push(`${entry.rel}: ${problem}`);
    }
    for (const notice of checked.notices) {
      notices.push(`${entry.rel}: ${notice}`);
    }
    if (checked.value === null) continue;
    const topicFile = checked.value;
    if (topicFile.topic.id !== entry.fileId) {
      problems.push(`${entry.rel}: must be called ${topicFile.topic.id}.md`);
    }
    if (topicFile.topic.checked && topicFile.topic.parts.length === 0) {
      problems.push(`${entry.rel}: "checked:" has a date, but there are no questions`);
    }
    for (const need of topicFile.topic.needs) {
      const target = presentName(need, renamed);
      if (!presentIds.has(target) && !syllabusIds.has(target)) {
        notices.push(`${entry.rel}: "needs:" names ${need}, and there is no such topic`);
      }
    }
    files.set(topicFile.topic.id, topicFile);
  }

  // 9. order.txt
  const order: string[] = [];
  const rawOrder = readText(desk, 'list/order.txt');
  if (rawOrder === null) {
    problems.push('order.txt: is missing');
  } else {
    const parsedOrder = readOrder(rawOrder);
    for (const problem of parsedOrder.problems) {
      problems.push(`order.txt: ${problem}`);
    }
    if (parsedOrder.value !== null) {
      const publishedWithQuestions = new Set<string>();
      if (published !== null) {
        for (const topic of published.topics) {
          if (topic.parts.length > 0) {
            publishedWithQuestions.add(presentName(topic.id, renamed));
          }
        }
      }
      const seenOrder = new Set<string>();
      for (const rawLine of parsedOrder.value) {
        const line = presentName(rawLine, renamed);
        if (seenOrder.has(line)) {
          problems.push(`order.txt: ${line} stands here twice, once under an old name`);
          continue;
        }
        seenOrder.add(line);
        order.push(line);
        if (presentIds.has(line)) continue;
        if (publishedWithQuestions.has(line)) {
          problems.push(`order.txt: ${line} is on the list, but topics/${line}.md is gone`);
        } else if (syllabusIds.has(line)) {
          continue;
        } else if (looksLikeId(line)) {
          problems.push(`order.txt: ${line} names no topic`);
        } else if (line.length > MAX_OWN_WORDS) {
          problems.push(`order.txt: "${line.slice(0, 40)}…" is longer than 120 characters`);
        }
      }
    }
  }

  // 10. The lessons
  const entries: Entry[] = [];
  const left_out: string[] = [];
  const lessonNames = listFiles(desk.settings.data, 'lessons');
  for (const rel of lessonNames) {
    const path = rel.endsWith('.json') ? rel.slice(0, -'.json'.length) : rel;
    const old = oldPaths.has(path);
    const text = readText(desk, `lessons/${rel}`) ?? '';
    const result = readEntry(path, text, now, old);
    if (result.ok) {
      entries.push(result.value);
      continue;
    }
    const why = formatReadError(result.problem, result.detail);
    if (old) {
      problems.push(`lessons/${rel}: was read before and can't be read now (${why})`);
    } else {
      left_out.push(`${path} (${why})`);
    }
  }

  // 11. Answers that exist twice
  const seenAnswers = new Map<string, string>();
  const oldLessons = entries.filter((entry) => entry.old && entry.file.kind === 'lesson');
  const newLessons = entries.filter((entry) => !entry.old && entry.file.kind === 'lesson');
  for (const entry of oldLessons) {
    if (entry.file.kind !== 'lesson') continue;
    const base = baseCode(entry.file.code);
    for (const turn of entry.file.turns) {
      const key = `${base}#${String(turn.n)}`;
      if (!seenAnswers.has(key)) {
        seenAnswers.set(key, entry.path);
      }
    }
  }
  for (const entry of newLessons) {
    if (entry.file.kind !== 'lesson') continue;
    const base = baseCode(entry.file.code);
    for (const turn of entry.file.turns) {
      const key = `${base}#${String(turn.n)}`;
      const other = seenAnswers.get(key);
      if (other !== undefined) {
        notices.push(`${entry.path}: answer ${String(turn.n)} of ${base} is in ${other} already`);
      } else {
        seenAnswers.set(key, entry.path);
      }
    }
  }

  return {
    problems,
    notices,
    published,
    order,
    files,
    rows,
    confirmed,
    rules,
    draft,
    look,
    settled,
    tutor,
    renamed,
    entries,
    left_out,
  };
}
