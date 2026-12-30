// Built in on purpose: history forgets that a hint was shown
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/history.ts';
import { toHistory as real } from '../../src/core/history.ts';
import type { Entry, HistoryFile } from '../../src/core/types.ts';
export function toHistory(entry: Entry): HistoryFile['files'][number] {
  const kept = real(entry);
  const turns = kept['turns'];
  return Array.isArray(turns) ? { ...kept, turns: turns.map((t: Record<string, unknown>) => Object.fromEntries(Object.entries(t).filter(([name]) => name !== 'then_shown'))) } : kept;
}
