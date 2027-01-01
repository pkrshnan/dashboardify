const MIDDAY = 12 * 60;

export const CHECKIN_TAGS = ["alcohol", "poor-sleep", "sick", "sore", "stress"];

export function shownDay(value: string | undefined, today: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") && (value as string) <= today
    ? (value as string)
    : today;
}

export function checkinDue(state: {
  day: string;
  today: string;
  minutes: number;
  rated: boolean;
  skipped: string | null;
}): boolean {
  const morning = state.day === state.today && state.minutes < MIDDAY;
  return morning && !state.rated && state.skipped !== state.today;
}

export function tagOf(words: string): string {
  return words
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "");
}
