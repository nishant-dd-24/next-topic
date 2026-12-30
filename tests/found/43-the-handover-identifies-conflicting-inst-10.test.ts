import { describe, expect, it } from 'vitest';
import { collectAnswers } from '../../src/core/answers.ts';
import { openLesson, step } from '../../src/core/lesson.ts';
import type { LessonState } from '../../src/core/lesson.ts';
import type { ListedTopic } from '../../src/core/list.ts';
import { replay } from '../../src/core/replay.ts';
import { build, madeUpTopic, TOPIC } from '../build.ts';

describe('a part whose first question was skipped, waiting behind another part', () => {
  it('begins with the changed case, as it does when it is opened first', () => {
    // Both questions of B were skipped, then the changed case was reworded: only that one is left to ask
    const made = build({ name: '', parts: ['A', 'B'], expect: {}, answers: [
      ['2026-12-27', 'B', 'first', 1, 'skipped'],
      ['2026-12-27', 'B', 'then', 1, 'skipped', { key: 'reworded' }],
    ] });
    const states = replay(collectAnswers({ entries: made.entries, settled: [], renamed: {} }), made.topics, {});
    const state = states[TOPIC] ?? null;
    expect(state?.parts[1]).toMatchObject({ asks: 'then', open: null, ends_as: null });

    const topic: ListedTopic = { ...madeUpTopic(['A', 'B']), note: '', added: null, hidden_until: null };
    let lesson: LessonState = openLesson(topic, state, '2026-12-31');
    // Part A from its first question to its end
    for (let i = 0; i < 2; i++) {
      lesson = step(lesson, { type: 'judged', said: 'my words', judgement: { do: 'take', result: 'right', marks: '1+ 2+', text: 'Yes.', show_hint: false } }, topic).state;
    }
    expect(lesson).toMatchObject({ on_table: 'Question then of B?', asked: { part: 1, question: 'then' } });
  });
});
