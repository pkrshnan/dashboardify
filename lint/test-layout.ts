import { basename, dirname } from "node:path";
import type { Repo, Violation } from "./repo";

export const COVERS: Record<string, string> = {
  "test/lint/repo-rules.test.ts": "lint/main.ts",
  "test/health/metrics/sleep-wake.test.ts": "src/health/metrics/sleep-stages.ts",
  "test/health/primer.test.ts": "docs/health-primer.html",
  "test/scripts/description.test.ts": "scripts/proof/description.ts",
  "test/server/api/calendar-links.test.ts": "src/server/api/calendar-accounts.ts",
  "test/server/api/contract.test.ts": "src/server/api/rest-bindings.ts",
  "test/settings/cache-schemas.test.ts": "src/calendar/cache.ts",
  "test/settings/cli.test.ts": "scripts/settings.ts",
  "test/web/calendars.test.ts": "web/settings/calendar-helpers.ts",
  "test/web/devices.test.ts": "web/settings/device-dialog.ts",
  "test/web/layout.test.ts": "web/lib/chart.ts",
  "test/web/modules.test.ts": "web/modules/index.ts",
  "test/web/sw.test.ts": "web/public/sw.js",
  "test/web/type-scale.test.ts": "web/styles.css",
};

export function testLayoutViolations(repo: Repo): Violation[] {
  return repo.files
    .filter((file) => /^test\/.*\.test\.tsx?$/.test(file) && !isMirrored(repo, file))
    .map((file) => ({
      file,
      line: 1,
      message:
        "No source file matches this test. Name it after the file it covers (src/a/b.ts → test/a/b.test.ts), or add it to COVERS in lint/test-layout.ts.",
    }));
}

function isMirrored(repo: Repo, test: string): boolean {
  const covers = COVERS[test];
  if (covers) {
    return repo.has(covers);
  }
  const name = test.replace(/^test\//, "").replace(/\.test\.tsx?$/, "");
  const candidates = name.startsWith("web/") ? webSources(name) : sources(name);
  return candidates.some((path) => repo.has(path));
}

function sources(name: string): string[] {
  const isWholeFolder = basename(name) === basename(dirname(name));
  return [`src/${name}.ts`, `${name}.ts`, ...(isWholeFolder ? [`src/${dirname(name)}`] : [])];
}

function webSources(name: string): string[] {
  const page = name.replace(/^web\//, "");
  return [
    `${name}.ts`,
    `web/modules/${page.replace(/-page$/, "")}.tsx`,
    ...["components", "lib", "settings"].flatMap((folder) => [
      `web/${folder}/${page}.ts`,
      `web/${folder}/${page}.tsx`,
      `web/${folder}/${page.replace(/-page$/, "")}.tsx`,
    ]),
  ];
}
