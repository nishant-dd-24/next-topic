import type { AnyFile, Code } from './types.ts';

export const LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';

/** bytes(n) gives n random bytes. Never returns a code from taken. */
export function newCode(bytes: (count: number) => Uint8Array, taken: ReadonlySet<string>): Code {
  throw new Error('STEP 04: write this' + String(bytes(0).length + taken.size));
}
/** k3f9wt for k3f9wt-1, for k3f9wt-1-look and for k3f9wt */
export function baseCode(code: string): Code {
  throw new Error('STEP 04: write this' + code);
}
/** phone/2026-12/27-0834-k3f9wt-1. The time is the one written in from (lessons) or at (all others). */
export function pathOf(who: 'phone' | 'laptop', file: AnyFile): string {
  throw new Error('STEP 04: write this' + who + file.code);
}
