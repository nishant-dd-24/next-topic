import { describe, expect, it } from 'vitest';
import { keyId } from '../src/core/keyid.ts';
import { readDraft, readOrder, readTopicFile, writeOrder, writeTopicFile } from '../src/core/topicfile.ts';
import type { Topic } from '../src/core/types.ts';

const GOOD = `id: os.vm.paging
title: Paging and page faults
subject: Virtual memory
needs: os.vm.address-spaces mem.translation.paging
checked: 2026-12-27, OSTEP chapter 23 and fork(2)

part: Copy-on-write
ask: A process using 4 GB calls fork, and the call returns at once. Why were 4 GB not copied, and what happens when one of the two later writes to a page?
key: both share the same pages; writable pages are marked read-only; the write causes a page fault; the kernel gives the writer its own copy of that page
was: a732a8 reworded
hide: page table; read-only; page fault; copy-on-write
hint: how could the kernel notice the first write to a shared page?
then: The child calls exec straight away. How much of the memory gets copied?
key: almost none, only pages written before exec; exec drops the child's old mappings
hide: almost none; mappings
hint: once the child has become another program, what does it still need from the parent's memory?
`;
const read = async (text: string, published: Topic | null = null) => readTopicFile(text, published);
const good = async (): Promise<Topic> => {
  const { value, problems } = await read(GOOD);
  expect(problems).toEqual([]);
  if (value === null) throw new Error('not read');
  return value.topic;
};
/** Replaces one text in the good file. Fails when it isn't there, so a test can't pass by accident. */
const change = (from: string, to: string) => {
  expect(GOOD).toContain(from);
  return GOOD.replace(from, to);
};

describe('fingerprint', () => {
  it('is the one in the design', async () => {
    expect(await keyId('The child calls exec straight away. How much of the memory gets copied?', [
      'almost none, only pages written before exec', "exec drops the child's old mappings",
    ])).toBe('f60f7d');
    expect(await keyId('Why is ice lighter than water?', ['its molecules stand further apart'])).toBe('d81bf0');
  });
});

describe('topic file', () => {
  it('reads a good file', async () => {
    const topic = await good();
    expect(topic).toMatchObject({
      id: 'os.vm.paging', title: 'Paging and page faults', subject: 'Virtual memory',
      needs: ['os.vm.address-spaces', 'mem.translation.paging'], checked: true,
    });
    expect(topic.parts).toHaveLength(1);
    expect(topic.parts[0]?.first).toMatchObject({ key_id: '008645', was: { a732a8: 'reworded' }, hide: ['page table', 'read-only', 'page fault', 'copy-on-write'] });
    expect(topic.parts[0]?.first.key).toHaveLength(4);
    expect(topic.parts[0]?.then).toMatchObject({ key_id: 'f60f7d', was: {} });
  });
  it('writes it back word for word', async () => {
    const { value } = await read(GOOD);
    expect(value === null ? '' : writeTopicFile(value)).toBe(GOOD);
  });
  it('reads Windows line ends, comments and a topic that needs nothing', async () => {
    const text = change('needs: os.vm.address-spaces mem.translation.paging', '# a comment\nneeds:').replaceAll('\n', '\r\n');
    const { value, problems } = await read(text);
    expect(problems).toEqual([]);
    expect(value?.topic.needs).toEqual([]);
  });
  it('a topic without questions has only its first five lines', async () => {
    const text = 'id: new-p2x7mk\ntitle: How DNS caching works\nsubject: Added by you\nneeds:\nchecked: no\n';
    const { value, problems } = await read(text);
    expect(problems).toEqual([]);
    expect(value?.topic).toEqual({ id: 'new-p2x7mk', title: 'How DNS caching works', subject: 'Added by you', needs: [], checked: false, parts: [] });
    expect(value === null ? '' : writeTopicFile(value)).toBe(text);
  });
  it('knows a draft and an old name', async () => {
    const { value } = await read(change('checked: 2026-12-27, OSTEP chapter 23 and fork(2)', 'checked: no\nformerly: new-p2x7mk'));
    expect(value?.topic.checked).toBe(false);
    expect(value?.formerly).toBe('new-p2x7mk');
  });
  it.each([
    ['no hint', 'hint: how could the kernel notice the first write to a shared page?\n', '', 'line 12'],
    ['no changed case', 'then: The child calls exec straight away. How much of the memory gets copied?\n', '', 'line 13'],
    ['empty key', 'key: almost none, only pages written before exec; exec drops the child\'s old mappings', 'key:', 'line 14'],
    ['unknown line', 'subject: Virtual memory', 'theme: Virtual memory', 'line 3'],
    ['hidden word in its question', 'Why were 4 GB not copied', 'Why is it Copy on Write', 'copy-on-write'],
    ['hidden word in its hint', 'notice the first write to a shared page', 'use the page  table', 'page table'],
    ['hidden word in the changed case', 'How much of the memory gets copied?', 'Is almost none copied?', 'almost none'],
    ['changed case repeats the question', 'then: The child calls exec straight away. How much of the memory gets copied?',
      'then: a process using 4 GB calls fork and the call returns at once. why were 4 GB not copied, and what happens when one of the two later writes to a page', 'line 13'],
    ['bad identifier', 'id: os.vm.paging', 'id: ../os vm', 'line 1'],
    ['bad was line', 'was: a732a8 reworded', 'was: a732a8 better', 'line 10'],
    ['was names the present version', 'was: a732a8 reworded', 'was: 008645 wrong', 'line 10'],
  ])('refuses: %s', async (_name, from, to, says) => {
    const { value, problems } = await read(change(from, to));
    expect(value).toBeNull();
    expect(problems.join('\n')).toContain(says);
  });
  it('refuses the same question in two parts', async () => {
    const part = GOOD.slice(GOOD.indexOf('part:'));
    const { value, problems } = await read(GOOD + '\n' + part.replace('Copy-on-write', 'Second'));
    expect(value).toBeNull();
    expect(problems.join('\n')).toContain('line 19');
  });
});

