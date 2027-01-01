// why: a browser never sends the fragment to the server

const PREFIX = "#token=";

export function signInLink(origin: string, token: string): string {
  return `${origin}/${PREFIX}${encodeURIComponent(token)}`;
}

export function tokenFromHash(hash: string): string | undefined {
  if (!hash.startsWith(PREFIX)) {
    return undefined;
  }
  const token = decodeURIComponent(hash.slice(PREFIX.length));
  return token || undefined;
}
