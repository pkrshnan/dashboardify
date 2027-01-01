import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, waitFor } from "@testing-library/preact";
import { subscriptionId } from "../../src/notifications/push-store";
import { Notifications } from "../../web/settings/notifications";
import { useDom } from "./dom";

useDom();

const ENDPOINT = "https://web.push.apple.com/this-browser";
const PUBLIC_KEY = Buffer.alloc(65, 4).toString("base64url");
const PHONE = {
  name: "pushSubscriptions/0123456789abcdef",
  displayName: "iPhone",
  device: "devices/phone",
  createTime: "2026-11-03T09:00:00Z",
};

let calls: { method: string; body: Record<string, unknown> }[];
let settings: {
  eventOffsetMinutes: number[];
  taskReminders: boolean;
  journalReminderTime: string;
  publicKey: string;
};
let browsers: (typeof PHONE)[];
let original: typeof fetch;

function answer(method: string, body: Record<string, unknown>): unknown {
  switch (method) {
    case "UpdateNotificationSettings":
      settings = { ...settings, ...(body.notificationSettings as object) };
      return settings;
    case "ListPushSubscriptions":
      return { pushSubscriptions: browsers };
    case "CreatePushSubscription": {
      const input = body.pushSubscription as { endpoint: string; displayName: string };
      const made = {
        name: `pushSubscriptions/${subscriptionId(input.endpoint)}`,
        displayName: input.displayName,
        device: "devices/mac",
        createTime: new Date().toISOString(),
      };
      browsers = [...browsers, made];
      return made;
    }
    case "DeletePushSubscription":
      browsers = browsers.filter((b) => b.name !== body.name);
      return {};
    case "TestNotification":
      return { sent: 1 };
    default:
      return settings;
  }
}

beforeEach(() => {
  calls = [];
  settings = {
    eventOffsetMinutes: [60, 10],
    taskReminders: true,
    journalReminderTime: "21:00",
    publicKey: PUBLIC_KEY,
  };
  browsers = [PHONE];
  original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = url.split("/").at(-1) ?? "";
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ method, body });
    return new Response(JSON.stringify(answer(method, body)), { status: 200 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = original;
});

const called = (method: string) => calls.filter((c) => c.method === method);

function show() {
  return render(<Notifications token="t" onUnauthorized={() => undefined} />);
}

