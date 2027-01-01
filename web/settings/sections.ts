export interface SettingsSection {
  id: string;
  title: string;
}

export const SECTIONS: SettingsSection[] = [
  { id: "general", title: "General" },
  { id: "devices", title: "Devices" },
  { id: "calendars", title: "Calendars" },
  { id: "notifications", title: "Notifications" },
];

export function knownSection(id: string | undefined): string | undefined {
  return SECTIONS.some((s) => s.id === id) ? id : undefined;
}

export function timeZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  return intl.supportedValuesOf?.("timeZone") ?? [];
}
