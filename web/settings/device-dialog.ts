import type { DeviceView } from "../api";

export type Dialog =
  | { kind: "closed" }
  | { kind: "add"; name: string; error?: string }
  | { kind: "created"; displayName: string; token: string }
  | { kind: "revoke"; device: DeviceView; understood: boolean };

export function closed(): Dialog {
  return { kind: "closed" };
}

export function canRevoke(dialog: Dialog): boolean {
  return dialog.kind === "revoke" && (!dialog.device.current || dialog.understood);
}

export function whenLabel(iso: string | undefined, now: Date): string {
  if (!iso) {
    return "Never";
  }
  const at = new Date(iso);
  if (now.getTime() - at.getTime() < 2 * 60_000) {
    return "Just now";
  }
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (at.toDateString() === now.toDateString()) {
    return `Today ${time}`;
  }
  return at.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