describe("Settings › Notifications", () => {
  test("shows when reminders go and who gets them", async () => {
    const page = show();

    await page.findByText("iPhone");

    expect(page.getByText("1 h")).toBeTruthy();
    expect(page.getByText("10 min")).toBeTruthy();
    expect(
      page
        .getByRole("switch", { name: "Remind me at a task's due time" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(page.getByText(/· phone$/)).toBeTruthy();
  });

  test("a browser without Web Push says so instead of offering the switch", async () => {
    const page = show();
    await page.findByText("iPhone");

    expect(page.queryByRole("switch", { name: "Reminders on this device" })).toBeNull();
    expect(page.getByText(/can't get notifications/)).toBeTruthy();
  });

  test("removing and adding times before events saves the new list", async () => {
    const page = show();
    await page.findByText("10 min");

    fireEvent.click(page.getByRole("button", { name: "Remove 10 min" }));
    await waitFor(() => expect(page.queryByText("10 min")).toBeNull());
    fireEvent.change(page.getByRole("combobox", { name: "Add a time before events" }), {
      target: { value: "15" },
    });
    await page.findByText("15 min");

    expect(called("UpdateNotificationSettings").map((c) => c.body)).toEqual([
      {
        notificationSettings: { name: "notificationSettings", eventOffsetMinutes: [60] },
        updateMask: "eventOffsetMinutes",
      },
      {
        notificationSettings: { name: "notificationSettings", eventOffsetMinutes: [60, 15] },
        updateMask: "eventOffsetMinutes",
      },
    ]);
  });

  test("three times is the most; the menu goes", async () => {
    settings.eventOffsetMinutes = [60, 30, 10];
    const page = show();
    await page.findByText("30 min");

    expect(page.queryByRole("combobox", { name: "Add a time before events" })).toBeNull();
  });

  test("the journal reminder turns off", async () => {
    const page = show();
    const journal = await page.findByRole("switch", { name: "Remind me to write" });

    fireEvent.click(journal);

    await waitFor(() => expect(journal.getAttribute("aria-checked")).toBe("false"));
    expect(called("UpdateNotificationSettings")[0]?.body).toMatchObject({
      notificationSettings: { journalReminderTime: "" },
      updateMask: "journalReminderTime",
    });
  });

  test("task reminders turn off", async () => {
    const page = show();
    const tasks = await page.findByRole("switch", { name: "Remind me at a task's due time" });

    fireEvent.click(tasks);

    await waitFor(() => expect(tasks.getAttribute("aria-checked")).toBe("false"));
    expect(called("UpdateNotificationSettings")[0]?.body).toMatchObject({
      notificationSettings: { taskReminders: false },
      updateMask: "taskReminders",
    });
  });

  test("Remove stops reminders to another browser", async () => {
    const page = show();

    fireEvent.click(await page.findByRole("button", { name: "Stop reminders to iPhone" }));

    await page.findByText("No devices get reminders yet.");
    expect(called("DeletePushSubscription")[0]?.body).toEqual({ name: PHONE.name });
  });
});

describe("Settings › Notifications, in a browser with Web Push", () => {
  let current: { endpoint: string; unsubscribe: () => Promise<boolean> } | null;
  let asked: number;
  let subscribedWith: Uint8Array | undefined;
  let unsubscribed: number;
  const saved: Record<string, PropertyDescriptor | undefined> = {};

  beforeEach(() => {
    current = null;
    asked = 0;
    subscribedWith = undefined;
    unsubscribed = 0;
    const subscription = {
      endpoint: ENDPOINT,
      toJSON: () => ({ keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) } }),
      unsubscribe: () => {
        unsubscribed += 1;
        current = null;
        return Promise.resolve(true);
      },
    };
    const pushManager = {
      getSubscription: () => Promise.resolve(current),
      subscribe: (options: { applicationServerKey: Uint8Array }) => {
        subscribedWith = options.applicationServerKey;
        current = subscription;
        return Promise.resolve(subscription);
      },
    };
    saved.serviceWorker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
    saved.Notification = Object.getOwnPropertyDescriptor(globalThis, "Notification");
    saved.PushManager = Object.getOwnPropertyDescriptor(globalThis, "PushManager");
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager }) },
    });
    Object.defineProperty(globalThis, "PushManager", { configurable: true, value: class {} });
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      value: {
        permission: "default",
        requestPermission: () => {
          asked += 1;
          return Promise.resolve("granted");
        },
      },
    });
  });
  afterEach(() => {
    for (const [key, target] of [
      ["serviceWorker", navigator],
      ["Notification", globalThis],
      ["PushManager", globalThis],
    ] as const) {
      const descriptor = saved[key];
      if (descriptor) {
        Object.defineProperty(target, key, descriptor);
      } else {
        delete (target as unknown as Record<string, unknown>)[key];
      }
    }
  });

  test("turning on asks, subscribes with the server's key, and adds this browser", async () => {
    const page = show();
    const here = await page.findByRole("switch", { name: "Reminders on this device" });
    expect(here.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(here);

    await waitFor(() => expect(here.getAttribute("aria-checked")).toBe("true"));
    expect(asked).toBe(1);
    expect(Buffer.from(subscribedWith ?? []).toString("base64url")).toBe(PUBLIC_KEY);
    expect(called("CreatePushSubscription")[0]?.body).toEqual({
      pushSubscription: {
        endpoint: ENDPOINT,
        p256dh: "p".repeat(87),
        auth: "a".repeat(22),
        displayName: "Browser",
      },
    });
    expect(page.container.querySelector(".device-tag")?.textContent).toBe("This device");
  });

  test("a test is offered once on, and says it went", async () => {
    const page = show();
    fireEvent.click(await page.findByRole("switch", { name: "Reminders on this device" }));

    fireEvent.click(await page.findByRole("button", { name: "Send a test" }));

    await page.findByText("Sent. It should appear in a moment.");
  });

  test("turning off unsubscribes the browser and removes it from the server", async () => {
    const page = show();
    const here = await page.findByRole("switch", { name: "Reminders on this device" });
    fireEvent.click(here);
    await waitFor(() => expect(here.getAttribute("aria-checked")).toBe("true"));

    fireEvent.click(here);

    await waitFor(() => expect(here.getAttribute("aria-checked")).toBe("false"));
    expect(unsubscribed).toBe(1);
    expect(called("DeletePushSubscription")[0]?.body).toEqual({
      name: `pushSubscriptions/${subscriptionId(ENDPOINT)}`,
    });
  });

  test("permission refused leaves it off and says why", async () => {
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      value: { permission: "default", requestPermission: () => Promise.resolve("denied") },
    });
    const page = show();

    fireEvent.click(await page.findByRole("switch", { name: "Reminders on this device" }));

    await page.findByText(/Notifications are blocked/);
    expect(called("CreatePushSubscription")).toHaveLength(0);
  });
});
