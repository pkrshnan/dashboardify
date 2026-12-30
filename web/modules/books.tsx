// Books, at `#/books/<year>` (docs/readwise.md#books-page): the year's finished books against its
// goal, what you are reading now, and books finished by month, from Readwise Books through the server.
// Books are marked finished, and the goal set, in the Books app.

import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { type BookView, fetchReadingYear, type ReadingYearView, Unauthorized } from "../api";
import { PageHead } from "../components/page-head";
import { Big, Panel } from "../components/panel";
import { Stepper } from "../components/stepper";
import { duration } from "../lib/activity";
import { dayMonth } from "../lib/format";
import { booksWords } from "../lib/page-words";
import { href } from "../lib/router";
import { navigate } from "../lib/use-route";
import { useApp } from "./context";
import type { Module, PageProps } from "./types";

export const books: Module = {
  id: "books",
  title: "Books",
  about: "Books read this year",
  path: "/books/:year?",
  key: "r",
  nav: { group: 2, phone: "more" },
  needsHome: true,
  view: BooksPage,
};

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function BooksPage({ params, home }: PageProps) {
  const thisYear = Number(home?.view.date.slice(0, 4) ?? 0);
  const year = shownYear(params.year, thisYear);
  const shown = useReadingYear(year);
  if (!home || shown === undefined) {
    return null;
  }
  if (shown === null) {
    return (
      <main class="page books-page">
        <PageHead name="Books" title="Readwise isn't connected." />
      </main>
    );
  }
  // The year before stays while the next one loads, so stepping doesn't blank the page.
  const month = monthsSoFar(shown.year, home.view.date);
  return (
    <main class="page books-page">
      <PageHead name="Books" title={booksWords(shown.finished.length, shown.goal, shown.year)}>
        <Stepper
          label={String(year)}
          before="Year before"
          after="Year after"
          onBefore={() => toYear(year - 1)}
          onAfter={year < thisYear ? () => toYear(year + 1) : undefined}
        />
      </PageHead>
      <div class="panels">
        <Finished year={shown} />
        <div class="book-side">
          {shown.year === thisYear && <ReadingNow books={shown.reading} />}
          <BooksByMonth year={shown} months={month} />
        </div>
      </div>
    </main>
  );
}

/** Replaces the history entry, so Back leaves the page. */
function toYear(year: number): void {
  navigate(href(`/books/${year}`), { replace: true });
}

/** The address's year, or this one; never a year to come. */
export function shownYear(value: string | undefined, thisYear: number): number {
  const year = Number(value);
  return /^\d{4}$/.test(value ?? "") && year <= thisYear ? year : thisYear;
}

/** Months of `year` up to today's; later ones are grey. */
export function monthsSoFar(year: number, today: string): number {
  const thisYear = Number(today.slice(0, 4));
  return year < thisYear ? 12 : Number(today.slice(5, 7));
}

/** How many of `books` were finished in each month, January first. */
export function finishedByMonth(books: Pick<BookView, "finished">[]): number[] {
  const counts = new Array<number>(12).fill(0);
  for (const { finished } of books) {
    if (finished) {
      const month = Number(finished.slice(5, 7)) - 1;
      counts[month] = (counts[month] ?? 0) + 1;
    }
  }
  return counts;
}

/** The last year loaded: undefined before the first, null while Readwise isn't connected. */
function useReadingYear(year: number): ReadingYearView | null | undefined {
  const { token, onUnauthorized } = useApp();
  const [shown, setShown] = useState<ReadingYearView | null | undefined>(undefined);
  useEffect(() => {
    if (!year) {
      return;
    }
    // A quick second step makes the first one's answer stale.
    let current = true;
    fetchReadingYear(token, year)
      .then((loaded) => current && setShown(loaded))
      .catch((error) => {
        if (error instanceof Unauthorized) {
          onUnauthorized(error.setup);
        }
      });
    return () => {
      current = false;
    };
  }, [token, year, onUnauthorized]);
  return shown;
}

function Finished({ year }: { year: ReadingYearView }) {
  const count = year.finished.length;
  return (
    <Panel title="Finished" span={2}>
      <Big value={String(count)}>{year.goal > 0 && `of ${year.goal}`}</Big>
      {year.goal > 0 && <Meter share={count / year.goal} />}
      <ul class="book-list">
        {year.finished.map((book) => (
          <BookRow key={`${book.title}-${book.finished}`} book={book}>
            <span class="book-when">{book.finished && dayMonth(book.finished)}</span>
          </BookRow>
        ))}
      </ul>
    </Panel>
  );
}

function ReadingNow({ books }: { books: BookView[] }) {
  return (
    <Panel title="Reading now">
      {books.length === 0 && <p class="muted">Nothing on the go.</p>}
      <ul class="book-list">
        {books.map((book) => (
          <BookRow key={book.title} book={book}>
            <span class="book-when">{Math.round(book.progress * 100)}%</span>
            <Meter share={book.progress} />
          </BookRow>
        ))}
      </ul>
    </Panel>
  );
}

function BooksByMonth(props: { year: ReadingYearView; months: number }) {
  const { finished, monthMinutes, readingDays } = props.year;
  const counts = finishedByMonth(finished);
  const most = Math.max(1, ...counts);
  const timed = monthMinutes.reduce((sum, m) => sum + m, 0);
  return (
    <Panel title="Books by month">
      <div class="book-months">
        {counts.map((count, i) => (
          <div key={MONTHS[i] + String(i)} class="book-month">
            <span class="book-month-count">{count > 0 && count}</span>
            <span class="book-month-track">
              <span
                class={i < props.months ? "book-month-bar" : "book-month-bar later"}
                style={{ height: `${Math.round((count / most) * 100)}%` }}
              />
            </span>
            <span class="book-month-name">{MONTHS[i]}</span>
          </div>
        ))}
      </div>
      {timed > 0 && (
        <p class="book-timed">
          {duration(timed)} timed in the Books app, over {readingDays}{" "}
          {readingDays === 1 ? "day" : "days"}
        </p>
      )}
    </Panel>
  );
}

function BookRow(props: { book: BookView; children: ComponentChildren }) {
  const { book } = props;
  return (
    <li class="book-row">
      {book.cover ? (
        <img class="book-cover" src={book.cover} alt="" loading="lazy" />
      ) : (
        <span class="book-cover" />
      )}
      <span class="book-text">
        <span class="book-title ell">{book.title}</span>
        {book.author && <span class="book-author ell">{book.author}</span>}
      </span>
      {props.children}
    </li>
  );
}

/** A bar filled to `share`, at most full. */
function Meter({ share }: { share: number }) {
  return (
    <span class="book-meter">
      <span style={{ width: `${Math.round(Math.min(1, share) * 100)}%` }} />
    </span>
  );
}
