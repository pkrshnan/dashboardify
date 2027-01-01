// Checks a pull request's description against docs/pull-requests.md. CI runs it on every PR:
//   bun scripts/check-description.ts <number>      a PR that is already open
//   bun scripts/check-description.ts --file pr.md  a draft, against the changes since origin/main

import { $ } from "bun";
import { problems } from "./proof/description";

async function read(args: string[]): Promise<{ body: string; files: string[] }> {
  const [first, second, third] = args;
  if (first === "--file" && second) {
    // A stacked PR is measured from the branch below it, given last.
    const base = third ?? "origin/main";
    const changed = await $`git diff --name-only ${base}...HEAD`.text();
    return { body: await Bun.file(second).text(), files: lines(changed) };
  }
  if (!(first && /^\d+$/.test(first))) {
    throw new Error("Give a PR number, or --file <description.md> [base]");
  }
  const pull = `repos/{owner}/{repo}/pulls/${first}`;
  // Read fresh, not from the event, so re-running a failed check sees the edited text.
  const [body, changed] = await Promise.all([
    $`gh api ${pull} --jq ${'.body // ""'}`.text(),
    $`gh api --paginate ${`${pull}/files?per_page=100`} --jq ${".[].filename"}`.text(),
  ]);
  return { body, files: lines(changed) };
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

const { body, files } = await read(process.argv.slice(2));
const found = problems(body, files);
for (const problem of found) {
  console.error(process.env.GITHUB_ACTIONS ? `::error title=Description::${problem}` : problem);
}
if (found.length > 0) {
  console.error("What a description needs: docs/pull-requests.md");
  process.exit(1);
}
console.log("The description has everything it needs.");
