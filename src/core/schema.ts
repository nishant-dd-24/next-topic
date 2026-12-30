// The gate for every file that comes from the repository. Part of the plan: never change this file.
import { z } from 'zod';
import type { ErrorCode } from './errors.ts';
import { cleanText } from './text.ts';
import { isDay, isStamp, momentOf } from './time.ts';
import type { CheckerTest, TutorTest } from './tryout.ts';
import type { AnyFile, Entry, HistoryFile, ListFile, SettledFile, SyllabusFile } from './types.ts';

export const MAX_FILE = 2_000_000;
const DAY_MS = 86_400_000;

const text = (max: number) => z.string().max(max).transform(cleanText);
const id = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/).max(80);
const code = z.string().regex(/^[2-9a-hjkmnp-z]{6}$/);
const partCode = z.string().regex(/^[2-9a-hjkmnp-z]{6}-[1-9][0-9]{0,2}$/);
const keyId = z.string().regex(/^[0-9a-f]{6}$/);
const point = z.string().regex(/^[0-9a-f]{6}\.[1-9]$/);
const stamp = z.string().refine(isStamp);
const day = z.string().refine(isDay);
const level = z.enum(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
const model = z.object({ model: text(120), thinking: level });
const count = z.number().int().min(0).max(1_000_000_000);
const money = z.number().min(0).max(100_000);
const marks = z.string().regex(/^(?:[1-9][+\-x?])(?: [1-9][+\-x?])*$/).max(40);

const used = z.partialRecord(
  z.enum(['teach', 'again', 'look', 'draft', 'test']),
  z.object({ in: count, out: count, usd: money, estimated: z.boolean() }),
);

const question = z.object({
  ask: text(500),
  key: z.array(text(200)).min(1).max(6),
  key_id: keyId,
  was: z.record(keyId, z.enum(['reworded', 'wrong'])),
  hide: z.array(text(80)).max(12),
  hint: text(300),
});
const part = z.object({ name: text(120), first: question, then: question });
const topic = z.object({
  id,
  title: text(120),
  subject: text(120),
  needs: z.array(id).max(40),
  checked: z.boolean(),
  parts: z.array(part).max(12),
});

const turn = z.object({
  n: z.number().int().min(1).max(5000),
  at: stamp,
  asked: text(4000).optional(),
  said: text(2000).optional(),
  reply: text(8000).optional(),
  about: text(120).optional(),
  question: z.enum(['first', 'then', 'again', 'own', 'topic']),
  key_id: keyId.optional(),
  points: z.array(point).max(12).optional(),
  try: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  marks: marks.optional(),
  result: z.enum(['right', 'not yet', 'explained', 'said back', 'unclear', 'question', 'objection', 'skipped', 'got it', 'shaky', 'pasted']),
  then_shown: z.literal('hint').optional(),
  judged_by: z.enum(['tutor', 'you']),
  asked_again: z.number().int().min(0).max(2).optional(),
  seems_wrong: z.boolean().optional(),
  chat_app: z.enum(['accepted', 'asked again', 'gave a hint', 'explained']).optional(),
  tutor: model.optional(),
});
const lesson = z.object({
  v: z.literal(1),
  kind: z.literal('lesson'),
  code: partCode,
  topic: id,
  where: z.enum(['app', 'memory', 'chatgpt']),
  day,
  from: stamp,
  to: stamp,
  tutor: model.optional(),
  turns: z.array(turn).max(400),
  stopped: text(400).optional(),
  back: z.enum(['pasted', 'tapped', 'never']).optional(),
  keys: z.array(keyId).max(30).optional(),
  pasted: text(20_000).optional(),
  used: used.optional(),
});
const look = z.object({
  v: z.literal(1),
  kind: z.literal('look'),
  code: z.string().regex(/^[2-9a-hjkmnp-z]{6}-[1-9][0-9]{0,2}-look$/),
  at: stamp,
  lesson: partCode,
  by: model,
  judged: z.array(z.object({ n: count, marks, sure: z.boolean(), why: text(400).optional() })).max(400),
  found: z
    .array(
      z.object({
        n: count,
        what: z.enum(['wrong', 'gave away']),
        quote: text(1000).optional(),
        better: text(1000).optional(),
        why: text(400).optional(),
        sure: z.boolean(),
      }),
    )
    .max(400),
  used: used.optional(),
});
const settled = z.object({
  at: stamp,
  lesson: code,
  n: count,
  what: z.enum(['answer', 'statement']),
  verdict: z.enum(['right', 'not yet', 'void', 'later']),
  marks: marks.optional(),
  by: z.enum(['you', 'laptop']),
  why: text(400).optional(),
});
const settle = settled.extend({ v: z.literal(1), kind: z.literal('settle'), code, by: z.literal('you') });
const before = id.nullable();
const words = z.object({ title: text(120).optional(), note: text(1000).optional(), before: before.optional() });
const head = { v: z.literal(1), kind: z.literal('change'), code, at: stamp };
const change = z.discriminatedUnion('do', [
  z.object({ ...head, do: z.literal('add'), topic: id, now: z.object({ title: text(120), note: text(1000), before }) }),
  z.object({ ...head, do: z.literal('edit'), topic: id, was: words, now: words }),
  z.object({ ...head, do: z.literal('move'), topic: id, was: z.object({ before }), now: z.object({ before }) }),
  z.object({ ...head, do: z.literal('later'), topic: id, until: day }),
  z.object({ ...head, do: z.literal('drop'), topic: id }),
  z.object({ ...head, do: z.literal('undo'), of: code }),
  z.object({ ...head, do: z.literal('service'), title: text(120), address: text(300) }),
  z.object({ ...head, do: z.literal('distrust'), model: text(120), role: z.enum(['teach', 'check']) }),
  z.object({ ...head, do: z.literal('trust'), model: text(120), role: z.enum(['teach', 'check']) }),
]);
const draft = z.object({
  v: z.literal(1),
  kind: z.literal('draft'),
  code,
  at: stamp,
  topic: id,
  by: model,
  parts: z.array(part).min(1).max(4).optional(),
  used: used.optional(),
});
const aModel = z.object({
  name: text(60),
  at: stamp,
  service: z.string().regex(/^[a-z0-9]{2,20}$/),
  model: z.string().regex(/^[A-Za-z0-9._:/-]{1,120}$/),
  mark: z.enum(['free', 'paid']),
  usd_per_million_in: money.optional(),
  usd_per_million_out: money.optional(),
  replies_a_day: z.number().int().min(1).max(100_000).nullable().optional(),
  resets: z.object({ at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), zone: z.string().regex(/^[A-Za-z_]+(?:\/[A-Za-z_+\-0-9]+){0,2}$/) }).optional(),
  levels: z.array(level).min(1).max(6),
  thinking: level,
  tried: z.object({ on: day, thinking: level.optional(), wait_ms: count.optional(), usd: money.optional(), wrong_accepted: count, right_refused: count, hidden_words: count }).nullable(),
  tried_check: z
    .array(z.object({ thinking: level, on: day, missed: count, false_alarms: count, gave_away_found: count, worst: count.optional(), passed: z.boolean() }))
    .max(12),
  removed: z.boolean().optional(),
});
const models = z.object({
  v: z.literal(1),
  kind: z.literal('models'),
  code,
  at: stamp,
  services: z.record(z.string().regex(/^[a-z0-9]{2,20}$/), z.object({ address: z.url().max(300), reports_cost: z.boolean() })),
  models: z.array(aModel).max(60),
  teach: z.array(text(60)).max(60),
  check: text(60).nullable(),
  limit_inr: z.number().min(0).max(100_000),
  inr_per_usd: z.number().min(1).max(10_000),
  used: used.optional(),
});
const anyFile = z.discriminatedUnion('kind', [lesson, look, settle, change, draft, models]);

