import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Model, ModelsFile } from '../../src/core/types.ts';
import { toHistory } from '../../src/core/history.ts';
import { readHistory } from '../../src/core/schema.ts';
import { BUILT_IN_HOSTS, goneAddresses, ownServices, readAddress } from '../../src/core/services.ts';
import type { Entry } from '../../src/core/types.ts';
import { ask, readServices } from '../../src/io/ai.ts';
import type { AiInput } from '../../src/io/ai.ts';
import { tidyKey } from '../../src/io/keys.ts';
import start from '../../data/models.json';
import services from '../../services.txt?raw';
import { FakeClock } from '../fakes/device.ts';

const [EMBER] = (start as ModelsFile).models as [Model];
const addresses = readServices(services);
const HOME = 'https://api.made-up.example/v1';
const KEY = 'any format: no, but FALSE~KEY!'.replaceAll(' ', '_');
const good = { model: 'm', choices: [{ finish_reason: 'stop', message: { content: 'Right.\n## 1+' } }], usage: { prompt_tokens: 9, completion_tokens: 3 } };

/** A made-up service. there: it answers a question that no page may read */
function setup(reply: unknown, { status = 200, there = false, more = {} }: { status?: number; there?: boolean; more?: Partial<AiInput> } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const input: AiInput = { service: 'k3f9wt', address: HOME, key: KEY, model: { ...EMBER, model: 'm' }, thinking: 'high', request: { system: 'S', user: 'U', tokens: 100 }, max_tokens: 8000, signal: new AbortController().signal, ...more };
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    if (init.mode === 'no-cors') return there ? Promise.resolve(new Response()) : Promise.reject(new TypeError('Failed to fetch'));
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve(new Response(JSON.stringify(reply), { status }));
  };
  return { calls, go: () => ask(input, addresses, { fetch, clock: new FakeClock(), online: () => true }) };
}

describe('an address', () => {
  it.each([
    ['https://api.made-up.example/v1', HOME], ['  https://API.made-up.example/v1/  ', HOME], ['https://api.made-up.example:443/v1//', HOME], ['https://api.made-up.example/v1/chat/completions', HOME],
    ['https://api.made-up.example', 'https://api.made-up.example'], ['https://10.0.0.7:8443/v1', 'https://10.0.0.7:8443/v1'], ['https://a.example/x/../v1', 'https://a.example/v1'],
  ])('%s is written one way', (raw, address) => {
    expect(readAddress(raw)).toEqual({ address });
    expect(readAddress(address)).toEqual({ address });
  });
  it.each(['', 'api.made-up.example/v1', 'http://api.made-up.example/v1', 'HTTP://x.example', 'ftp://x.example', 'javascript:alert(1)', 'https://', 'https:/one.example', 'https:\\\\one.example', 'https://a b.example', 'https://a.example/v 1', 'https://a.example\\@b.example', 'https://' + 'x'.repeat(300) + '.example'])('%s is none', (raw) => {
    expect(readAddress(raw)).toEqual({ bad: 'not https' });
  });
  it.each(['https://me@a.example', 'https://me:secret@a.example/v1', 'https://@a.example', 'https://a.example/v1?key=1', 'https://a.example/v1?', 'https://a.example/v1#x', 'https://a.example/v1#'])('%s holds more than an address', (raw) => {
    expect(readAddress(raw)).toEqual({ bad: 'with more' });
  });
  it('a built-in server has its own key and its own checks, so nobody adds it again', () => {
    expect([...BUILT_IN_HOSTS].sort()).toEqual(Object.values(addresses).map((one) => new URL(one).hostname).sort());
    for (const host of BUILT_IN_HOSTS) for (const one of [`https://${host}/v1`, `https://${host}./x`, `https://${host.toUpperCase()}:444`]) expect(readAddress(one)).toEqual({ bad: 'built in' });
  });
});

