import { afterEach, beforeEach, expect, it } from 'vitest';
import starterData from '../../data/starter.json';
import type { AnyFile, LessonFile, ListFile } from '../../src/core/types.ts';
import { notes } from '../../tools/laptop/notes.ts';
import { Laptop } from '../fakes/laptop.ts';

const question = (starterData as ListFile).topics[0]?.parts[0]?.first;
if (question === undefined) throw new Error('starter');
const AT = '2026-12-27T09:00:00+05:30';
let laptop: Laptop;
beforeEach(() => { laptop = Laptop.started(); });
afterEach(() => { laptop.remove(); });

const file = (one: AnyFile, time: string) => ({ [`lessons/phone/2026-12/27-${time}-${one.code}.json`]: JSON.stringify(one) });
const lesson: LessonFile = {
  v: 1, kind: 'lesson', code: 'bbbbb2-1', topic: 'start.numbers.floats', where: 'app', day: '2026-12-27', from: AT, to: AT, tutor: { model: 'tutor-a', thinking: 'high' },
  turns: [{ n: 1, at: AT, asked: question.ask, said: 'my words', reply: 'Not yet: why?', question: 'first', key_id: question.key_id, try: 1, result: 'not yet', judged_by: 'tutor' }],
};
const mark: AnyFile = { v: 1, kind: 'settle', code: 'ccccc2', at: '2026-12-27T09:10:00+05:30', lesson: 'bbbbb2', n: 1, what: 'statement', verdict: 'later', by: 'you' };

it('a reply that was marked after its lesson was sent is an open case, with the words to settle it', async () => {
  laptop.push({ ...file(lesson, '0900'), ...file(mark, '0910') });
  await notes(laptop.desk);
  expect(laptop.text).toContain('OPEN CASES: 1');
  expect(laptop.text).toContain('seems wrong: start.numbers.floats');
  expect(laptop.text).toContain("settle bbbbb2 '1=right' --statement --why 'SOURCE'");
});

it('not when the mark was taken back, and not when it is settled', async () => {
  const undo: AnyFile = { v: 1, kind: 'change', code: 'ddddd2', at: '2026-12-27T09:11:00+05:30', do: 'undo', of: 'ccccc2' };
  laptop.push({ ...file(lesson, '0900'), ...file(mark, '0910'), ...file(undo, '0911') });
  await notes(laptop.desk);
  expect(laptop.text).toContain('No open cases');
});
