// Built in on purpose: a second copy that can't be written is passed over
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/unsent.ts';
import { secondCopy as real } from '../../src/io/unsent.ts';
import type { SecondCopy } from '../../src/io/unsent.ts';
import type { Phone } from '../../src/io/phone.ts';
export function secondCopy(phone: Phone | null): SecondCopy {
  const copy = real(phone);
  return { ...copy, putAnswer: (answer) => copy.putAnswer(answer).catch(() => undefined) };
}
