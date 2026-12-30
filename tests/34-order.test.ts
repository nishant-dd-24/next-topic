import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { get } from '../states/index.ts';
import type { Look, View } from '../src/ui/blocks.ts';
import { Screen } from '../src/ui/screen.tsx';

const look = (theme: Look['theme'], wide = false): Look => ({ theme, light: 'night', wide });
const draw = (id: string, how: Look, more: Partial<View> = {}): string => { const { kb: _kb, ...one } = get(id, how); return renderToStaticMarkup(createElement(Screen, { view: { ...one, id, key: id, ...more } as View, look: how, act: () => undefined })); };
const order = (html: string, ...parts: string[]): string[] => { let from = 0; const lost: string[] = []; for (const part of parts) { const at = html.indexOf(part, from); if (at < 0) lost.push(part); else from = at; } return lost; };

describe('Now', () => {
  it('question on top, the others, the answer box at the thumb', () => {
    expect(order(draw('now.open', look('charcoal')), 'class="name"', 'class="scroll"', 'class="x first"', 'class="ask"', '<h2>', 'class="under"', 'class="section push"', 'class="group"', 'class="pair"', 'class="foot"', 'class="box free"', 'data-ui="answer"', 'class="tabs"')).toEqual([]);
  });
  it('on a wide screen the box follows the question', () => {
    expect(order(draw('now.open', look('charcoal', true)), 'class="tabs"', 'class="scroll"', 'class="x first"', 'class="block"', 'data-ui="answer"', 'class="section"', 'class="pair"')).toEqual([]);
  });
  it('in the theme with a card, question and box share one card in the middle', () => {
    expect(order(draw('now.open', look('rosewood')), '<p class="name"></p>', 'class="scroll"', 'class="x push"', '<h1 class="title">', 'class="under"', 'class="parts"', 'class="block"', 'class="card"', 'class="ask"', 'class="box"', 'data-ui="answer"', 'class="section"')).toEqual([]);
  });
  it('the notice stands above the question, the quick check before the others', () => {
    expect(order(draw('now.offline', look('charcoal')), 'class="scroll"', 'class="notice"', 'class="ask"')).toEqual([]);
    expect(order(draw('now.quick', look('charcoal')), 'class="group"', 'Quick check', 'Context switching')).toEqual([]);
  });
});
describe('a lesson', () => {
  it('header, folded question, present question, history, box', () => {
    expect(order(draw('lesson.miss', look('charcoal')), 'class="top back"', '<h1>Part 3 of 3</h1>', 'class="fold"', 'aria-expanded="false"', 'class="pinned"', 'class="ask next"', '<p>', 'class="scroll"', 'role="log"', 'class="turn"', '<mark>', 'class="foot"', 'class="box free"')).toEqual([]);
  });
  it('in the theme with a card the history comes first', () => {
    expect(order(draw('lesson.miss', look('rosewood')), 'class="fold"', 'class="scroll"', 'class="past push"', 'class="foot"', 'class="card"', 'class="ask next"', 'class="box"')).toEqual([]);
  });
  it('after an explanation the box is named by what is to be done', () => {
    expect(order(draw('lesson.explained', look('charcoal')), 'Here is how it works', 'class="drawing"', '<label class="label" for="answer">Say it back in your own words</label>', 'aria-label="Say it back in your own words"')).toEqual([]);
    expect(draw('lesson.explained', look('rosewood'))).toContain('class="ask next"');
  });
  it('a notice stands right above the box, a message above both', () => {
    expect(order(draw('lesson.offline', look('charcoal')), 'class="foot"', 'class="box free"', 'class="waiting"', 'role="status"')).toEqual([]);
    expect(order(draw('lesson.miss', look('charcoal'), { toast: { words: 'Marked' }, notice: { is: 'notice', words: 'Something', acts: [] } }), 'class="foot"', 'class="toast"', 'class="notice"', 'class="box free"')).toEqual([]);
  });
  it('a long question can be scrolled with the keyboard, code too', () => {
    expect(draw('lesson.long', look('charcoal'))).toMatch(/class="pinned" tabindex="0"/);
    expect(draw('lesson.code', look('charcoal'))).toMatch(/<pre class="code" tabindex="0">int counter/);
  });
});
