import { describe, expect, it, vi } from 'vitest';
import { AiError, ask, readServices, reserve } from '../src/io/ai.ts';
import type { AiInput } from '../src/io/ai.ts';
import type { Fetch } from '../src/io/github.ts';
import type { Model, ModelsFile } from '../src/core/types.ts';
import start from '../data/models.json';
import services from '../services.txt?raw';
import { FakeClock, settle } from './fakes/device.ts';

const [EMBER, HYDROGEN] = (start as ModelsFile).models as [Model, Model];
const addresses = () => readServices(services);
const KEY = 'FALSE-KEY-0001';
const good = (more: Record<string, unknown> = {}, choice: Record<string, unknown> = {}) => ({
  model: 'meta/muse-ember-1.1', choices: [{ finish_reason: 'stop', message: { content: 'Not yet: who?\n## 1+ 2-', reasoning: 'KEY 2 is missing' }, ...choice }],
  usage: { prompt_tokens: 900, completion_tokens: 300, total_tokens: 1200, cost: 0.0002 }, ...more });
function setup(body: unknown, status = 200, more: Partial<AiInput> = {}, headers: Record<string, string> = {}) {
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> }[] = [];
  const fetch: Fetch = (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body as string) as Record<string, unknown> });
    if (body instanceof Error) return Promise.reject(body);
    return Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }));
  };
  const clock = new FakeClock();
  const input: AiInput = {
    service: 'openrouter', key: KEY, model: EMBER, thinking: 'high', request: { system: 'S', user: 'U', tokens: 1000 }, max_tokens: 8000, signal: new AbortController().signal, ...more };
  return { calls, clock, input, go: (online = true) => ask(input, addresses(), { fetch, clock, online: () => online }) };
}

describe('the request', () => {
  it('to OpenRouter: the level is always sent, and thinking stays there', async () => {
    const { calls, go } = setup(good());
    await go();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(calls[0]?.body).toEqual({
      model: 'meta/muse-ember-1.1', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }], max_tokens: 8000, reasoning: { effort: 'high', exclude: true }, stream: false });
    const init = calls[0]?.init;
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + KEY);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
  });
  it('to Google and Meta: the same in their words', async () => {
    const google = setup(good(), 200, { service: 'google', model: HYDROGEN, thinking: 'xhigh' });
    await google.go();
    expect(google.calls[0]?.url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(google.calls[0]?.body).toEqual({ model: 'gemini-4-hydrogen', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }], max_tokens: 8000, reasoning_effort: 'xhigh', stream: false });
    const meta = setup(good(), 200, { service: 'meta' });
    await meta.go();
    expect(meta.calls[0]?.url).toBe('https://api.meta.ai/v1/chat/completions');
  });
  it('a built-in service goes nowhere but to its address in services.txt', async () => {
    const { calls, go } = setup(good(), 200, { service: 'elsewhere' });
    await expect(go()).rejects.toMatchObject({ code: 'AI_ADDRESS' });
    expect(calls).toHaveLength(0);
    expect(Object.keys(addresses())).toEqual(['github', 'openrouter', 'google', 'meta']);
    expect(readServices('# note\n\n other  |  https://a.example/v1 \n')).toEqual({ other: 'https://a.example/v1' });
    for (const text of ['other | http://plain.example', 'other | https://a.example/', 'Other | https://a.example', 'other https://a.example', 'other | https://a.example\nother | https://b.example']) expect(() => readServices(text)).toThrow('AI_ADDRESS');
    // GitHub stands in the same list, and names every object has are no services
    for (const service of ['github', 'constructor', 'toString']) {
      const other = setup(good(), 200, { service });
      await expect(other.go()).rejects.toMatchObject({ code: 'AI_ADDRESS', detail: service });
      expect(other.calls).toHaveLength(0);
    }
  });
});

