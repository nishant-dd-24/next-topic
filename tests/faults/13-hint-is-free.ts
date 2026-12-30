// Built in on purpose: a hint costs nothing
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/lesson.ts';
import { step as real } from '../../src/core/lesson.ts';
import type { LessonEvent, LessonState, LessonStep } from '../../src/core/lesson.ts';
import type { ListedTopic } from '../../src/core/list.ts';
export function step(state: LessonState, event: LessonEvent, topic: ListedTopic): LessonStep {
  const next = real(state, event, topic);
  if (event.type !== 'hint' || next.state.asked === null || state.asked === null) return next;
  return { ...next, state: { ...next.state, asked: { ...next.state.asked, try: state.asked.try } } };
}
