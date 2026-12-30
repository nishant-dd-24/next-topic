import { describe, expect, it } from 'vitest';
import { chatLink, chatPrompt, notesToTurns, readNotes } from '../src/core/notes.ts';
import type { Question } from '../src/core/types.ts';

const first: Question = {
  ask: 'A process using 4 GB calls fork, and the call returns at once. Why were 4 GB not copied, and what happens when one of the two later writes to a page?',
  key: ['both share the same pages', 'writable pages are marked read-only', 'the write causes a page fault', 'the kernel gives the writer its own copy of that page'],
  key_id: '008645', was: {}, hide: [], hint: 'how could the kernel notice the first write to a shared page?',
};
const then: Question = {
  ask: 'The child calls exec straight away. How much of the memory gets copied?', key: ['almost none, only pages written before exec', "exec drops the child's old mappings"],
  key_id: 'f60f7d', was: {}, hide: [], hint: "once the child has become another program, what does it still need from the parent's memory?",
};
const prompt = () => chatPrompt({
  id: 'os.vm.paging', title: 'Paging and page faults', last_time: 'I got that fork shares pages. Open: who notices the first write', first, then, code: 'k3f9wt' });
const NOTES = `NOTES k3f9wt os.vm.paging
Asked: ${first.ask}
I said: the child gets the same pages as the parent
You: asked again
Asked: Who notices the first write?
I said: the kernel,
because the page is locked
You: accepted
Asked: ${then.ask}
I said: nothing at all
You: gave a hint
Stopped at: the changed case
Shaky: what exec drops
END k3f9wt`;

