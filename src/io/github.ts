import { z } from 'zod';
import { AppError } from '../core/errors.ts';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export interface GitHubOptions {
  repo: string; // owner/name
  token: string;
  fetch: Fetch;
}
export interface TreeEntry {
  name: string;
  type: 'blob' | 'tree';
  sha: string;
}
export interface Head {
  commit: string;
  etag: string | null;
}
export interface GitHub {
  /** null: nothing new since etag */
  head: (etag: string | null) => Promise<Head | null>;
  /** The SHA of the top folder of a commit */
  rootOf: (commit: string) => Promise<string>;
  /** One folder, not the ones inside it */
  folder: (sha: string) => Promise<TreeEntry[]>;
  text: (sha: string) => Promise<string>;
  /** Builds a new state on top of base. Paths are complete: lessons/phone/2026-12/27-0834-k3f9wt-1.json. Moves nothing yet. */
  build: (baseTree: string, files: readonly { path: string; text: string }[]) => Promise<string>;
  commit: (message: string, tree: string, parent: string) => Promise<string>;
  /** false: someone else was faster */
  move: (commit: string) => Promise<boolean>;
  /** Asked once when connecting: is it private, and may the token write? */
  access: () => Promise<{ private: boolean; push: boolean }>;
}

const API = 'https://api.github.com';
const REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const SHA = z.string().regex(/^[0-9a-f]{40}$/);
const LOGIN = z.string().regex(/^[A-Za-z0-9-]{1,39}$/);

const HeadBody = z.object({ object: z.object({ sha: SHA }) });
const CommitBody = z.object({ tree: z.object({ sha: SHA }) });
const TreeBody = z.object({
  truncated: z.boolean(),
  tree: z.array(z.object({ path: z.string(), type: z.string(), sha: SHA })),
});
const BlobBody = z.object({
  encoding: z.literal('base64'),
  content: z.string(),
});
const CreatedSha = z.object({ sha: SHA });
const AccessBody = z.object({
  private: z.boolean(),
  permissions: z.object({ push: z.boolean() }),
});
const UserBody = z.object({ login: LOGIN });
const MessageBody = z.object({ message: z.string() });

function requestInit(method: 'GET' | 'POST' | 'PATCH', token: string, body?: unknown, etag?: string | null): RequestInit {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    authorization: 'Bearer ' + token,
    'x-github-api-version': '2022-11-28',
  };
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (etag !== undefined && etag !== null && etag !== '') {
    headers['if-none-match'] = etag;
  }
  const init: RequestInit = {
    method,
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers,
    signal: AbortSignal.timeout(30_000),
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  return init;
}

function hasRateLimitMessage(raw: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  const checked = MessageBody.safeParse(parsed);
  return checked.success && checked.data.message.toLowerCase().includes('rate limit');
}

function isRateLimited(headers: Headers, raw: string): boolean {
  return (
    headers.get('retry-after') !== null ||
    headers.get('x-ratelimit-remaining')?.trim() === '0' ||
    hasRateLimitMessage(raw)
  );
}

function parseBody<T>(raw: string, schema: z.ZodType<T>, detail: string): T {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError('GITHUB_ODD', detail);
  }
  const checked = schema.safeParse(json);
  if (!checked.success) {
    throw new AppError('GITHUB_ODD', detail);
  }
  return checked.data;
}

