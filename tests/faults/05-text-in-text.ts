// Built in on purpose: hidden words are only searched letter by letter
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/hidden.ts';
export function findHidden(reply: string, hide: readonly string[], saidByThem: readonly string[]): string | null {
  const has = (text: string, word: string) => text.toLowerCase().includes(word.toLowerCase());
  return hide.find((word) => word !== '' && has(reply, word) && !saidByThem.some((text) => has(text, word))) ?? null;
}
