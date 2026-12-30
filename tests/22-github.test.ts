import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { blobSha, openGitHub, ownRepo } from '../src/io/github.ts';
import type { Fetch } from '../src/io/github.ts';
import { FakeGitHub, REPO } from './fakes/github.ts';

const FILES = { 'list/app.json': '{"v":1}', 'lessons/phone/2026-12/27-0900-aaaaaa-1.json': '{"said":"पेज 😀"}', 'README.md': 'x' };
const open = (fake: FakeGitHub, token = fake.token, fetch: Fetch = fake.fetch) => openGitHub({ repo: REPO, token, fetch });
const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => () => new Response(JSON.stringify(body), { status, headers });

describe('reading', () => {
  it('asks for news and gets nothing when there is none', async () => {
    const fake = new FakeGitHub(FILES);
    const github = open(fake);
    const first = await github.head(null);
    expect(first?.commit).toBe(fake.head);
    expect(await github.head(first?.etag ?? null)).toBeNull();
    fake.push({ 'list/app.json': '{"v":1,"new":true}' });
    expect((await github.head(first?.etag ?? null))?.commit).toBe(fake.head);
  });
  it('reads folder by folder and texts in every script', async () => {
    const fake = new FakeGitHub(FILES);
    const github = open(fake);
    const root = await github.folder(await github.rootOf(fake.head));
    expect(root.map((e) => [e.name, e.type])).toEqual([['README.md', 'blob'], ['lessons', 'tree'], ['list', 'tree']]);
    const walk = async (sha: string, names: string[]): Promise<string> => {
      const [name, ...rest] = names;
      const found = (await github.folder(sha)).find((e) => e.name === name);
      if (found === undefined) throw new Error(String(name));
      return rest.length === 0 ? github.text(found.sha) : walk(found.sha, rest);
    };
    expect(await walk(await github.rootOf(fake.head), ['lessons', 'phone', '2026-12', '27-0900-aaaaaa-1.json'])).toBe('{"said":"पेज 😀"}');
    expect(fake.log.some((line) => line.includes('recursive'))).toBe(false);
  });
  it('a list of names that was cut off is an error, never a shorter list', async () => {
    const fake = new FakeGitHub(FILES);
    fake.cutAt = 2;
    const github = open(fake);
    const root = await github.rootOf(fake.head);
    await expect(github.folder(root)).rejects.toMatchObject({ code: 'GITHUB_ODD' });
  });
});

describe('writing', () => {
  it('builds on what is there, so nothing disappears', async () => {
    const fake = new FakeGitHub(FILES);
    const github = open(fake);
    const base = fake.head;
    const tree = await github.build(await github.rootOf(base), [{ path: 'lessons/phone/2026-12/27-1000-bbbbbb-1.json', text: 'नया' }]);
    expect(fake.head).toBe(base);
    expect(await github.move(await github.commit('phone: 1 file', tree, base))).toBe(true);
    expect(fake.files()).toEqual({ ...FILES, 'lessons/phone/2026-12/27-1000-bbbbbb-1.json': 'नया' });
    const request = fake.log.filter((line) => line.startsWith('POST git/trees'));
    expect(request).toHaveLength(1);
  });
  it('loses a race without harm', async () => {
    const fake = new FakeGitHub(FILES);
    const github = open(fake);
    const base = fake.head;
    const tree = await github.build(await github.rootOf(base), [{ path: 'lessons/phone/2026-12/x.json', text: 'x' }]);
    const commit = await github.commit('phone: 1 file', tree, base);
    const other = fake.push({ 'list/order.txt': 'a.b' });
    expect(await github.move(commit)).toBe(false);
    expect(fake.head).toBe(other);
  });
  it('gives a text the SHA that Git gives it', async () => {
    expect(await blobSha('')).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
    expect(await blobSha('पेज')).toBe(createHash('sha1').update('blob 9\0पेज').digest('hex'));
  });
  it('asks once what the token may do', async () => {
    const fake = new FakeGitHub(FILES);
    expect(await open(fake).access()).toEqual({ private: true, push: true });
    fake.canWrite = false;
    expect(await open(fake).access()).toEqual({ private: true, push: false });
  });
});