function decodeBase64(content: string, detail: string): string {
  let binary: string;
  try {
    binary = atob(content.replace(/[\r\n]/g, ''));
  } catch {
    throw new AppError('GITHUB_ODD', detail);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

interface RawReply {
  status: number;
  headers: Headers;
  raw: string;
  detail: string;
}

export function openGitHub(options: GitHubOptions): GitHub {
  const { repo, token, fetch } = options;
  if (!REPO_RE.test(repo)) {
    throw new AppError('REPO_WRONG');
  }
  const base = API + '/repos/' + repo;

  async function send(
    name: string,
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    expected: number,
    opts?: { body?: unknown; etag?: string | null; early?: readonly number[] },
  ): Promise<RawReply | number> {
    const init = requestInit(method, token, opts?.body, opts?.etag);
    let response: Response;
    try {
      response = await fetch(base + path, init);
    } catch {
      throw new AppError('OFFLINE', name);
    }
    const status = response.status;
    if (opts?.early?.includes(status) === true) {
      return status;
    }
    let raw: string;
    try {
      raw = await response.text();
    } catch {
      throw new AppError('OFFLINE', name);
    }
    const detail = `${name} ${String(status)}`;
    if (status === 401 || status === 404) {
      throw new AppError('TOKEN_REFUSED', detail);
    }
    if (status === 429) {
      throw new AppError('GITHUB_BUSY', detail);
    }
    if (status === 403) {
      throw new AppError(isRateLimited(response.headers, raw) ? 'GITHUB_BUSY' : 'TOKEN_READ_ONLY', detail);
    }
    if (status >= 500) {
      throw new AppError('GITHUB_DOWN', detail);
    }
    if (status !== expected) {
      throw new AppError('GITHUB_ODD', detail);
    }
    return { status, headers: response.headers, raw, detail };
  }

  return {
    async head(etag: string | null): Promise<Head | null> {
      const reply = await send('head', 'GET', '/git/ref/heads/main', 200, { etag, early: [304] });
      if (typeof reply === 'number') return null;
      const body = parseBody(reply.raw, HeadBody, reply.detail);
      return { commit: body.object.sha, etag: reply.headers.get('etag') };
    },
    async rootOf(commit: string): Promise<string> {
      const reply = await send('rootOf', 'GET', '/git/commits/' + commit, 200);
      if (typeof reply === 'number') throw new AppError('GITHUB_ODD', `rootOf ${String(reply)}`);
      return parseBody(reply.raw, CommitBody, reply.detail).tree.sha;
    },
    async folder(sha: string): Promise<TreeEntry[]> {
      const reply = await send('folder', 'GET', '/git/trees/' + sha, 200);
      if (typeof reply === 'number') throw new AppError('GITHUB_ODD', `folder ${String(reply)}`);
      const body = parseBody(reply.raw, TreeBody, reply.detail);
      if (body.truncated) {
        throw new AppError('GITHUB_ODD', reply.detail);
      }
      const entries: TreeEntry[] = [];
      for (const entry of body.tree) {
        if (entry.type === 'blob' || entry.type === 'tree') {
          entries.push({ name: entry.path, type: entry.type, sha: entry.sha });
        }
      }
      return entries;
    },
    async text(sha: string): Promise<string> {
      const reply = await send('text', 'GET', '/git/blobs/' + sha, 200);
      if (typeof reply === 'number') throw new AppError('GITHUB_ODD', `text ${String(reply)}`);
      const body = parseBody(reply.raw, BlobBody, reply.detail);
      return decodeBase64(body.content, reply.detail);
    },
    async build(baseTree: string, files: readonly { path: string; text: string }[]): Promise<string> {
      const payload = {
        base_tree: baseTree,
        tree: files.map((file) => ({
          path: file.path,
          mode: '100644',
          type: 'blob',
          content: file.text,
        })),
      };
      const reply = await send('build', 'POST', '/git/trees', 201, { body: payload });
      if (typeof reply === 'number') throw new AppError('GITHUB_ODD', `build ${String(reply)}`);
      return parseBody(reply.raw, CreatedSha, reply.detail).sha;
    },
    async commit(message: string, tree: string, parent: string): Promise<string> {
      const payload = { message, tree, parents: [parent] };
      const reply = await send('commit', 'POST', '/git/commits', 201, { body: payload });
      if (typeof reply === 'number') throw new AppError('GITHUB_ODD', `commit ${String(reply)}`);
      return parseBody(reply.raw, CreatedSha, reply.detail).sha;
    },
    async move(commit: string): Promise<boolean> {
      const payload = { sha: commit, force: false };
      const reply = await send('move', 'PATCH', '/git/refs/heads/main', 200, { body: payload, early: [409, 422] });
      if (typeof reply === 'number') return false;
      parseBody(reply.raw, HeadBody, reply.detail);
      return true;
    },
    async access(): Promise<{ private: boolean; push: boolean }> {
      const reply = await send('access', 'GET', '', 200);
      if (typeof reply === 'number') throw new AppError('GITHUB_ODD', `access ${String(reply)}`);
      const body = parseBody(reply.raw, AccessBody, reply.detail);
      return { private: body.private, push: body.permissions.push };
    },
  };
}

/** The SHA that Git gives a text. */
export async function blobSha(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const content = encoder.encode(text);
  const header = encoder.encode(`blob ${String(content.byteLength)}\0`);
  const full = new Uint8Array(header.byteLength + content.byteLength);
  full.set(header, 0);
  full.set(content, header.byteLength);
  const digest = await crypto.subtle.digest('SHA-1', full);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The private repository of the person this token belongs to: their name on GitHub and /learning-sync. One GET to https://api.github.com/user, the only address
 * outside /repos/ that the app ever asks. 401 is TOKEN_REFUSED, no signal is OFFLINE, 5xx is GITHUB_DOWN, anything else but a 200 with a name is GITHUB_ODD.
 */
export async function ownRepo(token: string, fetch: Fetch): Promise<string> {
  const init = requestInit('GET', token);
  let response: Response;
  try {
    response = await fetch(API + '/user', init);
  } catch {
    throw new AppError('OFFLINE', 'user');
  }
  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw new AppError('OFFLINE', 'user');
  }
  const status = response.status;
  const detail = `user ${String(status)}`;
  if (status === 401) throw new AppError('TOKEN_REFUSED', detail);
  if (status >= 500) throw new AppError('GITHUB_DOWN', detail);
  if (status !== 200) throw new AppError('GITHUB_ODD', detail);
  const body = parseBody(raw, UserBody, detail);
  return body.login + '/learning-sync';
}
