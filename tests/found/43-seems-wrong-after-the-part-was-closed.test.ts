import { expect, it } from 'vitest';
import type { AnyFile } from '../../src/core/types.ts';
import { answer, connected, starter, tap } from '../hands.ts';
import type { World } from '../hands.ts';

const MISS = 'Not yet. "x" isn\'t the reason. What does the machine keep?\n## 1- 2- 3-';
const written = (w: World): AnyFile[] => w.app.state().knowledge.known.entries.map((entry) => entry.file);
const marks = (w: World): AnyFile[] => written(w).filter((file) => file.kind === 'settle');

async function answeredAndAway(): Promise<World> {
  const w = await connected({ 'list/app.json': JSON.stringify(starter) });
  await tap(w, 'the box');
  await answer(w, 'x', MISS);
  // The app leaves the screen for a moment: the part is closed and sent, and a lesson that was sent never changes
  await w.app.pause();
  await w.app.resume();
  await w.rest();
  return w;
}

it('a reply can be marked after the app was away, and the mark is a file of its own for the weekly step', async () => {
  const w = await answeredAndAway();
  const lesson = written(w).find((file) => file.kind === 'lesson');
  await tap(w, 'More actions');
  await tap(w, 'This seems wrong');
  expect(w.driver.view()).toMatchObject({ toast: { words: 'Marked. The weekly step checks it against a source.' } });
  expect(marks(w)).toEqual([expect.objectContaining({ lesson: lesson?.code.slice(0, 6), n: 1, what: 'statement', verdict: 'later', by: 'you' })]);
  // Marked twice is marked once
  await tap(w, 'More actions');
  await tap(w, 'This seems wrong');
  expect(marks(w)).toHaveLength(1);
  // Only the person's word: no result and no date changes because of it
  expect(w.app.state().corrections).toEqual([]);
});

it('and taken back again', async () => {
  const w = await answeredAndAway();
  await tap(w, 'More actions');
  await tap(w, 'This seems wrong');
  await tap(w, 'Undo');
  expect(w.driver.ui().lesson.view?.turns.at(-1)?.seems_wrong).toBe(false);
  const [mark] = marks(w);
  expect(written(w)).toContainEqual(expect.objectContaining({ kind: 'change', do: 'undo', of: mark?.code }));
});
