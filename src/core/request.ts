import { countTokens } from './text.ts';
import { longDay } from './time.ts';
import type { Day } from './types.ts';

export const MAX_TOKENS = 4000;
export const MAX_TALK = 12;

const LINE_END_SPLIT = /\r\n|[\n\r\u2028\u2029]/;
const LINE_END_ALL = /\r\n|[\n\r\u2028\u2029]/g;

export interface Talk {
  asked: string;
  said: string;
  reply: string;
}
export interface TeachInput {
  rules: string;
  case: 'TRY 1' | 'TRY 2' | 'TRY 3' | 'EXPLAIN' | 'SAY BACK' | 'OWN';
  /** The second unclear answer: the tutor may not use "?" any more */
  decide: boolean;
  topic: string;
  /** null in OWN, and in a topic that has no question yet */
  question: string | null;
  key: string[];
  hide: string[];
  hint: string | null;
  /** Names of finished parts. Never the name of the part that is open now. */
  got: string[];
  got_with_help: string[];
  /** Wrong ideas of earlier visits, at most two are sent */
  earlier: { on: Day; said: string }[];
  /** The first sentence of the explanation that didn't help last time */
  explained_before: string | null;
  /** The talk so far, oldest first */
  talk: Talk[];
  /** What they say now. null in OWN and EXPLAIN */
  said: string | null;
  /** Asking once more, because the last reply couldn't be used */
  again: { why: 'hidden word'; word: string } | { why: 'marks' | 'last line' } | null;
}
export interface ChatRequest {
  system: string;
  user: string;
  tokens: number;
}
function oneLine(text: string): string {
  return text.replace(LINE_END_ALL, ' ').trim();
}

function markedLines(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed === '') return [];
  return trimmed.split(LINE_END_SPLIT).map((line) => `> ${line}`);
}

function soFarLine(got: string[], gotWithHelp: string[]): string | null {
  const without = got.map(oneLine).filter((name) => name !== '');
  const withHelp = gotWithHelp.map(oneLine).filter((name) => name !== '');
  if (without.length > 0 && withHelp.length > 0) {
    return `SO FAR without help: ${without.join(', ')}. With help: ${withHelp.join(', ')}`;
  }
  if (without.length > 0) {
    return `SO FAR without help: ${without.join(', ')}`;
  }
  if (withHelp.length > 0) {
    return `SO FAR with help: ${withHelp.join(', ')}`;
  }
  return null;
}

function againLine(again: TeachInput['again']): string | null {
  if (again === null) return null;
  if (again.why === 'hidden word') {
    return `AGAIN Your last reply used "${oneLine(again.word)}". That word is still hidden. Write the reply anew without it.`;
  }
  if (again.why === 'marks') {
    return 'AGAIN Your marks did not fit your words. Write both anew.';
  }
  return 'AGAIN The last line was missing. Write the reply anew and end with it.';
}

interface PreparedUser {
  head: string[];
  soFar: string | null;
  earlier: string[];
  explained: string | null;
  talk: Talk[];
  tail: string[];
}

function formatUser(
  parts: PreparedUser,
  talkStart: number,
  keepEarlier: boolean,
  keepExplained: boolean,
  keepSoFar: boolean,
): string {
  const lines: string[] = [...parts.head];
  if (keepSoFar && parts.soFar !== null) {
    lines.push(parts.soFar);
  }
  if (keepEarlier && parts.earlier.length > 0) {
    lines.push(...parts.earlier);
  }
  if (keepExplained && parts.explained !== null) {
    lines.push(parts.explained);
  }
  if (talkStart < parts.talk.length) {
    lines.push('TALK SO FAR');
    for (let i = talkStart; i < parts.talk.length; i++) {
      const turn = parts.talk[i];
      if (turn === undefined) continue;
      const asked = oneLine(turn.asked);
      if (asked !== '') lines.push(`YOU ASKED ${asked}`);
      const said = markedLines(turn.said);
      if (said.length === 0) {
        lines.push('> (asked for the explanation)');
      } else {
        lines.push(...said);
      }
      const reply = oneLine(turn.reply);
      if (reply !== '') lines.push(`YOU SAID ${reply}`);
    }
  }
  lines.push(...parts.tail);
  return lines.join('\n');
}

export function teachRequest(input: TeachInput): ChatRequest {
  const system = input.rules.trim();
  const systemTokens = countTokens(system);

  const head: string[] = [`CASE ${input.case}`];
  if (input.decide) head.push('DECIDE');
  if (input.case === 'TRY 2' && input.hint === null) head.push('NO HINT');
  const topic = oneLine(input.topic);
  if (topic !== '') head.push(`TOPIC ${topic}`);
  if (input.question !== null) {
    const question = oneLine(input.question);
    if (question !== '') head.push(`QUESTION ${question}`);
  }
  for (let i = 0; i < input.key.length; i++) {
    const point = input.key[i];
    if (point !== undefined) head.push(`KEY ${String(i + 1)} ${oneLine(point)}`);
  }
  const hide = input.hide.map(oneLine).filter((word) => word !== '');
  if (hide.length > 0) head.push(`HIDE ${hide.join('; ')}`);
  if (input.hint !== null) {
    const hint = oneLine(input.hint);
    if (hint !== '') head.push(`HINT ${hint}`);
  }

  const soFar = soFarLine(input.got, input.got_with_help);

  const earlier: string[] = [];
  const lastEarlier = input.earlier
    .map((item) => ({ on: item.on, lines: markedLines(item.said) }))
    .filter((item) => item.lines.length > 0)
    .slice(-2);
  for (const item of lastEarlier) {
    earlier.push(`EARLIER, on ${longDay(item.on)}, they thought:`);
    earlier.push(...item.lines);
  }

  let explained: string | null = null;
  if (input.explained_before !== null) {
    const sentence = oneLine(input.explained_before);
    if (sentence !== '') explained = `EXPLAINED BEFORE, and it did not help: ${sentence}`;
  }

  const talk = input.talk.slice(-MAX_TALK);

  const tail: string[] = [];
  if (input.said !== null) {
    const said = markedLines(input.said);
    if (said.length > 0) {
      tail.push('NOW THEY SAY');
      tail.push(...said);
    }
  }
  const again = againLine(input.again);
  if (again !== null) tail.push(again);

  const parts: PreparedUser = { head, soFar, earlier, explained, talk, tail };

  let talkStart = 0;
  let keepEarlier = earlier.length > 0;
  let keepExplained = explained !== null;
  let keepSoFar = soFar !== null;

  const build = (): ChatRequest => {
    const user = formatUser(parts, talkStart, keepEarlier, keepExplained, keepSoFar);
    return { system, user, tokens: systemTokens + countTokens(user) };
  };

  let request = build();
  while (request.tokens > MAX_TOKENS) {
    if (talkStart < talk.length) {
      talkStart += 1;
    } else if (keepEarlier) {
      keepEarlier = false;
    } else if (keepExplained) {
      keepExplained = false;
    } else if (keepSoFar) {
      keepSoFar = false;
    } else {
      break;
    }
    request = build();
  }
  return request;
}
