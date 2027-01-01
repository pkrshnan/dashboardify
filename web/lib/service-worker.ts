import { navigate } from "./use-route";

export function startServiceWorker(container = navigator.serviceWorker): void {
  // why: missing over plain HTTP and in old browsers
  if (!container) {
    return;
  }
  container.register("/sw.js").catch((error: unknown) => {
    console.warn("service worker:", error);
  });
  container.addEventListener("message", (event: MessageEvent) => {
    const hash = openHash(event.data);
    if (hash) {
      navigate(hash);
    }
  });
}

export function openHash(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null) {
    return undefined;
  }
  const { type, hash } = data as { type?: unknown; hash?: unknown };
  return type === "open" && typeof hash === "string" && hash.startsWith("#/") ? hash : undefined;
}
