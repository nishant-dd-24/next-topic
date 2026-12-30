import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { findHidden } from '../src/core/hidden.ts';
import { cleanText, countTokens, firstSentence, sameText, quotedFrom, splitQuestion } from '../src/core/text.ts';

describe('text from outside', () => {
  it('has one kind of line end and no hidden signs', () => {
    expect(cleanText('a\r\nb\rc')).toBe('a\nb\nc');
    expect(cleanText('a\u0000b\u0007c\u200Bd\uFEFFe')).toBe('abcde');
    // Signs that turn text around, so it reads differently from what it is
    expect(cleanText('safe\u202Egnp.exe\u2066x\u2069')).toBe('safegnp.exex');
    expect(cleanText('tab\there')).toBe('tab\there');
  });
  it('keeps the joiners that Hindi needs', () => {
    expect(cleanText('क्\u200Dष')).toBe('क्\u200Dष');
    expect(cleanText('क्\u200Cष')).toBe('क्\u200Cष');
  });
  it('repairs half signs', () => {
    expect(cleanText('a\uD83Db')).toBe('a\uFFFDb');
    expect(cleanText('😀')).toBe('😀');
  });
  it('changes nothing the second time', () => {
    fc.assert(fc.property(fc.string({ unit: 'binary' }), (text) => { expect(cleanText(cleanText(text))).toBe(cleanText(text)); }), { seed: 5, numRuns: 500 });
  });
  it('counts one token for three bytes', () => {
    expect([countTokens(''), countTokens('abc'), countTokens('abcd')]).toEqual([0, 1, 2]);
    expect(countTokens('पेज')).toBe(3);
    expect(countTokens('😀')).toBe(2);
  });
  it('finds the first sentence', () => {
    expect(firstSentence('Here is how it works: the page is shared. Then it is copied.')).toBe('Here is how it works: the page is shared.');
    expect(firstSentence('Version 2.6 did it. Later ones too.')).toBe('Version 2.6 did it.');
    expect(firstSentence('No end')).toBe('No end');
    expect(firstSentence('First line\nsecond')).toBe('First line');
    expect(firstSentence('Here is how it works:\n\nBoth read the same page. One writes.')).toBe('Here is how it works: Both read the same page.');
    expect(firstSentence('1. The kernel looks. 2. It copies.')).toBe('1. The kernel looks.');
    expect(firstSentence('Two steps:')).toBe('Two steps:');
  });
  it('takes the question off the end of a reply', () => {
    const split = (text: string) => { const { before, question } = splitQuestion(text); return [before, question]; };
    expect(split('Not yet: "the same pages" is right, but it isn\'t finished. The child writes to one of them, so what must not happen to the parent?'))
      .toEqual(['Not yet: "the same pages" is right, but it isn\'t finished.', 'The child writes to one of them, so what must not happen to the parent?']);
    expect(split('Not yet.\nWho sees it? ')).toEqual(['Not yet.', 'Who sees it?']);
    expect(split('Who sees it?')).toEqual(['', 'Who sees it?']);
    expect(split('Is it 2.6? Or does e.g. a mask cut it?')).toEqual(['Is it 2.6?', 'Or does e.g. a mask cut it?']);
    expect(split('Not yet. What do you mean by "who?"')).toEqual(['Not yet.', 'What do you mean by "who?"']);
    expect(split('Right. The copy waits.')).toEqual(['Right. The copy waits.', null]);
    expect(split('')).toEqual(['', null]);
  });
  it('finds the words that a reply quotes from the answer', () => {
    const answer = 'The child gets The Same pages as the parent';
    expect(quotedFrom('Not yet: “the same pages” is right.', answer)).toBe('The Same pages');
    expect(quotedFrom('Not yet: "as the parent." is where it stops.', answer)).toBe('as the parent');
    expect(quotedFrom('"other words" and "pages"', answer)).toBe('pages');
    expect(quotedFrom('"the par" is half a word, \'pages\' has other marks', answer)).toBeNull();
    expect(quotedFrom('No marks at all', answer)).toBeNull();
  });
  it('knows the same question in other clothes', () => {
    expect(sameText('Why does fork return at once?', '  why does Fork return, at once ')).toBe(true);
    expect(sameText('Why does fork return?', 'Why does exec return?')).toBe(false);
    expect(sameText('?', '!')).toBe(true);
  });
});

describe('hidden words', () => {
  const hide = ['page table', 'read-only', 'page fault', 'copy-on-write'];
  it.each([
    'The page is read-only now.', 'It is **read** only.', 'READONLY pages', 'a Read Only page', 'read‑only', 'read_only', 'read - only',
    'It raises a page fault.', 'two page faults', 'page-faults happen', '"page fault"', 'pagefault', 'a (page)(fault)',
    'the page tables', 'Page-Table entry', 'This is copy on write.', 'copy‑on‑write', 'copy_on_write', 'CopyOnWrite', 'copy, on write',
    'page\nfault', 'page\tfault', 'page  fault', 'p\u00ADage fault', 'ｐａｇｅ fault', "page fault's", 'page faulting', 'page faulted', '`page fault`', '…page fault…',
  ])('finds it in: %s', (reply) => {
    expect(findHidden(reply, hide, [])).not.toBeNull();
  });
  it.each([
    'Who notices the first write?', 'The page is yours, but whose fault is it?', 'Read it once more. Only then answer.',
    'By default the pages are shared.', 'What does the web page show?', 'A table is not a page.', 'on write', '',
  ])('leaves alone: %s', (reply) => {
    expect(findHidden(reply, hide, [])).toBeNull();
  });
  it('allows a word that the person has used', () => {
    expect(findHidden('Yes, a page fault.', hide, ['maybe a Page-Fault happens'])).toBeNull();
    expect(findHidden('Yes, a page fault, because it is read-only.', hide, ['maybe a page fault happens'])).toBe('read-only');
    // Two separate words of theirs are not the hidden word
    expect(findHidden('A page fault.', hide, ['whose fault is it that the page changed'])).toBe('page fault');
  });
  it('does not mix up default and fault, or tablet and table', () => {
    expect(findHidden('the page default', hide, [])).toBeNull();
    expect(findHidden('a page tablet', hide, [])).toBeNull();
  });
  it.each([
    ['process', 'Two processes run.'], ['processes', 'The process waits.'], ['address', 'the addresses'], ['addresses', 'an address'], ['cache', 'Caching helps.'],
    ['caches', 'it is cached'], ['caches', 'the cache'], ['boxes', 'a box'], ['map', 'mapped pages'], ['page', 'paging'], ['swap', 'swapping'], ['switches', 'a switch'], ['kernel modes', 'in kernel mode'],
  ])('knows the usual forms: %s in "%s"', (word, reply) => {
    expect(findHidden(reply, [word], [])).toBe(word);
  });
  it.each([['process', 'the processor'], ['map', 'a maple'], ['page', 'a pageant'], ['cache', 'a cachet'], ['bus', 'a bush']])('does not take %s for "%s"', (word, reply) => {
    expect(findHidden(reply, [word], [])).toBeNull();
  });
  it('works in Hindi and ignores an empty entry', () => {
    expect(findHidden('यह पेज फ़ॉल्ट है', ['पेज फ़ॉल्ट'], [])).toBe('पेज फ़ॉल्ट');
    expect(findHidden('anything', ['', '--'], [])).toBeNull();
  });
});
