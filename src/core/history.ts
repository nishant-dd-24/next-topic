import { firstSentence } from './text.ts';
import type { AnyFile, Entry, HistoryFile, Turn } from './types.ts';

function without(record: object, drop: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!drop.includes(key) && value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function keepTurn(turn: Turn): Record<string, unknown> {
  const base = without(turn, ['asked', 'said', 'reply', 'about', 'asked_again', 'seems_wrong']);
  const needsSaid = turn.question === 'topic' || (turn.marks !== undefined && turn.marks.includes('x'));
  return {
    ...base,
    ...(needsSaid && turn.said !== undefined ? { said: turn.said } : {}),
    ...(turn.result === 'explained' && turn.reply !== undefined ? { reply: firstSentence(turn.reply) } : {}),
    ...(turn.asked_again !== undefined && turn.asked_again > 0 ? { asked_again: turn.asked_again } : {}),
    ...(turn.seems_wrong === true ? { seems_wrong: true } : {}),
  };
}

function keepFile(file: AnyFile): Record<string, unknown> {
  switch (file.kind) {
    case 'lesson':
      return {
        ...without(file, ['v', 'stopped', 'pasted', 'turns']),
        turns: file.turns.map(keepTurn),
      };
    case 'look':
      return {
        ...without(file, ['v', 'judged', 'found']),
        judged: file.judged.map((line) => ({ n: line.n, marks: line.marks, sure: line.sure })),
        found: file.found.map((line) => ({ n: line.n, what: line.what, sure: line.sure })),
      };
    case 'settle':
      return without(file, ['v', 'why']);
    case 'change':
      // A service that was added stays one, however old it is
      if (file.do === 'service' || file.do === 'distrust' || file.do === 'trust' || file.do === 'undo') {
        return without(file, ['v']);
      }
      return { kind: file.kind, code: file.code };
    case 'draft':
      return without(file, ['v', 'parts']);
    case 'models':
      return without(file, ['v']);
  }
}

/** One file the way history/ keeps it: without texts the app doesn't need any more. */
export function toHistory(entry: Entry): HistoryFile['files'][number] {
  return { path: entry.path, ...keepFile(entry.file) };
}
