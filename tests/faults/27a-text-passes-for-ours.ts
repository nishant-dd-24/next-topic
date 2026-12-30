// Built in on purpose: texts from outside are printed without the mark
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../tools/laptop/look.ts';
import { quote as real } from '../../tools/laptop/look.ts';
export const quote = (text: string, max?: number): string => real(text, max).replace(/^> /gm, '');
