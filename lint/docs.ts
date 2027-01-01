import { dirname, join } from "node:path";
import type { Repo, Violation } from "./repo";

const LINK = /\]\((?!https?:|mailto:)([^)#\s]*)(?:#([^)\s]+))?\)/g;
const SOURCE_PATH = /`((?:docs|lint|proto|scripts|src|test|web)\/[\w./-]+\.[a-z]+)`/g;

export function docsViolations(repo: Repo): Violation[] {
  const docs = repo.files.filter((file) => file.endsWith(".md"));
  return [
    ...docs.flatMap((file) => brokenReferences(repo, file)),
    ...docs.filter((file) => file.startsWith("docs/")).flatMap((file) => unlisted(repo, file)),
  ];
}

function brokenReferences(repo: Repo, file: string): Violation[] {
  return repo
    .read(file)
    .split("\n")
    .flatMap((text, index) => {
      const links = [...text.matchAll(LINK)].flatMap(([, path, anchor]) =>
        linkProblem(repo, file, path ?? "", anchor),
      );
      const paths = [...text.matchAll(SOURCE_PATH)]
        .map(([, path]) => path ?? "")
        .filter((path) => !repo.has(path))
        .map((path) => `${path} doesn't exist. Update the doc to the file's new name.`);
      return [...links, ...paths].map((message) => ({ file, line: index + 1, message }));
    });
}

function linkProblem(repo: Repo, file: string, path: string, anchor?: string): string[] {
  const target = path === "" ? file : join(dirname(file), path);
  if (!repo.has(target)) {
    return [`The link to ${path} is broken.`];
  }
  const needsHeading = anchor !== undefined && target.endsWith(".md");
  return needsHeading && !headings(repo.read(target)).has(anchor)
    ? [`${target} has no heading for #${anchor}.`]
    : [];
}

function headings(text: string): Set<string> {
  return new Set([...text.matchAll(/^#+ (.+)$/gm)].map((match) => slug(match[1] ?? "")));
}

function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}

function unlisted(repo: Repo, file: string): Violation[] {
  return repo.read("CLAUDE.md").includes(`(${file})`)
    ? []
    : [{ file, line: 1, message: "Not in CLAUDE.md's table of docs, so no one will find it." }];
}
