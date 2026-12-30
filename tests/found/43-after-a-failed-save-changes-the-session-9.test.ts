import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/core/errors.ts';
import { answer, page, tap, type, world } from '../hands.ts';

const RIGHT = 'Right. The nearest value is kept.\n## 1+ 2+ 3+';

describe('saying it back on the break, when storing fails once', () => {
  it('saves the sentences on the second Save my sentences', async () => {
    const w = await world();
    await tap(w, 'the box');
    await answer(w, 'the nearest value', RIGHT);
    await tap(w, 'Next question');
    await answer(w, 'the same', RIGHT);
    await tap(w, 'Next part');
    await answer(w, 'a', RIGHT);
    await tap(w, 'Next question');
    await answer(w, 'b', RIGHT);
    await tap(w, 'Finish');

    const sentences = 'Numbers with a point are kept in binary. Most are only near.';
    await type(w, sentences);
    vi.spyOn(w.app.deps.store, 'putAnswer').mockRejectedValueOnce(new AppError('STORE_FULL'));
    await tap(w, 'Save my sentences');
    await tap(w, 'Save my sentences');

    const saved = (await w.app.deps.store.openAnswers()).filter((one) => one.turn.question === 'topic');
    expect(saved.map((one) => one.turn.said)).toEqual([sentences]);
    expect(page(w)).toContain('Saved to your notebook. Nobody marks this one.');
  });
});
