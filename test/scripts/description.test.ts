import { describe, expect, test } from "bun:test";
import { problems } from "../../scripts/proof/description";

const OUTPUT = "```\n$ bun run settings readwise status\n35 books\n```";
const PICTURE = '<img src="https://example.com/books.png" alt="books" width="800">';

function body(proof: string, change = "Books: step years with arrows."): string {
  return `## What changed\n\n**Change:** ${change}\n\n**Why:** Two buttons.\n\n**How:** A stepper.\n\n## Proof\n${proof}\n`;
}

describe("a pull request's description", () => {
  test("passes with every part, and a picture or output to match the change", () => {
    expect(problems(body(PICTURE), ["web/app.tsx"])).toEqual([]);
    expect(problems(body("![books](https://example.com/b.png)"), ["web/app.tsx"])).toEqual([]);
    expect(problems(body(OUTPUT), ["src/main.ts"])).toEqual([]);
  });

  test("names each part that is missing", () => {
    const found = problems("", ["src/main.ts"]);

    expect(found).toHaveLength(4);
    expect(found.join("\n")).toContain('"**Why:**" is missing');
  });

  test("takes the colon outside the bold, and spots an empty paragraph", () => {
    const outside = body(OUTPUT).replaceAll(":**", "**:");
    const empty = body(OUTPUT).replace("Two buttons.", "");

    expect(problems(outside, ["src/main.ts"])).toEqual([]);
    expect(problems(empty, ["src/main.ts"])).toEqual([
      '"**Why:**" is missing or empty under "## What changed".',
    ]);
  });

  test("fails on the template left as it is", async () => {
    const template = await Bun.file(".github/pull_request_template.md").text();

    expect(problems(template, ["src/main.ts"])).toHaveLength(4);
  });

  test("asks for a short Change, not counting link addresses", () => {
    const link = `See [the plan](https://example.com/${"x".repeat(400)}).`;

    expect(problems(body(OUTPUT, "x".repeat(301)), ["src/main.ts"])[0]).toContain("301 characters");
    expect(problems(body(OUTPUT, link), ["src/main.ts"])).toEqual([]);
  });

  test("asks for a picture when web/ changes, unless nothing visible does", () => {
    const files = ["src/main.ts", "web/lib/road.ts"];

    expect(problems(body(OUTPUT), files)[0]).toContain("screenshot");
    expect(problems(body(`No visible change:\n${OUTPUT}`), files)[0]).toContain("screenshot");
    expect(problems(body(`No visible change: a rename.\n\n${OUTPUT}`), files)).toEqual([]);
    expect(problems(body("No visible change: a rename."), files)[0]).toContain("code block");
  });

  test("doesn't take a claim or an empty code block as proof", () => {
    expect(problems(body("`bun run check` passes."), ["src/main.ts"])).toHaveLength(1);
    expect(problems(body("```\n\n```"), ["src/main.ts"])).toHaveLength(1);
  });

  test("takes words as proof when only docs change", () => {
    expect(problems(body("Followed every link."), ["docs/api.md", "README.md"])).toEqual([]);
  });

  test("reads headings in code blocks as output, and Windows line ends", () => {
    const output = "```md\n## Tasks\n- [ ] Milk\n```";

    expect(problems(body(output).replace(/\n/g, "\r\n"), ["src/main.ts"])).toEqual([]);
  });
});
