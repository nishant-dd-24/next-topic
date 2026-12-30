// Laptop: only one tab may work, so that no answer is saved twice. Part of the plan: never change this file.
// Chrome gives the lock to one tab and takes it back by itself when that tab is closed or crashes.
export interface OneTab {
  /** true: this tab may work, and gone is called once when another one takes over. false: another tab works */
  take: (gone: () => Promise<void>) => Promise<boolean>;
  /** Asks the other tab to finish. When this resolves, the lock is free, so the page can be loaded afresh */
  askForIt: () => Promise<void>;
}
const NAME = 'next-topic';
const PATIENCE = 4_000;

export function oneTab(locks: LockManager, channel: BroadcastChannel): OneTab {
  return {
    take: (gone) =>
      new Promise((resolve, reject) => {
        let mine = false;
        let told = false;
        const leave = async (): Promise<void> => {
          if (told) return;
          told = true;
          await gone();
        };
        locks
          .request(NAME, { ifAvailable: true }, async (lock) => {
            if (lock === null) { resolve(false); return; }
            mine = true;
            await new Promise<void>((free) => {
              // First everything typed is saved, then the lock is given back
              channel.onmessage = () => { leave().then(free, free); };
              resolve(true);
            });
          })
          // Taken away by force, because this tab didn't answer in time: it was asleep
          .catch((error: unknown) => { if (mine) return leave(); reject(error instanceof Error ? error : new Error('locks')); return undefined; })
          .catch(reject);
      }),
    askForIt: async () => {
      channel.postMessage('use here');
      try {
        await locks.request(NAME, { signal: AbortSignal.timeout(PATIENCE) }, () => undefined);
      } catch {
        await locks.request(NAME, { steal: true }, () => undefined);
      }
    },
  };
}
