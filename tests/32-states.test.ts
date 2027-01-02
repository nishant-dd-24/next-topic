import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Look } from '../src/ui/blocks.ts';
import { TEXTS } from '../src/ui/generated.ts';
import { t } from '../src/ui/t.ts';
import { get, states } from '../states/index.ts';

const look: Look = { theme: 'charcoal', light: 'night', wide: false };
const all = (one: Look = look): string => [...states.keys()].map((id) => JSON.stringify(get(id, one))).join('\n');

describe('the samples of all states', () => {
  it('there are 183, with the names of the list', () => {
    const list = readFileSync('states/names.txt', 'utf8').trim().split('\n');
    expect(list).toHaveLength(183);
    expect([...states.keys()].sort()).toEqual([...list].sort());
  });
  it('each can be made in each look, and no text has an open place', () => {
    for (const theme of ['charcoal', 'rosewood', 'gold'] as const) for (const light of ['night', 'day', 'auto'] as const) for (const wide of [false, true]) expect(all({ theme, light, wide })).not.toMatch(/\{\w+\}|undefined/);
  });
  it('one main button at most', () => {
    for (const id of states.keys()) {
      const { over, ...page } = get(id, look);
      for (const each of [page, over ?? {}]) expect((JSON.stringify(each).match(/"is":"btn"/g) ?? []).length, id).toBeLessThanOrEqual(1);
    }
  });
});

describe('texts', () => {
  it('fills in values and leaves nothing open', () => {
    expect(t('do.back')).toBe('Back');
    expect(t('why.help', { day: 'Tuesday' })).toBe('Due since Tuesday. Last time you needed help.');
    expect(t('test.limit', { n: 2, all: 40, max: 3 })).toBe('2 of 40, at most 3');
  });
  it('a value with braces or a dollar sign stays as it is', () => {
    expect(t('topics.addThis', { text: '$& {day} $1' })).toBe('Add “$& {day} $1”');
  });
  it('no text has a sign or a word that the rules forbid', () => {
    expect(Object.entries(TEXTS).filter(([, text]) => /[·→]|[!]|\p{Extended_Pictographic}|\b(oops|please|sorry|submit)\b/iu.test(text))).toEqual([]);
  });
});
