import ts from "typescript";
import { isCode, type Repo, type Violation } from "./repo";

export interface Comment {
  start: number;
  end: number;
  line: number;
  text: string;
}

const MAX_LINE = 100;
const MIN_ALLOWANCE = 3;
const LINES_PER_COMMENT = 200;
const WHY = /^(\/\/ why: \S.*|\/\* why: \S.* \*\/)$/;
const SUPPRESSION = /^\/\/ biome-ignore lint\/([\w/]+): \S/;
const REFACTOR_INSTEAD = /^complexity\//;

export function commentViolations(repo: Repo): Violation[] {
  return repo.files
    .filter((file) => isCode(file) || file.endsWith(".css"))
    .flatMap((file) => {
      const comments = file.endsWith(".css")
        ? cssComments(repo.read(file))
        : codeComments(repo.tree(file));
      return checkComments(file, repo.read(file).split("\n"), comments);
    });
}

export function checkComments(file: string, lines: string[], comments: Comment[]): Violation[] {
  const found = comments.flatMap((comment) => {
    const message = problemWith(comment, lines[comment.line - 1] ?? "");
    return message ? [{ file, line: comment.line, message }] : [];
  });
  const reasons = comments.filter((comment) => WHY.test(comment.text));
  return [...found, ...stacked(file, reasons), ...overAllowance(file, lines.length, reasons)];
}

function problemWith({ text }: Comment, line: string): string | undefined {
  const suppressed = SUPPRESSION.exec(text)?.[1];
  if (suppressed) {
    return REFACTOR_INSTEAD.test(suppressed)
      ? "Don't suppress complexity rules. Split the function into named steps."
      : undefined;
  }
  if (!WHY.test(text)) {
    return "Comments are banned. Say it with a name, a type, a test or a lint rule. If the reason is outside this repo (a browser bug, another service's rule, old data), write one line: `// why: …`.";
  }
  if (line.length > MAX_LINE) {
    return `A \`why:\` comment fits on one line of ${MAX_LINE} columns. Cut it to the one fact that matters.`;
  }
  return line.trim() === text ? undefined : "Put a `why:` comment on its own line, above the code.";
}

function stacked(file: string, reasons: Comment[]): Violation[] {
  const lines = new Set(reasons.map((comment) => comment.line));
  return reasons
    .filter((comment) => lines.has(comment.line - 1))
    .map(({ line }) => ({
      file,
      line,
      message: "One `why:` line per spot. Put the longer explanation in a test or docs/.",
    }));
}

function overAllowance(file: string, lineCount: number, reasons: Comment[]): Violation[] {
  const allowed = Math.max(MIN_ALLOWANCE, Math.floor(lineCount / LINES_PER_COMMENT));
  return reasons.slice(allowed).map(({ line }) => ({
    file,
    line,
    message: `Over this file's ${allowed} \`why:\` comments. Encode one of them as a name, type or test.`,
  }));
}

export function codeComments(tree: ts.SourceFile): Comment[] {
  const found = new Map<number, Comment>();
  for (const position of tokenStarts(tree)) {
    const ranges = [
      ...(ts.getLeadingCommentRanges(tree.text, position) ?? []),
      ...(ts.getTrailingCommentRanges(tree.text, position) ?? []),
    ];
    for (const { pos, end } of ranges) {
      found.set(pos, toComment(tree.text, pos, end));
    }
  }
  return [...found.values()].sort((a, b) => a.start - b.start);
}

function tokenStarts(tree: ts.SourceFile): number[] {
  const starts: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJSDoc(node) || ts.isJsxText(node)) {
      return;
    }
    const children = node.getChildren(tree);
    if (children.length === 0) {
      starts.push(node.pos);
    }
    children.forEach(visit);
  };
  visit(tree);
  return starts;
}

export function cssComments(text: string): Comment[] {
  return [...text.matchAll(/\/\*[\s\S]*?\*\//g)].map((match) =>
    toComment(text, match.index, match.index + match[0].length),
  );
}

function toComment(source: string, start: number, end: number): Comment {
  const line = source.slice(0, start).split("\n").length;
  return { start, end, line, text: source.slice(start, end) };
}
