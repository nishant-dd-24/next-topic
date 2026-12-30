// Turns the short lines of tests/cases.json into real files. Part of the plan: never change this file.
import { LETTERS } from '../src/core/ids.ts';
import type { AnyFile, ChangeFile, Confirmed, Entry, LessonFile, LookFile, Part, Question, Result, SettledEntry, Topic, Turn } from '../src/core/types.ts';

export interface Extra {
  look?: 'agrees' | 'disagrees' | 'not sure';
  statement?: 'sure' | 'not sure';
  gave_away?: true;
  you?: SettledEntry['verdict'];
  laptop?: SettledEntry['verdict'];
  you_statement?: SettledEntry['verdict'];
  laptop_statement?: SettledEntry['verdict'];
  key?: 'wrong' | 'reworded';
  chat_app?: Turn['chat_app'];
  where?: LessonFile['where'];
  model?: string;
  /** The sitting began on this day, although the answer came later */
  day?: string;
}
export type Line = [day: string, part: string, question: Turn['question'], tries: number, result: Result, extra?: Extra];
export interface Case {
  name: string;
  parts?: string[];
  answers: Line[];
  confirmed?: Confirmed;
  distrust?: { model: string; role: 'teach' | 'check'; on: string; undone?: true };
  expect: Record<string, Record<string, unknown>>;
}
export const TOPIC = 'made.up.topic';

function letters(value: number, length: number): string {
  let rest = value;
  let text = '';
  for (let i = 0; i < length; i++) {
    text = (LETTERS[rest % 31] ?? '2') + text;
    rest = Math.floor(rest / 31);
  }
  return text;
}
const hex = (part: string, which: 'first' | 'then', version: string) =>
  (part.charCodeAt(0).toString(16) + (which === 'first' ? '1' : '2') + version).padEnd(6, '0').slice(0, 6);
const question = (part: string, which: 'first' | 'then'): Question => ({
  ask: `Question ${which} of ${part}?`, key: ['one', 'two'], key_id: hex(part, which, 'aa'),
  was: { [hex(part, which, 'bb')]: 'wrong', [hex(part, which, 'cc')]: 'reworded' }, hide: [], hint: 'look',
});
export const madeUpTopic = (parts: readonly string[], id = TOPIC): Topic => ({
  id, title: 'Made up', subject: 'Tests', needs: [], checked: true,
  parts: parts.map((name): Part => ({ name, first: question(name, 'first'), then: question(name, 'then') })),
});

export function build(one: Case, topic = TOPIC): { entries: Entry[]; settled: SettledEntry[]; topics: Topic[]; confirmed: Record<string, Confirmed> } {
  const entries: Entry[] = [];
  const settled: SettledEntry[] = [];
  const put = (file: AnyFile, at: string) => {
    entries.push({ path: `phone/${at.slice(0, 7)}/${at.slice(8, 10)}-${at.slice(11, 13)}${at.slice(14, 16)}-${file.code}`, file, old: false });
  };
  const parts = one.parts ?? ['A'];
  one.answers.forEach(([day, part, kind, tries, result, extra = {}], i) => {
    const code = letters(1000 + i, 6);
    const clock = (add: number) => `${day}T${String(9 + Math.floor((i * 2 + add) / 60)).padStart(2, '0')}:${String((i * 2 + add) % 60).padStart(2, '0')}:00+05:30`;
    const at = clock(0);
    const which = kind === 'then' ? 'then' : 'first';
    const version = extra.key === 'wrong' ? 'bb' : extra.key === 'reworded' ? 'cc' : 'aa';
    const base = { n: 1, at, question: kind, result, judged_by: ['got it', 'shaky', 'pasted'].includes(result) ? 'you' : 'tutor' } as const;
    const turn: Turn = {
      ...base,
      ...(kind === 'first' || kind === 'then' ? { key_id: hex(part, which, version) } : {}),
      ...(kind === 'again' || (kind === 'own' && parts.length > 0) ? { points: [hex(part, 'first', version) + '.1'] } : {}),
      ...(tries > 0 ? { try: tries as 1 | 2 | 3 } : {}),
      ...(result === 'not yet' && tries === 2 ? { then_shown: 'hint' as const } : {}),
      ...(extra.chat_app === undefined ? {} : { chat_app: extra.chat_app }),
    };
    const lesson: LessonFile = {
      v: 1, kind: 'lesson', code: code + '-1', topic, where: extra.where ?? 'app', day: extra.day ?? day, from: at, to: at,
      tutor: { model: extra.model ?? 'tutor-a', thinking: 'high' }, turns: [turn],
    };
    put(lesson, at);
    if (extra.look !== undefined || extra.statement !== undefined || extra.gave_away !== undefined) {
      const right = (result === 'right' || result === 'pasted') === (extra.look !== 'disagrees');
      const look: LookFile = {
        v: 1, kind: 'look', code: code + '-1-look', at: clock(1), lesson: code + '-1', by: { model: 'checker-a', thinking: 'high' },
        judged: extra.look === undefined ? [] : [{ n: 1, marks: right ? '1+ 2+' : '1+ 2-', sure: extra.look !== 'not sure' }],
        found: [
          ...(extra.statement === undefined ? [] : [{ n: 1, what: 'wrong' as const, sure: extra.statement === 'sure' }]),
          ...(extra.gave_away === undefined ? [] : [{ n: 1, what: 'gave away' as const, sure: true }]),
        ],
      };
      put(look, clock(1));
    }
    const decide = (by: 'you' | 'laptop', what: 'answer' | 'statement', verdict: SettledEntry['verdict'] | undefined) => {
      if (verdict === undefined) return;
      const entry = { at: clock(1), lesson: code, n: 1, what, verdict, by };
      if (by === 'laptop') settled.push({ ...entry, by });
      else put({ v: 1, kind: 'settle', code: letters(500_000 + entries.length, 6), ...entry, by }, clock(1));
    };
    decide('you', 'answer', extra.you);
    decide('laptop', 'answer', extra.laptop);
    decide('you', 'statement', extra.you_statement);
    decide('laptop', 'statement', extra.laptop_statement);
  });
  if (one.distrust !== undefined) {
    const { model, role, on, undone } = one.distrust;
    const change: ChangeFile = { v: 1, kind: 'change', code: 'zzzzz2', at: on + 'T22:00:00+05:30', do: 'distrust', model, role };
    put(change, change.at);
    if (undone) put({ v: 1, kind: 'change', code: 'zzzzz3', at: on + 'T22:01:00+05:30', do: 'undo', of: 'zzzzz2' }, on + 'T22:01:00+05:30');
  }
  return { entries, settled, topics: [madeUpTopic(parts, topic)], confirmed: one.confirmed === undefined ? {} : { [topic]: one.confirmed } };
}
