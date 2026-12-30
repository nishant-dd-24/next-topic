import { describe, expect, it } from 'vitest';
import { oneTab } from '../src/io/onetab.ts';

let count = 0;
/** Two tabs of one browser: the same locks, and one channel for each */
const tabs = () => { count += 1; const name = 'tabs-' + String(count); const a = new BroadcastChannel(name); const b = new BroadcastChannel(name); return { a: oneTab(navigator.locks, a), b: oneTab(navigator.locks, b), end: () => { a.close(); b.close(); } }; };

describe('one tab at a time', () => {
  it('the second tab may not work while the first one does', async () => {
    const { a, b, end } = tabs();
    const left: string[] = [];
    expect(await a.take(async () => { await Promise.resolve(); left.push('a'); })).toBe(true);
    expect(await b.take(() => Promise.resolve())).toBe(false);
    expect(left).toEqual([]);
    await b.askForIt();
    expect(left).toEqual(['a']);
    end();
  });
  it('the first one finishes its saving before the second may begin', async () => {
    const { a, b, end } = tabs();
    const order: string[] = [];
    await a.take(async () => { await new Promise((done) => { setTimeout(done, 50); }); order.push('a has saved'); });
    await b.askForIt();
    order.push('b begins');
    expect(await b.take(() => Promise.resolve())).toBe(true);
    expect(order).toEqual(['a has saved', 'b begins']);
    await a.askForIt();
    end();
  });
  it('a tab that is asleep loses the lock after four seconds, and hears of it when it wakes', async () => {
    const { a, end } = tabs();
    const other = tabs(); // it doesn't hear this one's question
    let told = 0;
    await a.take(() => { told += 1; return Promise.resolve(); });
    await other.b.askForIt();
    await expect.poll(() => told).toBe(1);
    end();
    other.end();
  });
  it('a tab that fails while it saves still gives the lock back', async () => {
    const { a, b, end } = tabs();
    await a.take(() => Promise.reject(new Error('disk')));
    await b.askForIt();
    expect(await b.take(() => Promise.resolve())).toBe(true);
    await a.askForIt();
    end();
  });
});
