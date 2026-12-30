import { describe, expect, it, vi } from 'vitest';
import { connected, page, tap, taps, type } from './hands.ts';
import type { World } from './hands.ts';
import type { Place } from '../src/ui/blocks.ts';
import { learnActs } from '../src/ui/acts-learn.ts';
import type { Inner } from '../src/ui/inner.ts';
import { life } from './life.ts';

const lived = (more: Record<string, string> = {}): Promise<World> => connected(life(more));
const at = (w: World) => w.driver.view();
const go = async (w: World, place: Place): Promise<void> => { await w.driver.act({ do: 'go', to: place }); await w.rest(); };
const listed = (w: World) => w.app.state().knowledge.list;

describe('who does what: learning', () => {
  it('its own actions are done, all others are left to the next file', async () => {
    const w = await lived();
    const { ui } = w.driver;
    const seen: string[] = [];
    const note = (name: string) => () => { seen.push(name); };
    const inner = { app: w.app, clock: w.clock, out: { paint: note('paint') }, laptop: false, state: w.app.state, ui, here: () => ({ page: 'now' }), set: note('set'), say: note('say'), show: note('show'), replace: note('replace'), back: note('back'), home: note('home'), put: () => Promise.resolve(), run: () => Promise.resolve() };
    const actions = learnActs(inner as unknown as Inner);
    for (const what of [{ do: 'send' }, { do: 'see', state: 'now.open' }, { do: 'breaks', on: true }] as const) expect(await actions(what)).toBe(false);
    expect(seen).toEqual([]);
    expect(await actions({ do: 'discard' })).toBe(true);
    expect(seen).not.toEqual([]);
  });
});

describe('corrections', () => {
  it('counting it as right closes it, and the page says what was decided', async () => {
    const w = await lived();
    await tap(w, 'See them');
    expect(at(w)).toMatchObject({ is: 'page', id: 'fixes' });
    await w.driver.act({ do: 'go', to: { page: 'fix', lesson: 'aaaaa5', n: 3, kind: 'refused' } });
    await tap(w, 'Count it as right');
    expect(page(w)).toContain('You decided on 28 December: it was right.');
    expect(w.app.state().corrections).toHaveLength(2);
    w.driver.back();
    expect(at(w)).toMatchObject({ id: 'fixes' });
  });
  it('kept for later it leaves Now, but not the list', async () => {
    const w = await lived();
    for (let i = 3; i > 0; i--) {
      const { corrections } = w.app.state();
      const one = corrections.find((each) => !each.put_off);
      if (one === undefined) throw new Error('none left');
      await go(w, { page: 'fix', lesson: one.lesson, n: one.n, kind: one.kind });
      await tap(w, 'Keep it for later');
      w.driver.back();
    }
    await go(w, { page: 'now' });
    expect(at(w)).not.toHaveProperty('notice');
    expect(w.app.state().corrections).toHaveLength(3);
  });
  it('working it out opens the lesson', async () => {
    const w = await lived();
    await go(w, { page: 'fix', lesson: 'aaaaa5', n: 2, kind: 'accepted' });
    await tap(w, 'Work it out now');
    expect(at(w)).toMatchObject({ is: 'lesson', title: 'Part 2 of 3' });
  });
});

describe('from memory', () => {
  it('one card after the other, and Undo brings the last one back', async () => {
    const w = await lived();
    await tap(w, 'More actions');
    await tap(w, 'Practise from memory');
    const first = at(w);
    const question = first.is === 'lesson' ? first.question : '';
    await tap(w, 'Hint');
    await tap(w, 'Show the key points');
    await tap(w, 'Got it');
    expect(at(w)).toMatchObject({ toast: { words: 'Saved as your own judgement. Comes back on 11 January.', act: { label: 'Undo' } } });
    expect(at(w)).not.toMatchObject({ question });
    await tap(w, 'Undo');
    expect(at(w)).toMatchObject({ question, turns: [{ kids: [{ words: 'Key points' }, { is: 'points' }] }] });
    await tap(w, 'Shaky');
    for (let i = 0; i < 40 && at(w).is === 'lesson'; i++) { await tap(w, 'Show the key points'); await tap(w, 'Shaky'); }
    expect(page(w)).toContain('That was the last one stored on this phone');
    await tap(w, 'Finish');
    expect(at(w)).toMatchObject({ is: 'now' });
  });
});

