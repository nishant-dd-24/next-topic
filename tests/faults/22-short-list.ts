// Built in on purpose: a list that GitHub cut off is taken as it is
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/io/github.ts';
import { openGitHub as real } from '../../src/io/github.ts';
import type { GitHub, GitHubOptions } from '../../src/io/github.ts';
export function openGitHub(options: GitHubOptions): GitHub {
  const github = real(options);
  return { ...github, folder: (sha) => github.folder(sha).catch(() => []) };
}
