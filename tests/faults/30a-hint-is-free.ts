// Built in on purpose: a card that was right with the hint counts like one without
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/practice.ts';
import { judgeCard as real } from '../../src/app/practice.ts';
export const judgeCard = (app: Parameters<typeof real>[0], card: Parameters<typeof real>[1], verdict: Parameters<typeof real>[2]): ReturnType<typeof real> => real(app, card, verdict, false);
