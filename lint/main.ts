import { join } from "node:path";
import { colorViolations } from "./colors";
import { commentViolations } from "./comments";
import { docsViolations } from "./docs";
import { browserViolations, purityViolations } from "./imports";
import { checkout, type Rule } from "./repo";
import { testLayoutViolations } from "./test-layout";
import { timeZoneViolations } from "./time-zone";

const RULES: Record<string, Rule> = {
  "browser-safe": browserViolations,
  colors: colorViolations,
  comments: commentViolations,
  docs: docsViolations,
  pure: purityViolations,
  "test-layout": testLayoutViolations,
  "time-zone": timeZoneViolations,
};

const repo = checkout(join(import.meta.dir, ".."));
const found = Object.entries(RULES).flatMap(([name, rule]) =>
  rule(repo).map((violation) => ({ name, ...violation })),
);
for (const { name, file, line, message } of found) {
  console.error(`${file}:${line} ${name}\n  ${message}`);
}
console.log(found.length > 0 ? `${found.length} broken repo rules.` : "Repo rules hold.");
process.exit(found.length > 0 ? 1 : 0);
