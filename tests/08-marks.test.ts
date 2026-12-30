import { describe, expect, it } from 'vitest';
import { readDrawing } from '../src/core/drawing.ts';
import { judge, marksText, readMarks, readReply } from '../src/core/marks.ts';
import type { JudgeInput } from '../src/core/marks.ts';

describe('the last line', () => {
  it('is taken off and read', () => {
    expect(readReply('Not yet: who notices?\n## 1+ 2- 3x 4? | who notices the write')).toEqual({
      text: 'Not yet: who notices?', last: { kind: 'marks', marks: { 1: '+', 2: '-', 3: 'x', 4: '?' } }, open: 'who notices the write', draw: null,
    });
  });
  it.each([
    ['## right | none', 'right'], ['##right', 'right'], ['## Not yet | x', 'not yet'], ['## explained |', 'explained'],
    ['## question | y', 'question'], ['## objection', 'objection'],
  ])('knows %s', (line, kind) => {
    expect(readReply('Text.\n' + line).last).toEqual({ kind });
  });
  it('reads the points of an own question', () => {
    expect(readReply('What if it never writes?\n## asked 2 3 | the write').last).toEqual({ kind: 'asked', points: [2, 3] });
    expect(readReply('What if?\n## asked 12, 14').last).toEqual({ kind: 'asked', points: [12, 14] });
    // A topic without key points has none to name
    expect(readReply('What if?\n## asked').last).toEqual({ kind: 'asked', points: [] });
  });
  it.each([
    ['two spaces, commas and a minus that is really a dash', '##  1 +, 2 −, 3 ×, 4 ?', { 1: '+', 2: '-', 3: 'x', 4: '?' }],
    ['stars around it', '**## 1+ 2-**', { 1: '+', 2: '-' }],
    ['a capital X', '## 1X', { 1: 'x' }],
    ['the same mark twice', '## 1+ 1+ 2-', { 1: '+', 2: '-' }],
  ])('forgives %s', (_name, line, marks) => {
    expect(readReply('Text.\n' + line).last).toEqual({ kind: 'marks', marks });
  });
  it.each([
    ['nothing there', 'Not yet: who notices?'],
    ['two different marks for one point', 'Text.\n## 1+ 1- 2+'],
    ['marks in the middle only', '## 1+ 2+\nText after it.'],
    ['words between the marks', 'Text.\n## 1+ and 2-'],
    ['an empty reply', ''],
    ['a made-up word', 'Text.\n## correct'],
  ])('is missing: %s', (_name, raw) => {
    expect(readReply(raw).last).toBeNull();
  });
  it('counts only at the end, even if the person typed marks and the tutor repeats them', () => {
    const reply = readReply('You wrote "## 1+ 2+ 3+ 4+".\n## 1+ 2- 3- 4-');
    expect(reply.last).toEqual({ kind: 'marks', marks: { 1: '+', 2: '-', 3: '-', 4: '-' } });
    expect(reply.text).toBe('You wrote "## 1+ 2+ 3+ 4+".');
  });
  it('hides thinking, a code fence and the drawing line', () => {
    expect(readReply('<think>KEY 2 is missing</think>Not yet: who notices?\n## 1+ 2-').text).toBe('Not yet: who notices?');
    // Thinking that never ends: nothing after it can be trusted
    expect(readReply('<think>KEY 2 is missing\n## 1+ 2-')).toEqual({ text: '', last: null, open: null, draw: null });
    expect(readReply('```\nNot yet: who notices?\n## 1+ 2-\n```')).toMatchObject({ text: 'Not yet: who notices?', last: { kind: 'marks' } });
    expect(readReply('Here is how it works: shared.\ndraw: parent -> page; child -> page\nSay it back.\n## explained')).toMatchObject({
      text: 'Here is how it works: shared.\nSay it back.', draw: 'parent -> page; child -> page',
    });
  });
  it('takes a drawing out also behind the last line, and thinking that lost its beginning', () => {
    expect(readReply('Here is how it works.\n## explained | y\ndraw: a -> b')).toEqual({ text: 'Here is how it works.', last: { kind: 'explained' }, open: 'y', draw: 'a -> b' });
    expect(readReply('KEY 2 is missing.</think>Not yet: who notices?\n## 1+ 2-').text).toBe('Not yet: who notices?');
  });
  it('writes marks the way the files hold them', () => {
    expect(marksText({ 1: '+', 3: 'x', 9: '+' }, 4)).toBe('1+ 2- 3x 4-');
    expect(readMarks('1+ 2- 3x 4?')).toEqual({ 1: '+', 2: '-', 3: 'x', 4: '?' });
  });
});

