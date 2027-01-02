# Design

The pages and the rules every screen follows. Mockups, page "All screens (current)":
https://claude.ai/artifact/DH3HSoPH5FvQd7ZjZc2SGZ. The pictures are the demo with made-up data at
09:12; the scene and its colours change with the time of day ([scenery.md](../scenery.md)).
[development.md](../development.md#design-pictures) says how to take them again.

| Today | Week |
|---|---|
| ![Today on desktop](images/desktop-today.png) | ![The week on desktop](images/desktop-week.png) |

| Phone, Today | Phone, a day | Half a laptop's screen |
|---|---|---|
| ![Today on the phone](images/phone-today.png) | ![A day on the phone](images/phone-day.png) | ![Today in a narrow window](images/narrow-today.png) |

| Afternoon | Evening | Night |
|---|---|---|
| ![Today in the afternoon](images/afternoon.png) | ![Today in the evening](images/evening.png) | ![Today at night](images/night.png) |

| Habits | Health |
|---|---|
| ![Habits](images/desktop-habits.png) | ![Health](images/desktop-health.png) |

## Window sizes

| Size | Width | Layout |
|---|---|---|
| Phone | under 640 px, or a phone on its side | One column, the tab bar, a day at a time |
| Narrow | 640–959 px, such as half a laptop's screen | The sidebar at 150 px, panels two across, four stops on the road, the week scrolls sideways |
| Desktop | 960 px and up | The sidebar at 220 px (180 under 1200), panels three across |

`web/lib/use-media.ts` and `web/styles.css` hold the same widths. No page is ever wider than the
window: a page that is hides the phone's tab bar.

## Today, top to bottom

1. **Words, numbers and road**, over the painted scene ([scenery.md](../scenery.md)). The day in a
   few words with a line of detail; recovery, sleep, HRV and RHR, top right on desktop and large
   over their labels on the phone. "Synced 09:00 · Strap 64%" is under them (under the capture box
   on the phone), orange past two hours or on a low battery. Then today's timed events as stops
   on a road: across the scene on desktop (at most eight, then "5 more", which goes to the week),
   down the left side on the phone. The next event is the largest, with Join for a call and Map for
   a located place; past ones are dim. Tapping a calendar event opens the event panel (view, Edit,
   Delete with one confirm); repeating and read-only events show why they can't be changed.
2. **Tally**, on the phone: "6 tasks, 1 late" and "Habits 1 of 5".
3. **Capture box:** highlights the time, person and place as you type, shows Event or Reminder with
   the reason and a preview line (title, when, calendar button). A place line shows the match with
   "1 of 5". Return adds; the added line has Undo; `N` focuses it. A saving event is on the road at
   once. Under it, only when the calendars are over 15 min behind or an account has an error, a
   line says so.
4. **Tasks, Reminders and Habits**, a panel each. Tasks: what is late or due, then "3 more".
   Reminders: today's all-day events and timed tasks. Hovering a task shows "Won't do" right of
   it, and a touch screen swipes it left instead: the task leaves, and a line names it with Undo. Habits: a
   row each, with a ring in the habit's colour that fills when done, and "ticks itself" for those
   that do.
5. **This week** on desktop: the [week](#week) from today. On the phone, **Tomorrow**: its events,
   each with a bar in its calendar's colour, then its reminders, outlined, and "See the day".

## Week

`#/week`. Seven days from today as columns of hours, 07:00 to 22:00, today outlined with a line for
now. Events are solid blocks in their calendar's colour; timed reminders are outlined pills; all-day
events and dated tasks sit on top. Overlapping events sit side by side. An event opens its panel;
nothing here can be ticked. The phone shows one day (`?day=2026-11-03`) with Back and Next day, and
no week.

## One home per item

- A time today → the road for an event, Reminders for a task. No time → Tasks only. All-day events
  are not tasks.
- Overdue items: Tasks, plus at most one mention in the words at the top of Today.
- The week shows tasks but can't tick them. Done ones stay, struck through; ones you won't do
  leave.

## Health numbers

- **Where:** the Health page has recovery, strain, training load, calories, HRV, resting HR, VO2max,
  sleep score, time asleep, deep, REM, breathing and skin temperature. Activity has strain, steps and
  zone 2. A number without data (no profile weight, too few nights) shows "–" and no change.
- **Time basis:** snapshot metrics show this morning's value; cumulative ones (strain, steps,
  zone 2+, calories) show today so far with yesterday's total beside the change. Partial days
  never feed a comparison.
- **Change:** the 7-day mean against the 60 days before, as a percentage (skin temperature in
  °C). The range switch changes only the chart.
- **Colour:** green good, red bad, grey under half a standard deviation. Up is good for recovery,
  HRV, VO2max, sleep, deep, REM, steps and zone 2+; down for resting HR; strain, calories,
  training load, breathing and skin temperature are always grey.
- **Charts:** a line over a tinted fill, your usual range (± 1 SD) as a band, weekly means for 1Y, a
  dot at the latest value, and the dates under it.

## Activity page

`#/activity`, from the sidebar. Strain and steps today open the page, each with its last seven days
as bars, beside this week's zone 2 minutes against 150. Then "Recent": Week lists each day's sessions, Month is a calendar with a
chip per session, 3M is active minutes per week. A day, week or workout opens beside the list
(below it on the phone). Workouts are the accent, walks green `#8FDCC3`; an unsure workout has a
dashed outline and `?`, and only its detail asks "What was this?" ("It was lifting" or "Not a
workout"; others have "Not right?"). Dismissed ones stay greyed with Undo. The detail shows HR
every 15 s; for lifting each set is a band in its exercise's colour (paler for warm-ups). A row and
the detail show calories when the profile allows ("strain 9.6 · 667 kcal"). A Strava run shows
distance and pace before them, links to Strava, and its HR covers the walks
either side, shaded green. A Running total joins the row above when the range has runs.

## Health page

`#/health`. The title says how recovery is, and what is off your usual. Beside it a stepper names
the day ("‹ Today ›", "‹ Sun 15 Nov ›"); it steps a day each way, never past today, and replaces the
history entry, so Back leaves the page. Under that are the range (2W, 1M, 3M, 1Y) and the sync
labels. The day is today unless `?night=2026-11-12` names one, and everything is as of that day.

The panels are grouped under headings: Recovery and strain, Sleep, Heart, Vitals, Through the day.
Each metric is a panel with its number, what is usual and its chart. Sleep starts with last night's
stage totals and the night itself: its times ("23:41–07:05"), time asleep and score, then a
hypnogram (awake, REM, light and deep lanes, hour ticks in the server's time zone), the stage
totals and "Estimated", plus "· unusual night" when the stages look unlike yours.

Through the day ([day-trace.md](../day-trace.md)): heart rate, steps and skin temperature, each its own
chart on a 00:00–24:00 axis (every 3 hours, 6 on the phone) under a hairline, with its latest
value (the total for steps) in large type at the right. Sleep, workouts and walks are shaded in
their colours and time not worn is hatched; workouts and sleep are named over heart rate on
desktop. Heart rate is a line over each minute's range, its grid the zone lines (bpm on the
left, Z1–Z5 on the right), the line in the zone's colour: `#9D92C4` below zone 1, then
`#B9A5F5`, `#F090B8`, `#FFB08F`, `#FFC98F`, `#FFE3A8`. Today ends at a red now line. Hovering
or dragging on any chart picks a minute: a line runs through all three, each value reads that
minute (heart rate with its zone, steps their 5 minutes) and each note gives the time and what
was happening ("08:05 · Lifting"). Leaving with the mouse goes back to the latest; a finger's
minute stays. The charts take only sideways drags, so the page still scrolls.

## Habits page

`#/habits`. "This week" is a panel with a row per habit and seven 18 px dots, Monday first, each in
a 28 by 44 px slot to tap. Beside it (below it on the phone), a panel per habit: the streak in
large type, the 30-day count, and a GitHub-style grid with Monday at the top. A square is the
habit's colour when done, `line-2` when missed, an outline when not scheduled, a dashed outline
while its fact is pending, with a ring on today. A weekly habit has a bar per week, hatched
from the bottom by the share done when the week isn't met. A streak at
risk is `warn` orange; a paused habit's done days are its colour at 40%. Settings open in a panel
of their own, with × to close. What each part does: [habits.md](../habits.md#web).

## Books page

`#/books/<year>`, with the Health page's stepper for the year ("‹ 2026 ›"). Finished spans two columns: the count in display type with "of 24", an `accent`
bar on `fill` for the share of the goal, then a row per book with a 36 by 54 px cover, title, author
and the day finished. Beside it, Reading now (a progress bar under each book) above Books by
month (a bar per month with its count, `accent` up to this month, `line-2` after, and the time Books
timed under it). On the phone Reading now and Books by month come first. What each part does:
[readwise.md](../readwise.md#books-page).

## Lifting page

`#/lifting/<exercise>`. A panel lists the exercises under the day they were last done, each with its
last top weight, over a search box that matches names and aliases. The open exercise starts with
Next time: the weight in large type, the reps, why, and the rep range as a quiet link that opens
three number boxes. Beside it is the last session set by set, with a green ↑ when it beat the one
before, rest and peak HR; under both, the estimated one-rep max. Then a panel each for Progress
(top weight as steps in green with est. 1RM dashed, beside reps at the top weight as bars in green,
purple and orange by weight), records and the history table. The phone drops Rest and Peak HR from
the table.

`#/lifting/log` is today's workout. Desktop lists today's exercises (× removes one) over "Add an
exercise" and "Usually next" (the rest of the session the open one was last in); the open
exercise shows next time and a row per set: its number (tap for W), weight and reps steppers, and
×. The phone puts today's exercises in a sideways bar (long-press for "Remove from workout"),
swipes a set left to delete it, and has no ×. Every change is saved at once; removing offers Undo.

## Journal page

`#/journal/<day>`, with a stepper for the day. Entries, then the text box and record button. The
check-in, filled with what was saved, sits above them, or beside them from 960 px. With nothing written the text box is large, except
on the phone. On the phone the text box is docked to the
tab bar.

## Look

Dark mode only (`color-scheme: dark`). The neutrals and the accent come from the time of day's
scene ([scenery.md](../scenery.md)); `web/lib/scene.ts` holds them. Night is shown here. Past items dim by colour and
fill alpha, never opacity. The title sits on the scene and each section is a solid panel; panels that
belong together share a heading a step above theirs. On a panel, inputs, selected rows and
boxes are the page colour, so they read as cut out of it.
No explanatory labels.

| Neutral | Hex | Use |
|---|---|---|
| background | `#0E1539` | page |
| text | `#FDF6EA` | primary text |
| text-2 | `#A4AFDF` | labels, past titles |
| text-3 | `#929CCC` | dimmest text allowed |
| panel | `#20284D` | panels |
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
| work | `#B9A5F5` | | heart | `#F7A3BD` |
| fitness | `#8FDCC3` | | sleep | `#B9A5F5` |
| personal | `#FFC98F` | | activity | `#8FDCC3` |
| relationships | `#F7A3BD` | | vitals | `#9CC8FF` |
| family | `#9CC8FF` | | recovery | the accent |
| focus | `#C9C4D2` | | | |

Habits: `#8FE3C8`, `#FFB77A`, `#C9A6FF`, `#FF9FB8`, `#9CC8FF`, `#F5E08C`, `#B5D67A`.

The numbers at the top of Today have no colour; their change and colour are on the Health page.

**Controls:** segmented controls on `fill` with a `control` selected segment; dropdowns are
`PickMenu` (a `fill` pill and a menu with a tick by the current choice), never a bare `<select>`; checkboxes are
1.5 px `control` rings that fill when done; touch targets 44 px on the phone; task rows are the
hit area.

**Row actions:** with a mouse, a button shows inside the row while it's hovered, and the note moves
left to make room (34 px), as macOS does. On touch the row swipes left: it slides to the panel's edge
and the action is a rounded button 12 px from it, as on iOS (`SwipeAction`).

**Type:** Atkinson Hyperlegible Next, bundled in `web/fonts/` so every device matches, with tabular
figures. Every size is a `--type-*` token in `web/styles.css` (a test rejects raw pixels); the
phone changes the token, not the element. The viewport's `maximum-scale=1` stops iOS Safari
zooming into text boxes under 16 px; pinch zoom still works.

| Token | Desktop | Phone | Use |
|---|---|---|---|
| caption | 12 | 12 | axis ticks, chips |
| footnote | 14 | 14 | metadata, notes, tab bar, small buttons |
| body | 16 | 16 | rows, inputs and their placeholders, buttons |
| headline | 18 | 16 | panel headings, the numbers on desktop |
| title | 22 | 20 | group headings, the next event, dialogs |
| large | 28 | 28 | habit streaks, the numbers on the phone |
| display | 32 | 32 | the large number in a panel |
| hero | 48 | 32 | the words at the top of each page; 36 in a narrow window |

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

Health numbers outside their band first; a strain target from recovery; light mode.
