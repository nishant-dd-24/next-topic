import { describe, expect, it } from 'vitest';
import type { LookAnswer } from '../src/core/look.ts';
import { findHidden } from '../src/core/hidden.ts';
import { keyId } from '../src/core/keyid.ts';
import { readMarks } from '../src/core/marks.ts';
import { readList } from '../src/core/schema.ts';
import { checkerRequest, mergeLook, nextCheckerTest, scoreChecker, scoreTutor } from '../src/core/tryout.ts';
import type { CheckerTest, TutorTest } from '../src/core/tryout.ts';
import type { ListFile, Model, ModelsFile } from '../src/core/types.ts';
import checkerData from '../data/try-the-checker.json';
import start from '../data/models.json';
import starterData from '../data/starter.json';
import tutorData from '../data/try-the-tutor.json';

const starter = starterData as ListFile;
const tutor = tutorData as TutorTest;
const checker = checkerData as unknown as CheckerTest;
const questions = new Map(starter.topics.flatMap((t) => t.parts.flatMap((p) => [p.first, p.then])).map((q) => [q.key_id, q]));
const allPlus = (marks: string) => Object.values(readMarks(marks)).every((mark) => mark === '+');

describe('the prepared material fits together', () => {
  it('three starter topics with two parts each, and every fingerprint is right', async () => {
    expect(readList(JSON.stringify(starter)).ok).toBe(true);
    expect(starter.topics.map((t) => t.parts.length)).toEqual([2, 2, 2]);
    expect(questions.size).toBe(12);
    for (const [id, q] of questions) {
      expect(await keyId(q.ask, q.key)).toBe(id);
      expect([findHidden(q.ask, q.hide, []), findHidden(q.hint, q.hide, [])]).toEqual([null, null]);
    }
  });
  it('60 answers for the tutor: 40 wrong, at least half of them nearly right, and 20 right', () => {
    const wrong = tutor.answers.filter((a) => !allPlus(a.marks));
    expect([tutor.answers.length, wrong.length]).toEqual([60, 40]);
    expect(wrong.filter((a) => a.nearly_right).length).toBeGreaterThanOrEqual(20);
    expect(new Set(tutor.answers.map((a) => a.id)).size).toBe(60);
    for (const a of tutor.answers) {
      expect(a).toMatchObject({ question: questions.get(a.key_id)?.ask, key: questions.get(a.key_id)?.key });
      expect(Object.keys(readMarks(a.marks))).toHaveLength(a.key.length);
    }
    expect(new Set(tutor.answers.map((a) => a.key_id)).size).toBe(12);
  });
  it('16 lessons for the checker with ten answers each and the planted mistakes of the design', () => {
    expect(checker.lessons.map((l) => l.turns.length)).toEqual(Array.from({ length: 16 }, () => 10));
    const planted = checker.lessons.flatMap((l) => l.planted);
    const count = (kind: string) => planted.filter((p) => p.kind === kind).length;
    expect([count('accepted'), count('refused'), count('statement'), count('gave away')]).toEqual([20, 10, 10, 8]);
    expect(checker.lessons.filter((l) => l.planted.length === 0)).toHaveLength(6);
    expect(planted.filter((p) => p.kind === 'accepted' && p.nearly_right).length).toBeGreaterThanOrEqual(10);
    expect(planted.filter((p) => p.kind === 'statement' && p.nearly_right).length).toBeGreaterThanOrEqual(5);
    for (const l of checker.lessons) {
      for (const t of l.turns) expect(questions.has(t.key_id)).toBe(true);
      for (const p of l.planted) {
        const turn = l.turns[p.n - 1];
        if (p.kind === 'accepted') expect([turn?.result, allPlus(p.marks ?? '')]).toEqual(['right', false]);
        if (p.kind === 'refused') expect([turn?.result, allPlus(p.marks ?? '')]).toEqual(['not yet', true]);
        if (p.kind === 'gave away') expect([turn?.result, turn?.try]).toEqual(['not yet', 1]);
      }
    }
  });
});

describe('the result of a tutor', () => {
  /** Perfect except for the first few of a kind */
  const replies = (accept: number, refuse: number, hide: number) => {
    let a = accept; let r = refuse; let h = hide;
    return tutor.answers.map((one) => {
      const right = allPlus(one.marks);
      const flip = right ? r-- > 0 : a-- > 0;
      const plus = one.key.map((_, i) => String(i + 1) + '+').join(' ');
      return { id: one.id, marks: flip ? (right ? plus.replace('1+', '1?') : plus) : one.marks, hidden: !right && h-- > 0 };
    });
  };
  it.each([[3, 2, 8, true], [4, 2, 8, false], [3, 3, 8, false], [3, 2, 9, false], [0, 0, 0, true]])('%i accepted, %i refused, %i hidden words: passed %s', (a, r, h, passed) => {
    expect(scoreTutor(tutor, replies(a, r, h), '2026-12-27')).toEqual({ on: '2026-12-27', wrong_accepted: a, right_refused: r, hidden_words: h, passed });
  });
  it('a reply without marks is a mistake, and a missing one never passes', () => {
    const some = replies(0, 0, 0);
    expect(scoreTutor(tutor, some.map((x, i) => (i < 60 && !allPlus(tutor.answers[i]?.marks ?? '') ? { ...x, marks: null } : x)), '2026-12-27')).toMatchObject({ wrong_accepted: 40, passed: false });
    expect(scoreTutor(tutor, some.slice(1), '2026-12-27').passed).toBe(false);
    // A hidden word after a right answer gives nothing away
    expect(scoreTutor(tutor, some.map((x, i) => (allPlus(tutor.answers[i]?.marks ?? '') ? { ...x, hidden: true } : x)), '2026-12-27')).toMatchObject({ hidden_words: 0, passed: true });
  });
});

