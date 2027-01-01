import ts from "typescript";
import { isCode, lineOf, type Repo, type Violation, walk } from "./repo";

const MACHINE_ZONE_GETTERS = new Set([
  "getDate",
  "getDay",
  "getFullYear",
  "getHours",
  "getMinutes",
  "getMonth",
  "getTimezoneOffset",
  "setDate",
  "setFullYear",
  "setHours",
  "setMinutes",
  "setMonth",
  "toDateString",
]);
const DATE_FORMATTERS = new Set(["toLocaleDateString", "toLocaleTimeString"]);

export const MACHINE_ZONE_ALLOWED: Record<string, string> = {
  "src/server/config.ts": "the default when Settings has no time zone",
  "scripts/settings.ts": "the default when Settings has no time zone",
  "web/app.tsx": "stands in until the server's time zone arrives",
  "web/settings/calendar-helpers.ts": "existing: Settings doesn't load the server's time zone",
  "web/settings/device-dialog.ts": "existing: Settings doesn't load the server's time zone",
};

export function timeZoneViolations(repo: Repo): Violation[] {
  const files = repo.files.filter((file) => isCode(file) && !file.startsWith("test/"));
  const found = files.flatMap((file) => machineZoneUses(file, repo.tree(file)));
  const used = new Set(found.map(({ file }) => file));
  return [
    ...found.filter(({ file }) => !(file in MACHINE_ZONE_ALLOWED)),
    ...Object.keys(MACHINE_ZONE_ALLOWED)
      .filter((file) => !used.has(file))
      .map((file) => ({
        file: "lint/time-zone.ts",
        line: 1,
        message: `${file} no longer needs its exception. Remove it from MACHINE_ZONE_ALLOWED.`,
      })),
  ];
}

export function machineZoneUses(file: string, tree: ts.SourceFile): Violation[] {
  const found: Violation[] = [];
  walk(tree, (node) => {
    if (readsMachineZone(node)) {
      found.push({
        file,
        line: lineOf(tree, node.getStart(tree)),
        message:
          "This reads the machine's time zone. Days follow the server's: pass `timeZone` in (src/vault/time.ts, web/lib/clock.ts).",
      });
    }
  });
  return found;
}

function readsMachineZone(node: ts.Node): boolean {
  if (!(ts.isCallExpression(node) || ts.isNewExpression(node))) {
    return false;
  }
  const name = calledName(node.expression);
  if (MACHINE_ZONE_GETTERS.has(name)) {
    return true;
  }
  if (name.startsWith("Temporal.Now.")) {
    return name !== "Temporal.Now.instant" && !node.arguments?.length;
  }
  const formats = DATE_FORMATTERS.has(name) || name === "Intl.DateTimeFormat";
  return formats && !namesZone(node.arguments ?? []);
}

function calledName(callee: ts.Expression): string {
  const text = callee.getText();
  if (text.startsWith("Temporal.Now.") || text === "Intl.DateTimeFormat") {
    return text;
  }
  return ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
}

function namesZone(args: readonly ts.Expression[]): boolean {
  return args.some((arg) => arg.getText().includes("timeZone"));
}
