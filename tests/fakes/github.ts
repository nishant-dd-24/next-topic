// A made-up GitHub that behaves like the real one where it hurts. Part of the plan: never change this file.
// - A tree without base_tree holds only the files named in it, so everything else is deleted.
// - A branch only moves forward, unless force is set. The tests fail when anything sets it.
// - "Not found" is also the answer to a token without access.
// - A list of more names than allowed is cut off, and says so in one field only.
import { createHash } from 'node:crypto';
import type { Fetch } from '../../src/io/github.ts';

export const REPO = 'made/up';
type Node = { type: 'blob'; text: string } | { type: 'tree'; entries: Map<string, string> };
interface Commit { tree: string; parent: string | null; message: string }

export class FakeGitHub {
  readonly nodes = new Map<string, Node>();
  readonly commits = new Map<string, Commit>();
  head = '';
  /** Every request as "GET git/trees/…", newest last */
  readonly log: string[] = [];
  /** Names a recursive list may hold before it is cut */
  cutAt = 100_000;
  token = 'FALSE-KEY-github';
  repo = REPO;
  isPrivate = true;
  canWrite = true;
  /** Runs before a request is answered. Throw to lose the signal, return a Response to answer instead. */
  before: ((line: string, count: number) => Response | undefined) | null = null;
  /** Runs after the answer is made: throw to lose the reply on the way back. */
  after: ((line: string) => void) | null = null;

  constructor(files: Record<string, string> = {}) {
    this.head = this.put({ tree: this.treeOf(new Map(Object.entries(files))), parent: null, message: 'start' });
  }

