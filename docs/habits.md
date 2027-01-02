# Habits plan

Things you mean to do regularly (meditate, read, floss, lift three times a week, 8,000 steps) and
a record of whether you did. Look: [design/README.md](design/README.md#habits-page).
Status: built (HB1–HB7): Habits.md, ticks, streaks, day facts, HabitService, Siri
([shortcuts/did-habit.md](../shortcuts/did-habit.md)), the Habits page and Today's list.

## Goals

- Tick a habit in one tap from Today or the phone, or by Siri ("I meditated").
- Habits the server already has data for tick themselves: steps, workouts, lights out, journal,
  check-in.
- See how a habit is going over weeks, not just whether one streak survived.
- The record is plain notes you can read and edit in Obsidian.

Not goals: reminders or notifications (that's Tasks), counts and quantities ("8 glasses"),
badges or scores, habits to quit with a relapse counter (a daily "No alcohol" covers it).

## Habits are not tasks

A recurring task (`🔁 every day`) is something to get done: missing it leaves it overdue and
it nags. A habit is a record per day: missing one is just a gap, and the history is the point.
So habits never write `- [ ]` lines, never appear in Tasks, and Tasks aren't converted.

## Decisions

| Area | Decision |
| --- | --- |
| Definitions | One note, `Habits.md` at the vault root. Each habit is a plain `- ` line (never a checkbox), `Name <!-- id:… -->`, with its details as sub-bullets ([fields.md](fields.md)). Other lines are left alone. |
| Ids | Written by the server when the page creates a habit, so renaming it in Obsidian keeps its history. A hand-typed line without one is named by its slug. |
| Colour | `colour: FFB77A`, one of seven from the design palette; without one, the next unused |
| Start | `since: YYYY-MM-DD`, written when the page creates a habit, so earlier days aren't misses. A tick before it moves the start back; without one, its first tick. |
| Schedules | `daily`, `N a week` (Monday–Sunday weeks), or weekdays (`Mon Wed Fri`). No "every N days". |
| Done | The daily note's `habits:` frontmatter, a list of ids: `habits: [meditate, floss]`. A plain list shows as chips in Obsidian's Properties. The server owns only this key. |
| Auto habits | `auto: <fact> <op> <value>`: one comparison against one of the day's facts ([below](#auto-ticks)). No code per habit. Computed on read, never written to `habits:`, so a health sync doesn't rewrite every note. Ticking one by hand (strap off) writes it to `habits:` like any other. |
| Day | The server's time zone. Until 04:00, Today and Siri tick the day before, so "read" at 00:40 counts for the evening it was. The Habits page's grid can fix any past day. |
| Streaks | Daily and weekday habits: consecutive scheduled days done; today unticked doesn't break it, and one missed day is forgiven but two in a row end it ("never miss twice"). `N a week`: consecutive weeks met; the current week counts once met. |
| Rate | Days done of those scheduled in the last 30 (weeks met of the last 4 for `N a week`), shown beside the streak, so one miss doesn't erase a month. |
| Pause | `status: paused`: off Today, greyed on the page with no streak. Nothing records when a pause began, so days while paused count as misses once it resumes. `status: archived` hides it but keeps history. Deleting is done in Obsidian. |
| History | Read from the daily notes of the last 400 days, cached per note by mtime. A streak stops there. |
| Concurrency | Marks go through `Vault.update` on the daily note, one writer per file. Marking is idempotent (`done: true` twice is one id), so no etag. `Habits.md` edits carry its etag; a stale one is `409`. |

## Vault format

```markdown
# Habits

- Meditate <!-- id:meditate -->
	- schedule: daily
	- since: 2026-06-01
- Lift <!-- id:lift -->
	- schedule: 3 a week
	- auto: lifting
	- colour: FFB77A
- Lights out <!-- id:lights-out -->
	- schedule: Sun Mon Tue Wed Thu
	- auto: lights_out ≤ 23:30
- Read <!-- id:read -->
	- schedule: daily
	- status: paused
```

```yaml
# Daily/2026/2026-11-12.md
habits: [meditate, read]
```

## Auto ticks

`FactReader` in `src/habits/facts.ts` reads a day's note, the next morning's, and the derived
`days`, `nights` and `workouts` rows once, keeps the facts until one of those files changes, and
returns named values. A habit's rule compares one of them: `≥` or `≤` (`>=`, `<=` also
read), against a number, minutes or a time. A bare fact (`auto lifting`) uses its default. A
registry lists each fact's label, kind, day and default; the page's "Ticks itself from" menu and
`ListHabitFacts` come from it. A new source is one fact, not a new resolver.

| Fact | Kind | From | Default |
| --- | --- | --- | --- |
| `steps` | count | `steps` | `≥ 8000` |
| `active_kcal` | kcal | `active_kcal` | `≥ 500` |
| `strain` | number | `strain` | `≥ 12` |
| `zone2_min` | minutes | `days/`, zone 2 and up | `≥ 30` |
| `lifting`, `running`, `volleyball`, `walking`, `workouts` | count | workouts after reviews (an unsure one waits for its review); `workouts` is any kind. Sets logged under `## Workouts` count as a lift even when the strap found no workout | `≥ 1` |
| `lights_out` | time, night | the night's `bed_ts`, the start of the sleep window: lying down and still, not sleep onset, so a slow night doesn't break it | `≤ 23:30` |
| `asleep_min` | minutes, night | `tst_min` | `≥ 420` |
| `journal` | count | entries under `## Journal` | `≥ 1` |
| `feel` | 1–5 | the check-in | `≥ 1` (checked in at all) |
| `reading_min` | minutes | Readwise Books' time read that day ([readwise.md](readwise.md)) | `≥ 20` |
| `highlights` | count | Readwise highlights taken that day | `≥ 1` |

- **Night facts** count for the evening the night started, so Wednesday's square is Wednesday
  night, read from Thursday's note.
- **Times** compare on a clock that starts at noon, so 00:20 is later than 23:30.
- **Missing isn't missed.** A fact not in yet (or from Readwise before it is connected) (tonight's lights out, today's steps before the
  day ends) leaves the day pending: no tick, no miss, the streak waits. Today's cumulative facts
  can tick early (8,000 steps by 15:00) but never untick.
