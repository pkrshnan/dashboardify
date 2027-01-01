// The rules a pull request's description follows (docs/pull-requests.md), checked on CI.

const LABELS = ["Change", "Why", "How"];
const CHANGE_LIMIT = 300;
const PICTURE = /!\[[^\]]*\]\([^)\s]+|<(?:img|video)\s[^>]*src=|github\.com\/user-attachments\//i;
const NO_VISIBLE_CHANGE = /^No visible change: *\S.*$/im;

/** What a description must put right, as sentences; empty when it is fine. */
export function problems(body: string, changedFiles: string[]): string[] {
  const sections = split(body.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, ""));
  const paragraphs = labelled(sections.get("What changed") ?? "");
  const missing = LABELS.filter((label) => !paragraphs.get(label)).map(
    (label) => `"**${label}:**" is missing or empty under "## What changed".`,
  );
  const proof = sections.get("Proof");
  return [
    ...missing,
    ...changeLength(paragraphs.get("Change") ?? ""),
    ...(proof ? needs(proof, changedFiles) : ['"## Proof" is missing or empty.']),
  ];
}

/** The text after each bold label, up to the next one. The colon can sit inside the bold or out. */
function labelled(text: string): Map<string, string> {
  const parts = text.split(/^\*\*(Change|Why|How)(?::\*\*|\*\*:?)/m);
  return new Map(LABELS.map((label) => [label, after(parts, label).trim()]));
}

function after(parts: string[], label: string): string {
  const at = parts.indexOf(label);
  return at < 0 ? "" : (parts[at + 1] ?? "");
}

function changeLength(change: string): string[] {
  // Only what a reader sees counts, not the addresses behind links.
  const { length } = change.replace(/\]\([^)]*\)/g, "]");
  if (length > CHANGE_LIMIT) {
    return [`"**Change:**" is ${length} characters; keep it under ${CHANGE_LIMIT}.`];
  }
  return [];
}

function needs(proof: string, changedFiles: string[]): string[] {
  if (PICTURE.test(proof) || changedFiles.every(isDoc)) {
    return [];
  }
  if (changedFiles.some(isScreen) && !NO_VISIBLE_CHANGE.test(proof)) {
    return [
      'This changes web/, so "## Proof" needs a screenshot or recording (bun run proof), or a ' +
        'line "No visible change: <why>" with output that shows it still works.',
    ];
  }
  if (!/^(`{3,}|~{3,})[^\n]*\n\s*\S[\s\S]*?\n\1/m.test(proof)) {
    return ['"## Proof" needs a picture, or a code block with the command and its output.'];
  }
  return [];
}

function isDoc(file: string): boolean {
  return file.endsWith(".md") || file.startsWith("docs/");
}

function isScreen(file: string): boolean {
  return file.startsWith("web/") && !isDoc(file);
}

/** The text under each "## " heading. */
function split(body: string): Map<string, string> {
  const sections = new Map<string, string>();
  let heading = "";
  let fence = "";
  for (const line of body.split("\n")) {
    fence = nextFence(fence, line);
    const title = fence === "" ? line.match(/^## +(.+?)\s*$/)?.[1] : undefined;
    if (title) {
      heading = title;
    } else {
      sections.set(heading, `${sections.get(heading) ?? ""}${line}\n`);
    }
  }
  return new Map([...sections].map(([name, text]) => [name, text.trim()]));
}

/** The code block a line leaves us in: its opening marks, or "" outside one. */
function nextFence(open: string, line: string): string {
  const marks = line.match(/^(`{3,}|~{3,})/)?.[1];
  if (!marks) {
    return open;
  }
  if (open === "") {
    return marks;
  }
  return marks.startsWith(open) ? "" : open;
}
