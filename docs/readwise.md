# Readwise plan

Minutes read in Readwise Books, so a Read habit ticks itself. Two new day facts for
[auto habits](habits.md#auto-ticks): `reading_min` and `highlights`. Status: built (RW1–RW4). Connect with `bun run settings readwise connect`, then set a habit's "Ticks itself from" to Minutes read.

## Goals

- `auto: reading_min ≥ 20` on a Read habit ticks it on days you read 20 minutes in Books.
- Nothing to do each day: the server polls.

Not goals: syncing highlights into the vault (Readwise's own Obsidian export does that),
writing to Readwise, a reading page, Reader (not used; it has no reading time, only progress).

## API or MCP

The REST APIs, with a personal access token. Readwise's MCP server (`mcp2.readwise.io/mcp`) signs
in with OAuth in a browser and is made for a chat client to call tools, not for a server to poll.
It wraps the same data, so it adds a dependency without adding a number. It stays the right way
to ask a model about your reading, later, through Ask (roadmap #10).

| Source | Endpoint | Gives |
| --- | --- | --- |
| Books | `GET /books/api/v1/stats/sessions-by-day?from=&to=` | Seconds read per day, every day, up to 366 days a call |
| Highlights | `GET /api/v2/export/?updatedAfter=` | Every highlight with `highlighted_at` |

## Decisions

| Area | Decision |
| --- | --- |
| Account | One Readwise account. The token from readwise.io/access_token works for Books and highlights alike. |
| Connect | CLI only, as Strava: `bun run settings readwise connect` takes the token, checks it with `GET /api/v2/auth/` (204), and seals it. `disconnect` deletes the row, and the server's next pass clears the cache; `status` prints the last sync. |
| Secrets | The token sealed in `settings.db` (`readwise_account`, one row), registered for `rotate-key`, `<set>` in `export`. Not in `.env`. |
| Sync | Every 30 min. Books: the last 3 days each pass, 400 days on the first. Highlights: `updatedAfter` the last pass minus 10 min. A few requests a pass, well under the limits. A 429 waits its `Retry-After`. |
| `reading_min` | `total_time_seconds / 60` for the day as Books reports it, rounded. A 403 (no Books on the account) skips Books quietly. Default rule `≥ 20`. |
| `highlights` | Highlights with `highlighted_at` on the day, any source, deleted ones left out. Default rule `≥ 1`. |
| Missing | With Readwise not connected, both facts are left out, so the day stays pending and never counts as missed. Once connected, a day with no reading is `0`. |
| Cache | `$DATA_PATH/readwise-cache.db`: `days (date, books_seconds, update_ms)`, `highlights (id, date)` and the passes' `cursors`. Disposable; deleting it means a resync. |
| Facts | `FactReader` keys its per-day cache on the day row's `update_ms` alongside the files' mtimes. Today and the Habits page read facts on request, so a sync shows on the next load. |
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

## PRs

| # | Does |
| --- | --- |
| RW1 | This plan; roadmap row |
| RW2 | `readwise_account`, the client, and the CLI commands |
| RW3 | Cache and sync loop, started in `main.ts` |
| RW4 | The two facts, in "Ticks itself from" and `ListHabitFacts`; habits.md's fact table; a Read habit in the demo |

## Open questions

- [ ] Show today's minutes on the Read habit's row (needs an artboard first)?
