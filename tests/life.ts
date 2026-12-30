// Three weeks of learning and one lesson in August, made up, as the files that lie on GitHub. Today is Monday 28 December 2026. Part of the plan: never change this file.
import { pathOf } from '../src/core/ids.ts';
import type { AnyFile, Change, ChangeFile, LessonFile, ListFile, LookFile, Part, Question, SettledEntry, SettledFile, SyllabusFile, Topic, Turn } from '../src/core/types.ts';
import starterData from '../data/starter.json';

const starter = starterData as ListFile;
export const EMBER = { model: 'meta/muse-ember-1.1', thinking: 'high' } as const;
export const HYDROGEN = { model: 'gemini-4-hydrogen', thinking: 'high' } as const;
let made = 0;
const question = (ask: string, ...key: string[]): Question => ({ ask, key, key_id: (0xa10000 + (made += 1)).toString(16), was: {}, hide: [], hint: 'Think of what ' + ask.slice(0, 1).toLowerCase() + ask.slice(1) });
const part = (name: string, first: string, then: string): Part => ({ name, first: question(first, name, 'why'), then: question(then, name, 'why') });
const topic = (id: string, title: string, subject: string, parts: Part[], more: Partial<Topic> = {}): Topic => ({ id, title, subject, needs: [], checked: true, parts, ...more });
const MEMORY = 'Memory';
const topics: Topic[] = [
  topic('os.paging', 'Paging and page faults', MEMORY, [
    part('The page table maps pages to frames', 'What does the processor look up when a program reads an address?', 'Two programs read the same address. Why do they see different bytes?'),
    part('A fault loads the page', 'A program reads a page that is not in memory. What happens first?', 'The same page is read again a moment later. What is different?'),
    part('Dirty pages are written back', 'Memory is full and a page has to go. When does it cost a write?', 'Why is a page of the program itself never written back?')], { needs: ['os.tables'] }),
  topic('os.tables', 'Page tables and the TLB', MEMORY, [part('The TLB remembers translations', 'Why does a loop over a big array slow down when it jumps 4 KB each time?', 'What does a switch to another process do to it?')]),
  topic('os.swap', 'Swapping and page replacement', MEMORY, [part('The clock algorithm', 'Which page should go first?', 'Why not simply the oldest one?')], { needs: ['os.paging'] }),
  topic('os.nice', 'Nice values', 'Processes', [part('A nice value is a weight', 'Two programs run, one with nice 10. Who gets more time?', 'And when the other one sleeps?')]),
  topic('os.signals', 'Signals and signal handlers', 'Processes', [part('A handler interrupts the program', 'Ctrl C is pressed. What does the program notice?', 'Why may a handler not print?')]),
  topic('net.dns', 'How DNS caching works', 'Networking', [part('The TTL decides', 'You changed an address. Why do some people still see the old page?', 'What would you change a day before the move?')], { checked: false }),
  topic('net.tcp', 'The TCP handshake', 'Networking', [part('Both sides agree on numbers', 'Why does a connection need three messages, not two?', 'What happens when the third one is lost?'), part('Closing takes four', 'Why can one side still send after the other has closed?', 'What is TIME_WAIT for?')]),
];
export const list: ListFile = { v: 1, built: '2026-12-27T08:00:00+05:30', rules: starter.rules, draft: starter.draft, look: starter.look, order: topics.map(({ id }) => id), renamed: { 'os.faults': 'os.paging' }, confirmed: { 'os.signals': { on: '2026-12-20', due: '2027-01-14', met: true } }, topics };
const syllabus: SyllabusFile = { v: 1, topics: [...topics.map(({ id, title, subject, needs }): SyllabusFile['topics'][number] => [id, title, subject, needs]), ['os.mmap', 'Files in memory', MEMORY, ['os.paging']], ['cpp.raii', 'Who frees the memory', 'C++', []], ['cpp.move', 'Moving instead of copying', 'C++', ['cpp.raii']]] };

