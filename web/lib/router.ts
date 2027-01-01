export interface Address {
  path: string;
  query: Record<string, string>;
}

// why: old bookmarks and home-screen icons still use these
const LEGACY: Record<string, string> = {
  "#home": "#/",
  "#activity": "#/activity",
  "#settings": "#/settings",
};

export function parseAddress(hash: string): Address {
  const [rawPath = "", rawQuery = ""] = hash.replace(/^#/, "").split("?", 2);
  const parts = rawPath.split("/").filter((part) => part !== "");
  const query: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(rawQuery)) {
    query[key] = value;
  }
  return { path: `/${parts.map(decodeURIComponent).join("/")}`, query };
}

export function formatAddress(address: Address): string {
  const path = address.path
    .split("/")
    .filter((part) => part !== "")
    .map(encodeURIComponent)
    .join("/");
  const entries = Object.entries(address.query).filter(([, value]) => value !== "");
  const query = entries.length > 0 ? `?${new URLSearchParams(entries)}` : "";
  return `#/${path}${query}`;
}

export function href(path: string, query: Record<string, string> = {}): string {
  return formatAddress({ path, query });
}

export function upgradeHash(hash: string): string | null {
  if (hash.startsWith("#/") || hash.startsWith("#token=")) {
    return null;
  }
  if (hash.startsWith("#settings/")) {
    return `#/${hash.slice(1)}`;
  }
  return LEGACY[hash] ?? "#/";
}

export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const want = pattern.split("/").filter((part) => part !== "");
  const have = path.split("/").filter((part) => part !== "");
  if (have.length > want.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (const [i, segment] of want.entries()) {
    if (!matchSegment(segment, have[i], params)) {
      return null;
    }
  }
  return params;
}

function matchSegment(
  segment: string,
  value: string | undefined,
  params: Record<string, string>,
): boolean {
  if (!segment.startsWith(":")) {
    return value === segment;
  }
  if (value === undefined) {
    return segment.endsWith("?");
  }
  params[segment.slice(1).replace(/\?$/, "")] = value;
  return true;
}
