import { cleanText } from './text.ts';

export type Mark = '+' | '-' | 'x' | '?';
export type LastLine =
  | { kind: 'marks'; marks: Record<number, Mark> }
  | { kind: 'right' | 'not yet' | 'explained' | 'question' | 'objection' }
  | { kind: 'asked'; points: number[] };
export interface TutorReply {
  /** What the person may see: without the last line, the drawing line and any thinking */
  text: string;
  last: LastLine | null;
  /** What is still open, at most 8 words, or null */
  open: string | null;
  /** The raw text after "draw:", or null */
  draw: string | null;
}

const SENTENCE_R = 'That covers it.';
const SENTENCE_N = 'Not yet.';
const SENTENCE_U = 'Say that once more in other words.';
const SENTENCE_Q = "I can't answer that before you've tried the question.";

const EMPTY_REPLY: TutorReply = { text: '', last: null, open: null, draw: null };

function isMark(ch: string): ch is Mark {
  return ch === '+' || ch === '-' || ch === 'x' || ch === '?';
}

function isSimpleKind(
  value: string,
): value is 'right' | 'not yet' | 'explained' | 'question' | 'objection' {
  return (
    value === 'right' ||
    value === 'not yet' ||
    value === 'explained' ||
    value === 'question' ||
    value === 'objection'
  );
}

