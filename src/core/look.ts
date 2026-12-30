import { marksText, readReply } from './marks.ts';
import type { LastLine, Mark } from './marks.ts';
import { countTokens } from './text.ts';
import type { LessonFile, LookFound, LookJudged, Question, Topic, Turn } from './types.ts';
import type { ChatRequest } from './request.ts';

export interface LookInput {
  look: string; // the text of look.txt
  topic: string;
  lesson: LessonFile;
  /** Earlier turns of the same lesson on questions that this part goes on with */
  before: Turn[];
  topics: readonly Topic[];
  /** Only these answers, when some were missing the first time. null: all */
  only: number[] | null;
}

const LINE_END_SPLIT = /\r\n|[\n\r\u2028\u2029]/;
const LINE_END_ALL = /\r\n|[\n\r\u2028\u2029]/g;
const MAX_WHY = 400;
const MAX_QUOTE = 1000;
const MAX_BETTER = 1000;

interface ResolvedQuestion {
  id: string;
  ask: string;
  key: string[];
}

interface ResolvedTurn {
  turn: Turn;
  question: ResolvedQuestion | null;
}

function oneLine(text: string): string {
  return text.replace(LINE_END_ALL, ' ').trim();
}

function markedLines(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed === '') return [];
  return trimmed.split(LINE_END_SPLIT).map((line) => `> ${line}`);
}

function hasText(text: string | undefined): boolean {
  return text !== undefined && text.trim().length > 0;
}

function isJudgedResult(result: Turn['result']): boolean {
  return (
    result === 'right' ||
    result === 'not yet' ||
    result === 'explained' ||
    result === 'pasted'
  );
}

function buildQuestionMap(topics: readonly Topic[]): Map<string, Question> {
  const map = new Map<string, Question>();
  for (const topic of topics) {
    for (const part of topic.parts) {
      for (const question of [part.first, part.then]) {
        map.set(question.key_id, question);
        for (const [oldId, fate] of Object.entries(question.was)) {
          if (fate === 'reworded') {
            map.set(oldId, question);
          }
        }
      }
    }
  }
  return map;
}

function resolvePoints(
  points: readonly string[],
  questionMap: ReadonlyMap<string, Question>,
): string[] | null {
  if (points.length === 0) return null;
  const out: string[] = [];
  for (const ref of points) {
    const match = /^(.+)\.([1-9]\d*)$/.exec(ref);
    if (match === null) return null;
    const keyId = match[1];
    const numText = match[2];
    if (keyId === undefined || numText === undefined) return null;
    const question = questionMap.get(keyId);
    if (question === undefined) return null;
    const num = Number(numText);
    if (!Number.isInteger(num) || num < 1 || num > question.key.length) return null;
    const text = question.key[num - 1];
    if (text === undefined) return null;
    out.push(text);
  }
  return out;
}

function resolveTurns(turns: readonly Turn[], topics: readonly Topic[]): ResolvedTurn[] {
  const questionMap = buildQuestionMap(topics);
  const byKeyId = new Map<string, ResolvedQuestion>();
  const byPoints = new Map<string, ResolvedQuestion>();
  let nextPointsId = 0;

  return turns.map((turn): ResolvedTurn => {
    if (turn.key_id !== undefined) {
      const question = questionMap.get(turn.key_id);
      if (question === undefined) return { turn, question: null };
      let resolved = byKeyId.get(question.key_id);
      if (resolved === undefined) {
        resolved = {
          id: `k:${question.key_id}`,
          ask: question.ask,
          key: question.key,
        };
        byKeyId.set(question.key_id, resolved);
      }
      return { turn, question: resolved };
    }

    if (turn.points !== undefined) {
      const key = resolvePoints(turn.points, questionMap);
      if (key === null) return { turn, question: null };
      const sig = JSON.stringify(turn.points);
      if (turn.try === 2 || turn.try === 3) {
        const earlier = byPoints.get(sig);
        if (earlier !== undefined) return { turn, question: earlier };
      }
      const created: ResolvedQuestion = {
        id: `p:${String(nextPointsId)}`,
        ask: turn.asked ?? '',
        key,
      };
      nextPointsId += 1;
      byPoints.set(sig, created);
      return { turn, question: created };
    }

    return { turn, question: null };
  });
}

function questionLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function earlierHasHint(allTurns: readonly ResolvedTurn[], index: number, questionId: string): boolean {
  for (let i = 0; i < index; i++) {
    const entry = allTurns[i];
    if (entry?.question?.id === questionId && entry.turn.then_shown === 'hint') {
      return true;
    }
  }
  return false;
}

