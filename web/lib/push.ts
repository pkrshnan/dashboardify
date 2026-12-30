// This browser's side of reminders: whether it can get them, and subscribing it with the
// server's public key. The worker that shows them is web/public/sw.js.

/** What the Notifications section can offer here. */
export type PushSupport =
  /** It can subscribe. */
  | "ready"
  /** An iPhone or iPad in Safari: only the app added to the home screen gets notifications. */
  | "home-screen"
  /** Notifications are blocked for this site, which only the browser's own settings undo. */
  | "blocked"
  /** No service worker or Push API: plain http, or an old browser. */
  | "unsupported";

export interface PushEnv {
  userAgent: string;
  /** True for the app opened from the home screen. */
  standalone: boolean;
  hasPush: boolean;
  permission: NotificationPermission | undefined;
  /** Touch Macs say "Macintosh", so iPads are told apart by touch points. */
  maxTouchPoints: number;
}

export function browserEnv(): PushEnv {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    standalone: nav.standalone === true || matchMedia("(display-mode: standalone)").matches,
    hasPush: "serviceWorker" in nav && "PushManager" in globalThis && "Notification" in globalThis,
    permission: "Notification" in globalThis ? Notification.permission : undefined,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
  };
}

export function pushSupport(env: PushEnv): PushSupport {
  if (isAppleTouch(env) && !env.standalone) {
    return "home-screen";
  }
  if (!env.hasPush) {
    return "unsupported";
  }
  return env.permission === "denied" ? "blocked" : "ready";
}

/** A name for this browser in the list of those getting reminders. */
export function browserName(env: Pick<PushEnv, "userAgent" | "maxTouchPoints">): string {
  const ua = env.userAgent;
  if (/iPhone/.test(ua)) {
    return "iPhone";
  }
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1)) {
    return "iPad";
  }
  if (/Android/.test(ua)) {
    return "Android";
  }
  if (/Macintosh/.test(ua)) {
    return "Mac";
  }
  if (/Windows/.test(ua)) {
    return "Windows";
  }
  return "Browser";
}

function isAppleTouch(env: PushEnv): boolean {
  const name = browserName(env);
  return name === "iPhone" || name === "iPad";
}

/** The id the server gives a subscription: the first 16 hex digits of its endpoint's SHA-256. */
export async function subscriptionId(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

/** This browser's current subscription, if it has one. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/**
 * Asks for permission and subscribes with the server's key. Call it straight from a tap: Safari
 * only shows the permission prompt for one, so nothing may be awaited before it.
 */
export async function subscribeBrowser(
  publicKey: string,
): Promise<{ endpoint: string; p256dh: string; auth: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Notifications are blocked. Allow them in the browser's settings, then try again."
        : "Notifications weren't allowed.",
    );
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: fromBase64Url(publicKey),
  });
  const json = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  };
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** "10 min", "1 h", "1 h 30 min", "1 day". */
export function offsetLabel(minutes: number): string {
  if (minutes === 1440) {
    return "1 day";
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const rest = minutes % 60;
  return rest === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}