function stripOuterFence(lines: string[]): string[] {
  let first = -1;
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line !== undefined && line.trim().length > 0) {
      if (first === -1) first = i;
      last = i;
    }
  }
  if (first === -1 || last <= first) return lines;
  const openLine = lines[first]?.trim() ?? '';
  const closeLine = lines[last]?.trim() ?? '';
  const openMatch = /^(`{3,})[^`]*$/.exec(openLine);
  const closeMatch = /^(`{3,})$/.exec(closeLine);
  if (
    openMatch !== null &&
    closeMatch !== null &&
    openMatch[1] !== undefined &&
    closeMatch[1] !== undefined &&
    closeMatch[1].length >= openMatch[1].length
  ) {
    return lines.slice(first + 1, last);
  }
  return lines;
}

function parseLastHead(head: string): LastLine | null {
  if (head.length === 0) return null;
  if (isSimpleKind(head)) return { kind: head };
  if (head === 'asked') return { kind: 'asked', points: [] };
  if (/^asked(?:[ \t,]+\d{1,2})+$/.test(head)) {
    const found = head.slice(5).match(/\d{1,2}/g) ?? [];
    return { kind: 'asked', points: found.map((n) => Number(n)) };
  }

  const normalized = head.replace(/[−–—]/g, '-').replace(/×/g, 'x');
  if (!/^[1-9][ \t]?[+\-x?](?:[ \t,]+[1-9][ \t]?[+\-x?])*$/.test(normalized)) {
    return null;
  }

  const marks: Record<number, Mark> = {};
  for (const match of normalized.matchAll(/([1-9])[ \t]?([+\-x?])/g)) {
    const numStr = match[1];
    const sign = match[2];
    if (numStr === undefined || sign === undefined || !isMark(sign)) return null;
    const num = Number(numStr);
    const existing = marks[num];
    if (existing !== undefined && existing !== sign) return null;
    marks[num] = sign;
  }
  return { kind: 'marks', marks };
}

/** Reads what the tutor sent. Never throws. */
export function readReply(raw: string): TutorReply {
  let cleaned = cleanText(raw).replace(/<think>[\s\S]*?<\/think>/gi, '');

  let lastCloseEnd = -1;
  for (const match of cleaned.matchAll(/<\/think>/gi)) {
    lastCloseEnd = match.index + match[0].length;
  }
  if (lastCloseEnd !== -1) {
    cleaned = cleaned.slice(lastCloseEnd);
  }
  if (/<think>/i.test(cleaned)) {
    return { ...EMPTY_REPLY };
  }

  const fencedLines = stripOuterFence(cleaned.split('\n'));

  const keptLines: string[] = [];
  let draw: string | null = null;
  let seenDraw = false;
  for (const line of fencedLines) {
    const drawMatch = /^\s*draw:(.*)$/i.exec(line);
    if (drawMatch !== null) {
      if (!seenDraw) {
        seenDraw = true;
        const rest = (drawMatch[1] ?? '').trim();
        draw = rest.length > 0 ? rest : null;
      }
    } else {
      keptLines.push(line);
    }
  }

  let lastIdx = -1;
  for (let i = keptLines.length - 1; i >= 0; i--) {
    const line = keptLines[i];
    if (line !== undefined && line.trim().length > 0) {
      lastIdx = i;
      break;
    }
  }

  let last: LastLine | null = null;
  let open: string | null = null;
  let bodyLines = keptLines;

  if (lastIdx !== -1) {
    const rawLast = keptLines[lastIdx] ?? '';
    const stripped = rawLast.trim().replace(/^\*+|\*+$/g, '').trim();
    if (stripped.startsWith('##') && !stripped.startsWith('###')) {
      bodyLines = keptLines.slice(0, lastIdx);
      const afterHashes = stripped.slice(2);
      const pipe = afterHashes.indexOf('|');
      let head: string;
      if (pipe !== -1) {
        head = afterHashes.slice(0, pipe).trim().toLowerCase();
        const rawOpen = afterHashes.slice(pipe + 1).trim();
        open = rawOpen.length === 0 || rawOpen.toLowerCase() === 'none' ? null : rawOpen;
      } else {
        head = afterHashes.trim().toLowerCase();
      }
      last = parseLastHead(head);
    }
  }

  const text = bodyLines
    .join('\n')
    .replace(/\n(?:[ \t]*\n){2,}/g, '\n\n')
    .trim();

  return { text, last, open, draw };
}

/** "1+ 2- 3x 4?" for points 1 to count. A point without a mark is "-". Marks for other points are left out. */
export function marksText(marks: Record<number, Mark>, count: number): string {
  const parts: string[] = [];
  for (let i = 1; i <= count; i++) {
    parts.push(`${String(i)}${marks[i] ?? '-'}`);
  }
  return parts.join(' ');
}

/** Reads marks from a file back. */
export function readMarks(text: string): Record<number, Mark> {
  const normalized = text.replace(/[−–—]/g, '-').replace(/[×X]/g, 'x');
  const out: Record<number, Mark> = {};
  for (const match of normalized.matchAll(/(?<!\d)([1-9])[ \t]?([+\-x?])/g)) {
    const numStr = match[1];
    const sign = match[2];
    if (numStr !== undefined && sign !== undefined && isMark(sign)) {
      out[Number(numStr)] = sign;
    }
  }
  return out;
}

export interface JudgeInput {
  reply: TutorReply;
  /** How many key points the question has. 0 for a topic without key points. */
  points: number;
  try: 1 | 2 | 3;
  /** The question has a prepared hint. Questions the tutor made itself have none. */
  has_hint: boolean;
  /** The person was asked once already to say a bit in other words */
  unclear_before: boolean;
  /** A hidden word found in the reply, or null */
  hidden: string | null;
  /** One more request was already made because of a hidden word, the marks or the last line */
  asked_again: boolean;
}
export type Judgement =
  | { do: 'ask again'; why: 'hidden word' | 'marks' | 'last line' }
  | { do: 'keep open' }
  | {
      do: 'take';
      result: 'right' | 'not yet' | 'explained' | 'unclear' | 'question' | 'objection';
      /** As stored in the lesson. null without key points. */
      marks: string | null;
      /** What the person sees. The app's own sentence when the tutor's didn't fit. */
      text: string;
      /** The app adds the prepared hint under the text */
      show_hint: boolean;
    };

function resolveMarks(
  rawMarks: Record<number, Mark>,
  points: number,
  unclearBefore: boolean,
): { verdict: 'right' | 'unclear' | 'miss'; marks: string } {
  const resolved: Record<number, Mark> = {};
  let allPlus = true;
  let onlyPlusOrQ = true;
  for (let i = 1; i <= points; i++) {
    const m = rawMarks[i] ?? '-';
    resolved[i] = m;
    if (m !== '+') allPlus = false;
    if (m !== '+' && m !== '?') onlyPlusOrQ = false;
  }

  if (allPlus) {
    return { verdict: 'right', marks: marksText(resolved, points) };
  }
  if (onlyPlusOrQ) {
    if (!unclearBefore) {
      return { verdict: 'unclear', marks: marksText(resolved, points) };
    }
    for (let i = 1; i <= points; i++) {
      if (resolved[i] === '?') resolved[i] = '-';
    }
    return { verdict: 'miss', marks: marksText(resolved, points) };
  }
  return { verdict: 'miss', marks: marksText(resolved, points) };
}

function isMissOnTry1Or2(last: LastLine, points: number, attempt: 1 | 2 | 3, unclearBefore: boolean): boolean {
  if (attempt === 3) return false;
  if (last.kind === 'not yet') return true;
  if (last.kind === 'marks' && points > 0) {
    return resolveMarks(last.marks, points, unclearBefore).verdict === 'miss';
  }
  return false;
}

/** Decides from a complete reply to a TRY what it means. */
export function judge(input: JudgeInput): Judgement {
  const { reply, points, try: attempt, has_hint, unclear_before, hidden, asked_again } = input;
  const last = reply.last;
  const text = reply.text.trim();

  // Row 1: unusable reply
  const unusable =
    last === null ||
    last.kind === 'asked' ||
    (last.kind === 'marks' && points === 0) ||
    (last.kind === 'right' && points > 0) ||
    (last.kind === 'explained' && attempt !== 3) ||
    (text.length === 0 && !isMissOnTry1Or2(last, points, attempt, unclear_before));

  if (unusable) {
    return asked_again ? { do: 'keep open' } : { do: 'ask again', why: 'last line' };
  }

  // Row 2: question or objection
  if (last.kind === 'question' || last.kind === 'objection') {
    if (hidden !== null) {
      if (!asked_again) return { do: 'ask again', why: 'hidden word' };
      return { do: 'take', result: last.kind, marks: null, text: SENTENCE_Q, show_hint: false };
    }
    return { do: 'take', result: last.kind, marks: null, text, show_hint: false };
  }

  // Row 3: marks naming a point above points
  if (last.kind === 'marks') {
    const hasExtra = Object.keys(last.marks).some((k) => Number(k) > points);
    if (hasExtra && !asked_again) {
      return { do: 'ask again', why: 'marks' };
    }
  }

  // Row 4: verdict
  let verdict: 'right' | 'unclear' | 'miss';
  let finalMarks: string | null;
  if (last.kind === 'marks') {
    const resolved = resolveMarks(last.marks, points, unclear_before);
    verdict = resolved.verdict;
    finalMarks = resolved.marks;
  } else if (last.kind === 'right') {
    verdict = 'right';
    finalMarks = null;
  } else {
    verdict = 'miss';
    finalMarks = null;
  }

  const says = text.toLowerCase().startsWith('not yet');

  if (verdict === 'right') {
    if (hidden !== null) {
      if (!asked_again) return { do: 'ask again', why: 'hidden word' };
      return { do: 'take', result: 'right', marks: finalMarks, text: SENTENCE_R, show_hint: false };
    }
    if (says) {
      if (!asked_again) return { do: 'ask again', why: 'marks' };
      return { do: 'take', result: 'right', marks: finalMarks, text: SENTENCE_R, show_hint: false };
    }
    return { do: 'take', result: 'right', marks: finalMarks, text, show_hint: false };
  }

  if (verdict === 'unclear') {
    if (hidden !== null) {
      if (!asked_again) return { do: 'ask again', why: 'hidden word' };
      return { do: 'take', result: 'unclear', marks: finalMarks, text: SENTENCE_U, show_hint: false };
    }
    return { do: 'take', result: 'unclear', marks: finalMarks, text, show_hint: false };
  }

  // Miss: try 3 is explained, try 1 or 2 is not yet
  if (attempt === 3) {
    return { do: 'take', result: 'explained', marks: finalMarks, text, show_hint: false };
  }

  if (attempt === 2 && has_hint) {
    return { do: 'take', result: 'not yet', marks: finalMarks, text: SENTENCE_N, show_hint: true };
  }

  if (hidden !== null) {
    if (!asked_again) return { do: 'ask again', why: 'hidden word' };
    return { do: 'take', result: 'not yet', marks: finalMarks, text: SENTENCE_N, show_hint: has_hint };
  }
  if (!says) {
    if (!asked_again) return { do: 'ask again', why: 'marks' };
    return { do: 'take', result: 'not yet', marks: finalMarks, text: SENTENCE_N, show_hint: has_hint };
  }
  return { do: 'take', result: 'not yet', marks: finalMarks, text, show_hint: false };
}
