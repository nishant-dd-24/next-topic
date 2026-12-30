// Built in on purpose: the limit of the month is never reached
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/asking.ts';
import { choiceNow as real } from '../../src/app/asking.ts';
export const choiceNow = async (...all: Parameters<typeof real>): ReturnType<typeof real> => ({ ...(await real(...all)), limit_reached: false });