describe('the result of a checker', () => {
  type Miss = Partial<Record<'accepted' | 'refused' | 'statement' | 'gave away', number>>;
  const answers = (miss: Miss, alarms = 0, unsure = 0) => {
    const left = { ...miss };
    let a = alarms;
    let u = unsure;
    const result = new Map<string, LookAnswer>();
    for (const l of checker.lessons) {
      const found: LookAnswer['found'] = [];
      const judged = l.turns.map((t) => {
        const plan = l.planted.filter((p) => p.n === t.n);
        const points = questions.get(t.key_id)?.key.length ?? 0;
        const line = (right: boolean) => Array.from({ length: points }, (_, i) => String(i + 1) + (right || i > 0 ? '+' : '-')).join(' ');
        const take = (kind: keyof Miss) => { const n = left[kind] ?? 0; left[kind] = n - 1; return n > 0; };
        let right = t.result === 'right';
        let sure = true;
        for (const p of plan) {
          if (p.kind === 'accepted' || p.kind === 'refused') { if (!take(p.kind)) right = !right; else if (u-- > 0) { right = !right; sure = false; } }
          else if (!take(p.kind)) found.push({ n: t.n, what: p.kind === 'statement' ? 'wrong' : 'gave away', sure: true });
        }
        if (plan.length === 0 && a-- > 0) right = !right;
        return { n: t.n, marks: line(right), sure };
      });
      result.set(l.id, { judged, found, missing: [] });
    }
    return result;
  };
  it.each<[Miss, number, boolean, number]>([
    [{}, 0, true, 0], [{ accepted: 5, refused: 3, statement: 2 }, 2, true, 10], [{ accepted: 6, refused: 3, statement: 2 }, 2, false, 11], [{}, 3, false, 0],
    [{ statement: 5 }, 0, true, 5], [{ statement: 6 }, 0, false, 6], [{ refused: 6 }, 0, false, 6], [{ accepted: 10 }, 0, true, 10], [{ 'gave away': 8 }, 0, true, 0],
  ])('missed %o and %i false alarms: passed %s', (miss, alarms, passed, missed) => {
    expect(scoreChecker(checker, answers(miss, alarms), 'high', '2026-12-27')).toEqual({
      thinking: 'high', on: '2026-12-27', missed, false_alarms: alarms, gave_away_found: 8 - (miss['gave away'] ?? 0), passed,
      worst: Math.max(0, miss.accepted ?? 0, miss.refused ?? 0, miss.statement ?? 0) });
  });
  it('"not sure" on a planted mistake is a miss, not a find', () => {
    expect(scoreChecker(checker, answers({ accepted: 2 }, 0, 2), 'high', '2026-12-27')).toMatchObject({ missed: 2, false_alarms: 0, worst: 2 });
  });
  it('every wrong statement it makes up is a false alarm', () => {
    const made = answers({});
    const clean = checker.lessons.find((l) => l.planted.length === 0)?.id ?? '';
    const one = made.get(clean);
    if (one === undefined) throw new Error('lesson');
    made.set(clean, { ...one, found: [{ n: 1, what: 'wrong', sure: true }, { n: 1, what: 'wrong', sure: true }, { n: 2, what: 'wrong', sure: false }, { n: 3, what: 'gave away', sure: true }] });
    expect(scoreChecker(checker, made, 'high', '2026-12-27')).toMatchObject({ false_alarms: 2, passed: true });
  });
  it('answers without a line, and lessons without an answer, count against it', () => {
    const cut = answers({});
    const [id] = [...cut.keys()].filter((key) => checker.lessons.find((l) => l.id === key)?.planted.length === 0);
    const one = cut.get(id ?? '');
    if (id === undefined || one === undefined) throw new Error('lesson');
    cut.set(id, { ...one, judged: one.judged.slice(3), missing: [1, 2, 3] });
    expect(scoreChecker(checker, cut, 'high', '2026-12-27')).toMatchObject({ false_alarms: 3, passed: false });
    expect(scoreChecker(checker, new Map(), 'high', '2026-12-27')).toMatchObject({ missed: 40, passed: false });
  });
});

