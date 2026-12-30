// Built in on purpose: a file has no second copy
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/saving.ts';
import { writeFile as real } from '../../src/app/saving.ts';
export const writeFile = (deps: Parameters<typeof real>[0], file: Parameters<typeof real>[1]): Promise<string> =>
  real({ ...deps, copy: { ...deps.copy, putFile: () => Promise.resolve() } }, file);
