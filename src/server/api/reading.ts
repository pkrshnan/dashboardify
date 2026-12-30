// ReadingService: a year in Readwise Books from readwise-cache.db (docs/readwise.md#books-page).
// The sync fills the cache; this only reads it.

import type { ReadwiseAccount } from "../../readwise/account";
import type { CachedBook, ReadingCache } from "../../readwise/cache";
import { localDate } from "../../vault/time";
import { toDateParts } from "./date-time";
import { failedPrecondition, invalidArgument } from "./errors";

export interface ReadingDeps {
  accounts: { get(): ReadwiseAccount | undefined };
  cache: ReadingCache;
  timeZone: string;
  now: () => Date;
}

const NAME = /^readingYears\/(\d{4})$/;

export class ReadingService {
  constructor(private readonly deps: ReadingDeps) {}

  getReadingYear = (request: { name: string }) => {
    const year = Number(NAME.exec(request.name)?.[1] ?? Number.NaN);
    if (!Number.isInteger(year)) {
      invalidArgument("name must be readingYears/{year}");
    }
    const account = this.deps.accounts.get();
    if (!account) {
      failedPrecondition("Connect Readwise with: bun run settings readwise connect");
    }
    const { cache } = this.deps;
    const thisYear = Number(localDate(this.deps.now(), this.deps.timeZone).slice(0, 4));
    const time = cache.yearTime(year);
    return {
      name: `readingYears/${year}`,
      goal: cache.goal(year) ?? 0,
      finished: cache.finishedIn(year).map(bookView),
      reading: year === thisYear ? cache.reading().map(bookView) : [],
      monthMinutes: time.monthSeconds.map((s) => Math.round(s / 60)),
      readingDays: time.readingDays,
      ...(account.lastSyncTime && { lastSyncTime: account.lastSyncTime }),
    };
  };
}

function bookView(book: CachedBook) {
  return {
    title: book.title,
    author: book.author,
    progress: book.progress ?? 0,
    ...(book.started && { startDate: toDateParts(book.started) }),
    ...(book.finished && { finishDate: toDateParts(book.finished) }),
    coverUri: book.coverUrl ?? "",
  };
}
