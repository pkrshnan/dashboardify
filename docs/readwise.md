# Readwise plan

Minutes read in Readwise Books, so a Read habit ticks itself. Two new day facts for
[auto habits](habits.md#auto-ticks): `reading_min` and `highlights`. Status: built (RW1–RW6). Connect with `bun run settings readwise connect`, then set a habit's "Ticks itself from" to Minutes read.

## Goals

- `auto: reading_min ≥ 20` on a Read habit ticks it on days you read 20 minutes in Books.
- Nothing to do each day: the server polls.
- A Books page: books finished this year against the year's goal, what you are reading now, and
  books finished by month.

Not goals: syncing highlights into the vault (Readwise's own Obsidian export does that),
writing to Readwise, marking books finished here (do it in the Books app), Reader (not used; it has no reading time, only progress).

## API or MCP

The REST APIs, with a personal access token. Readwise's MCP server (`mcp2.readwise.io/mcp`) signs
in with OAuth in a browser and is made for a chat client to call tools, not for a server to poll.
It wraps the same data, so it adds a dependency without adding a number. It stays the right way
to ask a model about your reading, later, through Ask (roadmap #10).

| Source | Endpoint | Gives |
| --- | --- | --- |
| Books | `GET /books/api/v1/stats/sessions-by-day?from=&to=` | Seconds read per day, every day, up to 366 days a call |
| Highlights | `GET /api/v2/export/?updatedAfter=` | Every highlight with `highlighted_at` |
| Shelf | `GET /books/api/v1/books?updated_after=` | Each book's `status`, `progress`, `started_reading_at`, `finished_reading_at`, cover |
| Goal | `GET /books/api/v1/stats/summary?period=year&year=` | `target_books_read`, the goal you set in Books; read-only |

## Decisions

| Area | Decision |
| --- | --- |
| Account | One Readwise account. The token from readwise.io/access_token works for Books and highlights alike. |
| Connect | CLI only, as Strava: `bun run settings readwise connect` takes the token, checks it with `GET /api/v2/auth/` (204), and seals it. `disconnect` deletes the row, and the server's next pass clears the cache. `status` prints the last sync, the last error and what is cached; `sync` runs one pass now and prints the same. |
| Secrets | The token sealed in `settings.db` (`readwise_account`, one row), registered for `rotate-key`, `<set>` in `export`. Not in `.env`. |
| Sync | Every 30 min, checked each minute, so connecting syncs within a minute. The shelf, Books days and highlights each run even if another fails; the first error is kept for `status` until a pass works. Books: the last 3 days each pass, 400 days on the first. Highlights: `updatedAfter` the last pass minus 10 min. A few requests a pass, well under the limits. A 429 waits its `Retry-After`. |
| `reading_min` | `total_time_seconds / 60` for the day as Books reports it, rounded. A 403 (no Books on the account) skips Books quietly. Default rule `≥ 20`. |
| `highlights` | Highlights with `highlighted_at` on the day, any source, deleted ones left out. Default rule `≥ 1`. |
| Missing | With Readwise not connected, both facts are left out, so the day stays pending and never counts as missed. Once connected, a day with no reading is `0`. |
| Cache | `$DATA_PATH/readwise-cache.db`: `days (date, books_seconds, update_ms)`, `highlights (id, date)`, `books (id, title, author, status, progress, started, finished, cover_url)`, `goals (year, books)` and the passes' `cursors`. Disposable; deleting it means a resync. |
| Facts | `FactReader` keys its per-day cache on the day row's `update_ms` alongside the files' mtimes. Today and the Habits page read facts on request, so a sync shows on the next load. |
| Shelf | Each pass asks for books changed since the last, all of them on the first. A `deleted` book is dropped. A book counts for the year of its local `finished_reading_at` while its status is `finished`, or of `status_changed_at` when Books has no finish date. |
| Goal | This year's `target_books_read` each pass. Readwise answers 400 for a year still to come, so 2027's goal shows from the first pass on 1 Jan. None set: the page shows the count alone. |
| Day | Local dates from `vault.timeZone`; Books' dates are already local to the session. |
| Tests | `test/readwise/fake-readwise.ts` for both APIs; no network. |

## Code

| File | Does |
| --- | --- |
| `src/readwise/account.ts` | `readwise_account` table and migration; seal and open the token |
| `src/readwise/client.ts` | Auth check, sessions by day, highlight export, paging and 429s, over an injected `fetch` |
| `src/readwise/cache.ts` | `readwise-cache.db` |
| `src/readwise/sync.ts` | The 30-min loop |
| `src/habits/facts.ts` | `reading_min` and `highlights` in the registry and `factsFrom`; `FactReader` takes a `ReadingSource` |
| `scripts/settings.ts` | `readwise connect`, `disconnect`, `status` |
| `proto/dashboardify/v1/reading.proto`, `src/server/api/reading.ts` | `ReadingService.GetReadingYear` |
| `web/modules/books.tsx` | The Books page |

## Books page

`#/books/<year>`, this year without one; sidebar group 2 after Habits, More on the phone, keys
`g r`. The words at the top: "9 of 24 books in 2026." with a goal, "9 books in 2026." without, and
"No books yet in 2027." before the first. "‹ 2026 ›" beside them steps a year each way, never past
this one, and replaces the history entry, so Back leaves the page.

- **Finished** (two columns): the count in large type with "of 24", a bar filled to the share of
  the goal, then a row per book, latest first: cover, title, author, and the day finished ("3 Nov").
- Beside it, stacked (first on the phone):
- **Reading now** (this year only): a row per book with its cover, title, author and a progress bar
  with the percentage.
- **Books by month:** a bar per month for the books finished in it, with the count above; months
  still to come are `line-2`. Under it, "42h 10m timed in the Books app, over 60 days": only
  reading Books timed, so a book read elsewhere adds nothing.

Not connected: one line, "Readwise isn't connected."

## PRs

| # | Does |
| --- | --- |
| RW1 | This plan; roadmap row |
| RW2 | `readwise_account`, the client, and the CLI commands |
| RW3 | Cache and sync loop, started in `main.ts` |
| RW4 | The two facts, in "Ticks itself from" and `ListHabitFacts`; habits.md's fact table; a Read habit in the demo |
| RW5 | The shelf and goal in the sync and cache; `ReadingService`; api.md; demo books |
| RW6 | The Books page |

## Open questions

- [ ] Show today's minutes on the Read habit's row (needs an artboard first)?
