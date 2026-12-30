import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const texts = JSON.parse(read('copy/strings.json')) as { android: Record<string, string>; old: { title: string; why: string } };

describe('texts that stand outside the page are the same ones', () => {
  it('Android\'s own: the name under the icon and the shortcuts', () => {
    const xml = read('android/app/src/main/res/values/strings.xml');
    const found = Object.fromEntries([...xml.matchAll(/<string name="(\w+)">([^<]*)<\/string>/g)].map(([, name = '', text = '']) => [name, text]));
    const { android } = texts;
    expect(found).toEqual({ app_name: android['name'], shortcut_carry_on: android['carryOn'], shortcut_carry_on_long: android['carryOnLong'], shortcut_ask: android['ask'], shortcut_ask_long: android['askLong'] });
    expect(android['shareName']).toBe(android['name']);
  });
  it('the page for a web view that is too old', () => {
    const old = read('public/old.js').replaceAll("\\'", "'");
    expect(old).toContain(texts.old.title);
    expect(old).toContain(texts.old.why);
  });
});
