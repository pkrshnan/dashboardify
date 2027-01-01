import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export interface Violation {
  file: string;
  line: number;
  message: string;
}

export interface Repo {
  files: string[];
  has(path: string): boolean;
  read(path: string): string;
  tree(path: string): ts.SourceFile;
}

export type Rule = (repo: Repo) => Violation[];

export function repoOf(
  files: string[],
  read: (path: string) => string,
  has: (path: string) => boolean,
): Repo {
  const trees = new Map<string, ts.SourceFile>();
  return {
    files,
    has,
    read,
    tree(path) {
      const tree =
        trees.get(path) ?? ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true);
      trees.set(path, tree);
      return tree;
    },
  };
}

export function checkout(root: string): Repo {
  const listed = Bun.spawnSync(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate"],
    { cwd: root },
  );
  if (!listed.success) {
    throw new Error(`git ls-files failed: ${listed.stderr.toString()}`);
  }
  const has = (path: string) => existsSync(join(root, path));
  return repoOf(
    listed.stdout.toString().trim().split("\n").filter(has),
    (path) => readFileSync(join(root, path), "utf8"),
    has,
  );
}

export function isCode(path: string): boolean {
  return /\.(tsx?|js)$/.test(path) && !path.startsWith("src/gen/");
}

export function lineOf(tree: ts.SourceFile, position: number): number {
  return tree.getLineAndCharacterOfPosition(position).line + 1;
}

export function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

export function matchesAny(path: string, globs: string[]): boolean {
  return globs.some((glob) => new Bun.Glob(glob).match(path));
}