/** null when the lesson holds nothing that can be judged. */
export function lookRequest(input: LookInput): ChatRequest | null {
  const onlySet = input.only === null ? null : new Set(input.only);
  const allTurns = resolveTurns([...input.before, ...input.lesson.turns], input.topics);
  const lessonStart = input.before.length;

  const targetIndices: number[] = [];
  for (let i = lessonStart; i < allTurns.length; i++) {
    const entry = allTurns[i];
    if (entry === undefined) continue;
    const { turn, question } = entry;
    if (
      question !== null &&
      hasText(turn.said) &&
      isJudgedResult(turn.result) &&
      (onlySet === null || onlySet.has(turn.n))
    ) {
      targetIndices.push(i);
    }
  }
  if (targetIndices.length === 0) return null;

  const lines: string[] = [`TOPIC ${oneLine(input.topic)}`, ''];

  const letters = new Map<string, string>();
  let nextLetter = 0;
  for (const idx of targetIndices) {
    const entry = allTurns[idx];
    const question = entry?.question;
    if (question === null || question === undefined) continue;
    if (letters.has(question.id)) continue;
    const letter = questionLetter(nextLetter);
    nextLetter += 1;
    letters.set(question.id, letter);
    lines.push(`QUESTION ${letter} ${oneLine(question.ask)}`);
    for (let k = 0; k < question.key.length; k++) {
      const point = question.key[k];
      if (point !== undefined) {
        lines.push(`KEY ${String(k + 1)} ${oneLine(point)}`);
      }
    }
    lines.push('');
  }

  const shown = new Set<number>();
  for (let t = 0; t < targetIndices.length; t++) {
    const idx = targetIndices[t];
    if (idx === undefined) continue;
    const entry = allTurns[idx];
    const question = entry?.question;
    if (entry === undefined || question === null || question === undefined) continue;
    const letter = letters.get(question.id);
    if (letter === undefined) continue;

    if (t > 0) lines.push('');

    const earlierSaid: string[] = [];
    for (let i = 0; i < idx; i++) {
      if (shown.has(i)) continue;
      const prev = allTurns[i];
      if (prev?.question?.id !== question.id) continue;
      if (!hasText(prev.turn.said)) continue;
      earlierSaid.push(...markedLines(prev.turn.said ?? ''));
      shown.add(i);
    }
    if (earlierSaid.length > 0) {
      lines.push(`BEFORE THIS, to QUESTION ${letter}`);
      lines.push(...earlierSaid);
      lines.push('');
    }

    const afterHint = entry.turn.try === 3 || earlierHasHint(allTurns, idx, question.id);
    lines.push(
      `ANSWER ${String(entry.turn.n)} to QUESTION ${letter}${afterHint ? ', after the hint' : ''}`,
    );

    if (entry.turn.asked !== undefined) {
      const asked = oneLine(entry.turn.asked);
      if (asked !== '') lines.push(`TUTOR ASKED ${asked}`);
    }
    lines.push(...markedLines(entry.turn.said ?? ''));
    if (entry.turn.reply !== undefined) {
      const reply = oneLine(entry.turn.reply);
      if (reply !== '') {
        const label =
          entry.turn.result === 'not yet' && entry.turn.try === 1
            ? 'TUTOR SAID, FIRST MISS: '
            : 'TUTOR SAID: ';
        lines.push(`${label}${reply}`);
      }
    }
    shown.add(idx);
  }

  const system = input.look.trim();
  const user = lines.join('\n');
  return {
    system,
    user,
    tokens: countTokens(system) + countTokens(user),
  };
}

/** Numbers of the answers that need a line. */
export function toJudge(lesson: LessonFile, topics: readonly Topic[]): number[] {
  const resolved = resolveTurns(lesson.turns, topics);
  const out: number[] = [];
  for (const { turn, question } of resolved) {
    if (question !== null && hasText(turn.said) && isJudgedResult(turn.result)) {
      out.push(turn.n);
    }
  }
  return out;
}

export interface LookAnswer {
  judged: LookJudged[];
  found: LookFound[];
  /** Answers without a usable line */
  missing: number[];
}

function cleanLookRaw(raw: string): string {
  let cleaned = raw.replace(LINE_END_ALL, '\n').replace(/<think>[\s\S]*?<\/think>/gi, '');

  let lastCloseEnd = -1;
  for (const match of cleaned.matchAll(/<\/think>/gi)) {
    lastCloseEnd = match.index + match[0].length;
  }
  if (lastCloseEnd !== -1) {
    cleaned = cleaned.slice(lastCloseEnd);
  }

  const openMatch = /<think>/i.exec(cleaned);
  if (openMatch !== null) {
    cleaned = cleaned.slice(0, openMatch.index);
  }
  return cleaned;
}

