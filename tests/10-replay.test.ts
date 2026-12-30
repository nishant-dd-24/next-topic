import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { collectAnswers } from '../src/core/answers.ts';
import { toHistory } from '../src/core/history.ts';
import { replay } from '../src/core/replay.ts';
import { readHistory } from '../src/core/schema.ts';
import type { Entry, Topic, TopicState } from '../src/core/types.ts';
import { build, madeUpTopic, TOPIC } from './build.ts';
import type { Case, Line } from './build.ts';
import raw from './cases.json';

// Every expected result in cases.json was worked out by hand from the rules. Never replace one by what the code says.
const cases = raw as unknown as Case[];
const NOW = Date.UTC(2030, 0, 1);

function run(one: Case, entries?: Entry[]): TopicState {
  const made = build(one);
  const answers = collectAnswers({ entries: entries ?? made.entries, settled: made.settled, renamed: {} });
  const state = replay(answers, made.topics, made.confirmed)[TOPIC];
  if (state === undefined) throw new Error('the topic is missing');
  return state;
}
const part = (one: Case, name = 'A', entries?: Entry[]) => {
  const index = (one.parts ?? ['A']).indexOf(name);
  return run(one, entries).parts[index];
};
const mini = (...answers: Line[]): Case => ({ name: '', answers, expect: {} });

describe('worked out by hand', () => {
  it.each(cases.map((one) => [one.name, one] as const))('%s', (_name, one) => {
    for (const [name, expected] of Object.entries(one.expect)) expect(part(one, name)).toMatchObject(expected);
  });
});

describe('all 16 ways a round can go', () => {
  const D = '2026-12-27';
  const first: Record<string, Line[]> = {
    '1': [[D, 'A', 'first', 1, 'right']],
    '2': [[D, 'A', 'first', 1, 'not yet'], [D, 'A', 'first', 2, 'right']],
    '3': [[D, 'A', 'first', 1, 'not yet'], [D, 'A', 'first', 2, 'not yet'], [D, 'A', 'first', 3, 'right']],
    explained: [[D, 'A', 'first', 1, 'not yet'], [D, 'A', 'first', 2, 'not yet'], [D, 'A', 'first', 3, 'explained']],
  };
  const then = (way: string): Line[] => (first[way] ?? []).map(([day, name, , tries, result]) => [day, name, 'then', tries, result]);
  it.each([
    ['1', '1', 'without help', '2027-01-10'], ['1', '2', 'with help', '2026-12-30'], ['1', '3', 'with help', '2026-12-30'], ['1', 'explained', 'explained', '2026-12-30'],
    ['2', '1', 'without help', '2027-01-10'], ['2', '2', 'with help', '2026-12-30'], ['2', '3', 'with help', '2026-12-30'], ['2', 'explained', 'explained', '2026-12-30'],
    ['3', '1', 'with help', '2026-12-30'], ['3', '2', 'with help', '2026-12-30'], ['3', '3', 'with help', '2026-12-30'], ['3', 'explained', 'explained', '2026-12-30'],
    // After an explanation the changed case waits. Answered on the same day anyway, a success doesn't lift the result
    ['explained', '1', 'explained', '2026-12-30'], ['explained', '2', 'with help', '2026-12-30'], ['explained', '3', 'with help', '2026-12-30'], ['explained', 'explained', 'explained', '2026-12-30'],
  ])('first %s, changed case %s: %s', (a, b, ends_as, due) => {
    expect(part(mini(...(first[a] ?? []), ...then(b)))).toMatchObject({ ends_as, due });
  });
});

