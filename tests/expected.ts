// Compares pages with the ones written down in tests/pages/. Part of the plan: never change this file, and never the files in tests/pages/.
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { View } from '../src/ui/blocks.ts';
import { outline } from './outline.ts';

/** file: 36a for tests/pages/36a.txt. A page begins with a line === and its name */
export function pagesIn(file: string): { same: (name: string, view: View) => void; names: string[]; used: Set<string> } {
  const all = new Map(readFileSync(new URL(`./pages/${file}.txt`, import.meta.url), 'utf8').split(/^=== /m).slice(1).map((one): [string, string] => { const end = one.indexOf('\n'); return [one.slice(0, end), one.slice(end + 1)]; }));
  const used = new Set<string>();
  return { names: [...all.keys()], used, same: (name, view) => {
    used.add(name);
    const wanted = all.get(name);
    if (wanted === undefined) throw new Error('tests/pages/' + file + '.txt has no page "' + name + '"');
    expect(outline(view)).toBe(wanted);
  } };
}