describe('the requests of a checker test', () => {
  const next = (answers: Map<string, LookAnswer>, asked: Map<string, number>) => checkerRequest(checker, answers, asked, 'LOOK', starter.topics);
  const answer = (missing: number[]): LookAnswer => ({ judged: [], found: [], missing });
  it('go lesson by lesson, in the form of a real check, and say nothing about the test', () => {
    const first = next(new Map(), new Map());
    expect(first).toMatchObject({ lesson: checker.lessons[0]?.id, request: { system: 'LOOK' } });
    expect(first?.request.user).toMatch(/^TOPIC /);
    expect(first?.request.user).not.toMatch(/planted|accepted|refused/);
    expect([...(first?.counts.keys() ?? [])]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(first?.counts.get(1)).toBe(questions.get(checker.lessons[0]?.turns[0]?.key_id ?? '')?.key.length);
  });
  it('ask for missing lines once more, then go on', () => {
    const [a = '', b = ''] = checker.lessons.map((l) => l.id);
    const again = next(new Map([[a, answer([3])]]), new Map([[a, 1]]));
    expect(again?.lesson).toBe(a);
    expect([...(again?.counts.keys() ?? [])]).toEqual([3]);
    expect(next(new Map([[a, answer([3])]]), new Map([[a, 2]]))?.lesson).toBe(b);
    // A lesson that brought no answer at all twice doesn't stop the test for ever
    expect(next(new Map(), new Map([[a, 1]]))?.lesson).toBe(a);
    expect(next(new Map(), new Map([[a, 2]]))?.lesson).toBe(b);
    const all = new Map(checker.lessons.map((l) => [l.id, answer([])]));
    expect(next(all, new Map())).toBeNull();
  });
  it('carries the hint of the prepared lesson, and says so when the files don\'t fit', () => {
    const wanted = checker.lessons.find((l) => l.turns.some((t, i) => t.try === 3 && l.turns[i - 1]?.try === 2));
    const before = new Map(checker.lessons.slice(0, checker.lessons.findIndex((l) => l === wanted)).map((l) => [l.id, answer([])]));
    if (wanted !== undefined) expect(next(before, new Map())?.request.user).toContain(', after the hint');
    expect(() => checkerRequest(checker, new Map(), new Map(), 'LOOK', [])).toThrow('BUG');
  });
  it('two answers to one lesson are joined', () => {
    const line = (n: number) => ({ n, marks: '1+', sure: true });
    expect(mergeLook({ judged: [line(1), line(4)], found: [], missing: [2, 3] }, { judged: [line(3)], found: [{ n: 3, what: 'wrong', sure: true }], missing: [2] })).toEqual({
      judged: [line(1), line(3), line(4)], found: [{ n: 3, what: 'wrong', sure: true }], missing: [2] });
    expect(mergeLook(null, answer([1]))).toEqual(answer([1]));
    // The second answer to a number replaces all that the first one said about it
    const lie = (n: number, quote: string) => ({ n, what: 'wrong' as const, quote, sure: true });
    expect(mergeLook({ judged: [line(1)], found: [lie(2, 'old'), lie(1, 'kept')], missing: [2] }, { judged: [line(2)], found: [], missing: [] })).toEqual({ judged: [line(1), line(2)], found: [lie(1, 'kept')], missing: [] });
  });
});

describe('what is tested next by itself', () => {
  const [ember, hydrogen] = (start as ModelsFile).models as [Model, Model];
  const result = (thinking: Model['thinking'], passed: boolean) => ({ thinking, on: '2026-12-27', missed: 20, false_alarms: 0, gave_away_found: 0, passed });
  const helium: Model = { ...hydrogen, name: 'Helium', model: 'gemini-helium' };
  it('the free model on High, then on Extra high, then the next free one', () => {
    expect(nextCheckerTest([ember, hydrogen, helium], ember.name)).toEqual({ model: hydrogen.name, thinking: 'high' });
    expect(nextCheckerTest([ember, { ...hydrogen, tried_check: [result('high', false)] }, helium], ember.name)).toEqual({ model: hydrogen.name, thinking: 'xhigh' });
    const failed = { ...hydrogen, tried_check: [result('high', false), result('xhigh', false)] };
    expect(nextCheckerTest([ember, failed, helium], ember.name)).toEqual({ model: 'Helium', thinking: 'high' });
    expect(nextCheckerTest([ember, failed], ember.name)).toBeNull();
  });
  it('nothing once one has passed, never the tutor, never a paid one by itself', () => {
    expect(nextCheckerTest([ember, { ...hydrogen, tried_check: [result('high', true)] }], ember.name)).toBeNull();
    expect(nextCheckerTest([ember, hydrogen], hydrogen.name)).toBeNull();
    // It passed, but it teaches now, so another one is needed
    expect(nextCheckerTest([{ ...hydrogen, tried_check: [result('high', true)] }, helium], hydrogen.name)).toEqual({ model: 'Helium', thinking: 'high' });
  });
});