  private sha(kind: string, body: string): string {
    return createHash('sha1').update(kind + ' ' + String(Buffer.byteLength(body)) + '\0' + body).digest('hex');
  }
  private put(commit: Commit): string {
    const sha = this.sha('commit', JSON.stringify(commit) + String(this.commits.size));
    this.commits.set(sha, commit);
    return sha;
  }
  blob(text: string): string {
    const sha = this.sha('blob', text);
    this.nodes.set(sha, { type: 'blob', text });
    return sha;
  }
  private folder(entries: Map<string, string>): string {
    const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : 1));
    const sha = this.sha('tree', sorted.map(([name, id]) => name + '\0' + id).join('\n'));
    this.nodes.set(sha, { type: 'tree', entries: new Map(sorted) });
    return sha;
  }
  private treeOf(files: Map<string, string>, base: string | null = null): string {
    const here = new Map(base === null ? [] : this.entries(base));
    const inside = new Map<string, Map<string, string>>();
    for (const [path, text] of files) {
      const cut = path.indexOf('/');
      if (cut < 0) here.set(path, this.blob(text));
      else {
        const name = path.slice(0, cut);
        const rest = inside.get(name) ?? new Map<string, string>();
        rest.set(path.slice(cut + 1), text);
        inside.set(name, rest);
      }
    }
    for (const [name, rest] of inside) {
      const old = here.get(name);
      here.set(name, this.treeOf(rest, old !== undefined && this.nodes.get(old)?.type === 'tree' ? old : null));
    }
    return this.folder(here);
  }
  private entries(sha: string): Map<string, string> {
    const node = this.nodes.get(sha);
    if (node?.type !== 'tree') throw new Error('no tree ' + sha);
    return node.entries;
  }
  /** All files of the newest state */
  files(commit = this.head): Record<string, string> {
    const found: Record<string, string> = {};
    const walk = (sha: string, before: string) => {
      for (const [name, id] of this.entries(sha)) {
        const node = this.nodes.get(id);
        if (node?.type === 'tree') walk(id, before + name + '/');
        else if (node?.type === 'blob') found[before + name] = node.text;
      }
    };
    walk(this.commits.get(commit)?.tree ?? '', '');
    return found;
  }
  /** Someone else pushes: the laptop's script, or the other device. null deletes a file. */
  push(files: Record<string, string | null>, message = 'other'): string {
    const all = { ...this.files() };
    for (const [path, text] of Object.entries(files)) {
      if (text === null) Reflect.deleteProperty(all, path);
      else all[path] = text;
    }
    this.head = this.put({ tree: this.treeOf(new Map(Object.entries(all))), parent: this.head, message });
    return this.head;
  }

  readonly fetch: Fetch = (url, init) => {
    const method = init.method ?? 'GET';
    const at = new URL(url);
    const line = method + ' ' + at.pathname.replace('/repos/' + this.repo + '/', '').replace('/repos/' + this.repo, '') + at.search;
    this.log.push(line);
    try {
      const early = this.before?.(line, this.log.length);
      if (early !== undefined) return Promise.resolve(early);
      const answer = this.answer(method, at, init, line);
      this.after?.(line);
      return Promise.resolve(answer);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new TypeError('lost'));
    }
  };

  private answer(method: string, at: URL, init: RequestInit, line: string): Response {
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      new Response(status === 304 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
    if (at.origin !== 'https://api.github.com') throw new Error('foreign address ' + at.origin);
    const headers = new Headers(init.headers);
    if (init.cache !== 'no-store') throw new Error('this answer may come from the memory of the browser: ' + line);
    if (init.redirect !== 'error' || init.credentials !== 'omit') throw new Error('redirect and credentials must be set: ' + line);
    if (headers.get('authorization') !== 'Bearer ' + this.token) return json(404, { message: 'Not Found' });
    if (!at.pathname.startsWith('/repos/' + this.repo)) return json(404, { message: 'Not Found' });
    const path = at.pathname.slice(('/repos/' + this.repo + '/').length);
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (method !== 'GET' && !this.canWrite) return json(403, { message: 'Resource not accessible by personal access token' });
    if (path === '') return json(200, { private: this.isPrivate, permissions: { push: this.canWrite } });
    if (method === 'GET' && path === 'git/ref/heads/main') {
      const etag = '"' + this.head + '"';
      return headers.get('if-none-match') === etag ? json(304, null, { etag }) : json(200, { object: { sha: this.head } }, { etag });
    }
    const [, kind, sha = ''] = path.split('/');
    if (method === 'GET' && kind === 'commits') {
      const commit = this.commits.get(sha);
      return commit ? json(200, { sha, tree: { sha: commit.tree } }) : json(404, { message: 'Not Found' });
    }
    if (method === 'GET' && kind === 'trees') {
      const node = this.nodes.get(sha);
      if (node?.type !== 'tree') return json(404, { message: 'Not Found' });
      const list: { path: string; type: string; sha: string }[] = [];
      const walk = (id: string, before: string) => {
        for (const [name, child] of this.entries(id)) {
          const type = this.nodes.get(child)?.type ?? 'blob';
          list.push({ path: before + name, type, sha: child });
          if (type === 'tree' && at.searchParams.has('recursive')) walk(child, before + name + '/');
        }
      };
      walk(sha, '');
      return json(200, { sha, tree: list.slice(0, this.cutAt), truncated: list.length > this.cutAt });
    }
    if (method === 'GET' && kind === 'blobs') {
      const node = this.nodes.get(sha);
      if (node?.type !== 'blob') return json(404, { message: 'Not Found' });
      // The real one breaks the text into lines
      return json(200, { sha, encoding: 'base64', content: Buffer.from(node.text, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n') });
    }
    if (method === 'POST' && kind === 'trees') {
      const base = typeof body['base_tree'] === 'string' ? body['base_tree'] : null;
      if (base !== null && this.nodes.get(base)?.type !== 'tree') return json(422, { message: 'base_tree is not a tree' });
      const entries = body['tree'] as { path: string; mode: string; type: string; content: string }[];
      if (entries.some((e) => e.mode !== '100644' || e.type !== 'blob' || typeof e.content !== 'string')) return json(422, { message: 'bad entry' });
      return json(201, { sha: this.treeOf(new Map(entries.map((e) => [e.path, e.content])), base), truncated: false });
    }
    if (method === 'POST' && kind === 'commits') {
      const parents = body['parents'] as string[];
      if (!this.nodes.has(String(body['tree'])) || parents.length !== 1 || !this.commits.has(parents[0] ?? '')) return json(422, { message: 'bad commit' });
      return json(201, { sha: this.put({ tree: String(body['tree']), parent: parents[0] ?? null, message: String(body['message']) }) });
    }
    if (method === 'PATCH' && path === 'git/refs/heads/main') {
      if (body['force'] === true) throw new Error('the branch was forced');
      const next = String(body['sha']);
      if (this.commits.get(next)?.parent !== this.head) return json(422, { message: 'Update is not a fast forward' });
      this.head = next;
      return json(200, { object: { sha: next } });
    }
    return json(404, { message: 'Not Found: ' + line });
  }
}