describe('the reply', () => {
  it('is text with its real model, tokens and cost', async () => {
    expect(await setup(good({ model: 'other/model' })).go()).toEqual({ text: 'Not yet: who?\n## 1+ 2-', model: 'other/model', in: 900, out: 300, usd: 0.0002, estimated: false, ms: 0 });
  });
  it('counts thinking too, although Google leaves it out of one figure', async () => {
    const { go } = setup(good({ model: 'gemini-4-hydrogen', usage: { prompt_tokens: 900, completion_tokens: 60, total_tokens: 1700 } }), 200, { service: 'google', model: HYDROGEN });
    expect(await go()).toMatchObject({ in: 900, out: 800, usd: 0, estimated: false });
  });
  it('without a cost it is worked out from the prices, without figures from the length', async () => {
    expect(await setup(good({ usage: { prompt_tokens: 4000, completion_tokens: 1000, total_tokens: 5000 } }), 200, { service: 'meta' }).go()).toMatchObject({ usd: 0.00063, estimated: false });
    const { usage: _none, ...bare } = good();
    // 1000 in as counted, 8 for the text, and 1000 for thinking nobody told us about
    expect(await setup(bare).go()).toMatchObject({ in: 1000, out: 1008, estimated: true });
  });
  it('sets aside enough before it goes out', () => {
    expect(reserve(EMBER, { system: '', user: '', tokens: 4000 })).toBe(0.00098); // 4,000 in and 2,000 out
    expect(reserve(HYDROGEN, { system: '', user: '', tokens: 4000 })).toBe(0);
  });
  it.each<[string, unknown, string]>([
    ['cut off', good({}, { finish_reason: 'length' }), 'AI_CUT_OFF'], ['refused', good({}, { finish_reason: 'content_filter' }), 'AI_REFUSED'],
    ['an error in the middle', good({}, { finish_reason: 'error' }), 'AI_DOWN'], ['empty', good({}, { message: { content: ' \n' } }), 'AI_EMPTY'],
    ['no text at all', good({}, { message: { content: null } }), 'AI_EMPTY'], ['no choices', { choices: [] }, 'AI_EMPTY'], ['not JSON', '<html>', 'AI_DOWN'],
    ['another end', good({}, { finish_reason: 'tool_calls' }), 'AI_CUT_OFF'], ['JSON that is no object', '[]', 'AI_DOWN'],
    ['an error inside a 200', { error: { code: 429, message: 'Rate limited' } }, 'AI_BUSY'],
  ])('%s holds no verdict', async (_name, body, code) => {
    await expect(setup(body).go()).rejects.toMatchObject({ code });
  });
  it('a normal end may be missing or in capitals, and "error: null" is none', async () => {
    for (const body of [good({}, { finish_reason: 'STOP' }), good({}, { finish_reason: undefined }), good({ error: null })]) expect(await setup(body).go()).toMatchObject({ in: 900 });
  });
  it('a reply that was cut off is still paid for', async () => {
    await expect(setup(good({}, { finish_reason: 'length' })).go()).rejects.toMatchObject({ wait_ms: 0, detail: 'HTTP 200', cost: { in: 900, out: 300, usd: 0.0002 } });
    await expect(setup(good({}, { message: { content: '' } })).go()).rejects.toMatchObject({ code: 'AI_EMPTY', wait_ms: 0, cost: { usd: 0.0002 } });
    await expect(setup('<html>').go()).rejects.toMatchObject({ code: 'AI_DOWN', wait_ms: 300_000, cost: { in: 1000, out: 2000 } });
    // A refusal costs nothing
    await expect(setup({ error: { code: 429 } }, 429).go()).rejects.toMatchObject({ cost: null });
  });
});

