export const MAX_ANSWER = 2000;
/** What is read of a paste or a share: some weeks of notes */
export const MAX_PASTE = 100_000;
/** What a file holds of one block of notes */
export const MAX_BLOCK = 20_000;

const encoder = new TextEncoder();
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

function isStrippedCodeUnit(code: number): boolean {
  return (
    code <= 0x0008 ||
    (code >= 0x000b && code <= 0x001f) ||
    (code >= 0x007f && code <= 0x009f) ||
    code === 0x00ad ||
    code === 0x200b ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/** Makes text from outside harmless and even. Every text from a model, a file, the clipboard or a share goes through it. */
export function cleanText(raw: string): string {
  const normalized = raw.toWellFormed().replace(/\r\n?/g, '\n');
  let out = '';
  let start = 0;
  for (let i = 0; i < normalized.length; i++) {
    if (isStrippedCodeUnit(normalized.charCodeAt(i))) {
      out += normalized.slice(start, i);
      start = i + 1;
    }
  }
  if (start === 0) return normalized;
  return out + normalized.slice(start);
}

/** One token for every three bytes, rounded up. */
export function countTokens(text: string): number {
  return Math.ceil(encoder.encode(text).length / 3);
}

function sentenceOfLine(line: string): string {
  const lead = /^\d+\.\s+/.exec(line);
  const start = lead ? lead[0].length : 0;
  const end = /[.?!](?=\s|$)/.exec(line.slice(start));
  return end ? line.slice(0, start + end.index + 1) : line;
}

export function firstSentence(text: string): string {
  const lines = text.split(/\r?\n|\r/);
  let firstIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (rawLine !== undefined && rawLine.trim().length > 0) {
      firstIdx = i;
      break;
    }
  }
  if (firstIdx === -1) return '';
  const firstRaw = lines[firstIdx];
  if (firstRaw === undefined) return '';
  const line = firstRaw.trim();
  if (line.endsWith(':')) {
    for (let j = firstIdx + 1; j < lines.length; j++) {
      const nextRaw = lines[j];
      if (nextRaw === undefined) continue;
      const next = nextRaw.trim();
      if (next.length > 0) {
        return `${line} ${sentenceOfLine(next)}`;
      }
    }
  }
  return sentenceOfLine(line);
}

/** Splits text into lowercase alphanumeric/letter/mark tokens after NFKC and stripping format characters and apostrophes. */
export function words(text: string): string[] {
  const normalized = text
    .normalize('NFKC')
    .replace(/[\p{Cf}'’]/gu, '')
    .toLowerCase();
  return normalized.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** Takes the last sentence off a text, if it is a question. question: null when the text doesn't end with a question mark. */
export function splitQuestion(text: string): { before: string; question: string | null } {
  const whole = text.trim();
  if (!/\?["”’')\]]*$/.test(whole)) {
    return { before: whole, question: null };
  }

  let splitAt = -1;

  const lineBreakRe = /[\r\n]+[ \t]*/g;
  for (const match of whole.matchAll(lineBreakRe)) {
    const end = match.index + match[0].length;
    if (end < whole.length && end > splitAt) {
      splitAt = end;
    }
  }

  const punctRe = /[.!?]["”’')\]]*[ \t]+/g;
  for (const match of whole.matchAll(punctRe)) {
    const end = match.index + match[0].length;
    if (end >= whole.length || end <= splitAt) continue;
    const after = whole.slice(end).replace(/^["“‘'(\[]+/, '');
    if (!/^\p{Ll}/u.test(after)) {
      splitAt = end;
    }
  }

  if (splitAt === -1) {
    return { before: '', question: whole };
  }
  return {
    before: whole.slice(0, splitAt).trim(),
    question: whole.slice(splitAt).trim(),
  };
}

function charBefore(text: string, index: number): string {
  if (index <= 0) return '';
  const code = text.charCodeAt(index - 1);
  if (code >= 0xdc00 && code <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return text.slice(index - 2, index);
    }
  }
  return text.slice(index - 1, index);
}

function charAt(text: string, index: number): string {
  if (index >= text.length) return '';
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
    const low = text.charCodeAt(index + 1);
    if (low >= 0xdc00 && low <= 0xdfff) {
      return text.slice(index, index + 2);
    }
  }
  return text.slice(index, index + 1);
}

/** The first words that a reply quotes in double quotation marks and that stand in the answer, as the answer writes them. Or null. */
export function quotedFrom(reply: string, answer: string): string | null {
  const lowerAnswer = answer.toLowerCase();
  if (lowerAnswer.length !== answer.length) return null;

  const quoteRe = /["“”]([^"“”]*)["“”]/g;
  for (const match of reply.matchAll(quoteRe)) {
    const inner = match[1];
    if (inner === undefined) continue;
    const cleaned = inner.trim().replace(/[.,;:!?…]+$/, '');
    if (cleaned.length === 0) continue;

    const needle = cleaned.toLowerCase();
    let from = 0;
    while (from <= lowerAnswer.length - needle.length) {
      const idx = lowerAnswer.indexOf(needle, from);
      if (idx === -1) break;
      const end = idx + needle.length;
      if (!WORD_CHAR.test(charBefore(answer, idx)) && !WORD_CHAR.test(charAt(answer, end))) {
        return answer.slice(idx, end);
      }
      from = idx + 1;
    }
  }
  return null;
}

/** Same words, whatever the capitals, signs and spaces. */
export function sameText(a: string, b: string): boolean {
  const wa = words(a);
  const wb = words(b);
  if (wa.length !== wb.length) return false;
  for (let i = 0; i < wa.length; i++) {
    if (wa[i] !== wb[i]) return false;
  }
  return true;
}
