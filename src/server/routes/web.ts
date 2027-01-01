import { join } from "node:path";
import { Hono } from "hono";

const PUBLIC_DIR = join(import.meta.dir, "..", "..", "..", "web", "public");
const FILES: Record<string, Record<string, string>> = {
  "/icon.svg": { "content-type": "image/svg+xml" },
  "/icon-512.png": { "content-type": "image/png" },
  "/apple-touch-icon.png": { "content-type": "image/png" },
  // why: at the root, so the worker's scope is the whole app
  "/sw.js": { "content-type": "text/javascript", "cache-control": "no-cache" },
};

export function webRoutes(): Hono {
  const routes = new Hono();
  for (const [path, headers] of Object.entries(FILES)) {
    routes.get(path, (c) => c.body(Bun.file(join(PUBLIC_DIR, path)).stream(), 200, headers));
  }
  return routes;
}
