import { describe, expect, test } from "bun:test";
import { createECDH } from "node:crypto";
import {
  createPushSubscription,
  deletePushSubscription,
  getNotificationSettings,
  getSettings,
  listPushSubscriptions,
  ServiceError,
  testNotification,
  updateNotificationSettings,
  updateSettings,
} from "../../web/api";
import { knownSection, SECTIONS, timeZones } from "../../web/settings/sections";
import { useApi } from "../server/api/helpers";

/** Runs the adapter against the test server, from an https page as a browser would. */
function through<T>(api: ReturnType<typeof useApi>, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = ((url: string, init?: RequestInit) =>
    api.app.request(url, {
      ...init,
      headers: {
        ...(init?.headers as Record<string, string>),
        origin: "https://dash.example.ts.net",
      },
    })) as typeof fetch;
  return run().finally(() => {
    globalThis.fetch = original;
  });
}

describe("settings API adapter", () => {
  const api = useApi();

  test("reads the settings with empty defaults filled in", async () => {
    const settings = await through(api, () => getSettings("secret"));

    expect(settings).toMatchObject({
      timeZone: "",
      tasksInbox: "Inbox.md",
      tailnet: { proxy: "", allowedLogins: [] },
      restartRequired: [],
    });
  });

  test("changes only the given fields and reports a restart", async () => {
    const zone = await through(api, () => updateSettings("secret", { timeZone: "Europe/London" }));
    const logins = await through(api, () =>
      updateSettings("secret", { tailnet: { proxy: "gateway", allowedLogins: ["you@github"] } }),
    );

    expect(zone).toMatchObject({ timeZone: "Europe/London", restartRequired: ["time_zone"] });
    expect(logins).toMatchObject({
      timeZone: "Europe/London",
      tailnet: { proxy: "gateway", allowedLogins: ["you@github"] },
      restartRequired: [],
    });
  });

  test("a refused change comes back with the server's sentence", async () => {
    const error = await through(api, () =>
      updateSettings("secret", { tasksInbox: "../outside.md" }).catch((e: unknown) => e),
    );

    expect(error).toBeInstanceOf(ServiceError);
    expect((error as Error).message).toContain("inside the vault");
  });
});

describe("sections", () => {
  test("General comes first", () => {
    expect(SECTIONS.map((s) => s.id)[0]).toBe("general");
  });

  test("the address picks a section, or none for the phone's list", () => {
    expect(knownSection("general")).toBe("general");
    expect(knownSection(undefined)).toBeUndefined();
    expect(knownSection("nope")).toBeUndefined();
  });

  test("time zones come from the runtime", () => {
    expect(timeZones()).toContain("Europe/London");
  });
});

describe("notifications API adapter", () => {
  const api = useApi({ push: () => new Response(null, { status: 201 }) });
  const keys = () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    return {
      p256dh: ecdh.getPublicKey().toString("base64url"),
      auth: Buffer.from("0123456789abcdef").toString("base64url"),
    };
  };

  test("reads and changes the settings, one field at a time", async () => {
    const read = await through(api, () => getNotificationSettings("secret"));
    const changed = await through(api, () =>
      updateNotificationSettings("secret", { eventOffsetMinutes: [15] }),
    );
    const off = await through(api, () =>
      updateNotificationSettings("secret", { eventOffsetMinutes: [] }),
    );

    expect(read).toMatchObject({ eventOffsetMinutes: [60, 10], taskReminders: true });
    expect(read.publicKey.length).toBeGreaterThan(80);
    expect(changed).toMatchObject({ eventOffsetMinutes: [15], taskReminders: true });
    expect(off).toMatchObject({ eventOffsetMinutes: [], taskReminders: true });
  });

  test("adds, lists, tests and removes a browser", async () => {
    const endpoint = "https://web.push.apple.com/adapter";

    const added = await through(api, () =>
      createPushSubscription("secret", { endpoint, ...keys(), displayName: "iPhone" }),
    );
    const listed = await through(api, () => listPushSubscriptions("secret"));
    const tested = await through(api, () => testNotification("secret"));
    await through(api, () => deletePushSubscription("secret", added.name));
    const after = await through(api, () => listPushSubscriptions("secret"));

    expect(listed).toEqual([
      {
        name: added.name,
        displayName: "iPhone",
        device: "devices/test",
        createTime: expect.any(String),
      },
    ]);
    expect(tested).toEqual({ sent: 1, failed: 0 });
    expect(after).toEqual([]);
  });
});
