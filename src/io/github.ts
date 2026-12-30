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
export function openGitHub(options: GitHubOptions): GitHub {
  throw new Error('STEP 22: write this' + options.repo);
}
/** The SHA that Git gives a text. */
export async function blobSha(text: string): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 22: write this' + text);
}
/**
 * The private repository of the person this token belongs to: their name on GitHub and /learning-sync. One GET to https://api.github.com/user, the only address
 * outside /repos/ that the app ever asks. 401 is TOKEN_REFUSED, no signal is OFFLINE, 5xx is GITHUB_DOWN, anything else but a 200 with a name is GITHUB_ODD.
 */
export async function ownRepo(token: string, fetch: Fetch): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 22: write this' + String(token.length) + typeof fetch);
}
