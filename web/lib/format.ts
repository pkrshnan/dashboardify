function utc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function fmt(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(utc(date));
}

export function longDate(date: string): string {
  return fmt(date, { weekday: "long", day: "numeric", month: "long" });
}

export function shortDate(date: string): string {
  return fmt(date, { weekday: "short", day: "numeric", month: "short" });
}

export function dayLabel(date: string): string {
  return fmt(date, { weekday: "short", day: "numeric" });
}

export function weekday(date: string): string {
  return fmt(date, { weekday: "short" });
}

export function dayOfMonth(date: string): string {
  return String(utc(date).getUTCDate());
}

export function dayMonth(date: string, withYear = false): string {
  return fmt(
    date,
    withYear
      ? { day: "numeric", month: "short", year: "numeric" }
      : { day: "numeric", month: "short" },
  );
}

export function dateSpan(first: string, last: string): string {
  if (first.slice(0, 7) === last.slice(0, 7)) {
    return `${dayOfMonth(first)}–${dayMonth(last)}`;
  }
  return `${dayMonth(first)} – ${dayMonth(last)}`;
}

export function addDays(date: string, days: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function startsIn(minutes: number): string {
  if (minutes <= 0) {
    return "now";
  }
  if (minutes < 60) {
    return `in ${minutes} min`;
  }
  return `in ${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function hourLabel(hour: number): string {
  return String(hour % 24).padStart(2, "0");
}
