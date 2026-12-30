# Design

The home screen, Health and Activity pages and the rules every screen follows. Canvases: home
https://claude.ai/artifact/UfZhR2WaR4YVkhaPHHsVv3, capture and Settings
https://claude.ai/artifact/YNnwtKHE7AAzjLswS4JnSc, Activity
https://claude.ai/artifact/Dm3mFqJPttBWpS9VxeYPUD. `home-desktop.dc.html` (1440 wide) and
`home-phone.dc.html` (390 wide) here are references with made-up data, not shipped code.

| Desktop, Day | Desktop, Week |
|---|---|
| ![Desktop, Day view](images/desktop-day.png) | ![Desktop, Week view](images/desktop-week.png) |

| Phone, Day | Phone, Week |
|---|---|
| ![Phone, Day view](images/phone-day.png) | ![Phone, Week view](images/phone-week.png) |

## Home screen, top to bottom

1. **Focus**, over the painted scene ([scenery.md](../scenery.md)). The day in a few words with a
   line of detail; recovery, sleep, HRV and RHR in one small row, top right on desktop and under
   the words on the phone. Then today's timed events as stops on a road: across the scene on
   desktop (at most eight, then "5 more", which goes to the calendar), down the left side on the
   phone. The next event is the largest, with Join for a call and Map for a located place; past
   ones are dim. Tapping a calendar event opens the event panel. Pages are in the sidebar on
   desktop and the tab bar on the phone ([navigation.md](../navigation.md)).
   Under it, today's habits as chips: an outlined dot in the habit's colour, filled with the chip
   tinted once done ([Habits page](#habits-page)).
2. **Calendar and tasks.** Day/Week toggle; "Calendar synced 09:10" (orange past 15 min or on an
   account error).
   - **Day:** a timeline from an hour before now to 22:00 with a red now line. It shows at least
     eight hours and scrolls up to the day's first event or task, so a past task can still be
     ticked off. Short events take
     one line. Overlapping events sit side by side. Timed reminders (tasks with a due time) are
     dashed pills in a lane to the right. All-day events are slim bars in a row above the timeline. Tapping an event
     opens the event panel (view, Edit, Delete with one confirm); repeating and read-only events
     show why they can't be changed.
   - **Week:** desktop has seven columns with dated tasks on top; the phone has a day strip and
     that day's agenda. Events are filled markers, reminders hollow, all-day events hollow
     squares. Events show their location under the title, as plain text, and open the same
     event panel as the Day view.
   - **Capture box** under the heading: highlights the time, person and place as you type, shows
     Event or Reminder with the reason and a preview line (title, when, calendar button). A place
     line shows the match with "1 of 5". Return adds; the added line has Undo; `N` focuses it. A
     saving event is already on the timeline with a ring and "Saving to iCloud…".
   - **Tasks:** Overdue, Today, This week, Later, Someday; a side column on desktop, its own
     section on the phone.
3. **Health trends.** 2W/1M/3M/1Y; "Synced 14:02" and the strap's battery, orange past two hours.

## One home per item

- A time today → the timeline only. No time → the task list only. All-day events are not tasks.
- Overdue items: the task list, plus at most one mention in the sentence.
- Week shows dated tasks as hollow markers you can't tick; ticking is in the task list. Done ones
  stay, struck through, after the open ones. The Week view has no task list; the calendar takes
  the width.

## Health numbers

- **Rows:** fifteen. Heart: recovery, HRV, resting HR, VO2max. Sleep: score, time asleep, deep,
  REM. Activity: strain, steps, zone 2+, calories, training load. Vitals: breathing, skin
  temperature. A row without data (no profile weight, too few nights) shows "–" and no change.
- **Time basis:** snapshot metrics show this morning's value; cumulative ones (strain, steps,
  zone 2+, calories) show today so far with yesterday's total beside the change. Partial days
  never feed a comparison.
- **Change:** the 7-day mean against the 60 days before, as a percentage (skin temperature in
  °C). The range switch changes only the chart.
- **Colour:** green good, red bad, grey under half a standard deviation. Up is good for recovery,
  HRV, VO2max, sleep, deep, REM, steps and zone 2+; down for resting HR; strain, calories,
  training load, breathing and skin temperature are always grey.
- **Charts:** fixed y-range of baseline ± 3 SD, a band at ± 1 SD, the 7-day rolling mean, faint
  daily dots, weekly means for 1Y, a solid dot at today.
- **Order:** heart, sleep, activity, vitals, separated by space, not labels. Desktop has heart and
  sleep on the left, activity and vitals on the right; the phone lists them in one column.
- **Sleep rows** (score, time asleep, deep, REM) go to that night on the Health page. The
  "Health" heading links there too.

## Activity page

`#/activity`, from the sidebar or the Health heading. Week lists each day's sessions, Month is a calendar with a
chip per session, 3M is active minutes per week. A day, week or workout opens beside the list
(below it on the phone). Workouts are activity cyan, walks teal `#66D4CF`; an unsure workout has a
dashed outline and `?`, and only its detail asks "What was this?" ("It was lifting" or "Not a
workout"; others have "Not right?"). Dismissed ones stay greyed with Undo. The detail shows HR
every 15 s; for lifting each set is a band in its exercise's colour (paler for warm-ups). A row and
the detail show calories when the profile allows ("strain 9.6 · 667 kcal"). A Strava run shows
distance and pace before them, links to Strava, and its HR covers the walks
either side, shaded teal. A Running total joins the row above when the range has runs.

## Health page

`#/health`, with the same heading, range switch and sync labels as home. Under the title, a
stepper names the day ("‹ Today ›", "‹ Sun 15 Nov ›"); it steps a day each way, never past
today, and replaces the history entry, so Back leaves the page. The first section is what is
live: the night that ended that morning and the day since. Then Recovery and strain, Heart,
Sleep and Vitals, each a column of home's rows given the full width. The day is today unless
`?night=2026-11-12` names one. The night shows its times ("23:41–07:05"), time asleep
and score, then a hypnogram (awake, REM, light and deep lanes in shades of the sleep colour, hour
ticks in the server's time zone), the stage totals and "Estimated", plus "· unusual night" when
the stages look unlike yours. Every row and the range label are as of that day.

Under the night, in the same section and with no heading of its own, comes the day since
(canvas https://claude.ai/artifact/PshadTmZFoNAm9Uaxjg31Q): heart rate, steps and skin temperature, each its own
chart on a 00:00–24:00 axis (every 3 hours, 6 on the phone) under a hairline, with its latest
value (the total for steps) in large type at the right. Sleep, workouts and walks are shaded in
their colours and time not worn is hatched; workouts and sleep are named over heart rate on
desktop. Heart rate is a line over each minute's range, its grid the zone lines (bpm on the
left, Z1–Z5 on the right), the line in the zone's shade of heart: `#6E4A5C` below zone 1, then
`#9C5F7E`, `#CC6E9C`, `#FF7EB6`, `#FFA3CB`, `#FFD1E5`. Today ends at a red now line. Hovering
or dragging on any chart picks a minute: a line runs through all three, each value reads that
minute (heart rate with its zone, steps their 5 minutes) and each note gives the time and what
was happening ("08:05 · Lifting"). Leaving with the mouse goes back to the latest; a finger's
minute stays. The charts take only sideways drags, so the page still scrolls.

## Habits page

`#/habits`; canvas https://claude.ai/artifact/PQe6S6nfjyGt242ui4udNK. A row per habit: a 20 px
tick for today beside the name (22 px, 44 px to tap, on the phone), the schedule and what ticks
it, the streak in large type with the 30-day count under it, or this week as dots for a weekly
habit. To the right, a GitHub-style grid of 36 weeks (23 on the phone), Monday at the top: the
habit's colour when done, `#2A2A2E` when missed, an outline when not scheduled, a dashed outline
while its fact is pending, a ring on today. A weekly habit has one square per week, dashed
while this week is open; its next dot to fill is a ring in its colour. Narrow windows drop the
oldest weeks. On desktop a
square is a button that fixes its day; on the phone a habit's screen has this week's seven days
to tap. The selected habit's settings open beside the list when you click one, with × to close. A streak at risk is `warn` orange; a
paused habit's done squares are its colour at 40%.

## Lifting page

`#/lifting/<exercise>`; canvas https://claude.ai/artifact/XoFbk5bcjsHBkEcdTG4uTw. Exercises sit
under the day they were last done, each with its working sets ("80 lb, 3x10") and a green ↑ when
it beat the session before; a search box filters by name and alias. An exercise shows Next time
in a `fill` box (the rep range is a quiet link that opens three number boxes), the last session
as chips (warm-ups in `text-3`) with est. 1RM, rest and peak HR, then the weight chart (top
weight as steps in fitness cyan, est. 1RM dashed, a filled dot where the heaviest was first
lifted) beside reps at the top weight (bars in three shades of cyan by weight, a divider where it
rose), records and the history table. The phone drops Rest and Peak HR from the table.

`#/lifting/log` is today's workout. Desktop lists today's exercises (× removes one) over "Add an
exercise" and "Usually next" (the rest of the session the open one was last in); the open
exercise shows next time and a row per set: its number (tap for W), weight and reps steppers, and
×. The phone puts today's exercises in a sideways bar (long-press for "Remove from workout"),
swipes a set left to delete it, and has no ×. Every change is saved at once; removing offers Undo.

## Look

Dark mode only (`color-scheme: dark`). The neutrals and the accent come from the time of day's
scene ([scenery.md](../scenery.md)); `web/lib/scene.ts` holds them. Night is shown here. Past items dim by colour and
fill alpha, never opacity. Today groups with hairlines and space; on every other page the
title sits on the scene and each section is a solid panel. On a panel, inputs, selected rows and
boxes are the page colour, so they read as cut out of it.
No explanatory labels.

| Neutral | Hex | Use |
|---|---|---|
| background | `#0E1539` | page |
| text | `#FDF6EA` | primary text |
| text-2 | `#A4AFDF` | labels, past titles |
| text-3 | `#929CCC` | dimmest text allowed |
| panel | `#1A2247` | the panels on every page but Today |
| fill | `#1A2247` | segmented track, capture box, buttons; the background colour on a panel |
| line-2 | `#2A3259` | dividers, hour lines |
| line-3 | `#394169` | button outlines, reminder guides |
| control | `#434C74` | selected segment, checkbox rings; never text |
| accent | `#FFD98F` | the next event, the current page |

| Status (never a category) | Hex | Use |
|---|---|---|
| good | `#30D158` | recovery 67–100, good change |
| caution | `#FFD60A` | recovery 34–66 |
| bad | `#FF8881` | recovery 0–33, bad change |
| now | `#FF453A` | the now line; never text |
| warn | `#FF9F0A` | overdue, stale sync |

| Calendar category | Hex | | Health group | Hex |
|---|---|---|---|---|
| work | `#3395FF` | | heart | `#FF7EB6` |
| fitness | `#40C8E0` | | sleep | `#7D7AFF` |
| personal | `#BF5AF2` | | activity | `#64D2FF` |
| relationships | `#FF375F` | | vitals | `#AC8E68` |
| family | `#7F7DF5` | | | |
| focus | `#8E8E93` | | | |

The numbers at the top of Today have no colour; their change and colour are in the health trends.

**Controls:** segmented controls on `fill` with a `control` selected segment; dropdowns are
`PickMenu` (a `fill` pill and a menu with a tick by the current choice), never a bare `<select>`; checkboxes are
1.5 px `control` rings that fill when done; touch targets 44 px on the phone; task rows are the
hit area.

**Type:** Atkinson Hyperlegible Next, bundled in `web/fonts/` so every device matches, with tabular
figures. Every size is a `--type-*` token in `web/styles.css` (a test rejects raw pixels); the
phone changes the token, not the element. The viewport's `maximum-scale=1` stops iOS Safari
zooming into text boxes under 16 px; pinch zoom still works.

| Token | Desktop | Phone | Use |
|---|---|---|---|
| caption | 11 | 11 | hour labels, axis ticks, chips, tab bar |
| footnote | 13 | 12 | metadata, notes, group labels, small buttons |
| body | 15 | 14 | rows, inputs and their placeholders, buttons |
| headline | 17 | 16 | group headings, units beside big numbers |
| title | 22 | 18 | section headings, the next event, dialogs |
| large | 28 | 30 | page titles |
| display | 34 | 22 | health and activity numbers |
| hero | 48 | 30 | the words at the top of Today |

Weight 700 for hero, large and display. Formats: "3 Nov", 24-hour times, "7h 12m",
"3d late".

**iPhone:** the page should feel like an installed app. Taps don't flash grey or double-tap zoom;
pressed buttons and tabs dim to 55%. Full-height views use `100dvh`, so Safari's bars don't cut
them off. Padding clears every safe-area inset, the notch side in landscape too. Lists and menus
that scroll inside the page stop at their ends (`overscroll-behavior: contain`) instead of
scrolling the page behind; the page itself keeps iOS's bounce. Tabs, tap-to-top and the keyboard
are in [navigation.md](../navigation.md#look). Phone numbers aren't turned into links. Safari 26
ignores `theme-color` and tints its bars from the page background, which is already `background`.

## Not done yet

Health rows outside their band first; a strain target from recovery; light mode.
