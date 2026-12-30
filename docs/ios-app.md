# iOS app plan

A native iPhone app over the same v1 API, so the command center works with the phone instead of
inside Safari: Siri and the Action button, widgets, Control Center, notifications. It is
sideloaded with a free Apple ID through SideStore, which re-signs it on the phone each week.

Status: plan only. This reverses the roadmap's "not a native app" decision; I1 updates it.

## Goals

- The things done many times a day are native: the home view, capture, ticking tasks and habits,
  adding to a list.
- The phone's own surfaces reach the API: App Intents (Siri, Shortcuts, Spotlight, Action
  button), home and lock screen widgets, a Control Center control for capture, local
  notifications for dated tasks.
- No computer after the first install. Updates arrive in SideStore from a GitHub release.
- The server barely changes. The app is one more client of `/v1`, like `web/api.ts`.

Not goals: an iPad or Mac app, offline editing, Apple Watch, the App Store, porting every page.

## Decisions

| Area | Decision |
| --- | --- |
| Language | Swift and SwiftUI, iOS 26 only. Widgets, App Intents and controls need Swift anyway, and one language is easier than a web shell plus native plugins. |
| API client | Connect-Swift and SwiftProtobuf generated from `proto/` by buf into `ios/Gen/`, checked in like `src/gen/`. Same protos, same validation, no hand-written models. |
| Pages | Today, capture, Tasks and Lists are native. The other pages load the web app in a `WKWebView` tab with the device token in a `#token=` link, and move to native only when it pays. |
| Project | `ios/` in this repo. `project.yml` for XcodeGen, so no `.pbxproj` churn in review. |
| Sign-in | Scan the device QR from Settings → Devices. The token lives in the Keychain, shared with the widget through one access group. |
| Network | Over Tailscale, as now. With Tailscale off the app shows the last home view and says it is offline. |
| Signing | A free Apple ID in SideStore. CI builds an unsigned IPA; SideStore signs it on the phone. |
| Updates | A SideStore source, `ios/source.json`, served raw from GitHub, pointing at the IPA on each release. The repo is public and the IPA holds no secrets or host names. |
| Notifications | Local only. A background refresh fetches dated tasks and schedules them. No push: free accounts can't use APNs. |

## SideStore

How it keeps the app alive:

1. The first install needs the Mac once: Developer Mode on the phone, then iloader over USB
   installs SideStore and writes a pairing file.
2. SideStore signs apps with your Apple ID for 7 days and re-signs them in the background. It
   installs by talking to the phone itself through a loopback VPN (LocalDevVPN, or SideStore's
   own local mode in 0.7+).
3. A release in the added source shows an Update button. Updates are one tap, not silent.

The limits that shape this plan:

| Limit | Effect |
| --- | --- |
| 3 active apps per free Apple ID, SideStore included | The app and SideStore fit, with one slot spare |
| 10 App IDs a week, and every app extension needs its own | One widget extension holds every widget, the control and any Live Activity. No share extension: App Intents covers sharing text to capture. |
| No push, iCloud or Sign in with Apple on free accounts | Local notifications; the server stays the only store |
| SideStore rewrites app group IDs | The widget reads the token from a shared Keychain group, and the home view from a cache file written through the app group SideStore assigns. I2 checks this on a real phone before widgets are built. |
| Refresh needs Wi-Fi | Cellular-only weeks let it lapse. Opening SideStore on Wi-Fi fixes it. |
| One VPN at a time on iOS | Tailscale and the loopback VPN can't both run. See below. |

**Tailscale.** The refresh fails while Tailscale holds the VPN slot, and the app needs Tailscale
to reach the server. The fix is a nightly Shortcuts automation on the phone at 03:00: disconnect
Tailscale, run SideStore's refresh, reconnect Tailscale. If that proves flaky, a reflector
container on the home server lets SideStore refresh through Tailscale
([sidestore-vpn-tailscale](https://github.com/shiqi917/sidestore-vpn-tailscale)), but it is
two commits old and tied to SideStore nightlies.

**Fragility.** SideStore has broken on iOS point releases before (stable failed on 26.5;
nightly worked), and LocalDevVPN's App Store status has wobbled. When that happens the app
lasts until its 7 days run out. The fallback is the Mac: `xcrun devicectl device install app`.

**The paid option.** A $99 a year developer account removes all of the above: one-year
signing, TestFlight updates that install themselves, push, no VPN dance. If SideStore costs more
than an evening a month, switch; only I3 changes.

## API

No new endpoints for I2–I7. The app uses `GET /v1/home`, tasks, lists, habits, capture and the
voice service's sentence endpoints, which App Intents return to Siri as they are. Background
refresh reads the home view, which is already one call.

## PRs

| # | Work |
| --- | --- |
| I1 | This plan; roadmap decision and goals updated; `ios/` ignored by Biome and `bun run check` |
| I2 | `ios/` project, buf generating Swift, QR sign-in, Keychain, a read-only Today from `GET /v1/home`. Checks the app group and Keychain sharing on a SideStore-signed build. |
| I3 | CI on a macOS runner: an `ios-v*` tag builds an unsigned IPA, attaches it to a release and updates `source.json`. Install and Tailscale-automation steps added here. |
| I4 | Capture and ticking tasks natively, with Undo |
| I5 | App Intents: add task, log, add to list, mark habit, open a page. App Shortcuts phrases, so Siri works without the Shortcut recipes. |
| I6 | The widget extension: next event, tasks, recovery; lock screen sizes; a capture control |
| I7 | Background refresh and local notifications for tasks with a time |
| I8 | Web tabs for Health, Activity, Lifting, Habits and Settings through `WKWebView` |
| I9 | Native Lists |

Later, if wanted: native Habits and Lifting (a Live Activity for rest timers), and HealthKit, so
phone steps and workouts reach the server without a Shortcut.

## Open questions

- [ ] Free Apple ID through SideStore, or the paid account from the start?
- [ ] Does the 03:00 automation reconnect Tailscale reliably on a locked phone?
- [ ] Which page is worth porting first after Lists?