const list = z.object({
  v: z.literal(1),
  built: stamp,
  rules: text(20_000),
  draft: text(20_000),
  look: text(20_000),
  order: z.array(id).max(2000),
  renamed: z.record(id, id),
  confirmed: z.record(id, z.object({ on: day, due: day, met: z.boolean() })),
  topics: z.array(topic).max(3000),
  own: z.record(id, z.object({ note: text(1000).optional(), added: stamp.optional(), hidden_until: day.optional(), dropped: z.literal(true).optional() })).optional(),
});
const syllabus = z.object({
  v: z.literal(1),
  topics: z.array(z.tuple([id, text(200), text(200), z.array(id).max(40)])).max(20_000),
});
const testResult = z.enum(['right', 'not yet', 'explained', 'unclear', 'question', 'objection', 'skipped']);
const tutorTest = z.object({
  v: z.literal(1),
  answers: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9.]{2,20}$/), key_id: keyId, question: text(500), key: z.array(text(200)).min(1).max(6), hide: z.array(text(80)).max(12),
        hint: text(300), try: z.union([z.literal(1), z.literal(2)]), said: text(2000), marks, nearly_right: z.boolean(),
      }),
    )
    .length(60),
});
const checkerTest = z.object({
  v: z.literal(1),
  lessons: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9]{2,20}$/),
        turns: z.array(z.object({
          n: count, asked: text(4000), said: text(2000), reply: text(8000), question: z.enum(['first', 'then']), key_id: keyId,
          try: z.union([z.literal(1), z.literal(2), z.literal(3)]), result: testResult,
        })).min(1).max(10),
        planted: z.array(z.object({ n: count, kind: z.enum(['accepted', 'refused', 'statement', 'gave away']), marks: marks.optional(), nearly_right: z.boolean().optional() })).max(20),
      }),
    )
    .length(16),
});
const settledFile = z.object({ v: z.literal(1), settled: z.array(settled).max(50_000) });

