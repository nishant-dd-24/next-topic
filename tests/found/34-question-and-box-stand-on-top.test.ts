import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { get, states } from '../../states/index.ts';
import type { Look } from '../../src/ui/blocks.ts';
import { Screen } from '../../src/ui/screen.tsx';

const LINE = 'Those were all for today. Tomorrow they start again.';
const draw = (id: string, theme: Look['theme'], wide = false): string => {
  const look: Look = { theme, light: 'night', wide };
  const { kb: _kb, ...one } = get(id, look);
  return renderToStaticMarkup(createElement(Screen, { view: { ...one, id, key: id }, look, act: () => undefined }));
};
/** What stands on Now up to the end of the answer box */
const upToTheBox = (html: string): string => html.slice(html.indexOf('<div class="scroll"'), html.indexOf('</textarea>'));
const ids = [...states.keys()].filter((id) => id.startsWith('now.') && id !== 'now.typing' && id !== 'now.reasons');

describe.each(['charcoal', 'rosewood', 'gold'] as const)('%s', (theme) => {
  it('nothing on Now is pushed down, so the free room is at the bottom', () => {
    for (const id of ids) for (const wide of [false, true]) expect(draw(id, theme, wide), id).not.toMatch(/class="[^"]*\bpush\b/);
  });
  it('the box stands in the page under the question, never at its foot', () => {
    for (const id of ids) for (const wide of [false, true]) expect(draw(id, theme, wide), id).not.toContain('class="foot"');
  });
  it('question and box are the same whether others are left or not, and the line follows', () => {
    const [some, none] = [draw('now.open', theme), draw('now.noothers', theme)];
    expect(upToTheBox(none)).toBe(upToTheBox(some));
    expect(upToTheBox(none)).toContain('data-ui="ask"');
    expect(none.slice(none.indexOf('</textarea>'))).toContain(`<p class="hint-text">${LINE}</p>`);
  });
});
