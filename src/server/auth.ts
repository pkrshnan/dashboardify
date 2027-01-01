import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import type { DeviceMatcher } from "../settings/devices";
import type { SetupCode } from "../settings/setup-code";
import { withDevice } from "./request-context";
import { LOGIN_HEADER, type TailnetAuth, tailnetUser } from "./tailnet";

// biome-ignore lint/style/useNamingConvention: `Variables` is the key Hono expects.
export type AuthEnv = { Variables: { device: string } };

export function bearerAuth(
  devices: DeviceMatcher,
  tailnet: () => TailnetAuth | null = () => null,
  setup?: SetupCode,
): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    const token = bearerToken(c.req.header("authorization"));
    const login = tailnetUser(tailnet(), peerAddress(c), c.req.header(LOGIN_HEADER));
    const device =
      devices.match(token) ??
      (login ? `tailnet:${login}` : undefined) ??
      (setup && addsDevice(c) && setup.redeem(token) ? "setup" : undefined);
    if (!device) {
      return c.json({ error: "unauthorized", ...(setup?.active() && { setup: true }) }, 401);
    }
    c.set("device", device);
    // why: behind Tailscale Serve the URL says http, which push subjects refuse
    const origin = c.req.header("origin") ?? new URL(c.req.url).origin;
    await withDevice(device, () => next(), origin);
  };
}

function addsDevice(c: Context): boolean {
  const path = new URL(c.req.url).pathname;
  return (
    c.req.method === "POST" &&
    (path === "/v1/devices" || path === "/dashboardify.v1.DeviceService/CreateDevice")
  );
}

function bearerToken(header: string | undefined): string {
  const prefix = "Bearer ";
  return header?.startsWith(prefix) ? header.slice(prefix.length) : "";
}

function peerAddress(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
}
