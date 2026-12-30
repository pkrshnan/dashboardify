# Scenery

A redesign: painted scenes that follow the time of day, solid panels over them, and a more
readable font. Still dark mode only. Mockups, page "All screens (current)":
https://claude.ai/artifact/DH3HSoPH5FvQd7ZjZc2SGZ

## Goals

- More fun and less flat, without making numbers or lists harder to read.
- One clear place to look first: the day in words, then the next event.
- Nothing the app does today is lost.

## Decisions

| Area | Decision |
| --- | --- |
| Scenes | Morning mountains 05:00–12:00, afternoon river 12:00–17:00, evening coast 17:00–21:00, night hills 21:00–05:00, in the server's time zone. Every page shows the scene for now. |
| Colour | Each scene sets the background, panel, line, text and accent tokens. Status, calendar, health and habit colours keep their meaning and don't change with the scene. |
| Contrast | Text is at least 4.5:1 on the background and on panels, in every scene. A test checks it. |
| Art | Drawn in code as inline SVG, the same on every load. No image files. Hidden from screen readers. |
| Font | Atkinson Hyperlegible Next, bundled, instead of Bricolage Grotesque |
| Today, top | A heading in words, then recovery, sleep, HRV and RHR in one small row: top right on desktop, under the heading on the phone |
| Road | Replaces the "Next" box. Desktop: at most eight stops along the road, the last one "5 more" on a packed day. Phone: down the left side, every event, finished ones as one line ("3 done"). The next event is largest, with Join or Map. |
| Below the road | The capture box, Day and Week calendar, tasks and health trends stay as they are, in the new colours |
| Other pages | A strip of the scene behind the page title, then sections as solid panels |
| Habits | "This week" with a row of day dots per habit, and a panel per habit with its history |

## Data and API

The home view gains `headline`, a few words and a line of detail, written in
`src/home/headline.ts`. `sentence` stays in the API but the page no longer shows it. The road reads today's events from the home view, and the scene the live
clock.

## Code

- `web/lib/scene.ts`: which scene a time falls in, and each scene's colours.
- `web/lib/road.ts`: which stops show, and where they sit.
- `web/lib/scene-art.ts`: the shapes in each scene. `web/components/scenery.tsx`: draws them. `web/components/road.tsx`: draws the road.
- The shell sets the scene's colours as the CSS variables `web/styles.css` already uses, so
  `scene.ts` is their only home.

## PRs

| # | PR | Holds | Tests |
| --- | --- | --- | --- |
| SC1 | Plan | This page, the roadmap | |
| SC2 | Font and colours | The new font, scene tokens, the shell sets the scene from the clock | Scene for a time, contrast of every pair |
| SC3 | Scenes | The four drawings, and the strip behind each page's title | Same drawing each time; hidden from screen readers |
| SC4 | Today | Heading, number row and road, with habits under them | Which stops show, "more", finished events, Join and Map |
| SC5 | Panels | Lists, Health, Activity, Lifting and Settings sections as panels | Existing page tests |
| SC6 | Habits | This week and history panels | Ticking a day, weekly habits, paused habits |
| SC7 | Docs | New screenshots, old mockups and links to them removed, the primer's font, the install colours | |
