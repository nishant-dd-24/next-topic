// Time and chance, in one place. Part of the plan: never change this file.
import { stampFrom } from '../core/time.ts';
import type { Stamp } from '../core/types.ts';

export interface Clock {
  now: () => number;
  /** Minutes to add to UTC at that moment: 330 in India */
  offset: (moment: number) => number;
  /** Resolves after ms, or rejects at once when the signal is stopped */
  wait: (ms: number, signal?: AbortSignal) => Promise<void>;
  bytes: (count: number) => Uint8Array;
}
export const deviceClock: Clock = {
  now: () => Date.now(),
  offset: (moment) => -new Date(moment).getTimezoneOffset(),
  wait: (ms, signal) =>
    new Promise((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer);
        reject(new DOMException('stopped', 'AbortError'));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', stop);
        resolve();
      }, ms);
      if (signal?.aborted === true) stop();
      else signal?.addEventListener('abort', stop, { once: true });
    }),
  bytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
};
export const stampNow = (clock: Clock): Stamp => stampFrom(clock.now(), clock.offset(clock.now()));