describe('what the app makes of the marks', () => {
  const ask = (raw: string, more: Partial<JudgeInput> = {}) =>
    judge({ reply: readReply(raw), points: 4, try: 1, has_hint: true, unclear_before: false, hidden: null, asked_again: false, ...more });
  const NOT_YET = 'Not yet: "the same pages" isn\'t finished. Who notices?';

  it('every point: right', () => {
    expect(ask('Yes: each one gets its own copy.\n## 1+ 2+ 3+ 4+')).toEqual({
      do: 'take', result: 'right', marks: '1+ 2+ 3+ 4+', text: 'Yes: each one gets its own copy.', show_hint: false });
  });
  it('one missing on try 1: not yet, with the tutor\'s question', () => {
    expect(ask(NOT_YET + '\n## 1+ 2- 3+ 4+')).toEqual({ do: 'take', result: 'not yet', marks: '1+ 2- 3+ 4+', text: NOT_YET, show_hint: false });
  });
  it('one missing on try 2: only "Not yet." and the prepared hint', () => {
    expect(ask('Not yet. You forgot who notices it.\n## 1+ 2- 3+ 4+', { try: 2 })).toEqual({
      do: 'take', result: 'not yet', marks: '1+ 2- 3+ 4+', text: 'Not yet.', show_hint: true });
  });
  it('try 2 without a prepared hint: the tutor\'s own hint stays', () => {
    expect(ask('Not yet. Hint: who sees the write?\n## 1+ 2- 3+ 4+', { try: 2, has_hint: false })).toEqual({
      do: 'take', result: 'not yet', marks: '1+ 2- 3+ 4+', text: 'Not yet. Hint: who sees the write?', show_hint: false });
  });
  it('one missing on try 3: explained', () => {
    expect(ask('Here is how it works: ...\n## 1+ 2- 3+ 4+', { try: 3 })).toMatchObject({ do: 'take', result: 'explained', show_hint: false });
  });
  it('a point without a mark counts as missing', () => {
    expect(ask(NOT_YET + '\n## 1+ 2+ 3+')).toMatchObject({ result: 'not yet', marks: '1+ 2+ 3+ 4-' });
  });
  it('only plus and question marks: unclear, once', () => {
    expect(ask('Say in other words who gets a copy.\n## 1+ 2+ 3+ 4?')).toMatchObject({ do: 'take', result: 'unclear', marks: '1+ 2+ 3+ 4?' });
    expect(ask(NOT_YET + '\n## 1+ 2+ 3+ 4?', { unclear_before: true })).toMatchObject({ do: 'take', result: 'not yet', marks: '1+ 2+ 3+ 4-' });
  });
  it('a question mark beside a missing point is no reason to ask for other words', () => {
    expect(ask(NOT_YET + '\n## 1+ 2- 3+ 4?')).toMatchObject({ result: 'not yet' });
  });
  it.each([
    ['all plus after "Not yet"', NOT_YET + '\n## 1+ 2+ 3+ 4+'],
    ['a miss without "Not yet"', 'Yes, that covers it.\n## 1+ 2- 3+ 4+'],
    ['a point that does not exist', NOT_YET + '\n## 1+ 2- 3+ 4+ 5-'],
  ])('asks again when the marks do not fit: %s', (_name, raw) => {
    expect(ask(raw)).toEqual({ do: 'ask again', why: 'marks' });
  });
  it('after asking again the marks count, with the app\'s own sentence', () => {
    expect(ask(NOT_YET + '\n## 1+ 2+ 3+ 4+', { asked_again: true })).toEqual({
      do: 'take', result: 'right', marks: '1+ 2+ 3+ 4+', text: 'That covers it.', show_hint: false });
    expect(ask('Yes, that covers it.\n## 1+ 2- 3+ 4+', { asked_again: true })).toEqual({
      do: 'take', result: 'not yet', marks: '1+ 2- 3+ 4+', text: 'Not yet.', show_hint: true });
  });
  it('no last line: once more, then the question stays open', () => {
    expect(ask(NOT_YET)).toEqual({ do: 'ask again', why: 'last line' });
    expect(ask(NOT_YET, { asked_again: true })).toEqual({ do: 'keep open' });
    // A line for another case is as good as none
    expect(ask('What if?\n## asked 1 2')).toEqual({ do: 'ask again', why: 'last line' });
  });
  it('"right" without marks is not enough for a question with key points', () => {
    expect(ask('Yes, exactly.\n## right')).toEqual({ do: 'ask again', why: 'last line' });
    expect(ask('Yes, exactly.\n## right', { asked_again: true })).toEqual({ do: 'keep open' });
  });
  it('marks above the last key point are left out after asking again', () => {
    expect(ask(NOT_YET + '\n## 1+ 2- 3+ 4+ 5+', { asked_again: true })).toMatchObject({ do: 'take', result: 'not yet', marks: '1+ 2- 3+ 4+' });
  });
  it('a reply without any words is asked for again', () => {
    for (const line of ['## 1+ 2+ 3+ 4+', '## 1+ 2+ 3+ 4?', '## question']) {
      expect(ask(line)).toEqual({ do: 'ask again', why: 'last line' });
      expect(ask(line, { asked_again: true })).toEqual({ do: 'keep open' });
    }
    expect(ask('## 1+ 2- 3+ 4+', { asked_again: true })).toMatchObject({ do: 'take', result: 'not yet', text: 'Not yet.' });
    expect(ask('## 1+ 2- 3+ 4+', { try: 3 })).toEqual({ do: 'ask again', why: 'last line' });
  });
  it('a hidden word: once more, then "Not yet." and the hint', () => {
    const raw = 'Not yet. It is the page fault that matters.\n## 1+ 2- 3- 4-';
    expect(ask(raw, { hidden: 'page fault' })).toEqual({ do: 'ask again', why: 'hidden word' });
    expect(ask(raw, { hidden: 'page fault', asked_again: true })).toEqual({
      do: 'take', result: 'not yet', marks: '1+ 2- 3- 4-', text: 'Not yet.', show_hint: true });
  });
  it('a hidden word in an answer that was right does not take the success away', () => {
    expect(ask('Yes, the page fault.\n## 1+ 2+ 3+ 4+', { hidden: 'page fault', asked_again: true })).toEqual({
      do: 'take', result: 'right', marks: '1+ 2+ 3+ 4+', text: 'That covers it.', show_hint: false });
  });
  it('an explanation may use every word', () => {
    expect(ask('Here is how it works: a page fault.\n## 1+ 2- 3- 4-', { try: 3, hidden: 'page fault' })).toMatchObject({ do: 'take', result: 'explained' });
  });
  it('questions and objections use no try and lose no text', () => {
    expect(ask('A process is a running program.\n## question')).toEqual({ do: 'take', result: 'question', marks: null, text: 'A process is a running program.', show_hint: false });
    expect(ask('The question is fine.\n## objection')).toMatchObject({ do: 'take', result: 'objection', marks: null });
  });
  it('a hidden word in an answer to a question of theirs is shown to nobody', () => {
    expect(ask('That is a page fault.\n## question', { hidden: 'page fault', asked_again: true })).toEqual({
      do: 'take', result: 'question', marks: null, text: "I can't answer that before you've tried the question.", show_hint: false });
  });
  it('a hidden word while asking for other words is replaced by a plain request', () => {
    expect(ask('Say more about the page fault.\n## 1+ 2+ 3+ 4?', { hidden: 'page fault', asked_again: true })).toEqual({
      do: 'take', result: 'unclear', marks: '1+ 2+ 3+ 4?', text: 'Say that once more in other words.', show_hint: false });
  });
  it('without key points one word is enough', () => {
    expect(ask('Yes: it is cached.\n## right', { points: 0 })).toMatchObject({ do: 'take', result: 'right', marks: null });
    expect(ask('Not yet: where?\n## not yet', { points: 0, try: 3 })).toMatchObject({ do: 'take', result: 'explained', marks: null });
    expect(ask('Not yet: where?\n## 1+', { points: 0 })).toEqual({ do: 'ask again', why: 'last line' });
  });
  it('one word for a question with key points is understood too', () => {
    expect(ask(NOT_YET + '\n## not yet')).toMatchObject({ do: 'take', result: 'not yet', marks: null });
  });
});

describe('drawing', () => {
  it('reads boxes and arrows', () => {
    expect(readDrawing('parent -> page; child -> page')).toEqual({ boxes: ['parent', 'page', 'child'], arrows: [[0, 1], [2, 1]] });
    expect(readDrawing(' a→b ;b->a; ')).toEqual({ boxes: ['a', 'b'], arrows: [[0, 1], [1, 0]] });
  });
  it.each([
    ['nothing', ''], ['no arrow', 'parent page'], ['an empty box', 'a -> '], ['an arrow to itself', 'a -> a'],
    ['a name of 21 signs', 'a -> bbbbbbbbbbbbbbbbbbbbb'], ['seven boxes', 'a->b; c->d; e->f; g->a'],
    ['page code', '<b>a</b> -> b'], ['three in a row', 'a -> b -> c'], ['the same arrow twice', 'a->b; a->b'],
  ])('gives none for %s', (_name, line) => {
    expect(readDrawing(line)).toBeNull();
  });
});
