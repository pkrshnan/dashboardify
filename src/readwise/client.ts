import type { ReadwiseAccounts } from "./account";

export const READWISE_URL = "https://readwise.io";

const TIMEOUT_MS = 30_000;
// why: Books refuses a longer range
export const MAX_DAYS = 366;

type Fetch = (request: Request) => Promise<Response>;

export class ReadwiseAuthFailed extends Error {}

export class ReadwiseUnavailable extends Error {
  constructor(
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export interface BooksDay {
  date: string;
  total_time_seconds: number;
}

export interface Highlight {
  id: number;
  highlighted_at: string | null;
  is_deleted?: boolean;
}

export interface ShelfBook {
  id: number;
  title: string;
  author: string | null;
  status: string;
  progress: number | null;
  started_reading_at: string | null;
  finished_reading_at: string | null;
  status_changed_at?: string | null;
  product?: { cover_thumbnail_url?: string | null; cover_url?: string | null } | null;
}

export interface YearSummary {
  year: number;
  target_books_read: number | null;
}

interface ExportBook {
  highlights: Highlight[];
}

const BOOKS_PATH = "/books/api/v1/books";

interface BooksPage {
  results: ShelfBook[];
  next: string | null;
}

// why: Books gives `next` as a cursor or as the next page's whole address
function nextCursor(next: string | null): string | null {
  if (!next) {
    return null;
  }
  return next.includes("?") ? new URL(next, READWISE_URL).searchParams.get("cursor") : next;
}

interface CursorPage<T> {
  results: T[];
  nextPageCursor: string | null;
}

export class ReadwiseClient {
  constructor(
    private readonly accounts: ReadwiseAccounts,
    private readonly fetch: Fetch = (request) => globalThis.fetch(request),
    private readonly baseUrl = READWISE_URL,
  ) {}

  async check(token: string): Promise<void> {
    const response = await this.send(new URL("/api/v2/auth/", this.baseUrl), token);
    if (response.status === 401 || response.status === 403) {
      throw new ReadwiseAuthFailed("Readwise refused that token.");
    }
    if (!response.ok) {
      throw await unavailable(response, "/api/v2/auth/");
    }
  }

  async booksDays(from: string, to: string): Promise<BooksDay[] | null> {
    const response = await this.get("/books/api/v1/stats/sessions-by-day", { from, to });
    if (response.status === 403) {
      return null;
    }
    const body = (await this.json(response, "sessions-by-day")) as { results: BooksDay[] };
    return body.results;
  }

  async books(updatedAfter?: string): Promise<ShelfBook[] | null> {
    const all: ShelfBook[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = { order: "updated", limit: "1000" };
      if (updatedAfter) {
        query.updated_after = updatedAfter;
      }
      if (cursor) {
        query.cursor = cursor;
      }
      const response = await this.get(BOOKS_PATH, query);
      if (response.status === 403) {
        return null;
      }
      const page = (await this.json(response, BOOKS_PATH)) as BooksPage;
      all.push(...page.results);
      cursor = nextCursor(page.next);
    } while (cursor);
    return all;
  }

  async yearSummary(year: number): Promise<YearSummary | null> {
    const path = "/books/api/v1/stats/summary";
    const response = await this.get(path, { period: "year", year: String(year) });
    if (response.status === 403) {
      return null;
    }
    return (await this.json(response, path)) as YearSummary;
  }

  async highlights(updatedAfter?: string): Promise<Highlight[]> {
    const books = await this.pages<ExportBook>("/api/v2/export/", updatedAfter, {
      includeDeleted: "true",
    });
    return books.flatMap((book) => book.highlights);
  }

  private async pages<T>(
    path: string,
    updatedAfter: string | undefined,
    extra: Record<string, string> = {},
  ): Promise<T[]> {
    const all: T[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = { ...extra };
      if (updatedAfter) {
        query.updatedAfter = updatedAfter;
      }
      if (cursor) {
        query.pageCursor = cursor;
      }
      const page = (await this.json(await this.get(path, query), path)) as CursorPage<T>;
      all.push(...page.results);
      cursor = page.nextPageCursor;
    } while (cursor);
    return all;
  }

  private async get(path: string, query: Record<string, string>): Promise<Response> {
    const token = this.accounts.token();
    if (!token) {
      throw new ReadwiseAuthFailed("Readwise isn't connected.");
    }
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
    const response = await this.send(url, token);
    if (response.status === 401) {
      const detail = "Readwise refused the token. Connect again.";
      this.accounts.setStatus("auth_failed", detail);
      throw new ReadwiseAuthFailed(detail);
    }
    return response;
  }

  private async json(response: Response, path: string): Promise<unknown> {
    if (!response.ok) {
      throw await unavailable(response, path);
    }
    return response.json();
  }

  private async send(url: URL, token: string): Promise<Response> {
    const request = new Request(url, {
      headers: { authorization: `Token ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    try {
      return await this.fetch(request);
    } catch (error) {
      throw new ReadwiseUnavailable(`Readwise unreachable: ${(error as Error).message}`);
    }
  }
}

async function unavailable(response: Response, path: string): Promise<ReadwiseUnavailable> {
  const retry = Number(response.headers.get("retry-after"));
  const said = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
  return new ReadwiseUnavailable(
    `Readwise answered ${response.status} for ${path}${said ? `: ${said}` : ""}`,
    Number.isFinite(retry) && retry > 0 ? retry : undefined,
  );
}
