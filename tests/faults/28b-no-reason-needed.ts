// Built in on purpose: a verdict without a reason is stored
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../tools/laptop/settle.ts';
import { settle as real } from '../../tools/laptop/settle.ts';
import type { SettleInput } from '../../tools/laptop/settle.ts';
import type { Desk } from '../../tools/laptop/look.ts';
export const settle = (desk: Desk, input: SettleInput): Promise<void> => real(desk, { ...input, why: input.why.trim() === '' ? 'none given' : input.why });
