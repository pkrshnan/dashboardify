import type { Category } from "./types";

export interface CalendarEvent {
  title: string;
  start: number;
  end: number;
  detail?: string;
  category: Category;
  url?: string;
  mapsUrl?: string;
  event?: string;
  calendar?: string;
  calendarName?: string;
  writable?: boolean;
  allDay?: boolean;
  startDate?: string;
  endDate?: string;
}

export interface CalendarStatus {
  lastSyncTime?: string;
  hasErrors: boolean;
}

export interface CaptureHints {
  calendars: { name: string; displayName: string; category: Category }[];
  defaultCalendar?: string;
  rules: { words: string[]; calendar: string }[];
  titles: { titleKey: string; calendar: string; count: number; lastTime: string }[];
}

export interface CalendarSource {
  events(from: number, to: number): Promise<CalendarEvent[]>;
  status?(): CalendarStatus | undefined;
  hints?(now: number): CaptureHints | undefined;
}

export const noCalendar: CalendarSource = {
  events: () => Promise.resolve([]),
};
