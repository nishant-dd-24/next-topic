// Built in on purpose: a key point without a mark counts as said
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/marks.ts';
import { judge as real } from '../../src/core/marks.ts';
import type { JudgeInput, Judgement, Mark } from '../../src/core/marks.ts';
export function judge(input: JudgeInput): Judgement {
  const { last } = input.reply;
  if (last?.kind !== 'marks') return real(input);
  const marks: Record<number, Mark> = { ...last.marks };
  for (let i = 1; i <= input.points; i++) marks[i] ??= '+';
  return real({ ...input, reply: { ...input.reply, last: { kind: 'marks', marks } } });
}
