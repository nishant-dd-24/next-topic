// Built in on purpose: answers have no second copy
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/app/session.ts';
import { openSession as real } from '../../src/app/session.ts';
import type { Session, SessionDeps } from '../../src/app/session.ts';
const none = () => Promise.resolve();
export const openSession = (deps: SessionDeps, topic: string, how: 'lesson' | 'one question' = 'lesson'): Promise<Session> =>
  real({ ...deps, copy: { putAnswer: none, putFile: none, removeAnswers: none, removeFiles: none } }, topic, how);
