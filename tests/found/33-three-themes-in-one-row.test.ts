import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/ui/app.css', import.meta.url), 'utf8');
const tokens = JSON.parse(readFileSync(new URL('../../tokens/themes.json', import.meta.url), 'utf8')) as { shared: { space: number[] } };
const space = (step: string | undefined): number => tokens.shared.space[Number(step) - 1] ?? Number.NaN;
const REM = 16;
// The owner's phone, and the narrowest one that is still common
const PHONES = [381, 360];

it.each(PHONES)('the three themes stand in one row on a phone %i wide', (phone) => {
  const rule = /^\.tiles \{[^}]*minmax\(([\d.]+)rem, 1fr\)[^}]*gap: var\(--space-(\d)\)[^}]*padding-inline: var\(--space-(\d)\)/m.exec(css);
  expect(3 * Number(rule?.[1]) * REM + 2 * space(rule?.[2])).toBeLessThanOrEqual(phone - 2 * space(rule?.[3]));
});