describe('what must hold for every history', () => {
  const day = fc.constantFrom('2026-12-20', '2026-12-23', '2026-12-27', '2027-01-03', '2027-01-10', '2027-01-24', '2027-02-24');
  const line = fc.tuple(
    day, fc.constantFrom('A', 'B'), fc.constantFrom('first', 'then', 'again', 'own'), fc.constantFrom(1, 2, 3),
    fc.constantFrom('right', 'not yet', 'explained', 'unclear', 'question', 'skipped', 'got it', 'shaky'),
    fc.record({
      look: fc.constantFrom('agrees', 'disagrees', 'not sure'), statement: fc.constantFrom('sure', 'not sure'), you: fc.constantFrom('right', 'void', 'later'),
      laptop: fc.constantFrom('right', 'not yet', 'void'), key: fc.constantFrom('wrong', 'reworded'), gave_away: fc.constant(true as const),
    }, { requiredKeys: [] }),
  );
  const history = fc.array(line, { maxLength: 25 }).map((lines): Case => ({
    name: '', parts: ['A', 'B'], answers: [...lines].sort((a, b) => (a[0] < b[0] ? -1 : 1)), expect: {} }));
  const options = { seed: 10, numRuns: 300 };

  it('the order in which files are read changes nothing', () => {
    fc.assert(fc.property(history, fc.integer(), (one, seed) => {
      const { entries } = build(one);
      const mixed = entries.map((e, i) => [((i + 1) * 7919 + seed) % 1009, e] as const).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
      expect(run(one, mixed)).toEqual(run(one));
    }), options);
  });
  it('history and lessons give the same', () => {
    fc.assert(fc.property(history, fc.nat(25), (one, cut) => {
      const { entries } = build(one);
      const read = readHistory(JSON.stringify({ v: 1, month: '2026-12', files: entries.slice(0, cut).map(toHistory) }), NOW);
      if (!read.ok) throw new Error(read.detail);
      expect(read.value.left_out).toBe(0);
      expect(run(one, [...read.value.entries, ...entries.slice(cut)])).toEqual(run(one));
    }), options);
  });
  it('voiding an answer and taking that back gives the first state', () => {
    fc.assert(fc.property(history, fc.nat(24), (one, which) => {
      const plain = one.answers.map((l): Line => { const { laptop: _a, you: _b, ...rest } = l[5] ?? {}; return [l[0], l[1], l[2], l[3], l[4], rest]; });
      const target = plain[which];
      if (target === undefined) return;
      const base: Case = { ...one, answers: plain };
      const voided: Case = { ...one, answers: plain.map((l, i): Line => (i === which ? [l[0], l[1], l[2], l[3], l[4], { ...l[5], laptop: 'void' }] : l)) };
      // The laptop's word is gone again, because settled.json no longer holds it
      const made = build(voided);
      const again = replay(collectAnswers({ entries: made.entries, settled: [], renamed: {} }), made.topics, {});
      expect(again[TOPIC]).toEqual(run(base));
    }), options);
  });
  it('no gap is ever more than 45 days, and an open part has a question', () => {
    fc.assert(fc.property(history, (one) => {
      for (const p of run(one).parts) {
        expect(p.gap ?? 0).toBeLessThanOrEqual(45);
        if (p.open !== null) expect(p.asks).toBe(p.open.question);
        expect(p.due === null).toBe(p.ends_as === null);
      }
    }), options);
  });
});

