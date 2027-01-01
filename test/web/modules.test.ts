import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { MODULES, MORE, pageFor } from "../../web/modules/index";
import { pagePath } from "../../web/modules/nav";
import type { Module } from "../../web/modules/types";

describe("modules", () => {
  test("ids, paths and shortcut letters are each used once", () => {
    for (const field of ["id", "path", "key"] as const) {
      const values = [...MODULES, MORE].map((m) => m[field]);

      expect(new Set(values).size).toBe(values.length);
    }
  });

  test("every module file's page is routed", async () => {
    const folder = join(import.meta.dir, "../../web/modules");
    const files = await Promise.all(
      [...new Bun.Glob("*.tsx").scanSync(folder)].map((name) => import(join(folder, name))),
    );
    const pages = files
      .flatMap((file) => Object.values(file as Record<string, unknown>))
      .filter(isModule);

    expect(pages.length).toBeGreaterThan(0);
    expect(pages.filter((page) => pageFor(pagePath(page)).module !== page)).toEqual([]);
  });

  test("Today comes first, so it heads the sidebar", () => {
    expect(MODULES[0]?.id).toBe("today");
  });
});

describe("pageFor", () => {
  test.each([
    ["/", "today", {}],
    ["/activity", "activity", {}],
    ["/health", "health", {}],
    ["/week", "week", {}],
    ["/settings", "settings", {}],
    ["/settings/devices", "settings", { section: "devices" }],
    ["/nowhere", "today", {}],
    ["/activity/extra", "today", {}],
    ["/more", "more", {}],
    ["/lists", "lists", {}],
    ["/lists/shopping", "lists", { list: "shopping" }],
  ])("%s shows %s", (path, id, params) => {
    const page = pageFor(path);

    expect(page.module.id).toBe(id);
    expect(page.params).toEqual(params);
  });
});

function isModule(value: unknown): value is Module {
  return typeof value === "object" && value !== null && "path" in value && "needsHome" in value;
}
