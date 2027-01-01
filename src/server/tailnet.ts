import { readFileSync } from "node:fs";

export interface TailnetAuth {
  proxy: string;
  users: Set<string>;
}

export const LOGIN_HEADER = "tailscale-user-login";

export function parseTailnet(
  proxy: string | undefined,
  users: string | undefined,
  gateway: () => string | null = defaultGateway,
): TailnetAuth | null {
  const logins = new Set(
    (users ?? "")
      .split(",")
      .map((u) => u.trim())
      .filter((u) => u !== ""),
  );
  if (!proxy || logins.size === 0) {
    return null;
  }
  const address = proxy === "gateway" ? gateway() : proxy;
  if (!address) {
    throw new Error("TAILSCALE_PROXY=gateway, but there is no default route to read it from");
  }
  return { proxy: address, users: logins };
}

// why: other containers can forge the header, so only the proxy's address is trusted
export function tailnetUser(
  auth: TailnetAuth | null,
  peer: string | undefined,
  login: string | undefined,
): string | undefined {
  if (!(auth && peer && login)) {
    return undefined;
  }
  if (unmapped(peer) !== auth.proxy || !auth.users.has(login)) {
    return undefined;
  }
  return login;
}

function unmapped(address: string): string {
  return address.startsWith("::ffff:") ? address.slice("::ffff:".length) : address;
}

// why: in a container, requests to a published port come from the bridge
export function defaultGateway(routes = readRoutes()): string | null {
  for (const line of routes.split("\n").slice(1)) {
    const [, destination, gateway] = line.trim().split(/\s+/);
    if (destination === "00000000" && gateway) {
      return hexToIp(gateway);
    }
  }
  return null;
}

function readRoutes(): string {
  try {
    return readFileSync("/proc/net/route", "utf8");
  } catch {
    return "";
  }
}

// why: /proc/net/route stores addresses as little-endian hex
function hexToIp(hex: string): string {
  const bytes = hex.match(/../g) ?? [];
  return bytes
    .map((b) => Number.parseInt(b, 16))
    .reverse()
    .join(".");
}