type Answer = [minutes: number, part: number, which: 'first' | 'then' | 'topic' | 'again', tries: number, result: Turn['result'], said: string, reply: string, more?: Partial<Turn>];
const clock = (day: string, minutes: number): string => `${day}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00+05:30`;
/** begin: minutes after midnight. The minutes of an answer count from there */
export function lesson(code: string, id: string, day: string, begin: number, answers: Answer[], more: Partial<LessonFile> = {}): LessonFile {
  const its = topics.find((one) => one.id === id);
  const turns = answers.map(([minutes, i, which, tries, result, said, reply, other = {}], n): Turn => {
    const own = its?.parts[i];
    const asked = which === 'topic' ? 'Without looking: what is this about, in two sentences?' : which === 'again' ? 'What else follows from that?' : own?.[which].ask ?? '';
    const key = which === 'first' || which === 'then' ? { key_id: own?.[which].key_id ?? '', try: tries as 1 } : {};
    const marks = result === 'right' ? { marks: '1+ 2+' } : result === 'not yet' ? { marks: '1- 2-' } : {};
    return { n: n + 1, at: clock(day, begin + minutes), asked, said, reply, ...(own === undefined || which === 'topic' ? {} : { about: own.name }), question: which, ...key, ...marks, result, judged_by: ['got it', 'shaky', 'skipped', 'pasted', 'said back'].includes(result) ? 'you' : 'tutor', ...other };
  });
  return { v: 1, kind: 'lesson', code: code + '-1', topic: id, where: 'app', day, from: clock(day, begin), to: clock(day, begin + (answers.at(-1)?.[0] ?? 0)), tutor: EMBER, turns, used: { teach: { in: 60_000, out: 9_000, usd: 0.02, estimated: false } }, ...more };
}
export const look = (code: string, at: string, lesson_code: string, judged: LookFile['judged'], found: LookFile['found'] = []): LookFile => ({ v: 1, kind: 'look', code, at, lesson: lesson_code, by: HYDROGEN, judged, found, used: { look: { in: 9_000, out: 900, usd: 0, estimated: false } } });
export const change = (code: string, at: string, what: Change): ChangeFile => ({ v: 1, kind: 'change', code, at, ...what });

