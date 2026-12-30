import { afterEach, describe, expect, it, vi } from 'vitest';
import { states } from '../states/index.ts';
import type { Look } from '../src/ui/blocks.ts';
import { draw, looks, sample, wrong } from './drawn.ts';

const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined);
afterEach(() => { expect(complaints.mock.calls.map((call) => String(call[0]))).toEqual([]); complaints.mockClear(); });

describe('every sample in four looks', () => {
  const ids = [...states.keys()];
  it.each(looks)('$theme, $light, wide: $wide', (look) => {
    const found = ids.flatMap((id) => wrong(sample(id, look), look).map((one) => id + ': ' + one));
    expect(found).toEqual([]);
  });
});
describe('where things stand', () => {
  const phone = looks[0] as Look;
  const wide = looks[2] as Look;
  const order = (html: string, ...parts: string[]): boolean => { const at = parts.map((part) => html.indexOf(part)); return at.every((one, i) => one >= 0 && (i === 0 || one > (at[i - 1] ?? 0))); };
  it('the search is at the thumb on a phone, and under the title on a wide screen', () => {
    expect(order(draw(sample('topics.list', phone), phone), 'class="scroll"', '</ul></div><div class="foot">', 'data-ui="find"')).toBe(true);
    expect(order(draw(sample('topics.list', wide), wide), 'class="scroll"', 'title-top', 'data-ui="find"', 'class="seg"')).toBe(true);
    expect(order(draw(sample('topics.search', wide), wide), 'id="page"', 'data-ui="find"', 'class="scroll"')).toBe(true);
  });
  it('a message stands above the search or the answer, never on top of them', () => {
    expect(order(draw(sample('topics.added', phone), phone), 'class="foot"', 'class="toast"', 'data-ui="find"')).toBe(true);
    expect(order(draw(sample('models.removed', phone), phone), 'class="scroll"', 'class="toast"', '</main>')).toBe(true);
  });
  it('a page without a title says what it is to people who don\'t see it', () => {
    expect(draw(sample('topics.search', phone), phone)).toContain('<h1 class="unseen">Networking</h1>');
  });
});
