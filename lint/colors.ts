import { isCode, lineOf, type Repo, type Violation, walk } from "./repo";

export const PALETTES: Record<string, string> = {
  "web/lib/colors.ts": "status, category and health colours",
  "web/lib/day-trace.ts": "heart-rate zones",
  "web/lib/habits.ts": "habits",
  "web/lib/night.ts": "sleep stages",
  "web/lib/scene-art.ts": "the paintings",
  "web/lib/scene.ts": "each scene's neutrals and accent",
  "web/settings/devices.tsx": "the QR code, which scanners need dark on light",
};

const HEX = /^["'`]#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})["'`]$/i;

export function colorViolations(repo: Repo): Violation[] {
  return repo.files
    .filter((file) => file.startsWith("web/") && isCode(file) && !(file in PALETTES))
    .flatMap((file) => {
      const tree = repo.tree(file);
      const found: Violation[] = [];
      walk(tree, (node) => {
        if (node.getChildCount(tree) === 0 && HEX.test(node.getText(tree))) {
          found.push({
            file,
            line: lineOf(tree, node.getStart(tree)),
            message:
              "A raw colour. Use a palette from web/lib/colors.ts or a scene variable such as var(--accent).",
          });
        }
      });
      return found;
    });
}