describe('a request to an added service', () => {
  it('goes to its exact address with its key, and follows no redirect', async () => {
    const { calls, go } = setup(good);
    expect(await go()).toMatchObject({ text: 'Right.\n## 1+' });
    expect(calls.map((one) => one.url)).toEqual([HOME + '/chat/completions']);
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe('Bearer ' + KEY);
    expect(calls[0]?.init).toMatchObject({ redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  });
  it.each(['http://a.example/v1', 'https://a.example/v1/', 'https://A.example/v1', 'https://me@a.example', 'https://a.example?x=1', 'https://api.github.com', 'https://openrouter.ai/api/v1'])('nothing goes to %s', async (address) => {
    const { calls, go } = setup(good, { more: { address: address as AiInput['address'] & string } });
    await expect(go()).rejects.toMatchObject({ code: 'AI_ADDRESS' });
    expect(calls).toEqual([]);
  });
  it('a service that nobody added gets nothing, and a built-in one keeps its own address', async () => {
    const none = setup(good);
    await expect(ask({ service: 'k3f9wt', key: KEY, model: EMBER, thinking: 'high', request: { system: '', user: '', tokens: 1 }, max_tokens: 1, signal: new AbortController().signal }, addresses, { fetch: () => Promise.reject(new Error('called')), clock: new FakeClock(), online: () => true })).rejects.toMatchObject({ code: 'AI_ADDRESS' });
    for (const service of ['google', 'github', 'openrouter']) await expect(setup(good, { more: { service } }).go()).rejects.toMatchObject({ code: 'AI_ADDRESS' });
    expect(none.calls).toEqual([]);
  });
  it('it is there, but no page may read its replies: that is said, and the second look carries no key', async () => {
    const { calls, go } = setup(new TypeError('Failed to fetch'), { there: true });
    await expect(go()).rejects.toMatchObject({ code: 'AI_BLOCKED' });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ url: HOME + '/models', init: { method: 'GET', mode: 'no-cors', credentials: 'omit' } });
    expect(calls[1]?.init.headers).toBeUndefined();
    expect(JSON.stringify(calls[1])).not.toContain(KEY);
  });
  it('nothing is there', async () => {
    await expect(setup(new TypeError('Failed to fetch')).go()).rejects.toMatchObject({ code: 'AI_DOWN' });
  });
  it('a built-in service is never looked at a second time', async () => {
    const calls: string[] = [];
    await expect(ask({ service: 'meta', key: KEY, model: EMBER, thinking: 'high', request: { system: '', user: '', tokens: 1 }, max_tokens: 1, signal: new AbortController().signal }, addresses, { fetch: (url) => { calls.push(url); return Promise.reject(new TypeError('x')); }, clock: new FakeClock(), online: () => true })).rejects.toMatchObject({ code: 'AI_DOWN' });
    expect(calls).toEqual(['https://api.meta.ai/v1/chat/completions']);
  });
  it.each([
    [400, { error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." } }, 'AI_FIELD', 'max_tokens'],
    [400, { error: { message: 'Unrecognized request argument supplied: reasoning_effort' } }, 'AI_FIELD', 'reasoning_effort'],
    [422, { object: 'error', message: { detail: [{ type: 'extra_forbidden', loc: ['body', 'reasoning_effort'], msg: 'Extra inputs are not permitted' }] } }, 'AI_FIELD', 'reasoning_effort'],
    [400, { error: { message: "Invalid value: 'high'. Supported values are: 'low' and 'medium'.", param: 'reasoning_effort' } }, 'AI_LEVEL', 'HTTP 400'],
    [400, { error: { message: 'This model has no thinking mode' } }, 'AI_LEVEL', 'HTTP 400'],
    [400, { detail: 'The model `m` does not exist' }, 'AI_NO_MODEL', 'HTTP 400'],
    [404, { error: 'no such page' }, 'AI_NO_MODEL', 'HTTP 404'],
    [401, { detail: 'max_tokens, but first a key' }, 'AI_KEY', 'HTTP 401'],
    [400, { error: { message: 'You may not say that' } }, 'AI_REFUSED', 'HTTP 400'],
  ] as const)('%i %j is %s', async (status, body, code, detail) => {
    await expect(setup(body, { status }).go()).rejects.toMatchObject({ code, detail });
  });
});

describe('the key of an added service', () => {
  it.each(['short', 'sk-or-v1-FALSE', 'AIzaFALSE', 'a.b/c+d==', 'x'.repeat(500)])('%s: every kind is taken', (key) => {
    expect(tidyKey(HOME, `  ${key} `)).toBe(key);
  });
  it('blanks inside and nothing at all are no key', () => {
    for (const key of ['', ' ', 'two words', 'x'.repeat(501)]) expect(() => tidyKey(HOME, key)).toThrow('KEY_WRITE');
  });
});

describe('the services in the files', () => {
  const add = (code: string, minute: number, title: string, address: string): Entry => ({ path: `phone/2026-12/27-09${String(minute).padStart(2, '0')}-${code}`, old: false, file: { v: 1, kind: 'change', code, at: `2026-12-27T09:${String(minute).padStart(2, '0')}:00+05:30`, do: 'service', title, address } });
  const undo = (code: string, minute: number, of: string): Entry => ({ path: `phone/2026-12/27-09${String(minute).padStart(2, '0')}-${code}`, old: false, file: { v: 1, kind: 'change', code, at: `2026-12-27T09:${String(minute).padStart(2, '0')}:00+05:30`, do: 'undo', of } });
  it('added, not taken back; a wish without an address can be called by nobody', () => {
    expect(ownServices([add('aaaaa2', 2, 'B', HOME), add('aaaaa3', 1, 'A', ''), add('aaaaa4', 3, 'C', 'https://c.example'), undo('aaaaa5', 4, 'aaaaa4')])).toEqual([{ code: 'aaaaa3', title: 'A', address: null }, { code: 'aaaaa2', title: 'B', address: HOME }]);
  });
  it('an address that is written another way than the key is bound to counts as none', () => {
    for (const address of ['https://api.made-up.example/v1/', 'https://me@api.made-up.example/v1', 'http://api.made-up.example', 'https://openrouter.ai/api/v1']) expect(ownServices([add('aaaaa2', 1, 'A', address)])).toMatchObject([{ address: null }]);
  });
  it('the same address counts once, and only an address that nobody uses any more is gone', () => {
    const list = [add('aaaaa2', 1, 'old name', HOME), add('aaaaa3', 2, 'new name', HOME), undo('aaaaa4', 3, 'aaaaa2'), add('aaaaa5', 4, 'B', 'https://b.example'), undo('aaaaa6', 5, 'aaaaa5')];
    expect(ownServices(list)).toMatchObject([{ code: 'aaaaa3', title: 'new name' }]);
    expect(goneAddresses(list)).toEqual(['https://b.example']);
  });
  it('the archive keeps a service, or it would be gone after the next weekly step', () => {
    const kept = [add('aaaaa2', 1, 'A', HOME), undo('aaaaa3', 2, 'aaaaa9')].map(toHistory);
    const read = readHistory(JSON.stringify({ v: 1, month: '2026-12', files: kept }), Date.UTC(2026, 11, 28));
    if (!read.ok) throw new Error(read.detail);
    expect(ownServices(read.value.entries)).toEqual([{ code: 'aaaaa2', title: 'A', address: HOME }]);
  });
});

describe('the rule of the page', () => {
  it('opens to every https address, and everything else stays as strict as it was', () => {
    const rule = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(readFileSync('index.html', 'utf8'))?.[1];
    expect(rule).toBe("default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self' https:; base-uri 'none'; form-action 'none'; frame-src 'none'");
  });
  it('requests stay those of the page: Android sends none in its place', () => {
    const config = JSON.parse(readFileSync('capacitor.config.json', 'utf8')) as { plugins: { CapacitorHttp: { enabled: boolean } } };
    expect(config.plugins.CapacitorHttp.enabled).toBe(false);
  });
});
