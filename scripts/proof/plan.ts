// The rules for `bun run proof` that need no browser: steps, file names and the Markdown.

export type Step =
  | { kind: "click" | "hover" | "scroll"; selector: string }
  | { kind: "type"; selector: string; text: string }
  | { kind: "press"; key: string }
  | { kind: "wait"; ms: number };

/** Reads one --do value. Only the first "=" splits it, since CSS selectors have their own. */
export function parseStep(value: string): Step {
  const at = value.indexOf("=");
  const kind = value.slice(0, at);
  const rest = value.slice(at + 1);
  if (at < 0 || rest === "") {
    throw new Error(`"${value}" isn't a step; write one like click=.stepper button`);
  }
  switch (kind) {
    case "click":
    case "hover":
    case "scroll":
      return { kind, selector: rest };
    case "press":
      return { kind, key: rest };
    case "type":
      return typeStep(rest);
    case "wait":
      return waitStep(rest);
    default:
      throw new Error(`"${kind}" isn't a step; use click, type, press, hover, scroll or wait`);
  }
}

/** The last "|" splits, since a selector can hold one and the text rarely does. */
function typeStep(rest: string): Step {
  const bar = rest.lastIndexOf("|");
  if (bar <= 0) {
    throw new Error(`type needs a selector and the text: type=input|milk, not "${rest}"`);
  }
  return { kind: "type", selector: rest.slice(0, bar), text: rest.slice(bar + 1) };
}

function waitStep(rest: string): Step {
  if (!/^\d+$/.test(rest)) {
    throw new Error(`wait takes milliseconds, not "${rest}"`);
  }
  return { kind: "wait", ms: Number(rest) };
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function branchFolder(branch: string): string {
  if (slug(branch) === "") {
    throw new Error("Not on a branch; the pictures are filed under the branch's name");
  }
  return slug(branch);
}

export function fileName(shot: {
  name: string;
  viewport: string;
  side: "before" | "after" | null;
  video: boolean;
}): string {
  const parts = [slug(shot.name) || "today", shot.viewport, shot.side].filter(Boolean);
  return `${parts.join("-")}.${shot.video ? "gif" : "png"}`;
}

/** The pictures as Markdown for the Proof section, each before beside its after. */
export function markdown(files: string[], baseUrl: string): string {
  const image = (file: string) => {
    const width = file.includes("-phone") ? 300 : 800;
    return `<img src="${baseUrl}/${file}" alt="${file.replace(/\.\w+$/, "")}" width="${width}">`;
  };
  const all = new Set(files);
  return files
    .filter((file) => !(isSide(file, "before") && all.has(otherSide(file))))
    .map((file) => {
      const before = file.replace(/-after(\.\w+)$/, "-before$1");
      if (isSide(file, "after") && all.has(before)) {
        return `| Before | After |\n| --- | --- |\n| ${image(before)} | ${image(file)} |`;
      }
      return image(file);
    })
    .join("\n\n");
}

function isSide(file: string, side: "before" | "after"): boolean {
  return new RegExp(`-${side}\\.\\w+$`).test(file);
}

function otherSide(before: string): string {
  return before.replace(/-before(\.\w+)$/, "-after$1");
}
