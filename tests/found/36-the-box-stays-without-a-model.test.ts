import { beforeEach, describe, expect, it } from 'vitest';
import { connect, connected, EMBER, HYDROGEN, page, tap, type, world } from '../hands.ts';
import type { World } from '../hands.ts';
import { openStore } from '../../src/io/store.ts';
import { life } from '../life.ts';

/** What really lies on the device */
const stored = (w: World): ReturnType<typeof openStore> => openStore(w.name, () => undefined);

const MISS = 'Not yet. "too few decimals" isn\'t the reason. What does the machine keep?\n## not yet';
const foot = (w: World): unknown => {
  const view = w.driver.view();
  return view.is === 'lesson' ? view.foot : view;
};
const pauseAll = async (w: World, why: 'key' | 'day used', until: number | null): Promise<void> => {
  await (await stored(w)).set('pauses', { [EMBER]: { why, until }, [HYDROGEN]: { why, until } });
};

/** What the first letter on Now does: the letter is typed there, and the lesson opens */
async function firstLetter(w: World, letter: string): Promise<void> {
  await type(w, letter);
  await tap(w, 'the box');
}

describe('the answer box when no model can answer', () => {
  let w: World;
  beforeEach(async () => {
    w = await connected(life());
  });

  it('no key: the first letter keeps the box, and the lesson says why nobody answers', async () => {
    const bare = await world({}, null, false);
    await firstLetter(bare, 'a');
    expect(foot(bare)).toMatchObject({ is: 'box', value: 'a', note: 'No answer yet: add an AI key in Settings.' });
    await type(bare, 'abc');
    expect(foot(bare)).toMatchObject({ is: 'box', value: 'abc' });
  });
  it('no key: a sent answer is saved, and stays in the box', async () => {
    const bare = await world({}, null, false);
    await firstLetter(bare, 'a');
    await type(bare, 'my answer');
    await tap(bare, 'Check my answer');
    expect(foot(bare)).toMatchObject({ is: 'box', value: 'my answer', right: { label: 'Go on in another chat app' } });
    expect(bare.ai.calls).toHaveLength(0);
    // The line below the box says why. A message about an unknown error would be wrong
    expect(bare.driver.view().toast).toBeUndefined();
    expect((await (await stored(bare)).openAnswers()).map((one) => one.turn.said)).toEqual(['my answer']);
  });
  it('every letter that is typed while the lesson opens is kept', async () => {
    const bare = await world({}, null, false);
    // Once before, so that the lesson is there and has to look for a model again
    await firstLetter(bare, 'a');
    bare.driver.back();
    await type(bare, 'b');
    let open = false;
    const going = bare.driver.act({ do: 'open lesson', topic: 'start.numbers.floats', how: 'lesson' }).then(() => { open = true; });
    let text = 'b';
    for (let i = 0; i < 400 && !open; i++) {
      text += String(i % 10);
      await type(bare, text);
      await new Promise((resolve) => { if (i % 3 === 0) setImmediate(resolve); else queueMicrotask(() => { resolve(undefined); }); });
    }
    await going;
    await bare.rest();
    expect(foot(bare)).toMatchObject({ value: text });
  });
  it('a key is saved: the same lesson says no more that nobody answers', async () => {
    const bare = await world({}, null, false);
    await firstLetter(bare, 'a');
    bare.driver.back();
    expect(await bare.app.putKey('google', 'AIzaFALSE2KEY2')).toBeNull();
    await tap(bare, 'the box');
    expect(foot(bare)).toMatchObject({ is: 'box', value: 'a', right: { label: 'Check my answer' } });
    expect(foot(bare)).not.toHaveProperty('note');
  });
  it('a key is saved: the answer that waited goes out', async () => {
    const bare = await world({}, null, false);
    await firstLetter(bare, 'my answer');
    await tap(bare, 'Check my answer');
    bare.driver.back();
    expect(await bare.app.putKey('google', 'AIzaFALSE2KEY2')).toBeNull();
    bare.ai.script = [MISS];
    await tap(bare, 'the box');
    expect(bare.ai.calls).toHaveLength(1);
    expect(bare.driver.view()).toMatchObject({ question: 'What does the machine keep?', foot: { value: '' } });
  });
  it('a refused key: before and after the answer', async () => {
    await pauseAll(w, 'key', null);
    await w.app.resume();
    await firstLetter(w, 'a');
    const note = 'The AI key was refused. Replace it in Settings.';
    expect(foot(w)).toMatchObject({ is: 'box', value: 'a', note });
    await tap(w, 'Check my answer');
    expect(foot(w)).toMatchObject({ is: 'box', value: 'a', note });
  });
  it('the key is refused by the answer itself', async () => {
    await firstLetter(w, 'my answer');
    w.ai.script = [{ error: 'AI_KEY', wait_ms: null }, { error: 'AI_KEY', wait_ms: null }];
    await tap(w, 'Check my answer');
    expect(foot(w)).toMatchObject({ is: 'box', value: 'my answer' });
    expect(page(w)).toContain('The AI key was refused. Replace it in Settings.');
  });
  it('the free replies of the day are used up', async () => {
    await pauseAll(w, 'day used', w.clock.now() + 5 * 3_600_000);
    await w.app.resume();
    await firstLetter(w, 'a');
    expect(foot(w)).toMatchObject({ is: 'box', value: 'a' });
    expect(page(w)).toMatch(/can answer again at \d\d:\d\d/);
  });
  it('no signal: before and after the answer', async () => {
    w.online = false;
    w.driver.changed();
    await firstLetter(w, 'a');
    expect(foot(w)).toMatchObject({ is: 'box', value: 'a', note: 'No signal. What you type is saved here.' });
    await type(w, 'my answer');
    await tap(w, 'Check my answer');
    expect(foot(w)).toMatchObject({ is: 'box', value: 'my answer', note: 'Saved. It goes to the tutor when you\'re online.' });
  });
  it('the saved answer goes out when signal is back, and the box is empty for the next question', async () => {
    await firstLetter(w, 'x');
    w.online = false;
    w.driver.changed();
    await tap(w, 'Check my answer');
    w.online = true;
    w.ai.script = [MISS];
    await w.app.resume();
    await w.rest();
    expect(w.ai.calls).toHaveLength(1);
    expect(w.driver.view()).toMatchObject({ question: 'What does the machine keep?', foot: { is: 'box', value: '' } });
  });
  it.each([['changed', 'another answer'], ['emptied', '']])('a saved answer that was %s doesn\'t go out by itself', async (_how, text) => {
    await firstLetter(w, 'x');
    w.online = false;
    w.driver.changed();
    await tap(w, 'Check my answer');
    await type(w, text);
    w.online = true;
    w.driver.changed();
    await w.app.resume();
    await w.rest();
    expect(w.ai.calls).toHaveLength(0);
    expect(foot(w)).toMatchObject({ is: 'box', value: text });
    w.ai.script = [MISS];
    await type(w, 'the last word');
    await tap(w, 'Check my answer');
    expect(w.ai.calls).toHaveLength(1);
    expect(JSON.stringify(w.ai.calls[0])).toContain('the last word');
  });
  it('no usable reply: the answer stays in the box too', async () => {
    await firstLetter(w, 'my answer');
    w.ai.script = Array.from({ length: 6 }, () => ({ error: 'AI_TIMEOUT', wait_ms: null }));
    await tap(w, 'Check my answer');
    expect(foot(w)).toMatchObject({ is: 'box', value: 'my answer', right: { label: 'Ask again' } });
    await type(w, 'my answer, better');
    expect(foot(w)).toMatchObject({ value: 'my answer, better', right: { label: 'Check my answer' } });
  });
  it('the app is closed: a changed answer is back as it was typed', async () => {
    await firstLetter(w, 'x');
    w.online = false;
    w.driver.changed();
    await tap(w, 'Check my answer');
    await type(w, 'x and more');
    await w.app.pause();
    const again = await world({}, w);
    await connect(again);
    await tap(again, 'the box');
    expect(foot(again)).toMatchObject({ is: 'box', value: 'x and more' });
  });
});
