import { describe, expect, test } from "bun:test";
import { colorViolations } from "../../lint/colors";
import { commentViolations } from "../../lint/comments";
import { docsViolations } from "../../lint/docs";
import { browserViolations, purityViolations } from "../../lint/imports";
import { type Repo, type Rule, repoOf } from "../../lint/repo";
import { testLayoutViolations } from "../../lint/test-layout";
import { machineZoneUses } from "../../lint/time-zone";

function repo(files: Record<string, string>): Repo {
  return repoOf(
    Object.keys(files),
    (path) => files[path] ?? "",
    (path) => path in files || Object.keys(files).some((file) => file.startsWith(`${path}/`)),
  );
}

function lines(rule: Rule, files: Record<string, string>): string[] {
  return rule(repo(files)).map(({ file, line }) => `${file}:${line}`);
}

describe("comments", () => {
  const check = (text: string, file = "src/a.ts") => lines(commentViolations, { [file]: text });

  test.each([
    ["a line comment", "// Adds one.\nconst a = 1;"],
    ["a doc comment", "/** Adds one. */\nconst a = 1;"],
    ["a trailing comment", "const a = 1; // one"],
    ["a trailing why", "const a = 1; // why: Safari"],
    ["a comment in JSX", "const a = <b>{/* hidden */}</b>;"],
    ["@ts-expect-error", "// @ts-expect-error\nconst a: string = 1;"],
    ["a suppressed complexity rule", "// biome-ignore lint/complexity/noVoid: fine\nvoid 0;"],
    ["a why past 100 columns", `// why: ${"x".repeat(100)}\nconst a = 1;`],
  ])("refuses %s", (_, text) => {
    expect(check(text, "web/a.tsx")).toEqual(["web/a.tsx:1"]);
  });

  test("allows one-line reasons and explained suppressions", () => {
    expect(check("// why: Strava forgets the old token\nconst a = 1;")).toEqual([]);
    expect(check("// biome-ignore lint/a11y/noAutofocus: asked for\nconst a = 1;")).toEqual([]);
    expect(check("/* why: Safari zooms */\na { color: red; }", "web/a.css")).toEqual([]);
  });

  test("leaves comment-like text in strings, templates and JSX alone", () => {
    expect(
      check(
        'const a = <b title="/* x */">// not one {`/* nor this */`} http://x</b>;',
        "web/a.tsx",
      ),
    ).toEqual([]);
  });

  test("refuses a reason split over two lines", () => {
    expect(check("// why: one\n// why: two\nconst a = 1;")).toEqual(["src/a.ts:2"]);
  });

  test("allows three reasons in a small file, and more in a long one", () => {
    const four = "// why: x\nconst a = 1;\n".repeat(4);

    expect(check(four)).toEqual(["src/a.ts:7"]);
    expect(check(`${four}${"a;\n".repeat(800)}`)).toEqual([]);
  });
});

describe("time zone", () => {
  const check = (text: string) => machineZoneUses("a.ts", repo({ "a.ts": text }).tree("a.ts"));

  test.each([
    "new Date().getHours()",
    "at.toDateString()",
    'at.toLocaleTimeString("en-GB", { hour: "2-digit" })',
    "new Intl.DateTimeFormat()",
    "Temporal.Now.plainDateISO()",
  ])("refuses %s", (text) => {
    expect(check(text)).toHaveLength(1);
  });

  test.each([
    "at.getUTCHours()",
    'at.toLocaleTimeString("en-GB", { timeZone })',
    'new Intl.DateTimeFormat("en-GB", { timeZone: "UTC" })',
    "Temporal.Now.plainDateISO(zone)",
    'steps.toLocaleString("en-US")',
  ])("allows %s", (text) => {
    expect(check(text)).toEqual([]);
  });
});

describe("pure modules", () => {
  const check = (text: string) => lines(purityViolations, { "src/health/metrics/a.ts": text });

  test.each([
    'import { readFileSync } from "node:fs";',
    'import { Database } from "bun:sqlite";',
    "const now = Date.now();",
    "const now = new Date();",
    "const n = Math.random();",
    "const file = Bun.file(path);",
  ])("refuse %s", (text) => {
    expect(check(text)).toEqual(["src/health/metrics/a.ts:1"]);
  });

  test("allow types, hashing, given dates and names that only look global", () => {
    expect(check('import type { Stats } from "node:fs";')).toEqual([]);
    expect(check('import { createHash } from "node:crypto";')).toEqual([]);
    expect(check("const at = new Date(ts); const { process: p } = { process: 1 };")).toEqual([]);
  });
});

test("the web app can't reach a server module through what it imports", () => {
  const files = {
    "web/app.tsx": 'import { a } from "../src/a";\nimport type { B } from "../src/b";',
    "src/a.ts": 'export { c } from "./c";',
    "src/b.ts": 'import { Database } from "bun:sqlite";',
    "src/c.ts": 'import { join } from "node:path";',
  };

  expect(lines(browserViolations, files)).toEqual(["src/c.ts:1"]);
});

test("colours come from a palette file", () => {
  const files = {
    "web/components/a.tsx": 'const a = "#FFF";\nconst b = "#/lists";',
    "web/lib/colors.ts": 'const a = "#FFFFFF";',
  };

  expect(lines(colorViolations, files)).toEqual(["web/components/a.tsx:1"]);
});

test("a test is named after what it covers", () => {
  const files = {
    "src/a/b.ts": "",
    "test/a/b.test.ts": "",
    "test/a/a.test.ts": "",
    "test/a/lost.test.ts": "",
    "web/modules/books.tsx": "",
    "test/web/books-page.test.tsx": "",
  };

  expect(lines(testLayoutViolations, files)).toEqual(["test/a/lost.test.ts:1"]);
});

test("docs link to headings and files that exist, and are all in CLAUDE.md", () => {
  const files = {
    "CLAUDE.md": "[a](docs/a.md) [gone](docs/gone.md)",
    "docs/a.md": "# Data on disk\n[ok](#data-on-disk)\n[no](#data)\n`src/gone.ts` and `src/a.ts`",
    "docs/b.md": "[web](https://example.com/x)",
    "src/a.ts": "",
  };

  expect(lines(docsViolations, files)).toEqual([
    "CLAUDE.md:1",
    "docs/a.md:3",
    "docs/a.md:4",
    "docs/b.md:1",
  ]);
});