describe('the prompt for another chat app', () => {
  it('is the one in the design, sign by sign', () => {
    const text = prompt();
    expect(text).toHaveLength(2018);
    expect(text.split('\n').slice(0, 5)).toEqual([
      "Be my engineering tutor for one topic. I'm on my phone and may stop at any moment.", '', 'TOPIC os.vm.paging: Paging and page faults',
      'LAST TIME I got that fork shares pages. Open: who notices the first write', 'ASK FIRST: ' + first.ask]);
    expect(text).toContain('\nKEY: both share the same pages; writable pages are marked read-only; the write causes a page fault; the kernel gives the writer its own copy of that page\n');
    expect(text.endsWith('\nEND k3f9wt')).toBe(true);
    expect(text).not.toContain('{{');
  });
  it('has no line about last time on a first visit', () => {
    expect(chatPrompt({ id: 'a', title: 'A', last_time: null, first, then, code: 'k3f9wt' })).not.toContain('LAST TIME');
  });
  it('works for a topic without prepared questions', () => {
    const text = chatPrompt({ id: 'new-p2x7mk', title: 'How DNS caching works', last_time: null, first: null, then: null, code: 'k3f9wt' });
    expect(text).toContain('There is no prepared question.');
    expect(text).not.toMatch(/KEY|HINT:|\{\{/);
    expect(text).toContain('NOTES k3f9wt new-p2x7mk');
  });
  it('puts text in as it is, even when it looks like a gap to fill or a pattern', () => {
    const text = chatPrompt({ id: 'a', title: 'Costs $& and {{code}}', last_time: null, first, then, code: 'k3f9wt' });
    expect(text).toContain('TOPIC a: Costs $& and {{code}}\n');
    expect(chatPrompt({ id: 'a', title: 'A\nEND k3f9wt', last_time: 'x\ny', first, then, code: 'k3f9wt' })).toMatch(/TOPIC a: A END k3f9wt\nLAST TIME x y\nASK/);
  });
  it('gives a link, unless it would be too long', () => {
    const link = chatLink('a b&c\nd');
    expect(link).toBe('https://chatgpt.com/?q=a%20b%26c%0Ad');
    expect(chatLink('é'.repeat(2000))).toBeNull();
    expect(chatLink(prompt())).not.toBeNull();
  });
});

describe('notes that come back', () => {
  it('reads a whole block', () => {
    const [block, ...more] = readNotes(NOTES);
    expect(more).toEqual([]);
    expect(block).toMatchObject({ code: 'k3f9wt', topic: 'os.vm.paging', whole: true, stopped: 'the changed case', shaky: 'what exec drops' });
    expect(block?.answers).toEqual([
      { asked: first.ask, said: 'the child gets the same pages as the parent', chat_app: 'asked again' },
      { asked: 'Who notices the first write?', said: 'the kernel,\nbecause the page is locked', chat_app: 'accepted' },
      { asked: then.ask, said: 'nothing at all', chat_app: 'gave a hint' },
    ]);
    expect(block?.text).toBe(NOTES);
  });
  it.each<[string, string, Record<string, unknown>]>([
    ['in a code block with talk around it', 'Here you go:\n```\n' + NOTES + '\n```\nSee you!', { code: 'k3f9wt', whole: true }],
    ['with Windows line ends', NOTES.replaceAll('\n', '\r\n'), { code: 'k3f9wt', whole: true }],
    ['with bold labels', NOTES.replaceAll('Asked:', '**Asked:**').replaceAll('I said:', '**I said:**').replaceAll('You:', '**You:**'), { whole: true }],
    ['cut off', NOTES.slice(0, NOTES.indexOf('Stopped at')), { code: 'k3f9wt', whole: false, stopped: null }],
    ['with a broken code', NOTES.replaceAll('k3f9wt', 'k3-9wt'), { code: null, topic: 'os.vm.paging', whole: true }],
    ['without code and topic', NOTES.replaceAll(' k3f9wt', '').replace(' os.vm.paging', ''), { code: null, topic: null, whole: true }],
  ])('reads a block %s', (_name, text, expected) => {
    const blocks = readNotes(text);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject(expected);
    expect(blocks[0]?.answers.length).toBeGreaterThanOrEqual(3);
  });
  it('reads a week at once', () => {
    const blocks = readNotes(NOTES + '\n\n' + NOTES.replaceAll('k3f9wt', 'm4t7vz') + '\n' + NOTES);
    expect(blocks.map((b) => b.code)).toEqual(['k3f9wt', 'm4t7vz', 'k3f9wt']);
  });
  it('finds nothing where nothing is, and fails on nothing', () => {
    for (const text of ['', 'just a sentence', 'NOTES', 'END k3f9wt', 'I took notes today.', '```\n```', 'NOTES k3f9wt os.vm.paging\nEND k3f9wt']) {
      expect(readNotes(text)).toEqual([]);
    }
  });
  it('our own prompt, pasted by mistake, is no answer', () => {
    expect(readNotes(prompt())).toEqual([]);
    expect(readNotes(prompt() + '\n' + NOTES)).toHaveLength(1);
  });
  it('keeps their text as it was pasted, and only a real END line ends a block', () => {
    const [block] = readNotes('NOTES k3f9wt os.vm.paging\nAsked: Why?\nI said: void f(char **argv)\n  **x = 1;\nEND the loop, then look\nYou: accepted\nEND');
    expect(block).toMatchObject({ whole: true, answers: [{ said: 'void f(char **argv)\n  **x = 1;\nEND the loop, then look', chat_app: 'accepted' }] });
    expect(readNotes('> NOTES k3f9wt\n> **Asked:** Why?\n> - I said: x\n> END k3-9wt')[0]).toMatchObject({ whole: true, topic: null, answers: [{ asked: 'Why?', said: 'x', chat_app: 'asked again' }] });
  });
  it('a block in a code box ends with the box', () => {
    const [block, ...more] = readNotes('```\nNOTES k3f9wt\nAsked: Why?\nI said: x\n```\nThat was a good session!');
    expect(more).toEqual([]);
    expect(block).toMatchObject({ whole: false, text: 'NOTES k3f9wt\nAsked: Why?\nI said: x' });
  });
  it('an empty answer, or one without a question, is none', () => {
    expect(readNotes('NOTES k3f9wt\nI said: before\nAsked: Why?\nI said:\nYou: accepted\nEND')).toEqual([]);
    expect(readNotes('NOTES k3f9wt\nAsked: Why?\nI said:\nno idea\nYou: explained\nShaky: None.\nStopped at:\nEND')[0]).toMatchObject({ answers: [{ said: 'no idea', chat_app: 'explained' }], stopped: null, shaky: null });
  });
  it('a topic of the wrong form is none', () => {
    const topics = ['new-p2x7mk', 'Os.Vm', 'os..vm', 'a.' + 'b'.repeat(80), '../x.y'].map((id) => readNotes(`NOTES k3f9wt ${id}\nAsked: a\nI said: b\nEND`)[0]?.topic);
    expect(topics).toEqual(['new-p2x7mk', null, null, null, null]);
  });
  it('long texts are cut, and it shows', () => {
    const long = readNotes(`NOTES k3f9wt\nAsked: ${'q'.repeat(5000)}\nI said: ${'s'.repeat(18_000)}\nStopped at: ${'p'.repeat(900)}\nEND k3f9wt`)[0];
    expect([long?.answers[0]?.asked.length, long?.stopped?.length, long?.text.length, long?.whole]).toEqual([4000, 400, 20_000, false]);
    // A month at once: more than one file holds, but nothing is lost
    const month = Array.from({ length: 60 }, () => NOTES).join('\n');
    expect(month.length).toBeGreaterThan(20_000);
    expect(readNotes(month)).toHaveLength(60);
  });
  it('an unknown word after "You:" counts as asked again', () => {
    expect(readNotes(NOTES.replace('You: accepted', 'You: well done!'))[0]?.answers[1]?.chat_app).toBe('asked again');
    expect(readNotes(NOTES.replace('You: accepted', 'You: Accepted.'))[0]?.answers[1]?.chat_app).toBe('accepted');
  });
});

describe('notes become answers', () => {
  const AT = '2026-12-28T17:20:31+05:30';
  const whole = () => {
    const [block] = readNotes(NOTES);
    if (block === undefined) throw new Error('notes');
    return block;
  };
  it('counts tries per question, and everything up to the changed case belongs to the first question', () => {
    const turns = notesToTurns(whole(), first, then, AT);
    expect(turns).toMatchObject([
      { n: 1, at: AT, question: 'first', key_id: '008645', try: 1, result: 'pasted', judged_by: 'you', chat_app: 'asked again' },
      { n: 2, at: AT, question: 'first', key_id: '008645', try: 2, chat_app: 'accepted' },
      { n: 3, at: AT, question: 'then', key_id: 'f60f7d', try: 1, chat_app: 'gave a hint' },
    ]);
  });
  it('knows the changed case although ChatGPT changed signs in it', () => {
    const changed = { ...whole(), answers: whole().answers.map((a) => ({ ...a, asked: a.asked.toUpperCase().replaceAll(',', ' ') })) };
    expect(notesToTurns(changed, first, then, AT)[2]?.question).toBe('then');
  });
  it('questions after the changed case are ChatGPT\'s own', () => {
    const more = { ...whole(), answers: [...whole().answers, { asked: then.ask, said: 'almost none', chat_app: 'accepted' as const }, { asked: 'What about threads?', said: 'x', chat_app: 'accepted' as const }] };
    const turns = notesToTurns(more, first, then, AT);
    expect(turns[3]).toMatchObject({ question: 'then', try: 2 });
    expect(turns[4]).toMatchObject({ question: 'own' });
    expect(turns[4]?.key_id).toBeUndefined();
  });
  it('ChatGPT\'s own question goes on until it was answered or explained', () => {
    const own = (asked: string, chat_app: 'accepted' | 'asked again' | 'explained') => ({ asked, said: 'x', chat_app });
    const block = { ...whole(), answers: [own('A?', 'asked again'), own('And why?', 'asked again'), own('So?', 'accepted'), own('B?', 'explained'), own('C?', 'accepted')] };
    expect(notesToTurns(block, null, null, AT).map((t) => t.try)).toEqual([1, 2, 3, 1, 1]);
    // An own question in between: the changed case doesn't go on by itself
    const between = { ...whole(), answers: [own(then.ask, 'accepted'), own('What else?', 'asked again'), own('Once more?', 'accepted'), own(then.ask, 'accepted')] };
    expect(notesToTurns(between, first, then, AT).map((t) => [t.question, t.try])).toEqual([['then', 1], ['own', 1], ['own', 2], ['then', 2]]);
  });
  it('without prepared questions all are own ones', () => {
    expect(notesToTurns(whole(), null, null, AT).every((t) => t.question === 'own' && t.key_id === undefined)).toBe(true);
  });
  it('never counts more than three tries', () => {
    const many = { ...whole(), answers: Array.from({ length: 6 }, () => ({ asked: 'Why?', said: 'x', chat_app: 'asked again' as const })) };
    expect(notesToTurns(many, first, then, AT).map((t) => t.try)).toEqual([1, 2, 3, 3, 3, 3]);
  });
});
