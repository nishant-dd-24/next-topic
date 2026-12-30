import { describe, expect, it } from 'vitest';
import { readNotes } from '../../src/core/notes.ts';

describe('notes that come back', () => {
  it('ends a line at a Unicode line separator', () => {
    const pasted = 'NOTES k3f9wt os.vm.paging\nAsked: why?\u2028I said: because the page is shared\nEND k3f9wt';
    expect(readNotes(pasted)[0]?.answers).toEqual([
      { asked: 'why?', said: 'because the page is shared', chat_app: 'asked again' },
    ]);
  });
});
