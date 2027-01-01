import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { get } from '../../states/index.ts';
import type { Look } from '../../src/ui/blocks.ts';
import { Screen } from '../../src/ui/screen.tsx';

const LINE = 'Those were all for today. Tomorrow they start again.';
const draw = (theme: Look['theme'], wide: boolean): string => {
  const look: Look = { theme, light: 'night', wide };
  const { kb: _kb, ...one } = get('now.noothers', look);
  return renderToStaticMarkup(createElement(Screen, { view: { ...one, id: 'now.noothers', key: 'now.noothers' }, look, act: () => undefined }));
};

// Two things that are both pushed down share the free room, and the card between them floats in the middle of the page
it('with a card, only what stands above it is pushed down, and the line follows right under it', () => {
  const html = draw('rosewood', false);
  expect(html).toContain('class="x push"');
  expect(html).toContain(`</div></div><p class="hint-text">${LINE}</p>`);
});
it('on a wide screen the line follows the card too', () => {
  const html = draw('rosewood', true);
  expect(html).not.toContain('push"');
  expect(html).toContain(`</div></div><p class="hint-text">${LINE}</p>`);
});
it.each(['charcoal', 'gold'] as const)('without a card the line stays at the bottom: %s', (theme) => {
  for (const wide of [false, true]) expect(draw(theme, wide)).toContain(`<p class="hint-text push">${LINE}</p>`);
});