describe('changed key points', () => {
  const edited = () => change('writable pages are marked read-only', 'writable pages are read-only');
  it('are refused until a was line says what became of the old version', async () => {
    const { value, problems } = await read(edited(), await good());
    expect(value).toBeNull();
    // The line that a person or the weekly step can copy
    expect(problems.join('\n')).toContain('was: 008645 reworded');
  });
  it.each(['reworded', 'wrong'])('are accepted with the word %s', async (fate) => {
    const { value, problems } = await read(edited().replace('was: a732a8 reworded', 'was: a732a8 reworded\nwas: 008645 ' + fate), await good());
    expect(problems).toEqual([]);
    expect(value?.topic.parts[0]?.first).toMatchObject({ key_id: 'beb9c3', was: { a732a8: 'reworded', '008645': fate } });
  });
  it('may not lose an older version on the way', async () => {
    const { problems } = await read(change('was: a732a8 reworded\n', ''), await good());
    expect(problems.join('\n')).toContain('a732a8');
  });
  it('need no line for a new hint, new hidden words or a new name', async () => {
    const text = change('hint: how could the kernel notice the first write to a shared page?', 'hint: who sees the write first?')
      .replace('hide: almost none; mappings', 'hide: almost none').replace('part: Copy-on-write', 'part: Sharing pages');
    expect((await read(text, await good())).problems).toEqual([]);
  });
  it('mention a part that is gone', async () => {
    const second = GOOD.slice(GOOD.indexOf('part:')).replace('Copy-on-write', 'Second')
      .replace(/ask: .*/, 'ask: Why is ice lighter than water?').replace(/key: .*/, 'key: its molecules stand further apart').replace('was: a732a8 reworded\n', '')
      .replace(/hide: .*/, 'hide: molecules').replace(/then: .*/, 'then: What happens to a full bottle in the freezer?');
    const both = await read(GOOD + '\n' + second);
    expect(both.problems).toEqual([]);
    const { problems, notices } = await read(GOOD, both.value?.topic ?? null);
    expect(problems).toEqual([]);
    expect(notices.join('\n')).toContain('Second');
  });
});

describe('draft from a model', () => {
  const body = GOOD.slice(GOOD.indexOf('part:')).replace('was: a732a8 reworded\n', '');
  it('is read with the same code', async () => {
    const { value, problems } = await readDraft(body, []);
    expect(problems).toEqual([]);
    expect(value?.map((part) => part.first.key_id)).toEqual(['008645']);
  });
  it('may stand in a code block, but not have talk around it', async () => {
    expect((await readDraft('```text\n' + body + '```\n', [])).problems).toEqual([]);
    expect((await readDraft('Here are your questions:\n' + body, [])).value).toBeNull();
  });
  it('is refused when the topic has that question already, or a line is missing', async () => {
    const taken = ['the child calls exec straight away! How much of the memory gets copied'];
    expect((await readDraft(body, taken)).value).toBeNull();
    expect((await readDraft(body.replace(/hide: almost.*\n/, ''), [])).value).toBeNull();
    expect((await readDraft('', [])).value).toBeNull();
    expect((await readDraft(body.replace('hint:', 'was: a732a8 reworded\nhint:'), [])).value).toBeNull();
  });
});

describe('order.txt', () => {
  const text = '# One topic a line, in the order to learn.\n# Move a line to reorder, delete it to drop.\nos.vm.paging\nHow DNS caching works\n';
  it('is read and written', () => {
    expect(readOrder(text).value).toEqual(['os.vm.paging', 'How DNS caching works']);
    expect(writeOrder(['os.vm.paging', 'How DNS caching works'])).toBe(text);
    expect(readOrder('\r\n  os.vm.paging  \r\n\r\n').value).toEqual(['os.vm.paging']);
  });
  it('refuses the same line twice', () => {
    expect(readOrder('os.vm.paging\nos.vm.paging\n').value).toBeNull();
  });
});
