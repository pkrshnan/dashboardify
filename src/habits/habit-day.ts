export const DAY_ENDS_AT_HOUR = 4;

export function habitDay(at: Date, timeZone: string): string {
  const zoned = Temporal.Instant.fromEpochMilliseconds(at.getTime()).toZonedDateTimeISO(timeZone);
  const date = zoned.toPlainDate();
  return (zoned.hour < DAY_ENDS_AT_HOUR ? date.subtract({ days: 1 }) : date).toString();
}

export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  const end = Temporal.PlainDate.from(to);
  for (let d = Temporal.PlainDate.from(from); Temporal.PlainDate.compare(d, end) <= 0; ) {
    dates.push(d.toString());
    d = d.add({ days: 1 });
  }
  return dates;
}
