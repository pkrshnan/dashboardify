import { describe, expect, test } from "bun:test";
import { subscriptionId as serverId } from "../../src/notifications/push-store";
import {
  browserName,
  fromBase64Url,
  offsetLabel,
  type PushEnv,
  pushSupport,
  subscriptionId,
} from "../../web/lib/push";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15";

function env(overrides: Partial<PushEnv> = {}): PushEnv {
  return {
    userAgent: MAC,
    standalone: false,
    hasPush: true,
    permission: "default",
    maxTouchPoints: 0,
    ...overrides,
  };
}

describe("pushSupport", () => {
  test("an iPhone in Safari is sent to the home screen app; there it can subscribe", () => {
    expect(pushSupport(env({ userAgent: IPHONE, hasPush: false }))).toBe("home-screen");
    expect(pushSupport(env({ userAgent: IPHONE, standalone: true }))).toBe("ready");
  });

  test("a touch Mac is an iPad, so it needs the home screen app too", () => {
    expect(pushSupport(env({ maxTouchPoints: 5 }))).toBe("home-screen");
  });

  test("blocked, or no Push API", () => {
    expect(pushSupport(env({ permission: "denied" }))).toBe("blocked");
    expect(pushSupport(env({ hasPush: false }))).toBe("unsupported");
    expect(pushSupport(env())).toBe("ready");
  });
});

describe("browserName", () => {
  test("names the kind of device", () => {
    expect(browserName(env({ userAgent: IPHONE }))).toBe("iPhone");
    expect(browserName(env({ maxTouchPoints: 5 }))).toBe("iPad");
    expect(browserName(env())).toBe("Mac");
    expect(browserName(env({ userAgent: "Mozilla/5.0 (Linux; Android 16)" }))).toBe("Android");
    expect(browserName(env({ userAgent: "curl/8" }))).toBe("Browser");
  });
});

describe("subscriptionId", () => {
  test("matches the id the server gives the same endpoint", async () => {
    const endpoint = "https://web.push.apple.com/QGuQyavXutnMH-abc";

    expect(await subscriptionId(endpoint)).toBe(serverId(endpoint));
  });
});

describe("fromBase64Url", () => {
  test("decodes an unpadded key", () => {
    const key = Buffer.from([0x04, 0xfb, 0xff, 0x10, 0x3e]);

    expect([...fromBase64Url(key.toString("base64url"))]).toEqual([...key]);
  });
});

describe("offsetLabel", () => {
  test("minutes, hours, both, and a day", () => {
    expect([5, 60, 90, 120, 1440].map(offsetLabel)).toEqual([
      "5 min",
      "1 h",
      "1 h 30 min",
      "2 h",
      "1 day",
    ]);
  });
});
