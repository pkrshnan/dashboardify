// Readwise in memory: the auth check, Books' sessions by day and the highlight export, with
// cursor pages of `pageSize` and the `updatedAfter` filter.

import type { BooksDay, ShelfBook } from "../../src/readwise/client";

export interface FakeHighlight {
  id: number;
  highlighted_at: string | null;
  updated_at: string;
  is_deleted?: boolean;
}

export class FakeReadwise {
  readonly token = "rw-token";
  readonly baseUrl = "https://readwise.io";
  /** Every request, as "GET /path?query". */
  readonly requests: string[] = [];
  /** When set, every request fails with this status. */
  status?: number;
  retryAfter?: number;
  /** False for an account without Readwise Books: sessions answer 403. */
  hasBooks = true;
  booksDays: BooksDay[] = [];
  highlights: FakeHighlight[] = [];
  books: (ShelfBook & { updated: string })[] = [];
  /** The year's goal, by year. */
  targets: Record<number, number | null> = {};
  /** The latest year the summary answers for; as Readwise does, a later one gets a 400. */
  currentYear = 2026;
  pageSize = 100;

  fetch = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    this.requests.push(`${request.method} ${url.pathname}${url.search}`);
    if (this.status) {
      const headers = this.retryAfter ? { "retry-after": String(this.retryAfter) } : undefined;
      return new Response("", { status: this.status, headers });
    }
    if (request.headers.get("authorization") !== `Token ${this.token}`) {
      return Response.json({ detail: "Invalid token." }, { status: 401 });
    }
    if (url.pathname.startsWith("/books/") && !this.hasBooks) {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
    return this.route(url);
  };

  private route(url: URL): Response {
    switch (url.pathname) {
      case "/api/v2/auth/":
        return new Response(null, { status: 204 });
      case "/books/api/v1/stats/sessions-by-day":
        return Response.json({ results: this.days(url.searchParams) });
      case "/books/api/v1/books":
        return Response.json(this.booksPage(url));
      case "/books/api/v1/stats/summary": {
        const year = Number(url.searchParams.get("year"));
        if (year > this.currentYear) {
          return Response.json({ error: { code: "invalid_value" } }, { status: 400 });
        }
        return Response.json({ year, target_books_read: this.targets[year] ?? null });
      }
      case "/api/v2/export/":
        return Response.json(
          this.page(
            this.changed(this.highlights, url).map((h) => ({ user_book_id: 1, highlights: [h] })),
            url,
          ),
        );
      default:
        return new Response("", { status: 404 });
    }
  }

  /** Pages of `pageSize`, `next` as a whole address as Books may give it. */
  private booksPage(url: URL) {
    const after = url.searchParams.get("updated_after");
    const changed = after
      ? this.books.filter((b) => Date.parse(b.updated) > Date.parse(after))
      : this.books;
    const start = Number(url.searchParams.get("cursor") ?? 0);
    const end = start + this.pageSize;
    const next = new URL(url);
    next.searchParams.set("cursor", String(end));
    return {
      results: changed.slice(start, end),
      next: end < changed.length ? next.toString() : null,
    };
  }

  private days(params: URLSearchParams): BooksDay[] {
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    return this.booksDays.filter((d) => d.date >= from && d.date <= to);
  }

  private changed<T extends { updated_at: string }>(items: T[], url: URL): T[] {
    const after = url.searchParams.get("updatedAfter");
    return after ? items.filter((i) => Date.parse(i.updated_at) > Date.parse(after)) : items;
  }

  private page<T>(items: T[], url: URL) {
    const start = Number(url.searchParams.get("pageCursor") ?? 0);
    const end = start + this.pageSize;
    return {
      count: items.length,
      nextPageCursor: end < items.length ? String(end) : null,
      results: items.slice(start, end),
    };
  }
}
