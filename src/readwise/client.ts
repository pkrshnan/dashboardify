// Talks to Readwise's three APIs with the one access token: v2 (highlights), v3 (Reader) and
// Books v1. Reader allows 20 requests a minute, so a 429 carries its Retry-After for the sync to
// wait out rather than retrying here.

import type { ReadwiseAccounts } from "./account";

export const READWISE_URL = "https://readwise.io";

const TIMEOUT_MS = 30_000;
/** Books' longest range for sessions by day. */
export const MAX_DAYS = 366;

type Fetch = (request: Request) => Promise<Response>;

/** Readwise refused the token; connecting again fixes it. */
export class ReadwiseAuthFailed extends Error {}

/** Readwise was unreachable, rate limited or failing; try again later. */
export class ReadwiseUnavailable extends Error {
  constructor(
    message: string,
    /** Seconds to wait, from a 429's Retry-After. */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Seconds read on one day, as Books reports it. `date` is the session's local day. */
export interface BooksDay {
  date: string;
  total_time_seconds: number;
}

/** The fields of a Reader document the sync uses. */
export interface ReaderDocument {
  id: string;
  category: string;
  parent_id: string | null;
  word_count: number | null;
  reading_progress: number | null;
  first_opened_at: string | null;
  last_opened_at: string | null;
}

export interface Highlight {
  id: number;
  highlighted_at: string | null;
  is_deleted?: boolean;
}

interface ExportBook {
  highlights: Highlight[];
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

  /** Whether a token works, before it is saved. */
  async check(token: string): Promise<void> {
    const response = await this.send(new URL("/api/v2/auth/", this.baseUrl), token);
    if (response.status === 401 || response.status === 403) {
      throw new ReadwiseAuthFailed("Readwise refused that token.");
    }
    if (!response.ok) {
      throw unavailable(response, "/api/v2/auth/");
    }
  }

  /**
   * Seconds read per day from `from` to `to`, inclusive, at most 366 days. Null when the account
   * has no Readwise Books, so a Reader-only account isn't an error.
   */
  async booksDays(from: string, to: string): Promise<BooksDay[] | null> {
    const response = await this.get("/books/api/v1/stats/sessions-by-day", { from, to });
    if (response.status === 403) {
      return null;
    }
    const body = (await this.json(response, "sessions-by-day")) as { results: BooksDay[] };
    return body.results;
  }

  /** Reader documents changed since `updatedAfter`, every page. */
  async documents(updatedAfter?: string): Promise<ReaderDocument[]> {
    return this.pages<ReaderDocument>("/api/v3/list/", updatedAfter);
  }

  /** Highlights changed since `updatedAfter`, deleted ones included, every page. */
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
      throw unavailable(response, path);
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

function unavailable(response: Response, path: string): ReadwiseUnavailable {
  const retry = Number(response.headers.get("retry-after"));
  return new ReadwiseUnavailable(
    `Readwise answered ${response.status} for ${path}`,
    Number.isFinite(retry) && retry > 0 ? retry : undefined,
  );
}