export type Read<T> = { ok: true; value: T } | { ok: false; problem: ErrorCode; detail: string };
const no = (problem: ErrorCode, detail: string): { ok: false; problem: ErrorCode; detail: string } => ({ ok: false, problem, detail });

function read<T>(shape: z.ZodType, raw: unknown): Read<T> {
  if (typeof raw !== 'object' || raw === null || !('v' in raw) || typeof raw.v !== 'number') return no('FILE_BROKEN', 'v');
  if (raw.v > 1) return no('FILE_NEWER', 'v ' + String(raw.v));
  const result = shape.safeParse(raw);
  // Only where it is wrong, never what stands there
  return result.success ? { ok: true, value: result.data as T } : no('FILE_BROKEN', result.error.issues[0]?.path.join('.') ?? '');
}
function parse(content: string): Read<unknown> {
  if (content.length > MAX_FILE * 8) return no('FILE_BROKEN', 'too long');
  try {
    return { ok: true, value: JSON.parse(content) as unknown };
  } catch {
    return no('FILE_BROKEN', 'JSON');
  }
}
function readAs<T>(shape: z.ZodType, content: string): Read<T> {
  const raw = parse(content);
  return raw.ok ? read<T>(shape, raw.value) : raw;
}
export const readList = (content: string): Read<ListFile> => readAs(list, content);
export const readSyllabus = (content: string): Read<SyllabusFile> => readAs(syllabus, content);
export const readSettled = (content: string): Read<SettledFile> => readAs(settledFile, content);
export const readTutorTest = (content: string): Read<TutorTest> => readAs(tutorTest, content);
export const readCheckerTest = (content: string): Read<CheckerTest> => readAs(checkerTest, content);

/** A path without lessons/ and without .json */
export const LESSON_PATH = /^(phone|laptop)\/(\d{4}-\d{2})\/(\d{2})-(\d{4})-([2-9a-hjkmnp-z]{6}(?:-[1-9][0-9]{0,2})?(?:-look)?)$/;

/** Checks one file under lessons/. path has no lessons/ and no .json. now is the present moment. */
export function readEntry(path: string, content: string, now: number, old = false): Read<Entry> {
  if (content.length > MAX_FILE) return no('FILE_BROKEN', 'too long');
  const raw = parse(content);
  return raw.ok ? checkEntry(path, raw.value, now, old) : raw;
}
export function checkEntry(path: string, raw: unknown, now: number, old: boolean): Read<Entry> {
  const place = LESSON_PATH.exec(path);
  if (place === null) return no('FILE_FOREIGN', 'name');
  const found = read<AnyFile>(anyFile, raw);
  if (!found.ok) return found;
  const file = found.value;
  if (file.code !== place[5]) return no('FILE_FOREIGN', 'code');
  const at = file.kind === 'lesson' ? file.from : file.at;
  if (at.slice(0, 7) !== place[2] || at.slice(8, 10) !== place[3]) return no('FILE_FOREIGN', 'date');
  if (momentOf(at) > now + DAY_MS) return no('FILE_FUTURE', at.slice(0, 10));
  return { ok: true, value: { path, file, old } };
}

/** Reads a month of history. A broken entry doesn't spoil the others. */
export function readHistory(content: string, now: number): Read<{ entries: Entry[]; done: string[]; left_out: number }> {
  const raw = readAs<HistoryFile>(z.object({ v: z.literal(1), month: z.string().regex(/^\d{4}-\d{2}$/), files: z.array(z.looseObject({ path: z.string().max(80) })).max(100_000) }), content);
  if (!raw.ok) return raw;
  const entries: Entry[] = [];
  const done: string[] = [];
  let left_out = 0;
  for (const { path, ...rest } of raw.value.files) {
    done.push(path);
    // Only named, because phone.ts has worked it in: nothing left to read
    if (Object.keys(rest).every((name) => name === 'kind' || name === 'code')) continue;
    const entry = checkEntry(path, { v: 1, ...rest }, now, true);
    if (entry.ok) entries.push(entry.value);
    else left_out += 1;
  }
  return { ok: true, value: { entries, done, left_out } };
}
