import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/ui/app.css', import.meta.url), 'utf8');
const tokens = JSON.parse(readFileSync(new URL('../../tokens/themes.json', import.meta.url), 'utf8')) as {
  themes: Record<string, { shape: { 'group-x': number } }>;
  shared: { space: number[] };
};
const REM = 16;
// The owner's phone, and the narrowest one that is still common
const PHONES = [381, 360];

it.each(Object.keys(tokens.themes))('the three themes stand in one row on a phone: %s', (theme) => {
  const rule = /^\.tiles \{[^}]*minmax\(([\d.]+)rem, 1fr\)[^}]*gap: var\(--space-(\d)\)/m.exec(css);
  const least = Number(rule?.[1]) * REM;
  const gap = tokens.shared.space[Number(rule?.[2]) - 1] ?? Number.NaN;
  const side = tokens.themes[theme]?.shape['group-x'] ?? Number.NaN;
  for (const phone of PHONES) expect(3 * least + 2 * gap).toBeLessThanOrEqual(phone - 2 * side);
});
