// A made-up phone and a clock that only moves when a test moves it. Part of the plan: never change this file.
import type { Clock } from '../../src/io/clock.ts';
import type { KeyName, KeyState, Launch, Phone } from '../../src/io/phone.ts';

export class FakeClock implements Clock {
  time: number;
  minutes = 330;
  private seed = 7;
  /** Everything that waits, with the moment it ends */
  private readonly waiting = new Set<{ until: number; done: () => void }>();

  constructor(start = Date.UTC(2026, 11, 27, 3, 0, 0)) {
    this.time = start;
  }
  now = () => this.time;
  offset = () => this.minutes;
  bytes = (count: number) => Uint8Array.from({ length: count }, () => {
    // Whole 32 bits, and the upper ones: the lower ones of this kind of row are nearly always the same
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0;
    return (this.seed >>> 16) & 255;
  });
  wait = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted === true) {
        reject(new DOMException('stopped', 'AbortError'));
        return;
      }
      const one = { until: this.time + ms, done: resolve };
      this.waiting.add(one);
      signal?.addEventListener('abort', () => { if (this.waiting.delete(one)) reject(new DOMException('stopped', 'AbortError')); }, { once: true });
    });
  /** Moves the clock and wakes whoever has waited long enough */
  async move(ms: number): Promise<void> {
    const end = this.time + ms;
    for (;;) {
      await settle();
      const next = [...this.waiting].filter((w) => w.until <= end).sort((a, b) => a.until - b.until)[0];
      if (next === undefined) break;
      this.time = Math.max(this.time, next.until);
      this.waiting.delete(next);
      next.done();
    }
    this.time = end;
    await settle();
  }
}
/** Lets everything that is already on its way finish. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve));
}

export class FakePhone implements Phone {
  keys = new Map<string, string>();
  unsent = new Map<string, string>();
  broken = new Set<string>();
  full = false;
  launch: Launch = { kind: 'none' };
  clipboard = '';
  secure: boolean[] = [];
  spoken: string[] = [];
  private readonly listeners = new Map<string, Set<() => void>>();
  private fail(code: string): never {
    throw Object.assign(new Error('phone'), { code });
  }
  keyPut = async ({ name, value }: { name: KeyName; value: string }) => { await settle(); this.keys.set(name, value); };
  keyGet = async ({ name }: { name: KeyName }): Promise<KeyState> => {
    await settle();
    if (this.broken.has(name)) return { state: 'unreadable' };
    const value = this.keys.get(name);
    return value === undefined ? { state: 'none' } : { state: 'ok', value };
  };
  keyRemove = async ({ name }: { name: KeyName }) => { await settle(); this.keys.delete(name); };
  unsentPut = async ({ name, text }: { name: string; text: string }) => {
    await settle();
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(name) || new TextEncoder().encode(text).length > 2_000_000) this.fail('PHONE_FILE_WRITE');
    if (this.full) this.fail('PHONE_FILE_WRITE');
    this.unsent.set(name, text);
  };
  unsentGet = async ({ name }: { name: string }) => {
    await settle();
    const text = this.unsent.get(name);
    if (text === undefined || this.broken.has(name)) this.fail('PHONE_FILE_READ');
    return { text };
  };
  unsentRemove = async ({ name }: { name: string }) => { await settle(); this.unsent.delete(name); };
  unsentNames = async () => { await settle(); return { names: [...this.unsent.keys()].sort() }; };
  takeLaunch = async () => { await settle(); const now = this.launch; this.launch = { kind: 'none' }; return now; };
  clipboardRead = async () => { await settle(); return { text: this.clipboard, cut: false }; };
  clipboardWrite = async ({ text }: { text: string }) => { await settle(); this.clipboard = text; };
  clipboardClear = async () => { await settle(); this.clipboard = ''; };
  speak = async ({ text }: { text: string }) => { await settle(); this.spoken.push(text); };
  stopSpeaking = async () => { await settle(); };
  secureScreen = async ({ on }: { on: boolean }) => { await settle(); this.secure.push(on); };
  info = async () => { await settle(); return { webView: '143.0.7499.34', freeBytes: 5e9, fontScale: 1 }; };
  looks: string[] = [];
  awake = false;
  setLook = async (o: { theme: string; light: string }) => { await settle(); this.looks.push(o.theme + ' ' + o.light); };
  keepAwake = async (o: { on: boolean }) => { await settle(); this.awake = o.on; };
  addListener = async (event: 'launch' | 'speechEnd', listener: () => void) => {
    await settle();
    const set = this.listeners.get(event) ?? new Set();
    this.listeners.set(event, set.add(listener));
    return { remove: async () => { await settle(); set.delete(listener); } };
  };
  emit(event: 'launch' | 'speechEnd') { for (const listener of this.listeners.get(event) ?? []) listener(); }
}