function exactMarks(last: LastLine | null, count: number): Record<number, Mark> | null {
  if (last === null || last.kind !== 'marks') return null;
  if (Object.keys(last.marks).length !== count) return null;
  for (let i = 1; i <= count; i++) {
    if (!Object.hasOwn(last.marks, String(i))) return null;
  }
  return last.marks;
}

function stripQuotes(text: string): string {
  return text.trim().replace(/^["“”]/, '').replace(/["“”]$/, '').trim();
}

/** counts: how many key points each answer has, by its number. */
export function readLook(raw: string, counts: ReadonlyMap<number, number>): LookAnswer {
  const cleaned = cleanLookRaw(raw);
  const judgedMap = new Map<number, LookJudged | 'conflict'>();
  const found: LookFound[] = [];

  for (const rawLine of cleaned.split('\n')) {
    if (rawLine.trimStart().startsWith('```')) continue;
    const line = rawLine.replace(/\*\*|`/g, '').replace(/^[\s\-*>]+/, '').trim();
    if (line === '') continue;

    const answerMatch = /^answer\s+(\d+)\s*:\s*(.*)$/i.exec(line);
    if (answerMatch !== null) {
      const n = Number(answerMatch[1]);
      const count = counts.get(n);
      if (count === undefined) continue;
      const fields = (answerMatch[2] ?? '').split('|').map((f) => f.trim());
      const marksRaw = fields[0] ?? '';
      const parsed = exactMarks(readReply(`## ${marksRaw}`).last, count);
      if (parsed === null) continue;
      const marks = marksText(parsed, count);
      const sureField = (fields[1] ?? '').toLowerCase();
      const sure = sureField === 'sure' && !marks.includes('?');
      const why = fields.slice(2).join('|').trim().slice(0, MAX_WHY);

      const entry: LookJudged = why !== '' ? { n, marks, sure, why } : { n, marks, sure };
      const existing = judgedMap.get(n);
      if (existing === undefined) {
        judgedMap.set(n, entry);
      } else if (existing !== 'conflict') {
        if (existing.marks !== entry.marks) {
          judgedMap.set(n, 'conflict');
        } else {
          const mergedWhy = existing.why ?? entry.why;
          const merged: LookJudged =
            mergedWhy !== undefined
              ? { n, marks, sure: existing.sure && entry.sure, why: mergedWhy }
              : { n, marks, sure: existing.sure && entry.sure };
          judgedMap.set(n, merged);
        }
      }
      continue;
    }

    const wrongMatch = /^wrong\s+(\d+)\s*:\s*(.*)$/i.exec(line);
    if (wrongMatch !== null) {
      const n = Number(wrongMatch[1]);
      if (!counts.has(n)) continue;
      const fields = (wrongMatch[2] ?? '').split('|').map((f) => f.trim());
      const quote = stripQuotes(fields[0] ?? '').slice(0, MAX_QUOTE);
      const sure = (fields[1] ?? '').toLowerCase() === 'sure';
      const better = (fields[2] ?? '').slice(0, MAX_BETTER);
      const why = fields.slice(3).join('|').trim().slice(0, MAX_WHY);

      const item: LookFound = { n, what: 'wrong', sure };
      if (quote !== '') item.quote = quote;
      if (better !== '') item.better = better;
      if (why !== '') item.why = why;
      found.push(item);
      continue;
    }

    const gaveAwayMatch = /^gave\s+away\s+(\d+)\s*:\s*(.*)$/i.exec(line);
    if (gaveAwayMatch !== null) {
      const n = Number(gaveAwayMatch[1]);
      if (!counts.has(n)) continue;
      const fields = (gaveAwayMatch[2] ?? '').split('|').map((f) => f.trim());
      const quote = stripQuotes(fields[0] ?? '').slice(0, MAX_QUOTE);
      const sure = fields.length < 2 || (fields[1] ?? '').toLowerCase() === 'sure';

      const item: LookFound = { n, what: 'gave away', sure };
      if (quote !== '') item.quote = quote;
      found.push(item);
    }
  }

  const judged: LookJudged[] = [];
  const missing: number[] = [];
  for (const n of counts.keys()) {
    const item = judgedMap.get(n);
    if (item === undefined || item === 'conflict') {
      missing.push(n);
    } else {
      judged.push(item);
    }
  }

  return { judged, found, missing };
}