describe('sharing and other chat apps', () => {
  it('a shared text waits until something is chosen', async () => {
    const w = await lived();
    w.phone.launch = { kind: 'share', title: 'Why VXLAN', text: 'https://example.org/x', cut: false };
    w.phone.emit('launch');
    await w.rest();
    expect(at(w)).toMatchObject({ id: 'share' });
    const before = listed(w).order.length;
    await type(w, 'What VXLAN adds', 'share name');
    await tap(w, 'Add as a topic');
    expect(at(w)).toMatchObject({ id: 'topics', toast: { words: 'Added to your list' } });
    expect(listed(w).order).toHaveLength(before + 1);
    expect(Object.values(listed(w).topics).find((topic) => topic.title === 'What VXLAN adds')?.note).toBe('https://example.org/x');
    await tap(w, 'Undo');
    expect(listed(w).order).toHaveLength(before);
  });
  it('Back or Discard throws the shared text away', async () => {
    for (const leave of ['back', 'discard']) {
      const w = await lived();
      w.phone.launch = { kind: 'share', title: '', text: 'x', cut: false };
      w.phone.emit('launch');
      await w.rest();
      if (leave === 'back') w.driver.back(); else await tap(w, 'Discard');
      await w.rest();
      expect(at(w)).toMatchObject({ is: 'now' });
      expect(w.app.state().shared).toBeNull();
    }
  });
  it('a lesson in another app: the prompt is copied, the notes come back', async () => {
    const w = await lived();
    await tap(w, 'More actions');
    await tap(w, 'Go on in another chat app');
    expect(page(w)).toContain('ChatGPT has your question');
    expect(w.did.some((one) => one.startsWith('open '))).toBe(true);
    const [, code = ''] = /([a-z2-9]{6})/.exec(/code[^\n]*?\b([a-z2-9]{6})\b/i.exec(w.clipboard)?.[0].slice(-6) ?? '') ?? [];
    expect(code).toMatch(/^[a-z2-9]{6}$/);
    w.clipboard = 'nothing here';
    await tap(w, 'Paste notes');
    expect(page(w)).toContain('There are no lesson notes in this text');
    await tap(w, 'Discard');
    expect(at(w)).toMatchObject({ is: 'now' });
  });
  it('nothing opens: the prompt is copied, and the page says so. An empty clipboard is no error', async () => {
    const w = await lived();
    w.opens = false;
    await w.driver.act({ do: 'other app', topic: 'os.paging' });
    expect(page(w)).toContain('The prompt is copied');
    w.clipboard = '';
    await tap(w, 'Paste notes');
    expect(page(w)).toContain('The clipboard is empty.');
    expect(at(w)).toMatchObject({ id: 'chat' });
    await tap(w, 'Shaky');
    expect(at(w)).toMatchObject({ is: 'now' });
  });
});