- **A changed rule rewrites the past.** Auto ticks are computed, so raising `steps` to 10,000
  changes old squares; days ticked by hand stay ticked.
- **Out of scope:** compound rules ("lifting and 45 minutes"). Add a fact (`lifting_min`)
  instead of a rule language.

## API

`proto/dashboardify/v1/habit.proto`, `HabitService`; paths in [api.md](api.md#habits).
`ListHabits` and `GetHabit` give each habit's progress as of a day, `ListHabitDays` how each day
went for the grid, `MarkHabit` ticks a day by hand, and `ListHabitFacts` lists the facts. Create
is safe to retry: a habit with the same name is returned. `VoiceService/TickHabit` takes `text`
("I meditated"), finds the habit whose every word was said, whatever the ending, ticks it (the
day before for "yesterday" or "last night"), and speaks the streak ("Ticked Meditate. 12 days.").
`Home` gains today's due habits, so Today needs no second call.

## Web

A `habits` module at `#/habits/<habit>` (`new` for a new one), sidebar group 2, a phone tab,
keys `g b`. Look: [design/README.md](design/README.md#habits-page).

- **This week:** a panel with a row per habit: its name, then its cadence and source ("Sun–Thu ·
  by 23:30", or "2 of 3 · Lifting" for `N a week`), then a dot per day, Monday first. Filled in the
  habit's colour when done, a coloured ring when not, a grey ring when not scheduled or still to
  come, dashed while its fact is pending, and an outer ring on today. Tapping a day up to today
  ticks or unticks it, on the phone too.
- **History:** a panel per habit with its streak, the 30-day count (orange "Missed yesterday" when
  today decides it) and a GitHub-style grid of the last 36 weeks (23 on the phone), Monday at the
  top; a narrow panel drops the oldest. Squares: the habit's colour when done, grey when missed,
  outlined when not scheduled, a ring on today. On desktop a square is a button that fixes its day;
  on the phone it only shows. A `N a week` habit has one bar per week instead, its colour once the
  week is met, grey when it wasn't, dashed while this week is open. A week partly done is hatched
  in the colour from the bottom, as high as the share done (2 of 3 fills two thirds). It only shows.
- Clicking a habit's name opens its settings beside the histories (under 1400 px wide, beside This
  week with the histories below; under 960, below This week); clicking it again, ×, or Escape closes them. The settings: name,
  "How often" (Every day, Weekly with − and +, Set days with seven day buttons), "Ticks itself
  from", colour, Pause, Archive. "+ New habit" opens the same form empty; adding one says "Added
  Stretch." and clears it for the next.
- Phone: the same panels in one column. A habit's name opens its own screen, with this week's seven
  days as large buttons over the settings; "+" opens a New habit screen with the same fields.
  "Ticks itself from" opens its list within the page there, so it scrolls with the page.
- Today: a list, a row per habit due today or done; tap ticks or
  unticks it for the habit day. Auto ones tick themselves. A weekly habit already met is left off.
- Command bar: "Mark habit" once the command bar's commands land (navigation.md, N4).

## Build plan

| # | PR | Scope | Tests |
| --- | --- | --- | --- |
| HB1 | Habit notes | `src/habits/`: parse and write `Habits.md`, schedules, `habits:` in daily notes, the 04:00 rule; vault-format.md | Round trip keeps other lines; slug without an id; rename keeps id; mark is idempotent; 00:40 ticks yesterday |
| HB2 | Streaks | Streak, rate, weekly counts, pending days; the mtime cache | Never-miss-twice; weekday and `N a week` edges; paused days; pending doesn't break; DST week |
| HB3 | Day facts | `facts.ts`: `dayFacts`, the registry, parsing and checking `auto` rules; auto ticks in streaks | Each fact from a fixture day; night facts read the next note; 00:20 later than 23:30; missing is pending; bare fact uses its default |
| HB4 | HabitService | `habit.proto`, `src/server/api/habits.ts`, REST bindings, api.md | Each method; facts list; stale `Habits.md` etag `409`; unknown habit `404`; `requestId` retry |
| HB5 | Siri | `VoiceService.TickHabit`, `shortcuts/did-habit.md` | Fuzzy name, unknown habit, spoken streak |
| HB6 | Habits page | `web/modules/habits.tsx`, `web/api.ts`, styles, demo habits | Grid cells per cadence, the week's dots, fix a past day, cadence form; the module in the nav; Return in the new-habit form in real Firefox |
| HB7 | Today row | Home's due habits (`HabitProgress` shared with the service), Today's list | Tick, auto habit, done state |

## Open questions

- [ ] Counted habits ("8 glasses") as `habits:` map entries, or keep them out?
- [ ] Is 04:00 right for the day's end, or should it follow last night's sleep onset?
- [ ] Should Today's focus sentence mention a streak at risk ("Read: miss today and it ends")?
