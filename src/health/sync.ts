export interface HealthSync {
  latestSampleTs: number;
  uploadTs: number;
}

// why: PPG arrives about every 20 minutes while the strap is in range
export const LAG_MS = 2 * 3_600_000;

// why: a sample dated further ahead is a bad clock
const FUTURE_SLACK_MS = 10 * 60_000;

export function nextSync(
  previous: HealthSync | null,
  timestamps: number[],
  now: number,
): HealthSync {
  let latest = previous?.latestSampleTs ?? 0;
  for (const ts of timestamps) {
    if (ts > latest && ts <= now + FUTURE_SLACK_MS) {
      latest = ts;
    }
  }
  return { latestSampleTs: latest, uploadTs: now };
}

export function lag(latestSampleTs: number, now: number): number | null {
  const behind = now - latestSampleTs;
  return behind > LAG_MS ? behind : null;
}

export function shortDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}
