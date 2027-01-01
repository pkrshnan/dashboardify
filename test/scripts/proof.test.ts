import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { branchFolder, fileName, markdown, parseStep } from "../../scripts/proof/plan";
import { publish, repoName } from "../../scripts/proof/publish";

describe("steps", () => {
  test("split at the first =, so selectors keep theirs", () => {
    expect(parseStep('click=[aria-label="Add"]')).toEqual({
      kind: "click",
      selector: '[aria-label="Add"]',
    });
    expect(parseStep("type=#capture|milk = 2")).toEqual({
      kind: "type",
      selector: "#capture",
      text: "milk = 2",
    });
    expect(parseStep("wait=500")).toEqual({ kind: "wait", ms: 500 });
  });

  test("say what is wrong with a bad one", () => {
    expect(() => parseStep("click")).toThrow("isn't a step");
    expect(() => parseStep("drag=.row")).toThrow('"drag"');
    expect(() => parseStep("type=#capture")).toThrow("selector and the text");
    expect(() => parseStep("wait=soon")).toThrow("milliseconds");
  });
});

describe("names and Markdown", () => {
  test("file names say the page, size and side", () => {
    const shot = { name: "books/2026", viewport: "phone", side: "after" as const, video: false };

    expect(fileName(shot)).toBe("books-2026-phone-after.png");
    expect(fileName({ ...shot, name: "/", side: null, video: true })).toBe("today-phone.gif");
  });

  test("a branch's folder is safe in a path and an address", () => {
    expect(branchFolder("pkrshnan/Thresher")).toBe("pkrshnan-thresher");
    expect(() => branchFolder("")).toThrow("Not on a branch");
  });

  test("puts each before beside its after, once", () => {
    const files = [
      "a-phone-after.png",
      "a-phone-before.png",
      "b-desktop.gif",
      "c-desktop-before.png",
    ];
    const blocks = markdown(files, "https://example.com/x").split("\n\n");

    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toMatch(
      /\| Before \| After \|[\s\S]*a-phone-before\.png.*a-phone-after\.png/,
    );
    expect(blocks[1]).toContain("https://example.com/x/b-desktop.gif");
    expect(blocks[2]).toContain("c-desktop-before.png");
  });

  test("reads the repository from either form of address", () => {
    expect(repoName("git@github.com:someone/app.git")).toBe("someone/app");
    expect(repoName("https://github.com/someone/app")).toBe("someone/app");
  });
});

describe("publish", () => {
  let root = "";
  let cwd = "";

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "proof-test-"));
    cwd = join(root, "someone", "app-checkout");
    await $`git init --quiet --bare ${join(root, "someone/app.git")}`;
    await $`git init --quiet ${cwd}`;
    await $`git remote add origin ${join(root, "someone/app.git")}`.cwd(cwd);
    await $`git config user.name Test`.cwd(cwd);
    await $`git config user.email test@example.com`.cwd(cwd);
  });

  afterEach(() => rm(root, { recursive: true, force: true }));

  async function upload(folder: string, text: string) {
    const from = join(root, folder);
    await mkdir(from, { recursive: true });
    await writeFile(join(from, "a.png"), text);
    await writeFile(join(from, "notes.txt"), "not a picture");
    return publish({ cwd, from, folder });
  }

  test("adds pictures beside other branches', and old links keep theirs", async () => {
    const first = await upload("one", "first");
    await upload("two", "second");
    await upload("one", "again");

    const listed = await $`git ls-tree -r --name-only pr-screenshots`
      .cwd(join(root, "someone/app.git"))
      .text();
    const commit = first.baseUrl.split("/").at(-2);
    const old = await $`git show ${`${commit}:one/a.png`}`.cwd(cwd).text();

    expect(listed.trim().split("\n")).toEqual(["one/a.png", "two/a.png"]);
    expect(first.baseUrl).toStartWith("https://raw.githubusercontent.com/someone/app/");
    expect(old).toBe("first");
    expect(await $`git status --porcelain`.cwd(cwd).text()).toBe("");
  });

  test("says so when there is nothing to upload", async () => {
    await expect(publish({ cwd, from: join(root, "none"), folder: "x" })).rejects.toThrow(
      "No pictures",
    );
  });
});