const phone: AnyFile[] = [
  lesson('aaaaa2', 'os.tables', '2026-12-10', 20 * 60, [[2, 0, 'first', 1, 'right', 'each step needs a new translation', 'Yes, every step lands on another page.'], [7, 0, 'then', 1, 'right', 'it is emptied', 'Yes, unless the entries carry the number of their process.'], [9, 0, 'topic', 0, 'said back', 'It translates addresses and remembers the last ones.', '']]),
  lesson('aaaaa3', 'net.tcp', '2026-12-22', 19 * 60, [[3, 0, 'first', 1, 'not yet', 'to be safe', 'Safe against what? What would the second side not know?', { then_shown: 'hint' }], [6, 0, 'first', 2, 'right', 'the second side would not know that its number arrived', 'Yes, that is the third message.'], [11, 0, 'then', 1, 'right', 'it is sent again', 'Yes, or the first data carries it.']]),
  lesson('aaaaa4', 'os.nice', '2026-12-23', 21 * 60, [[1, 0, 'first', 1, 'objection', 'time of what', 'The question means processor time.'], [2, 0, 'first', 1, 'skipped', 'time of what', ''], [4, 0, 'then', 1, 'objection', 'who sleeps', 'The program with the usual value.'], [5, 0, 'then', 1, 'skipped', 'who sleeps', '']]),
  lesson('aaaaa5', 'os.paging', '2026-12-27', 18 * 60, [[3, 0, 'first', 1, 'right', 'the page table, or the TLB if it is there', 'Yes, first the TLB and then the page table.'], [9, 0, 'then', 1, 'right', 'each one has its own table', 'Yes.'], [14, 1, 'first', 1, 'not yet', 'the program crashes', 'It would for an address that belongs to nobody. What if the address is fine, only the page is on the disk?'], [16, 1, 'first', 2, 'question', 'who loads it then', 'The kernel does, after the processor has called it.']], { stopped: clock('2026-12-27', 18 * 60 + 18) }),
  lesson('aaaaa6', 'net.tcp', '2026-12-26', 8 * 60, [[4, 1, 'first', 1, 'right', 'each direction is closed alone', 'Yes, that is why there are four messages.'], [9, 1, 'then', 1, 'not yet', 'to wait for the user', 'A late packet could arrive. Which connection would it hit?'], [12, 1, 'then', 2, 'right', 'a new one on the same port', 'Yes.']]),
  lesson('aaaaa7', 'os.swap', '2026-12-26', 23 * 60, [[2, 0, 'first', 1, 'got it', '', ''], [3, 0, 'then', 1, 'shaky', '', '']], { where: 'memory', tutor: undefined as never, used: undefined as never }),
  lesson('aaaaa8', 'net.dns', '2026-12-25', 12 * 60, [[0, 0, 'first', 1, 'pasted', 'the old address is kept until its time is up', '']], { where: 'chatgpt', back: 'pasted', tutor: undefined as never, used: undefined as never }),
  lesson('aaaaa9', 'os.tables', '2026-08-20', 9 * 60, [[4, 0, 'first', 1, 'not yet', 'the disk is slow', 'Nothing is read from the disk here. What lies between the address and the memory?'], [6, 0, 'first', 2, 'right', 'the page table lies in memory too', 'Yes, so each step reads twice.']]),
  look('aaaaa5-1-look', '2026-12-28T05:50:00+05:30', 'aaaaa5-1', [{ n: 2, marks: '1- 2-', sure: true, why: 'The answer does not say who switches the table.' }, { n: 3, marks: '1+ 2+', sure: true, why: 'A crash is what happens for an address that belongs to nobody.' }] as never, [{ n: 1, what: 'wrong', sure: true, quote: 'first the TLB and then the page table', better: 'Both are looked at together on some processors.' }] as never),
  change('ccccc2', '2026-12-24T10:00:00+05:30', { do: 'later', topic: 'os.swap', until: '2027-01-26' }),
  change('ccccc3', '2026-12-25T11:00:00+05:30', { do: 'add', topic: 'new-ccccc3', now: { title: 'Why VLANs exist', note: 'seen at the office', before: null } }),
  change('ccccc4', '2026-12-26T18:20:00+05:30', { do: 'edit', topic: 'net.dns', was: { title: 'How DNS caching works' }, now: { title: 'DNS caching' } }),
];
const laptop: AnyFile[] = [change('ccccc5', '2026-12-26T19:05:00+05:30', { do: 'edit', topic: 'net.dns', was: { title: 'How DNS caching works' }, now: { title: 'Why DNS answers are kept' } })];
const settled: SettledEntry[] = [{ at: '2026-12-27T10:00:00+05:30', lesson: 'aaaaa6', n: 2, what: 'answer', verdict: 'right', marks: '1+ 2+', by: 'laptop', why: 'It waits for late packets.' }];
export const write = (who: 'phone' | 'laptop', ...files: AnyFile[]): Record<string, string> => Object.fromEntries(files.map((file) => ['lessons/' + pathOf(who, file) + '.json', JSON.stringify(file)]));
/** Everything on GitHub, and what a test adds to it */
export const life = (more: Record<string, string> = {}): Record<string, string> => ({
  'list/app.json': JSON.stringify(list), 'list/settled.json': JSON.stringify({ v: 1, settled } satisfies SettledFile), 'list/syllabus.json': JSON.stringify(syllabus), ...write('phone', ...phone), ...write('laptop', ...laptop), ...more,
});
