import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type DescField, type DescFile, type DescService, getOption } from "@bufbuild/protobuf";
import { FieldBehavior, field_behavior } from "../../../src/gen/google/api/field_behavior_pb";
import { restBindings } from "../../../src/server/api/rest-bindings";
import { FakeCalDav } from "../../calendar/fake-caldav";
import { useApi } from "./helpers";

const ROOT = join(import.meta.dir, "../../..");
const RPC_ONLY = new Set(["VoiceService"]);
const SECRET_NAME = /^(password|feed_url|endpoint|p256dh|auth|token|secret)$/;
const SHOWN_ONCE = new Set(["dashboardify.v1.Device.token"]);

const files = await protoFiles();
const services = files.flatMap((file) =>
  file.messages.length + file.services.length > 0 ? file.services : [],
);
const fields = files.flatMap((file) => file.messages.flatMap((message) => message.fields));

describe("every service in proto/", () => {
  const api = useApi({ calDav: () => new FakeCalDav([]), readwise: true });

  test.each(services.map((service) => [service.name, service] as const))(
    "%s is registered in routes/v1.ts",
    async (_, service) => {
      const response = await api.call(`/${service.typeName}/${service.methods[0]?.name}`, "POST", {
        noSuchField: true,
      });

      expect(response.status).not.toBe(404);
    },
  );

  test("has a REST path for each method", () => {
    const methods = services.filter((s) => !RPC_ONLY.has(s.name)).flatMap(methodNames);

    expect(methods.filter((name) => !(name in restBindings))).toEqual([]);
    expect(Object.keys(restBindings).filter((name) => !methods.includes(name))).toEqual([]);
  });
});

test("docs/api.md lists every REST path", () => {
  const prose = readFileSync(join(ROOT, "docs/api.md"), "utf8");
  const rows = prose.split("\n").filter(isRow);
  const missing = Object.values(restBindings)
    .map(({ method, path }) => ({ method, path: shape(`/v1${path}`) }))
    .filter(({ method, path }) => !rows.some((row) => documents(row, method, path)))
    .map(({ method, path }) => `${method} ${path}`);

  expect(missing.filter((endpoint) => !prose.includes(`\`${endpoint}`))).toEqual([]);
});

test("a field that holds a secret is INPUT_ONLY", () => {
  const returned = fields
    .filter((field) => SECRET_NAME.test(field.name) && !isInputOnly(field))
    .map((field) => `${field.parent.typeName}.${field.name}`)
    .filter((name) => !SHOWN_ONCE.has(name));

  expect(returned).toEqual([]);
});

async function protoFiles(): Promise<DescFile[]> {
  const folder = join(ROOT, "src/gen/dashboardify/v1");
  const modules = await Promise.all(
    [...new Bun.Glob("*_pb.ts").scanSync(folder)].map((name) => import(join(folder, name))),
  );
  return modules.flatMap((module) =>
    Object.values(module as Record<string, unknown>).filter(isFile),
  );
}

function isFile(value: unknown): value is DescFile {
  return typeof value === "object" && value !== null && "kind" in value && value.kind === "file";
}

function methodNames(service: DescService): string[] {
  return service.methods.map((method) => method.localName);
}

function isInputOnly(field: DescField): boolean {
  return getOption(field, field_behavior).includes(FieldBehavior.INPUT_ONLY);
}

function isRow(line: string): boolean {
  return /^\| (GET|POST|PATCH|DELETE)/.test(line);
}

function shape(path: string): string {
  return path
    .replace(/:\w+\{\[[^\]]*\](?:\+|\{\d+\})(:\w+)\}/g, "{}$1")
    .replace(/\/:\w+/g, "/{}")
    .replace(/\{[^}]*\}/g, "{}")
    .replace(/[?&].*$/, "");
}

function documents(row: string, method: string, path: string): boolean {
  const [, methods = "", paths = ""] = row.split("|");
  const listed = [...paths.matchAll(/`([^`]+)`/g)].map(([, text]) => text ?? "");
  const first = shape(listed[0] ?? "");
  const all = listed.map((text) => expand(first, shape(text)));
  return methods.includes(method) && all.includes(path);
}

function expand(first: string, path: string): string {
  if (path.startsWith("…")) {
    return first + path.slice(1);
  }
  return path.startsWith(":") ? first.replace(/:\w+$/, path) : path;
}
