// Puts a branch's pictures on the `pr-screenshots` branch, which is never merged, so they stay
// out of main's history. Links name the commit, so a later upload never changes an older PR.
// The commit is built without a checkout, so the working tree isn't touched.

import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";

const BRANCH = "pr-screenshots";

export interface Upload {
  /** The repository to publish from; its `origin` gets the pictures. */
  cwd: string;
  /** The folder holding the pictures. */
  from: string;
  /** The folder they go in on the branch. */
  folder: string;
}

export async function publish(upload: Upload): Promise<{ files: string[]; baseUrl: string }> {
  const files = await pictures(upload.from);
  if (files.length === 0) {
    throw new Error(`No pictures in ${upload.from}; take some first with bun run proof <page>`);
  }
  const commit = await pushCommit(upload, files);
  const origin = (await $`git remote get-url origin`.cwd(upload.cwd).text()).trim();
  const repo = repoName(origin);
  return {
    files,
    baseUrl: `https://raw.githubusercontent.com/${repo}/${commit}/${upload.folder}`,
  };
}

/** "owner/name" from either form of GitHub address. */
export function repoName(origin: string): string {
  return origin
    .replace(/\.git$/, "")
    .split(/[/:]/)
    .slice(-2)
    .join("/");
}

async function pictures(from: string): Promise<string[]> {
  const names = await readdir(from).catch(() => []);
  return names.filter((name) => /\.(png|gif|jpe?g|webp)$/.test(name)).sort();
}

/** Another branch may publish at the same moment, so a refused push starts again from theirs. */
async function pushCommit(upload: Upload, files: string[]): Promise<string> {
  let failure = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const commit = await buildCommit(upload, files);
    const push = await $`git push origin ${commit}:refs/heads/${BRANCH}`
      .cwd(upload.cwd)
      .quiet()
      .nothrow();
    if (push.exitCode === 0) {
      return commit;
    }
    failure = push.stderr.toString();
  }
  throw new Error(`Couldn't push to ${BRANCH}:\n${failure}`);
}

async function buildCommit(upload: Upload, files: string[]): Promise<string> {
  const { cwd, from, folder } = upload;
  const parent = await branchTip(cwd);
  const temp = await mkdtemp(join(tmpdir(), "proof-index-"));
  // A shell of its own: setting these on `$` would change every other command too.
  const git = new $.Shell();
  git.cwd(cwd).env({ ...process.env, GIT_INDEX_FILE: join(temp, "index") });
  try {
    if (parent) {
      await git`git read-tree ${parent}`;
    }
    for (const file of files) {
      const blob = (await git`git hash-object -w ${join(from, file)}`.text()).trim();
      await git`git update-index --add --cacheinfo ${`100644,${blob},${folder}/${file}`}`;
    }
    const tree = (await git`git write-tree`.text()).trim();
    const parents = parent ? ["-p", parent] : [];
    const message = `Screenshots for ${folder}`;
    return (await git`git commit-tree ${tree} ${parents} -m ${message}`.text()).trim();
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

/** The branch's last commit, or null before the first upload. */
async function branchTip(cwd: string): Promise<string | null> {
  const listed = (await $`git ls-remote origin refs/heads/${BRANCH}`.cwd(cwd).text()).trim();
  if (listed === "") {
    return null;
  }
  await $`git fetch --quiet origin ${BRANCH}`.cwd(cwd).quiet();
  return listed.split(/\s/)[0] ?? null;
}
