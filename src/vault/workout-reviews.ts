import type { Frontmatter } from "./markdown";

export const REVIEWS_KEY = "workout_reviews";

export const REVIEW_KINDS = [
  "running",
  "walking",
  "volleyball",
  "lifting",
  "workout",
  "none",
] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

export interface WorkoutReview {
  start: string;
  end: string;
  kind: ReviewKind;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function readReviews(frontmatter: Frontmatter | undefined): WorkoutReview[] {
  const list = frontmatter?.[REVIEWS_KEY];
  return Array.isArray(list) ? list.flatMap((entry) => toReview(entry)) : [];
}

function toReview(entry: unknown): WorkoutReview[] {
  if (typeof entry !== "object" || entry === null) {
    return [];
  }
  const { start, end, kind } = entry as Record<string, unknown>;
  const valid =
    typeof start === "string" &&
    typeof end === "string" &&
    TIME.test(start) &&
    TIME.test(end) &&
    REVIEW_KINDS.includes(kind as ReviewKind);
  return valid ? [{ start, end, kind: kind as ReviewKind }] : [];
}

export function writeReview(
  frontmatter: Frontmatter,
  review: { start: string; end: string; kind: ReviewKind | null },
): void {
  const others = readReviews(frontmatter).filter((r) => r.start !== review.start);
  const next = review.kind
    ? [...others, { start: review.start, end: review.end, kind: review.kind }]
    : others;
  if (next.length === 0) {
    delete frontmatter[REVIEWS_KEY];
    return;
  }
  frontmatter[REVIEWS_KEY] = next.sort((a, b) => a.start.localeCompare(b.start));
}
