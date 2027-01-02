import { afterEach, beforeEach, expect, test } from "bun:test";
import { createECDH, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Notifier } from "../../src/notifications/notifier";
import { PushStore } from "../../src/notifications/push-store";
import { DeviceStore } from "../../src/settings/devices";
import { SecretBox } from "../../src/settings/secret-box";
import { SettingsStore } from "../../src/settings/store";

let dir: string;
let settings: SettingsStore;
let push: PushStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "notifier-"));
  settings = await SettingsStore.open(dir, new SecretBox(randomBytes(32)));
  push = new PushStore(settings);
  for (const name of ["iPhone", "Mac"]) {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    push.subscribe(new DeviceStore(settings).add(name).device.id, {
      endpoint: `https://web.push.apple.com/${name}`,
      p256dh: ecdh.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
      displayName: name,
      subject: "https://dash.example.ts.net",
    });
  }
});

afterEach(async () => {
  settings.close();
  await rm(dir, { recursive: true, force: true });
});

test("an announcement goes to every browser and counts the ones that failed", async () => {
  const requests: Request[] = [];
  const notifier = new Notifier(
    push,
    (request) => {
      requests.push(request);
      const status = request.url.endsWith("Mac") ? 500 : 201;
      return Promise.resolve(new Response(null, { status }));
    },
    () => undefined,
  );

  const result = await notifier.announce("dashboardify wasn't deployed", "x".repeat(10_000));

  expect(result).toEqual({ sent: 1, failed: 1 });
  expect(requests.map((r) => r.url).sort()).toEqual([
    "https://web.push.apple.com/Mac",
    "https://web.push.apple.com/iPhone",
  ]);
  expect(requests[0]?.headers.get("ttl")).toBe("86400");
  expect((await requests[0]?.arrayBuffer())?.byteLength).toBeLessThan(4096);
});
