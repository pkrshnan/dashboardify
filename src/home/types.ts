import type { CaptureHints } from "./calendar";

export type Tone = "good" | "bad" | "neutral";
export type Category = "work" | "fitness" | "personal" | "relationships" | "family" | "focus";
export type HealthGroup = "heart" | "sleep" | "activity" | "vitals";
export type TaskGroupName = "Overdue" | "Today" | "This week" | "Later" | "Someday";

export interface HomeView {
  timeZone: string;
  date: string;
  generatedAt: string;
  sentence: string;
  headline: Headline;
  next: NextEvent | null;
  days: DayAgenda[];
  tasks: TaskGroup[];
  health: MetricTrend[];
  healthSync: HealthSyncView | null;
  calendarSync: CalendarSyncView | null;
  captureHints: CaptureHints | null;
  habits: HomeHabit[];
}

export interface Headline {
  title: string;
  detail: string;
}

export interface HomeHabit {
  id: string;
  name: string;
  color: string;
  day: string;
  done: boolean;
  auto: boolean;
}

export interface CalendarSyncView {
  lastSync: string | null;
  hasErrors: boolean;
}

export interface HealthSyncView {
  latestSample: string;
  upload: string;
  battery: BatteryView | null;
}

export interface BatteryView {
  percent: number;
  charging: boolean;
  at: string;
}

export interface AgendaEvent {
  title: string;
  start: string;
  end: string;
  startMin: number;
  endMin: number;
  detail: string;
  category: Category;
  url: string | null;
  mapsUrl: string | null;
  event: string | null;
  calendar: string | null;
  writable: boolean;
  allDay: boolean;
  calendarName?: string;
  pending?: boolean;
}

export interface NextEvent {
  title: string;
  start: string;
  detail: string;
  inMin: number;
  url: string | null;
  mapsUrl: string | null;
  calendarName?: string;
}

export interface Reminder {
  id: string;
  text: string;
  time: string;
  minutes: number;
  done: boolean;
}

export interface DayAgenda {
  date: string;
  events: AgendaEvent[];
  reminders: Reminder[];
  dated: string[];
  datedDone: string[];
  allDay: AgendaEvent[];
}

export interface TaskItem {
  id: string;
  text: string;
  meta: string;
}

export interface TaskGroup {
  name: TaskGroupName;
  tasks: TaskItem[];
}

export interface MetricTrend {
  key: string;
  name: string;
  unit: string;
  group: HealthGroup;
  value: string | null;
  raw: number | null;
  delta: string | null;
  tone: Tone;
  partial: boolean;
  yesterdayValue: string | null;
  baseline: { mean: number; sd: number } | null;
  values: (number | null)[];
  lastDate: string;
}