describe('when nothing comes', () => {
  it('no signal, or the service is gone', async () => {
    await expect(setup(new TypeError('Failed to fetch')).go(false)).rejects.toMatchObject({ code: 'OFFLINE', wait_ms: null, cost: null });
    await expect(setup(new TypeError('Failed to fetch')).go(true)).rejects.toMatchObject({ code: 'AI_DOWN', wait_ms: 300_000 });
  });
  it('a refusal is read, with the time to wait', async () => {
    await expect(setup({ error: { code: 429, message: 'x' } }, 429, {}, { 'retry-after': '7' }).go()).rejects.toMatchObject({ code: 'AI_BUSY', wait_ms: 7000 });
    await expect(setup({ error: { code: 401, message: 'x' } }, 401).go()).rejects.toMatchObject({ code: 'AI_KEY', wait_ms: null });
  });
  const silent = () => {
    const clock = new FakeClock();
    let stopped = false;
    const fetch: Fetch = (_url, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => { stopped = true; reject(new DOMException('stopped', 'AbortError')); });
    });
    const stop = new AbortController();
    const result = ask({ ...setup(good()).input, signal: stop.signal }, addresses(), { fetch, clock, online: () => true }).then(() => 'reply', (e: unknown) => e);
    return { clock, stop, result, wasStopped: () => stopped };
  };
  it('gives up while the reply is still coming in, too', async () => {
    const clock = new FakeClock();
    const fetch: Fetch = (_url, init) => Promise.resolve(new Response(new ReadableStream({ start: (c) => {
      c.enqueue(new TextEncoder().encode('{"choices":'));
      init.signal?.addEventListener('abort', () => { c.error(new DOMException('stopped', 'AbortError')); });
    } }), { status: 200 }));
    const result = ask(setup(good()).input, addresses(), { fetch, clock, online: () => true }).then(() => 'reply', (e: unknown) => e);
    await clock.move(90_000);
    expect(await result).toMatchObject({ code: 'AI_TIMEOUT', wait_ms: 0, cost: { in: 1000, out: 2000 } });
  });
  it('one request, never a second one, whatever comes back', async () => {
    for (const [body, status] of [[{ error: { code: 429 } }, 429], [{ error: { code: 500 } }, 500], ['<html>', 200], [new TypeError('x'), 200], [good({}, { finish_reason: 'length' }), 200]] as [unknown, number][]) {
      const { calls, go } = setup(body, status);
      await expect(go()).rejects.toBeInstanceOf(AiError);
      expect(calls).toHaveLength(1);
    }
  });
  it('stopped before it began: nothing goes out', async () => {
    const stop = new AbortController();
    stop.abort();
    const { calls, go } = setup(good(), 200, { signal: stop.signal });
    await expect(go()).rejects.toMatchObject({ code: 'AI_TIMEOUT', detail: 'stopped', cost: null });
    expect(calls).toHaveLength(0);
  });
  it('leaves no timer and no listener behind', async () => {
    const stop = new AbortController();
    const [added, removed] = [vi.spyOn(stop.signal, 'addEventListener'), vi.spyOn(stop.signal, 'removeEventListener')];
    const { clock, input } = setup(good());
    const waits: (AbortSignal | undefined)[] = [];
    const deps = { fetch: () => Promise.resolve(new Response(JSON.stringify(good()))), online: () => true, clock: { now: clock.now, offset: clock.offset, bytes: clock.bytes, wait: (ms: number, signal?: AbortSignal) => { waits.push(signal); return clock.wait(ms, signal); } } };
    await ask({ ...input, signal: stop.signal }, addresses(), deps);
    expect(waits.map((w) => w?.aborted)).toEqual([true]);
    expect(removed.mock.calls.length).toBe(added.mock.calls.length);
  });
  it('gives up after 90 seconds, stops the request and counts what it may cost', async () => {
    const { clock, result, wasStopped } = silent();
    await clock.move(89_999);
    expect(wasStopped()).toBe(false);
    await clock.move(1);
    expect(await result).toMatchObject({ code: 'AI_TIMEOUT', cost: { in: 1000, out: 2000 } });
    expect(wasStopped()).toBe(true);
  });
  it('stops at once when the person chooses another model, and counts it as well', async () => {
    const { stop, result, wasStopped } = silent();
    await settle();
    stop.abort();
    expect(await result).toMatchObject({ code: 'AI_TIMEOUT', detail: 'stopped', cost: { in: 1000 } });
    expect(wasStopped()).toBe(true);
  });
  it('no error ever holds the key, the question or the raw words of the service', async () => {
    const body = { error: { code: 403, message: 'You said U with ' + KEY, metadata: { flagged_input: 'U my words' } } };
    const error: unknown = await setup(body, 403).go().catch((e: unknown) => e);
    const text = JSON.stringify(error) + String(error);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain('my words');
  });
});
