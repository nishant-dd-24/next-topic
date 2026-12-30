// Built in on purpose: background work goes on while the person waits for a reply
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/jobs.ts';
import { nextJob as real } from '../../src/app/jobs.ts';
import type { JobDeps, JobResult } from '../../src/app/jobs.ts';
export const nextJob = (deps: JobDeps): Promise<JobResult> => real({ ...deps, busy: () => false });