describe('topics', () => {
  it('found, added in their own words, undone', async () => {
    const w = await lived();
    await go(w, { page: 'topics', list: 'mine' });
    await type(w, 'zfs', 'find');
    await tap(w, 'Add “zfs”');
    expect(Object.values(listed(w).topics).map((topic) => topic.title)).toContain('zfs');
    expect(at(w)).toMatchObject({ id: 'topics', foot: { value: '' }, toast: { words: 'Added to your list' } });
    await tap(w, 'Undo');
    expect(Object.values(listed(w).topics).map((topic) => topic.title)).not.toContain('zfs');
  });
  it('moved by the arrows and by dragging', async () => {
    const w = await lived();
    await go(w, { page: 'move' });
    const order = [...listed(w).order];
    await w.driver.act({ do: 'move', topic: order[1] ?? '', by: -1 });
    expect(listed(w).order.slice(0, 2)).toEqual([order[1], order[0]]);
    await w.driver.act({ do: 'move', topic: order[1] ?? '', by: -1 });
    expect(listed(w).order.slice(0, 2)).toEqual([order[1], order[0]]);
    await w.driver.act({ do: 'move', topic: order[1] ?? '', by: 1 });
    expect(listed(w).order).toEqual(order);
    await w.driver.act({ do: 'drag', topic: order[0] ?? '', to: 3 });
    expect(listed(w).order.indexOf(order[0] ?? '')).toBe(3);
    await w.driver.act({ do: 'drag', topic: order[0] ?? '', to: 99 });
    expect(listed(w).order.at(-1)).toBe(order[0]);
  });
  it('the sheet of a topic: learn next, later, drop', async () => {
    const w = await lived();
    for (const [label, says, there] of [['Later', 'Hidden until 27 January', true], ['Drop', 'Dropped The TCP handshake', false]] as const) {
      await go(w, { page: 'topic', id: 'net.tcp' });
      await tap(w, 'More actions');
      await tap(w, label);
      expect(at(w)).toMatchObject({ id: 'topics', toast: { words: says } });
      expect('net.tcp' in listed(w).topics && listed(w).order.includes('net.tcp')).toBe(there);
      expect(taps(at(w)).map((one) => one.label)).not.toContain('The TCP handshake');
      await tap(w, 'Undo');
      expect(taps(at(w)).map((one) => one.label)).toContain('The TCP handshake');
    }
    await go(w, { page: 'topic', id: 'net.tcp' });
    await tap(w, 'More actions');
    await tap(w, 'Learn next');
    expect(listed(w).order[0]).toBe('net.tcp');
    await go(w, { page: 'topic', id: 'os.mmap' });
    await tap(w, 'More actions');
    await tap(w, 'Learn next');
    expect(listed(w).order[0]).toBe('os.mmap');
  });
  it('a topic of the syllabus is put on the list and opened', async () => {
    const w = await lived();
    w.ai.script = ['What does a file have to do with pages?\n## question'];
    await go(w, { page: 'topic', id: 'os.mmap' });
    await tap(w, 'Start');
    expect(listed(w).topics['os.mmap']?.title).toBe('Files in memory');
    expect(at(w)).toMatchObject({ is: 'lesson' });
  });
  it('name and note, and both versions of a title', async () => {
    const w = await lived();
    await go(w, { page: 'topic', id: 'new-ccccc3' });
    await go(w, { page: 'edit topic', id: 'new-ccccc3' });
    await type(w, '  What a VLAN is for ', 'topic name');
    await tap(w, 'Save topic');
    expect(at(w)).toMatchObject({ id: 'topic' });
    expect(listed(w).topics['new-ccccc3']).toMatchObject({ title: 'What a VLAN is for', note: 'seen at the office' });
    await go(w, { page: 'topics', list: 'mine' });
    await tap(w, 'Compare');
    await tap(w, 'DNS caching');
    await tap(w, 'Use this one');
    expect(listed(w)).toMatchObject({ conflicts: [], topics: { 'net.dns': { title: 'DNS caching' } } });
    expect(at(w)).toMatchObject({ id: 'topics' });
  });
});

describe('the notebook', () => {
  it('an older month is fetched once, and a failure says so', async () => {
    const w = await lived();
    await go(w, { page: 'notebook' });
    const month = vi.spyOn(w.app, 'month').mockResolvedValue({ entries: [], missing: 2 });
    await w.driver.act({ do: 'load month', month: '2026-08' });
    expect(w.driver.ui().older).toMatchObject({ months: [], wanted: '2026-08', failed: true });
    month.mockRestore();
    await w.driver.act({ do: 'load month', month: '2026-08' });
    expect(w.driver.ui().older).toMatchObject({ months: ['2026-08'], wanted: null, failed: false });
    expect(w.driver.ui().older.entries.length).toBeGreaterThan(0);
  });
});

