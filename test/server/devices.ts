import type { DeviceMatcher } from "../../src/settings/devices";

export function tokenDevices(tokens: Record<string, string>): DeviceMatcher {
  return {
    match: (token) => Object.entries(tokens).find(([, known]) => known === token)?.[0],
  };
}
