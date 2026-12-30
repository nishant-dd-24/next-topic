import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openKeys, tidyKey } from '../src/io/keys.ts';
import { FakePhone } from './fakes/device.ts';

const TOKEN = 'github_pat_11FALSE0KEY0abcdefghijklmnopqrstuvwxyz0123456789';
let count = 0;
const database = () => { count += 1; return 'keys-' + String(count); };

describe('a pasted key', () => {
  it('loses blanks, line ends and quotes around it', () => {
    expect(tidyKey('openrouter', '  "sk-or-v1-FALSE-KEY-0001"\r\n')).toBe('sk-or-v1-FALSE-KEY-0001');
    expect(tidyKey('github', TOKEN + '\n')).toBe(TOKEN);
    expect(tidyKey('google', "' FALSE-KEY-1 '")).toBe('FALSE-KEY-1');
    // Half a pair is no pair: better a refused key than a silently changed one
    expect(tidyKey('google', '"FALSE-KEY-1')).toBe('"FALSE-KEY-1');
  });
  it.each(['ghp_FALSEKEY00000000', 'gho_FALSEKEY', 'FALSE-KEY', 'github_pat_', '0123456789abcdef0123456789abcdef01234567'])('is refused as a GitHub token: %s', (text) => {
    expect(() => tidyKey('github', text)).toThrow('TOKEN_KIND');
  });
  it.each(['', '   ', 'two words here', 'x'.repeat(501), 'schlüssel-FALSE-KEY'])('is refused for a service: %s', (text) => {
    expect(() => tidyKey('google', text)).toThrow('KEY_WRITE');
  });
  it('never shows up in the error', () => {
    try {
      tidyKey('github', 'ghp_FALSEKEY123');
      expect.unreachable();
    } catch (error) {
      expect(JSON.stringify(error) + String(error)).not.toContain('FALSEKEY');
    }
  });
});

describe.each<[string, () => FakePhone | null]>([['on the phone', () => new FakePhone()], ['on the laptop', () => null]])('keys %s', (_name, make) => {
  it('are stored, shown by four characters only, replaced and removed', async () => {
    const phone = make();
    const name = database();
    const keys = openKeys(phone, name);
    expect(await keys.get('google')).toEqual({ state: 'none' });
    expect(await keys.lastFour('google')).toBeNull();
    await keys.put('google', ' FALSE-KEY-1234 ');
    expect(await openKeys(phone, name).get('google')).toEqual({ state: 'ok', value: 'FALSE-KEY-1234' });
    expect(await keys.lastFour('google')).toBe('1234');
    await keys.put('google', 'FALSE-KEY-5678');
    expect(await keys.lastFour('google')).toBe('5678');
    expect(await keys.get('meta')).toEqual({ state: 'none' });
    await keys.remove('google');
    expect(await keys.get('google')).toEqual({ state: 'none' });
  });
});

describe('when Android can\'t open a key any more', () => {
  it('says so, and a new key takes its place', async () => {
    const phone = new FakePhone();
    const keys = openKeys(phone, database());
    await keys.put('github', TOKEN);
    phone.broken.add('github');
    expect(await keys.get('github')).toEqual({ state: 'unreadable' });
    expect(await keys.lastFour('github')).toBeNull();
    phone.broken.delete('github');
    await keys.put('github', TOKEN + 'X');
    expect(await keys.get('github')).toEqual({ state: 'ok', value: TOKEN + 'X' });
  });
  it('an error of Android becomes the right one', async () => {
    const phone = new FakePhone();
    phone.keyPut = () => Promise.reject(Object.assign(new Error('phone'), { code: 'PHONE_KEY_WRITE' }));
    phone.keyGet = () => Promise.reject(new Error('gone'));
    const keys = openKeys(phone, database());
    await expect(keys.put('google', 'FALSE-KEY-1')).rejects.toMatchObject({ code: 'KEY_WRITE' });
    await expect(keys.get('google')).rejects.toMatchObject({ code: 'PHONE_CALL' });
  });
  it('the laptop asks the disk to confirm, too', async () => {
    const seen: (string | undefined)[] = [];
    const real = IDBDatabase.prototype.transaction;
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
      if (args[1] === 'readwrite') seen.push(args[2]?.durability);
      return real.apply(this, args);
    });
    const keys = openKeys(null, database());
    await Promise.all([keys.put('google', 'FALSE-KEY-1'), keys.put('meta', 'FALSE-KEY-2')]);
    await keys.remove('google');
    spy.mockRestore();
    expect(seen).toEqual(['strict', 'strict', 'strict']);
    expect([await keys.get('google'), await keys.lastFour('meta')]).toEqual([{ state: 'none' }, 'EY-2']);
  });
  it('a key that doesn\'t read back is not reported as saved', async () => {
    const phone = new FakePhone();
    phone.broken.add('github');
    await expect(openKeys(phone, database()).put('github', TOKEN)).rejects.toMatchObject({ code: 'KEY_WRITE' });
  });
  it('on the phone nothing is written into the storage of the page', async () => {
    const phone = new FakePhone();
    const name = database();
    await openKeys(phone, name).put('google', 'FALSE-KEY-1234');
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(name);
  });
});
