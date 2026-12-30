import { AppError } from './errors.ts';
import type { AnyFile, Code } from './types.ts';

export const LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';

const CODE_LENGTH = 6;
const MAX_TRIES = 1000;
const UNBIASED_LIMIT = 248;

/** bytes(n) gives n random bytes. Never returns a code from taken. */
export function newCode(bytes: (count: number) => Uint8Array, taken: ReadonlySet<string>): Code {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    let code = '';
    while (code.length < CODE_LENGTH) {
      const value = bytes(1)[0];
      if (value === undefined) throw new AppError('BUG', 'codes');
      if (value >= UNBIASED_LIMIT) continue;
      const letter = LETTERS[value % LETTERS.length];
      if (letter === undefined) throw new AppError('BUG', 'codes');
      code += letter;
    }
    if (!taken.has(code)) return code;
  }
  throw new AppError('BUG', 'codes');
}

/** k3f9wt for k3f9wt-1, for k3f9wt-1-look and for k3f9wt */
export function baseCode(code: string): Code {
  const dash = code.indexOf('-');
  return dash === -1 ? code : code.slice(0, dash);
}

/** phone/2026-12/27-0834-k3f9wt-1. The time is the one written in from (lessons) or at (all others). */
export function pathOf(who: 'phone' | 'laptop', file: AnyFile): string {
  const stamp = file.kind === 'lesson' ? file.from : file.at;
  const yearMonth = stamp.slice(0, 7);
  const day = stamp.slice(8, 10);
  const hourMinute = stamp.slice(11, 13) + stamp.slice(14, 16);
  return `${who}/${yearMonth}/${day}-${hourMinute}-${file.code}`;
}
