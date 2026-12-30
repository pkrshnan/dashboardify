# Readwise plan

Minutes read from Readwise, so a Read habit ticks itself. Two new day facts for
[auto habits](habits.md#auto-ticks): `reading_min` and `highlights`. Status: built (RW1–RW4). Connect with `bun run settings readwise connect`, then set a habit's "Ticks itself from" to Minutes read.

## Goals

- `auto: reading_min ≥ 20` on a Read habit ticks it on days you read 20 minutes in Readwise.
- Books reading time and Reader articles both count.
- Nothing to do each day: the server polls.

Not goals: syncing highlights into the vault (Readwise's own Obsidian export does that),
writing to Readwise, a reading page.

## API or MCP

The REST APIs, with a personal access token. Readwise's MCP server (`mcp2.readwise.io/mcp`) signs
in with OAuth in a browser and is made for a chat client to call tools, not for a server to poll.
It wraps the same data, so it adds a dependency without adding a number. It stays the right way
to ask a model about your reading, later, through Ask (roadmap #10).

| Source | Endpoint | Gives |
| --- | --- | --- |
| Books | `GET /books/api/v1/stats/sessions-by-day?from=&to=` | Seconds read per day, every day, up to 366 days a call |
| Reader | `GET /api/v3/list/?updatedAfter=` | Each document's `reading_progress` (0–1) and `word_count`; no time |
| Highlights | `GET /api/v2/export/?updatedAfter=` | Every highlight with `highlighted_at` |

## Decisions

| Area | Decision |
| --- | --- |
| Account | One Readwise account. The token from readwise.io/access_token works for all three APIs. |
| Connect | CLI only, as Strava: `bun run settings readwise connect` takes the token, checks it with `GET /api/v2/auth/` (204), and seals it. `disconnect` deletes the row, and the server's next pass clears the cache; `status` prints the last sync. |
| Secrets | The token sealed in `settings.db` (`readwise_account`, one row), registered for `rotate-key`, `<set>` in `export`. Not in `.env`. |
| Sync | Every 30 min. Books: the last 3 days each pass, 400 days on the first. Reader and highlights: `updatedAfter` the last pass minus 10 min. Well under 20 requests a minute. A 429 waits its `Retry-After`. |
| Books minutes | `total_time_seconds / 60` for the day as Books reports it. A 403 (no Books on the account) skips Books quietly. |
| Reader minutes | Reader has no reading time, so each pass compares a document's progress with the last seen (or 0 for one first opened since the last pass): `(new − old) × word_count / 250` words a minute. It counts for the local day of `last_opened_at`. Progress going back (a reread from the top) counts nothing. Categories `article`, `email`, `rss`, `pdf`, `epub`; not `video`, `tweet`, `highlight`, `note`. The first pass only records progress, for documents touched in the last 30 days (the whole library could take many minutes at 20 requests a minute), so Reader minutes start from connecting. |
| `reading_min` | Books minutes plus Reader minutes, rounded. A Books session on an article you also read in Reader can count twice; rare enough to accept. Default rule `≥ 20`. |
| `highlights` | Highlights with `highlighted_at` on the day, any source, deleted ones left out. Default rule `≥ 1`. |
| Missing | With Readwise not connected, both facts are left out, so the day stays pending and never counts as missed. Once connected, a day with no reading is `0`. |
| Cache | `$DATA_PATH/readwise-cache.db`: `days (date, books_seconds, reader_words, update_ms)`, `documents (id, progress)`, `highlights (id, date)` and the passes' `cursors`. Disposable; deleting it means a resync and loses Reader minutes already counted. |
| Facts | `FactReader` keys its per-day cache on the day row's `update_time` alongside the files' mtimes. Today and the Habits page read facts on request, so a sync shows on the next load. |
| Day | Local dates from `vault.timeZone`; Books' dates are already local to the session. |
| Tests | `test/readwise/fake-readwise.ts` for the three APIs; no network. |

## Code

| File | Does |
| --- | --- |
| `src/readwise/account.ts` | `readwise_account` table and migration; seal and open the token |
| `src/readwise/client.ts` | Auth check, sessions by day, Reader list, highlight export, paging and 429s, over an injected `fetch` |
| `src/readwise/cache.ts` | `readwise-cache.db` |
| `src/readwise/sync.ts` | The 30-min loop, Reader progress deltas, touching changed dates |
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
