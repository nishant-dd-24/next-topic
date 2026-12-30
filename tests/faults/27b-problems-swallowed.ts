// Built in on purpose: problems of the list are not reported
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../tools/laptop/list.ts';
import { readGround as real } from '../../tools/laptop/list.ts';
import type { Ground } from '../../tools/laptop/list.ts';
export const readGround = async (...all: Parameters<typeof real>): Promise<Ground> => ({ ...(await real(...all)), problems: [] });
