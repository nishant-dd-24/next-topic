import { describe, expect, it } from 'vitest';
import { currentList, undoneCodes } from '../src/core/list.ts';
import type { ListInput } from '../src/core/list.ts';
import type { Change, Entry, ListFile, SyllabusFile } from '../src/core/types.ts';
import { madeUpTopic } from './build.ts';

const topic = (id: string, title: string) => ({ ...madeUpTopic(['A'], id), title });
const list: ListFile = {
  v: 1, built: '2026-12-27T08:00:00+05:30', rules: '', draft: '', look: '', order: ['a.one', 'b.two', 'c.three'], renamed: {}, confirmed: {},
  topics: [topic('a.one', 'One'), topic('b.two', 'Two'), topic('c.three', 'Three')],
};
const starter: ListFile = { ...list, order: ['start.one'], topics: [topic('start.one', 'Starter')] };
const syllabus: SyllabusFile = { v: 1, topics: [['net.dns', 'Name lookup', 'Networks', ['a.one']]] };
/** Codes grow with the minute, so the order is easy to see */
const change = (minute: number, what: Change, more: Partial<{ old: boolean; code: string }> = {}): Entry => {
  const code = more.code ?? 'aaaa' + '23456789'.charAt(Math.floor(minute / 8)) + '23456789'.charAt(minute % 8);
  const at = `2026-12-27T09:${String(minute).padStart(2, '0')}:00+05:30`;
  return { path: `phone/2026-12/27-09${String(minute).padStart(2, '0')}-${code}`, old: more.old ?? false, file: { v: 1, kind: 'change', code, at, ...what } };
};
const now = (entries: Entry[], more: Partial<ListInput> = {}) =>
  currentList({ list, starter, syllabus, entries, answered: new Set(), ...more });

describe('changes to the list', () => {
  it('nothing changed: the list as published', () => {
    const result = now([]);
    expect(result.order).toEqual(['a.one', 'b.two', 'c.three']);
    expect(result.topics['a.one']).toMatchObject({ title: 'One', note: '', added: null, hidden_until: null, checked: true });
    expect(result).toMatchObject({ dropped: [], conflicts: [] });
  });
  it('adds at the end or in front of a topic', () => {
    const own = change(1, { do: 'add', topic: 'new-aaaa23', now: { title: 'My topic', note: 'from work', before: null } });
    const known = change(2, { do: 'add', topic: 'net.dns', now: { title: 'dns', note: '', before: 'b.two' } });
    const result = now([known, own]);
    expect(result.order).toEqual(['a.one', 'net.dns', 'b.two', 'c.three', 'new-aaaa23']);
    expect(result.topics['new-aaaa23']).toMatchObject({ title: 'My topic', note: 'from work', subject: 'Added by you', needs: [], parts: [], checked: false, added: '2026-12-27T09:01:00+05:30' });
    // A topic of the syllabus keeps its proper name
    expect(result.topics['net.dns']).toMatchObject({ title: 'Name lookup', subject: 'Networks', needs: ['a.one'] });
  });
  it('the same topic added on both devices stands there once', () => {
    const add = (minute: number, before: string | null) => change(minute, { do: 'add', topic: 'net.dns', now: { title: 'dns', note: '', before } });
    expect(now([add(1, null), add(2, 'a.one')]).order).toEqual(['net.dns', 'a.one', 'b.two', 'c.three']);
  });
  it('moves, also in front of a topic that is gone', () => {
    expect(now([change(1, { do: 'move', topic: 'c.three', was: { before: null }, now: { before: 'a.one' } })]).order).toEqual(['c.three', 'a.one', 'b.two']);
    expect(now([
      change(1, { do: 'drop', topic: 'b.two' }), change(2, { do: 'move', topic: 'a.one', was: { before: 'b.two' }, now: { before: 'b.two' } }),
    ]).order).toEqual(['c.three', 'a.one']);
    expect(now([change(1, { do: 'move', topic: 'a.one', was: { before: 'b.two' }, now: { before: 'a.one' } })]).order).toEqual(['a.one', 'b.two', 'c.three']);
    expect(now([change(1, { do: 'move', topic: 'x.gone', was: { before: null }, now: { before: null } })]).order).toEqual(['a.one', 'b.two', 'c.three']);
  });
  it('hides until a day, drops, and brings back what is added again', () => {
    const later = change(1, { do: 'later', topic: 'a.one', until: '2027-01-26' });
    const drop = change(2, { do: 'drop', topic: 'b.two' });
    expect(now([later, drop])).toMatchObject({ order: ['a.one', 'c.three'], dropped: ['b.two'], topics: { 'a.one': { hidden_until: '2027-01-26' } } });
    const back = change(3, { do: 'add', topic: 'b.two', now: { title: 'Two', note: '', before: null } });
    expect(now([later, drop, back])).toMatchObject({ order: ['a.one', 'c.three', 'b.two'], dropped: [] });
  });
  it('an undo takes one change back, wherever it stands in the list of files', () => {
    const drop = change(1, { do: 'drop', topic: 'a.one' });
    const undo = change(2, { do: 'undo', of: 'aaaa23' });
    expect(drop.file.code).toBe('aaaa23');
    expect(now([undo, drop]).order).toEqual(['a.one', 'b.two', 'c.three']);
    expect([...undoneCodes([undo, drop])]).toEqual(['aaaa23']);
  });
  it('an undo in the same second counts, whatever the codes say', () => {
    const drop = change(1, { do: 'drop', topic: 'a.one' });
    for (const code of ['222222', 'zzzzzz']) {
      const undo = { ...drop, file: { v: 1, kind: 'change', code, at: drop.file.kind === 'change' ? drop.file.at : '', do: 'undo', of: drop.file.code } } as typeof drop;
      expect(undoneCodes([drop, undo]).size).toBe(1);
    }
  });
  it('an undo older than its change does nothing', () => {
    expect(undoneCodes([change(1, { do: 'undo', of: 'aaaa25' }), change(3, { do: 'drop', topic: 'a.one' })]).size).toBe(0);
  });
  it('leaves out what phone.ts has worked in already', () => {
    expect(now([change(1, { do: 'drop', topic: 'a.one' }, { old: true })]).order).toEqual(['a.one', 'b.two', 'c.three']);
  });
  it('keeps notes, hidden days and dropped topics that the last publish took over', () => {
    const published: ListFile = { ...list, own: {
      'a.one': { note: 'for work', added: '2026-12-20T09:00:00+05:30' }, 'b.two': { hidden_until: '2027-01-26' }, 'd.gone': { dropped: true } } };
    const result = now([], { list: published });
    expect(result.topics['a.one']).toMatchObject({ note: 'for work', added: '2026-12-20T09:00:00+05:30' });
    expect(result.topics['b.two']?.hidden_until).toBe('2027-01-26');
    expect(result.dropped).toEqual(['d.gone']);
  });
  it('finds a topic by its old name', () => {
    const renamed = { ...list, renamed: { 'new-aaaa99': 'b.two' } };
    expect(now([change(1, { do: 'drop', topic: 'new-aaaa99' })], { list: renamed }).order).toEqual(['a.one', 'c.three']);
  });
});

