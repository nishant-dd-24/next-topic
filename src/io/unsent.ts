import type { Phone } from './phone.ts';
import type { OpenAnswer, Store, StoredFile } from './store.ts';

/** The second copy of everything GitHub doesn't have yet. On the laptop it does nothing. */
export interface SecondCopy {
  putAnswer: (answer: OpenAnswer) => Promise<void>;
  putFile: (file: StoredFile) => Promise<void>;
  removeAnswers: (code: string, numbers: readonly number[]) => Promise<void>;
  removeFiles: (paths: readonly string[]) => Promise<void>;
}
export function secondCopy(phone: Phone | null): SecondCopy {
  throw new Error('STEP 20: write this' + String(phone === null));
}
export interface Recovered {
  /** Answers and files that were only in the second copy */
  restored: number;
  /** Copies that couldn't be read. They are kept. */
  unreadable: string[];
}
/** At every start: whatever is missing on one side comes back from the other. */
export async function recover(store: Store, phone: Phone | null): Promise<Recovered> {
  await Promise.resolve();
  throw new Error('STEP 20: write this' + String(phone === null) + typeof store);
}