describe('when GitHub says no', () => {
  it('"not found" means a refused token, never an empty repository', async () => {
    const fake = new FakeGitHub(FILES);
    await expect(open(fake, 'FALSE-KEY-other').head(null)).rejects.toMatchObject({ code: 'TOKEN_REFUSED' });
    await expect(openGitHub({ repo: 'made/other', token: fake.token, fetch: fake.fetch }).head(null)).rejects.toMatchObject({ code: 'TOKEN_REFUSED' });
  });
  it.each<[string, () => Response, string]>([
    ['401', answer(401), 'TOKEN_REFUSED'],
    ['403 without a limit', answer(403, { message: 'Resource not accessible by personal access token' }), 'TOKEN_READ_ONLY'],
    ['403 with the hourly limit used up', answer(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' }), 'GITHUB_BUSY'],
    ['403 with a second limit', answer(403, { message: 'You have exceeded a secondary rate limit' }, { 'retry-after': '60' }), 'GITHUB_BUSY'],
    ['429', answer(429), 'GITHUB_BUSY'], ['500', answer(500), 'GITHUB_DOWN'], ['503', answer(503), 'GITHUB_DOWN'],
    ['no JSON', () => new Response('<html>', { status: 200 }), 'GITHUB_ODD'], ['another shape', answer(200, { sha: 1 }), 'GITHUB_ODD'], ['418', answer(418), 'GITHUB_ODD'],
  ])('%s', async (_name, response, code) => {
    const fake = new FakeGitHub(FILES);
    fake.before = response;
    await expect(open(fake).head(null)).rejects.toMatchObject({ code });
  });
  it('a refusal without JSON is still a refusal', async () => {
    const fake = new FakeGitHub(FILES);
    fake.before = () => new Response('<html>', { status: 403 });
    await expect(open(fake).head(null)).rejects.toMatchObject({ code: 'TOKEN_READ_ONLY', detail: 'head 403' });
    fake.before = () => new Response('<html>', { status: 502 });
    await expect(open(fake).head(null)).rejects.toMatchObject({ code: 'GITHUB_DOWN', detail: 'head 502' });
  });
  it('a wrong name of a repository never goes out', () => {
    const fake = new FakeGitHub(FILES);
    for (const repo of ['made', 'made/up/more', '../user', 'made/up?x', '']) expect(() => openGitHub({ repo, token: fake.token, fetch: fake.fetch })).toThrow('REPO_WRONG');
    expect(fake.log).toEqual([]);
  });
  it('the signal goes away in the middle of an answer', async () => {
    const fake = new FakeGitHub(FILES);
    fake.before = () => new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode('{"obj')); c.error(new TypeError('lost')); } }), { status: 200 });
    await expect(open(fake).head(null)).rejects.toMatchObject({ code: 'OFFLINE' });
  });
  it('calls fetch the way a browser allows it, with a time limit', async () => {
    const fake = new FakeGitHub(FILES);
    const seen: unknown[] = [];
    const github = openGitHub({ repo: REPO, token: fake.token, fetch: function (this: unknown, url: string, init: RequestInit) { seen.push(this, init.signal instanceof AbortSignal, init.referrerPolicy); return fake.fetch(url, init); } });
    await github.head(null);
    expect(seen).toEqual([undefined, true, 'no-referrer']);
  });
  it('409 on moving is a lost race, too', async () => {
    const fake = new FakeGitHub(FILES);
    fake.before = answer(409);
    expect(await open(fake).move(fake.head)).toBe(false);
  });
  it('bytes that are no text don\'t stop anything', async () => {
    const fake = new FakeGitHub(FILES);
    fake.before = answer(200, { sha: 'x', encoding: 'base64', content: Buffer.from([0x7b, 0xff, 0x7d]).toString('base64') });
    expect(await open(fake).text('a'.repeat(40))).toBe('{\uFFFD}');
  });
  it('no signal', async () => {
    const fake = new FakeGitHub(FILES);
    fake.before = () => { throw new TypeError('Failed to fetch'); };
    await expect(open(fake).head(null)).rejects.toMatchObject({ code: 'OFFLINE' });
  });
  it('finds the own repository from the token alone', async () => {
    const seen: [string, RequestInit][] = [];
    const answers = (status: number, body: string): Fetch => (url, init) => { seen.push([url, init]); return Promise.resolve(new Response(body, { status })); };
    expect(await ownRepo('FALSE-KEY-github', answers(200, '{"login":"made-up","id":1}'))).toBe('made-up/learning-sync');
    expect(seen[0]?.[0]).toBe('https://api.github.com/user');
    expect(seen[0]?.[1]).toMatchObject({ method: 'GET', redirect: 'error', credentials: 'omit', headers: { authorization: 'Bearer FALSE-KEY-github' } });
    await expect(ownRepo('x', answers(401, '{}'))).rejects.toMatchObject({ code: 'TOKEN_REFUSED' });
    await expect(ownRepo('x', answers(503, 'busy'))).rejects.toMatchObject({ code: 'GITHUB_DOWN' });
    await expect(ownRepo('x', answers(200, 'no JSON'))).rejects.toMatchObject({ code: 'GITHUB_ODD' });
    await expect(ownRepo('x', answers(200, '{"login":"../../evil"}'))).rejects.toMatchObject({ code: 'GITHUB_ODD' });
    await expect(ownRepo('x', () => Promise.reject(new TypeError('Failed to fetch')))).rejects.toMatchObject({ code: 'OFFLINE' });
  });
  it('the token is in no error and no address', async () => {
    const fake = new FakeGitHub(FILES);
    const seen: string[] = [];
    const github = open(fake, fake.token, (url, init) => { seen.push(url); return fake.fetch(url, init); });
    fake.before = answer(500, { message: 'FALSE-KEY-github' });
    const error: unknown = await github.head(null).catch((e: unknown) => e);
    expect(JSON.stringify(error) + String(error) + seen.join()).not.toContain('FALSE-KEY');
  });
});
