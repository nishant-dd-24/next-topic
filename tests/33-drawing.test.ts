import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { get, states } from '../states/index.ts';
import type { Block, Look, Row as RowData, View } from '../src/ui/blocks.ts';
import { Blocks, Drawing, Row } from '../src/ui/parts.tsx';

const look: Look = { theme: 'charcoal', light: 'night', wide: false };
const views = [...states.keys()].map((id): View => { const { kb: _kb, ...sample } = get(id, look); return { ...sample, id, key: id }; });
/** Every different block and row of all samples */
function all<T>(is: (one: Record<string, unknown>) => boolean): T[] {
  const found = new Map<string, T>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (typeof node !== 'object' || node === null) return;
    if (is(node as Record<string, unknown>)) found.set(JSON.stringify(node), node as T);
    Object.values(node).forEach(walk);
  };
  walk(views);
  return [...found.values()];
}
const BLOCKS = new Set(['notice', 'title', 'head', 'section', 'says', 'empty', 'bones', 'choices', 'pair', 'seg', 'tiles', 'past', 'block', 'push', 'group']);
const ROWS = new Set(['row', 'value', 'pick', 'toggle', 'part', 'note', 'no', 'count', 'key', 'move', 'field', 'facts', 'words', 'meter']);
const blocks = all<Block>((one) => BLOCKS.has(String(one['is'])));
const rows = all<RowData>((one) => ROWS.has(String(one['is'])));
const drawn = (node: ReactNode): string => renderToStaticMarkup(node);
const plain = (html: string): string => html.replace(/<[^>]*>/g, ' ').replaceAll('&#x27;', '\'').replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replace(/\s+/g, ' ');
/** All finished texts of a piece, and how many things in it can be tapped */
function inside(node: unknown): { texts: string[]; taps: number } {
  const texts: string[] = [];
  let taps = 0;
  const QUIET = new Set(['is', 'go', 'id', 'key', 'field', 'type', 'parts', 'kind', 'topic', 'title', 'ph', 'place', 'menu', 'theme', 'light', 'on', 'quoted', 'up', 'down', 'value', 'label']);
  const walk = (one: unknown, name: string, of: string): void => {
    if (typeof one === 'string') { if (!QUIET.has(name) && !(name === 'v' && (of === 'field' || of === 'seg')) && !(name === 'name' && (of === 'pick' || of === 'seg')) && !(name === 'pairs') && !(name === 'arrive') || (name === 'label' && (of === 'btn' || of === 'act' || of === 'field'))) texts.push(one); return; }
    if (Array.isArray(one)) { one.forEach((each) => { walk(each, name, of); }); return; }
    if (typeof one !== 'object' || one === null) return;
    const name_of = (one as Record<string, unknown>)['is'];
    const is = typeof name_of === 'string' ? name_of : of;
    if ('go' in one && (one as Record<string, unknown>)['off'] !== true) taps += 1;
    if (is === 'move') taps += Number((one as { up: unknown }).up !== null) + Number((one as { down: unknown }).down !== null);
    if ('tiles' in one) taps += (one.tiles as unknown[]).length;
    if (is === 'field') taps += 1;
    for (const [key, value] of Object.entries(one)) if (key !== 'go' && key !== 'pairs' && !(is === 'tiles' && key === 'theme')) walk(value, key, is);
  };
  walk(node, '', '');
  return { texts, taps };
}
const css = readFileSync(new URL('../src/ui/app.css', import.meta.url), 'utf8');
const known = new Set([...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map(([, name]) => name));
for (const mark of 'fhoes') known.add(mark); // one letter for each part of a topic
function whole(html: string, node: unknown): string[] {
  const { texts, taps } = inside(node);
  const text = plain(html);
  return [
    ...texts.filter((one) => one.trim() !== '' && !text.includes(one.replace(/\s+/g, ' ').trim())).map((one) => 'missing: ' + one),
    ...((n) => (n === taps ? [] : [`${String(n)} buttons and fields, not ${String(taps)}`]))((html.match(/<(button|input|textarea)\b(?![^>]*aria-disabled)/g) ?? []).length),
    ...[...html.matchAll(/class="([^"]*)"/g)].flatMap(([, names = '']) => names.split(' ')).filter((name) => name !== '' && !known.has(name)).map((name) => 'no such class: ' + name),
    ...(/style="(?!--fill:|touch-action:)/.test(html) ? ['a style of its own'] : []), ...(/on[a-z]+="/.test(html) ? ['a handler as text'] : []),
  ];
}
const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined);
afterEach(() => { expect(complaints.mock.calls.map((call) => String(call[0]))).toEqual([]); complaints.mockClear(); });

describe('every piece shows all it was given', () => {
  it(`rows: ${String(rows.length)} different ones`, () => {
    expect(new Set(rows.map((row) => row.is)).size).toBe(ROWS.size);
    for (const row of rows) expect(whole(drawn(createElement(Row, { row, act: () => undefined })), row), JSON.stringify(row)).toEqual([]);
  });
  it(`blocks: ${String(blocks.length)} different ones`, () => {
    expect(new Set(blocks.map((one) => one.is)).size).toBeGreaterThanOrEqual(BLOCKS.size - 2);
    for (const one of blocks) expect(whole(drawn(createElement(Blocks, { kids: [one], act: () => undefined, look })), one), JSON.stringify(one).slice(0, 300)).toEqual([]);
  });
  it('a grey button can be read but not tapped', () => {
    const html = drawn(createElement(Blocks, { kids: [{ is: 'choices', kids: [{ is: 'btn', label: 'Go', go: { do: 'back' }, off: true }] }], act: () => undefined, look }));
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain(' disabled');
  });
  it('words from a person or a tutor stay words', () => {
    const html = drawn(createElement(Blocks, { kids: [{ is: 'past', turns: [{ is: 'turn', kids: [{ is: 'mine', said: '<img src=x onerror=alert(1)> & co', quoted: '& co' }, { is: 'reply', words: '<b>x</b>' }] }] }], act: () => undefined, look }));
    expect(html).not.toMatch(/<img|<b>x/);
    expect(html).toContain('<mark>&amp; co</mark>');
  });
});
describe('the drawing', () => {
  const pairs = (text: string): [string, string][] => text.split(',').map((one) => { const [a = '', b = ''] = one.trim().split(' -> '); return [a, b]; });
  it('up to six boxes with arrows downwards', () => {
    const html = drawn(createElement(Drawing, { pairs: pairs('parent -> page, child -> page, page -> fault, fault -> copy') }));
    expect(html.match(/<rect/g)).toHaveLength(5);
    expect(html.match(/<path/g)).toHaveLength(4);
    expect(html).toContain('viewBox="0 0 336 264"');
    expect(html).toContain('aria-label="parent to page, child to page, page to fault, fault to copy"');
    expect(html).toContain('<rect x="1');
  });
  it('a circle, too many boxes or too many beside each other become lines of text', () => {
    for (const text of ['a -> b, b -> a', 'a -> b, b -> c, c -> d, d -> e, e -> f, f -> g', 'a -> x, b -> x, c -> x, d -> x']) {
      const html = drawn(createElement(Drawing, { pairs: pairs(text) }));
      expect(html).not.toContain('<svg');
      expect(html).toContain('a leads to');
    }
  });
});