describe('the same topic edited on both devices', () => {
  const edit = (minute: number, was: string, title: string) => change(minute, { do: 'edit', topic: 'a.one', was: { title: was }, now: { title } });
  it('one after the other is no conflict', () => {
    expect(now([edit(1, 'One', 'Uno'), edit(2, 'Uno', 'Eins')])).toMatchObject({ conflicts: [], topics: { 'a.one': { title: 'Eins' } } });
  });
  it('without knowing of each other: the newest counts, both are shown', () => {
    const result = now([edit(2, 'One', 'Eins'), edit(1, 'One', 'Uno')]);
    expect(result.topics['a.one']?.title).toBe('Eins');
    expect(result.conflicts).toEqual([{ topic: 'a.one', field: 'title', newest: 'Eins', other: 'Uno' }]);
  });
  it('a later choice settles it', () => {
    const result = now([edit(1, 'One', 'Uno'), edit(2, 'One', 'Eins'), edit(3, 'Eins', 'Uno')]);
    expect(result).toMatchObject({ conflicts: [], topics: { 'a.one': { title: 'Uno' } } });
  });
  it('the same new text on both sides is no conflict', () => {
    expect(now([edit(1, 'One', 'Uno'), edit(2, 'One', 'Uno')]).conflicts).toEqual([]);
  });
  it('a title and a note don\'t disturb each other', () => {
    const note = change(2, { do: 'edit', topic: 'a.one', was: { note: '' }, now: { note: 'hm' } });
    expect(now([edit(1, 'One', 'Uno'), note])).toMatchObject({ conflicts: [], topics: { 'a.one': { title: 'Uno', note: 'hm' } } });
  });
});

describe('drafts and starter topics', () => {
  const draft = (minute: number, name: string): Entry => {
    const code = 'bbbb2' + '23456789'.charAt(minute);
    const at = `2026-12-27T10:0${String(minute)}:00+05:30`;
    return { path: `phone/2026-12/27-100${String(minute)}-${code}`, old: false,
      file: { v: 1, kind: 'draft', code, at, topic: 'new-aaaa23', by: { model: 'm', thinking: 'high' }, parts: madeUpTopic([name]).parts } };
  };
  const add = change(1, { do: 'add', topic: 'new-aaaa23', now: { title: 'My topic', note: '', before: null } });
  it('a draft gives a topic its parts, unchecked, and the earlier of two counts', () => {
    const result = now([draft(2, 'Later'), draft(1, 'Earlier'), add]);
    expect(result.topics['new-aaaa23']).toMatchObject({ checked: false, parts: [{ name: 'Earlier' }] });
  });
  it('a draft never replaces parts from the list', () => {
    const entry = draft(1, 'Draft');
    if (entry.file.kind === 'draft') entry.file.topic = 'a.one';
    expect(now([entry]).topics['a.one']).toMatchObject({ checked: true, parts: [{ name: 'A' }] });
  });
  it('a starter topic stays only if something was learned in it', () => {
    expect(now([]).order).not.toContain('start.one');
    expect(now([], { answered: new Set(['start.one']) })).toMatchObject({ order: ['a.one', 'b.two', 'c.three', 'start.one'], topics: { 'start.one': { title: 'Starter' } } });
    expect(now([change(1, { do: 'drop', topic: 'start.one' })], { answered: new Set(['start.one']) }).order).not.toContain('start.one');
    expect(now([], { list: starter }).order).toEqual(['start.one']);
  });
});