describe('a topic as a whole', () => {
  const both = (answers: Line[]): Case => ({ name: '', parts: ['A', 'B'], answers, expect: {} });
  it('is in the middle while a question is open, or one part has a result and another was never begun', () => {
    expect(run(both([])).in_the_middle).toBe(false);
    expect(run(both([]))).toMatchObject({ begun: false, due: null, last: null });
    expect(run(both([['2026-12-27', 'A', 'then', 1, 'right']]))).toMatchObject({ in_the_middle: true, begun: true });
    expect(run(both([['2026-12-27', 'A', 'then', 1, 'right'], ['2026-12-27', 'B', 'then', 1, 'right']])).in_the_middle).toBe(false);
    expect(run(both([['2026-12-27', 'A', 'then', 1, 'right'], ['2026-12-27', 'B', 'first', 1, 'not yet']])).in_the_middle).toBe(true);
  });
  it('is due with its earliest part, but an open part is never a revision', () => {
    const B: Line[] = [['2026-12-27', 'B', 'then', 1, 'not yet'], ['2026-12-27', 'B', 'then', 2, 'right']];
    expect(run(both([['2026-12-27', 'A', 'then', 1, 'right'], ...B])).due).toBe('2026-12-30');
    // B came back on 30 December and was left after a miss: it is open now, not due
    expect(run(both([['2026-12-27', 'A', 'then', 1, 'right'], ...B, ['2026-12-30', 'B', 'then', 1, 'not yet']])).due).toBe('2027-01-10');
  });
  it('is not due any more when both its questions were skipped', () => {
    const state = run(mini(['2026-12-27', 'A', 'then', 1, 'right'], ['2027-01-10', 'A', 'first', 1, 'skipped'], ['2027-01-10', 'A', 'then', 1, 'skipped']));
    expect(state).toMatchObject({ due: null, in_the_middle: false, parts: [{ asks: null, skipped: true, then_skipped: true }] });
  });
  it('says when only the changed case was skipped', () => {
    expect(part(mini(['2026-12-27', 'A', 'first', 1, 'right'], ['2026-12-27', 'A', 'then', 1, 'skipped']))).toMatchObject({ skipped: false, then_skipped: true });
  });
  it('a first try that was right after all ends its question: later tries of the same lesson do nothing', () => {
    const answers: Line[] = [['2026-12-27', 'A', 'first', 1, 'not yet', { you: 'right' }], ['2026-12-27', 'A', 'first', 2, 'not yet'], ['2026-12-27', 'A', 'first', 3, 'explained']];
    const made = build(mini(...answers));
    let code = '';
    let n = 0;
    // build() gives every answer its own lesson. Here all three belong to the first one
    for (const { file } of made.entries) {
      if (file.kind !== 'lesson') continue;
      n += 1;
      code ||= file.code.slice(0, 6);
      file.code = code + '-' + String(n);
      file.turns = file.turns.map((turn) => ({ ...turn, n }));
    }
    const states = replay(collectAnswers({ entries: made.entries, settled: [], renamed: {} }), made.topics, {});
    expect(states[TOPIC]?.parts[0]).toMatchObject({ ends_as: null, open: { question: 'then', try: 1, hint_shown: false } });
  });
  it('knows a topic that only the laptop has confirmed', () => {
    const states = replay([], [], { 'x.y': { on: '2026-12-20', due: '2027-01-03', met: true } });
    expect(states['x.y']).toMatchObject({ begun: true, due: '2027-01-03', last: null, parts: [{ name: '', ends_as: 'confirmed' }] });
  });
  it('without key points a right answer counts as Got it, for the whole topic', () => {
    const bare = build({ name: '', parts: [], answers: [['2026-12-27', 'A', 'own', 1, 'right']], expect: {} });
    const state = replay(collectAnswers({ entries: bare.entries, settled: [], renamed: {} }), bare.topics, {})[TOPIC];
    expect(state?.parts).toMatchObject([{ ends_as: 'got it', due: '2027-01-10', judged_by: 'tutor' }]);
  });
  it('knows topics that have answers but stand on no list, and topics without answers', () => {
    const made = build(mini(['2026-12-27', 'A', 'then', 1, 'right']));
    const states = replay(collectAnswers({ entries: made.entries, settled: [], renamed: {} }), [madeUpTopic(['A'], 'other.topic')], {});
    expect(states[TOPIC]?.last).toBe('2026-12-27T09:00:00+05:30');
    expect(states['other.topic']).toMatchObject({ begun: false, parts: [{ asks: 'first', ends_as: null }] });
  });
  it('asks again after a skipped question was changed', () => {
    const made = build(mini(['2026-12-27', 'A', 'first', 1, 'skipped'], ['2026-12-27', 'A', 'then', 1, 'skipped']));
    const [topic] = made.topics as [Topic];
    const p = topic.parts[0];
    if (p === undefined) throw new Error('part');
    const changed: Topic = { ...topic, parts: [{ ...p, first: { ...p.first, key_id: 'ffffff', was: { [p.first.key_id]: 'reworded' } } }] };
    const state = replay(collectAnswers({ entries: made.entries, settled: [], renamed: {} }), [changed], {})[TOPIC];
    expect(state?.parts[0]).toMatchObject({ skipped: false, asks: 'first' });
  });
  it('works out four years of long days within two seconds', () => {
    // 75 answers a day in 300 topics
    const topics = Array.from({ length: 300 }, (_, i) => madeUpTopic(['A', 'B', 'C', 'D'], 'topic.n' + String(i)));
    const answers = Array.from({ length: 1460 * 75 }, (_, i) => {
      const day = new Date(Date.UTC(2027, 0, 1 + Math.floor(i / 75))).toJSON().slice(0, 10);
      const [made] = collectAnswers({ ...build(mini([day, 'ABCD'[i % 4] ?? 'A', i % 2 ? 'first' : 'then', 1, 'right']), 'topic.n' + String(i % 300)), renamed: {} });
      if (made === undefined) throw new Error('build');
      return made;
    });
    const from = performance.now();
    const states = replay(answers, topics, {});
    expect(performance.now() - from).toBeLessThan(2000);
    expect(Object.keys(states)).toHaveLength(300);
  });
});
