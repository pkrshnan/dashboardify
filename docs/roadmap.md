# Roadmap

Goals, standing decisions, and the status board: what is built, what is next. How it fits
together is in [architecture.md](architecture.md). Last audited 2026-11-09 at PR #76.

## Goals

- One place your whole life runs through: health, schedule, tasks, lists, journal, mail and
  messages, readable and controllable on desktop and phone.
- Ask questions about all of it, mainly by voice through Siri, with cited answers.
- Your data lives in plain files you own (the Markdown vault). Server-only state lives in
  `DATA_PATH`.
- Claude for general questions today; everything can switch to local models. Journal and
  messages never leave the server.

Not goals: multiple users, a native app (the PWA and Siri cover it), replying to mail or messages,
Apple Reminders.

## Decisions

| Area | Decision |
| --- | --- |
| Hosting | One process on a Linux home server, reached over Tailscale. Compose lives in `pkrshnan/homeserver`. |
| Stack | Bun and TypeScript; Hono server, Preact web app |
| API | v1 protobuf services (AIP style) as REST under `/v1` and Connect RPC. Everything uses v1. |
| Storage | The vault is the source of truth. `settings.db` holds settings and sealed secrets. Caches can be deleted and rebuilt. |
| Vault sync | Obsidian Self-hosted LiveSync (CouchDB), mirrored to a plain folder by `livesync-bridge`. Backups are restic snapshots. |
| Calendar | One iCloud account over CalDAV, read and write, plus read-only ICS links ([calendar.md](calendar.md)) |
| Tasks | Every `- [ ]` line in the inbox note, and elsewhere those with a due date or id, so checklists in other notes stay notes. Details as sub-bullets ([fields.md](fields.md)); new tasks go to the inbox. |
| Health | Raw data off the Whoop strap through healthstrap, metrics computed here ([health-metrics.md](health-metrics.md)) |
| Runs | From the Strava API, polled; you record only the running part ([strava.md](strava.md)) |
| Design | Painted scenes by time of day under solid panels, dark mode only for now ([design/README.md](design/README.md)) |
| Delivery | Small stacked PRs, each passing `bun run check` with tests and doc updates, and showing proof that it works ([pull-requests.md](pull-requests.md)). A feature first gets a plan doc with a numbered PR list; UI waits for approved artboards. |

## Built

| Area | What works |
| --- | --- |
| Foundation | Strict TypeScript, Biome, CI, Dockerfile, a `demo` label that runs a PR on a temporary URL |
| Vault | Frontmatter, sections, `<!-- cc:name -->` blocks, atomic writes, one writer per file, time-zone-correct days |
| API | 14 v1 services; etags, update masks, `requestId` retries, pagination |
| Tasks | Full API (create, edit, delete, complete with recurrence, won't do, reopen, search) and Siri. On screen: what is late or due and today's reminders to tick on Today, and Tasks pinned at the top of Lists, where you can tick, untick, mark as won't do and add. |
| Capture | One box: a line becomes an event or a reminder, with the calendar guessed and the place looked up; Undo; Siri "Add to command center" |
| Calendar | iCloud sync every 2 min, ICS links every 15; today's events on a road, the week as blocks of hours, one day at a time on the phone; event panel edits and deletes; agenda block in the daily note |
| Settings | `settings.db`, hashed devices, sealed secrets, setup code, `bun run settings`, Settings page (General, Devices, Calendars, Notifications) |
| Notifications | Web Push reminders before timed events and at a task's due time, to the home screen app with it closed; on and off per device in Settings |
| Health | Sleep, sleep score, sleep stages, resting HR, HRV, breathing, skin temperature, strain, zones, training load, steps, calories, VO2max, recovery, workouts, walks, lifting sets, battery; daily summary in the note; recovery tuning |
| Activity page | Workouts and walks by week, month and 3 months; detail with HR and sets; reviews |
| Health page | A day stepper; recovery and strain, sleep with the night's stages, heart, vitals, then the day by the minute |
| Home screen | The day in words with four health numbers, today's events on a road, tasks, reminders and habits, then the week (tomorrow on the phone) |
| Journal | Typed and voice entries and the check-in on one page, transcribed and tidied on the server, with a 21:00 reminder |
| Messages | API and Siri only, no page yet |

## Next

| # | Work | State |
| --- | --- | --- |
| 1 | Navigation: router, modules, command bar, search, sidebar and tab bar | Building: N1, N2, N8 done; [navigation.md](navigation.md) |
| 2 | Tasks page and reminder editing | Page built: Tasks pinned in Lists. Editing waits for N7's task panel. |
| 3 | Lists (shopping): one note per list in `Lists/`, which tasks skip | Built: [lists.md](lists.md) |
| 4 | Journal page: the day's check-in, typed and voice entries, an evening reminder | Built: [journal.md](journal.md) |
| 5 | The rest of health: training load, calories, VO2max, sleep stages | Done: training load, calories (workouts included), VO2max, sleep stages fitted to lab nights and then to yours, awake decoded with the stages, home rows, workout calories and the Health page with the night view ([health-metrics.md](health-metrics.md), [design](design/README.md#health-page)). Next: what moved recovery, on that page. Fitness and biological age dropped: no reference data spans adult ages for South Asians. |
| 6 | Runs from Strava: split walk-run-walk outings, distance and pace | Built: [strava.md](strava.md) |
| 7 | "Log journal" Shortcut recipe | Not started |
| 8 | Home screen: unusual health rows first, a strain target from recovery, light mode | Not started |
| 9 | Recovery feedback, next steps ([health-feedback.md](health-feedback.md#next)) | Not started |
| 10 | Ask: vault index, model providers, a read-only agent with cited answers, Siri, MCP | Not started |
| 11 | Inbox: IMAP triage, daily messages digest | Not started |
| 12 | Local: Ollama guide, morning brief over ntfy | Not started |
| 13 | Habits: ticks in the daily note, auto habits from health and workouts, streaks that forgive one miss | Built: [habits.md](habits.md); "Mark habit" waits for the command bar |
| 14 | Fields: task and habit details as `key: value` sub-bullets, not emoji | Built: [fields.md](fields.md) |
| 15 | Lifting: log from the control centre with a suggestion for next time, look up an exercise, one note per exercise, weight and reps charts | Planned: [lifting.md](lifting.md) |
| 16 | Day trace: heart rate, steps and skin temperature over a day on the Health page | Built: [day-trace.md](day-trace.md) |
| 17 | Notifications: Web Push reminders 1 hour and 10 minutes before events, and at a task's due time | Built: [notifications.md](notifications.md); turn it on in Settings › Notifications |
| 18 | Scenery: painted scenes by time of day, a road for the day's events, a new font | Built: [scenery.md](scenery.md) |
| 19 | Readwise: minutes read in Books and highlights as day facts, so a Read habit ticks itself; a Books page with the year's books against its goal | Built: [readwise.md](readwise.md); connect with `bun run settings readwise connect`; the Books page |

## Open questions

- [ ] Which mail accounts (iCloud, Gmail, work)?
- [ ] Which local model fits the server?
- [ ] Capture "Dentist Friday" (no time) as an all-day event or a dated task?
- [ ] Time zone changes need a restart: acceptable, or pick them up live?
