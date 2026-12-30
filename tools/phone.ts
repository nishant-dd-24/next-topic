// The weekly step on the laptop. Node runs it directly: node tools/phone.ts publish
// It reads and writes the private data repository. Its place stands in a settings file outside every repository.
import type { SettleInput } from './laptop/settle.ts';

export type Command = { do: 'begin' | 'check' | 'publish' | 'notes' } | { do: 'settle'; input: SettleInput };

/** Reads the words after "node tools/phone.ts". A Stop with the list of commands when they make no sense. */
export function readCommand(words: readonly string[]): Command {
  throw new Error('STEP 28b: write this' + words.join());
}
