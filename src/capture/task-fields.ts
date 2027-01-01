import type { CaptureParse } from "./parse";

export function taskFields(parse: CaptureParse) {
  const [year, month, day] = (parse.dueDate ?? "").split("-").map(Number);
  const [hours, minutes] = (parse.dueTime ?? "").split(":").map(Number);
  return {
    description: parse.title,
    ...(parse.dueDate && { dueDate: { year, month, day } }),
    ...(parse.dueTime && { dueTime: { hours, minutes } }),
    ...(parse.recurrence && { recurrence: parse.recurrence }),
  };
}
