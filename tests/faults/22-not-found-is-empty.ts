// Built in on purpose: a refused token looks like nothing new
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/github.ts';
import { openGitHub as real } from '../../src/io/github.ts';
import type { GitHub, GitHubOptions } from '../../src/io/github.ts';
export function openGitHub(options: GitHubOptions): GitHub {
  const github = real(options);
  return { ...github, head: (etag) => github.head(etag).catch(() => null) };
}
