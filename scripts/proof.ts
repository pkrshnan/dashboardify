// Takes the pictures a pull request shows as proof (docs/pull-requests.md), from the demo's
// made-up data, and publishes them:
//   bun run proof books --before origin/main     before and after, on desktop and phone
//   bun run proof books --do 'click=[aria-label="Previous year"]' --video
//   bun run proof publish                        uploads them and prints the Markdown
// Pictures go in .proof/<branch>/, which git ignores.

import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { $ } from "bun";
import { openBrowser, type Shot, shoot, VIEWPORTS, type Viewport } from "./proof/browser";
import { startDemo } from "./proof/demo";
import { branchFolder, fileName, markdown, parseStep } from "./proof/plan";
import { publish } from "./proof/publish";

const USAGE = `bun run proof <page>... [options]   e.g. bun run proof health books/2026
  --before <ref>     also shoot the code where this branch left <ref>, as "before"
  --do <step>        click=<css>, type=<css>|<text>, press=<key>, hover=<css>, scroll=<css>
                     or wait=<ms>; repeat for more, in order
  --video            record the steps as a GIF instead of a picture after them
  --only <size>      desktop or phone (default both)
  --full             the whole page, not just the first screen
  --name <name>      file name, when one page needs several pictures
  --time <hh:mm>     the demo's clock (default 09:12)
bun run proof publish               upload this branch's pictures and print the Markdown`;

function readArgs() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      before: { type: "string" },
      do: { type: "string", multiple: true, default: [] },
      video: { type: "boolean", default: false },
      only: { type: "string" },
      full: { type: "boolean", default: false },
      name: { type: "string" },
      time: { type: "string", default: "09:12" },
    },
  });
  return { ...values, pages: positionals };
}

type Args = ReturnType<typeof readArgs>;

function checkArgs(args: Args): void {
  if (args.pages.length === 0) {
    throw new Error(USAGE);
  }
  if (args.only && !(args.only in VIEWPORTS)) {
    throw new Error(`--only is desktop or phone, not "${args.only}"`);
  }
  if (args.video && args.do.length === 0) {
    throw new Error("--video records steps, so it needs at least one --do");
  }
  if (args.name && args.pages.length > 1) {
    throw new Error("--name names one page's pictures, so give one page");
  }
}

/** Every picture asked for, of the code in one folder. */
async function shootCode(cwd: string, side: "before" | "after" | null, out: string, args: Args) {
  const demo = await startDemo(cwd, args.time);
  try {
    const browser = await openBrowser();
    try {
      for (const shot of shots(side, out, args)) {
        await shoot(browser, demo, shot);
        console.log(shot.file);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await demo.stop();
  }
}

function shots(side: "before" | "after" | null, out: string, args: Args): Shot[] {
  const steps = args.do.map(parseStep);
  const sizes = (Object.keys(VIEWPORTS) as Viewport[]).filter((v) => !args.only || v === args.only);
  return args.pages.flatMap((page) =>
    sizes.map((viewport) => ({
      page,
      viewport,
      steps,
      video: args.video,
      full: args.full,
      file: join(out, fileName({ name: args.name ?? page, viewport, side, video: args.video })),
    })),
  );
}

/** Runs `use` in a temporary checkout of the commit where this branch left `ref`. */
async function withBase(ref: string, use: (cwd: string) => Promise<void>): Promise<void> {
  const commit = (await $`git merge-base HEAD ${ref}`.text()).trim();
  const parent = await mkdtemp(join(tmpdir(), "proof-before-"));
  const tree = join(parent, "tree");
  try {
    await $`git worktree add --detach ${tree} ${commit}`.quiet();
    await $`bun install --frozen-lockfile`.cwd(tree).quiet();
    await use(tree);
  } finally {
    await $`git worktree remove --force ${tree}`.quiet().nothrow();
    await rm(parent, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const args = readArgs();
  const root = (await $`git rev-parse --show-toplevel`.text()).trim();
  const folder = branchFolder((await $`git branch --show-current`.text()).trim());
  const out = join(root, ".proof", folder);
  if (args.pages[0] === "publish") {
    const { files, baseUrl } = await publish({ cwd: root, from: out, folder });
    console.log(`\n${markdown(files, baseUrl)}`);
    return;
  }
  checkArgs(args);
  await mkdir(out, { recursive: true });
  const { before } = args;
  if (!before) {
    await shootCode(root, null, out, args);
    return;
  }
  // Each side has its own demo and browser, so they can run together.
  const sides = await Promise.allSettled([
    withBase(before, (cwd) => shootCode(cwd, "before", out, args)),
    shootCode(root, "after", out, args),
  ]);
  const failed = sides.find((side) => side.status === "rejected");
  if (failed) {
    throw failed.reason;
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
