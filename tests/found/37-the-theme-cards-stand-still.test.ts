import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { Block, Theme } from '../../src/ui/blocks.ts';
import { OneBlock } from '../../src/ui/parts.tsx';
import { world } from '../hands.ts';

const css = readFileSync(new URL('../../src/ui/app.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../../tokens/tokens.css', import.meta.url), 'utf8');
const THEMES: Theme[] = ['charcoal', 'rosewood', 'gold'];

/** What the page Look shows once this theme was tapped */
async function body(theme: Theme): Promise<Block[]> {
  const w = await world({}, null, false);
  await w.driver.act({ do: 'go', to: { page: 'look' } });
  await w.driver.act({ do: 'theme', theme });
  await w.rest();
  const view = w.driver.view();
  if (view.is !== 'page') throw new Error('no page');
  return view.body;
}
const drawn = (of: Block, theme: Theme): string => renderToStaticMarkup(createElement(OneBlock, { of, act: () => undefined, look: { theme, light: 'night', wide: false } }));

it('the room beside the cards is the same in every theme', () => {
  const root = /^:root \{([^}]*)\}/m.exec(tokens)?.[1] ?? '';
  const room = /^\.tiles \{[^}]*padding-inline: var\((--[\w-]+)\)/m.exec(css)?.[1] ?? 'none';
  expect(root).toContain(`${room}:`);
  for (const theme of THEMES) expect(new RegExp(`\\[data-theme="${theme}"\\] \\{([^}]*)\\}`).exec(tokens)?.[1]).not.toContain(`${room}:`);
});

it('the page consists of the same pieces, whichever theme is on', async () => {
  const [first, ...others] = await Promise.all(THEMES.map(body));
  const without = (blocks: Block[] | undefined) => blocks?.map((one) => (one.is === 'tiles' ? { ...one, on: null } : one));
  for (const other of others) expect(without(other)).toEqual(without(first));
});

it.each(THEMES)('%s: all three sentences hold their room, and only its own is seen and read aloud', async (theme) => {
  const tiles = (await body(theme)).find((one) => one.is === 'tiles');
  if (tiles === undefined) throw new Error('no tiles');
  const sentences = [...drawn(tiles, theme).matchAll(/<p ([^>]*)>([^<]*)<\/p>/g)].map(([, has = '', words = '']) => ({ theme: /data-theme="(\w+)"/.exec(has)?.[1], hidden: has.includes('aria-hidden="true"'), words }));
  expect(sentences.map((one) => one.theme)).toEqual(THEMES);
  expect(sentences.filter((one) => !one.hidden).map((one) => one.theme)).toEqual([theme]);
  expect(new Set(sentences.map((one) => one.words)).size).toBe(3);
  for (const { words } of sentences) expect(words).toMatch(/\. For this device only\.$/);
});
