import { createECDH } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CalendarAccounts } from "../src/calendar/accounts";
import { EventCache } from "../src/calendar/cache";
import { CalDavClient } from "../src/calendar/caldav";
import { writeEvent } from "../src/calendar/ical";
import { cacheSource } from "../src/calendar/source";
import { CalendarSync } from "../src/calendar/sync";
import { DerivedStore } from "../src/health/derived-store";
import { RawStore } from "../src/health/raw-store";
import type { Category } from "../src/home/types";
import { RecordingStore } from "../src/journal/recording-store";
import { startJournal } from "../src/journal/start";
import type { WorkSet } from "../src/lifting/history";
import { LiftingStore } from "../src/lifting/lifting-store";
import { Notifier } from "../src/notifications/notifier";
import { PushStore } from "../src/notifications/push-store";
import { Photon } from "../src/places/photon";
import { ReadingCache } from "../src/readwise/cache";
import { CalendarAccountService, type ConnectCalDav } from "../src/server/api/calendar-accounts";
import { JournalService } from "../src/server/api/journal";
import { createApp } from "../src/server/app";
import type { Config } from "../src/server/config";
import { GeneralSettings } from "../src/settings/core";
import { DeviceStore } from "../src/settings/devices";
import { loadKey } from "../src/settings/key";
import { SecretBox } from "../src/settings/secret-box";
import { SettingsStore } from "../src/settings/store";
import { Vault } from "../src/vault/vault";
import { FakeCalDav } from "../test/calendar/fake-caldav";
import { DISHOOM, FakePhoton } from "../test/places/fake-photon";
import homepage from "../web/index.html";
import { DemoActivity } from "./demo-activity";
import { writeDemoDays } from "./demo-day";
import { demoNight } from "./demo-sleep";

const CALENDAR_FOR: Record<Category, string> = {
  work: "work",
  focus: "work",
  fitness: "fitness",
  personal: "home",
  relationships: "home",
  family: "home",
};

const TOKEN = "demo-token-0123456789";
const TIME_ZONE = process.env.DEMO_TZ ?? "Europe/London";
const today = Temporal.Now.plainDateISO(TIME_ZONE);
const day = (offset: number) => today.add({ days: offset }).toString();

const root = await mkdtemp(join(tmpdir(), "dashboardify-demo-"));
const config: Config = {
  vaultPath: join(root, "vault"),
  port: Number(process.env.PORT ?? 8788),
  timeZone: TIME_ZONE,
  healthRawPath: join(root, "health-raw"),
  healthDerivedPath: join(root, "health-derived"),
  tasksInbox: "Inbox.md",
  dataPath: join(root, "data"),
};

await Bun.write(join(config.vaultPath, "Inbox.md"), tasks().join("\n"));
await Bun.write(join(config.vaultPath, "Profile.md"), "---\nbirth_date: 1994-03-12\n---\n");
await Bun.write(join(config.vaultPath, "Lists/Shopping.md"), demoShopping());
await Bun.write(join(config.vaultPath, "Lists/Packing, Lisbon.md"), demoPacking());
const derived = new DerivedStore(config.healthDerivedPath);
await writeHealth(derived);

const pinned = process.env.DEMO_TIME?.split(":").map(Number);
const ahead = pinned ? at(0, (pinned[0] ?? 0) + (pinned[1] ?? 0) / 60) - Date.now() : 0;
const now = () => new Date(Date.now() + ahead);
// why: before sync.json, since storing heart rate records a sync of its own
const activity = new DemoActivity({
  derived,
  raw: new RawStore(config.healthRawPath),
  vault: new Vault(config.vaultPath, TIME_ZONE),
  timeZone: TIME_ZONE,
  today,
  now: now().getTime(),
});
await activity.write();
await writeDemoDays({
  derived,
  raw: new RawStore(config.healthRawPath),
  timeZone: TIME_ZONE,
  today,
  now: now().getTime(),
});
await writeHabits(new Vault(config.vaultPath, TIME_ZONE));
await writeLifting(new Vault(config.vaultPath, TIME_ZONE));
await writeJournal(new Vault(config.vaultPath, TIME_ZONE));
await writeRecordings(new Vault(config.vaultPath, TIME_ZONE));
const syncAt = now().getTime() - Number(process.env.DEMO_SYNC_MIN ?? 12) * 60_000;
await Bun.write(
  join(config.healthRawPath, "sync.json"),
  JSON.stringify({ latestSampleTs: syncAt, uploadTs: syncAt + 60_000 }),
);
await new RawStore(config.healthRawPath).store(
  "battery",
  new Date(syncAt).toISOString().slice(0, 10),
  {
    header: ["ts", "pct", "charging"],
    samples: [{ ts: syncAt, values: [Number(process.env.DEMO_BATTERY ?? 64), 0] }],
  },
);
const settings = await SettingsStore.open(
  config.dataPath,
  new SecretBox(await loadKey({ dataPath: config.dataPath })),
);
const devices = new DeviceStore(settings);
devices.add("Demo", TOKEN);
const calendars = await demoCalendars();
const journal = startJournal(new Vault(config.vaultPath, config.timeZone), config.dataPath, {
  transcribe: async () => "Made-up words from the demo, which has no speech server.",
});
const app = createApp(config, {
  journal,
  devices,
  now,
  recompute: activity.recompute,
  calendar: cacheSource(calendars.cache, calendars.accounts),
  readwise: await demoReadwise(),
  settings: {
    general: new GeneralSettings(settings),
    devices,
    calendars,
    places: demoPlaces(),
    notifier: demoNotifier(),
  },
});
// why: Bun's dev server refuses hosts other than localhost, such as CI's tunnel
const server = Bun.serve({
  port: config.port,
  routes: { "/": pinned ? () => pinnedPage(now()) : homepage, "/demo-page": homepage },
  fetch: app.fetch,
  development: process.env.DEMO_DEV !== "0",
});
console.log(`demo on http://localhost:${config.port}, token ${TOKEN}`);

async function pinnedPage(start: Date): Promise<Response> {
  const page = await fetch(new URL("/demo-page", server.url));
  const clock = `<script>{
    const Real = Date;
    const ahead = ${start.getTime()} - Real.now();
    globalThis.Date = class extends Real {
      constructor(...args) { args.length ? super(...args) : super(Real.now() + ahead); }
      static now() { return Real.now() + ahead; }
    };
  }</script>`;
  const html = (await page.text()).replace("<head>", () => `<head>${clock}`);
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function demoNotifier(): Notifier {
  const store = new PushStore(settings);
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  store.subscribe("demo", {
    endpoint: "https://web.push.apple.com/demo-phone",
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: Buffer.from("demo-auth-secret").toString("base64url"),
    displayName: "iPhone",
    subject: "https://dash.example.ts.net",
  });
  return new Notifier(store, () => Promise.resolve(new Response(null, { status: 201 })));
}

function demoPlaces(): Photon {
  if (process.env.DEMO_PLACES === "photon") {
    return new Photon();
  }
  const london = { city: "London", country: "United Kingdom", countrycode: "GB" };
  const server = new FakePhoton([
    DISHOOM,
    { name: "London", country: "United Kingdom", countrycode: "GB", lat: 51.5074, lon: -0.1278 },
    {
      ...london,
      name: "British Library",
      street: "Euston Road",
      housenumber: "96",
      lat: 51.5299,
      lon: -0.1277,
    },
    { ...london, name: "Barbican Centre", street: "Silk Street", lat: 51.5202, lon: -0.0938 },
    {
      ...london,
      name: "Monmouth Coffee",
      street: "Park Street",
      housenumber: "2",
      lat: 51.5054,
      lon: -0.0911,
    },
  ]);
  return new Photon("https://photon.demo", server.fetch);
}

async function writeLifting(vault: Vault): Promise<void> {
  const lifting = new LiftingStore(vault);
  const squat: [number, number[]][] = [
    [185, [6, 5, 5]],
    [185, [6, 6, 5]],
    [185, [6, 6, 6]],
    [185, [8, 8, 8]],
    [195, [5, 5, 4]],
    [195, [6, 5, 5]],
    [195, [6, 6, 6]],
    [195, [8, 8, 8]],
    [205, [5, 5, 5]],
    [205, [5, 5, 5]],
    [205, [6, 5, 5]],
    [205, [6, 6, 5]],
    [205, [6, 6, 6]],
  ];
  const working = (weight: number | null, reps: number[]): WorkSet[] =>
    reps.map((r) => ({ weight, reps: r, warmUp: false }));
  const monday = -(today.dayOfWeek - 1);
  for (const [i, [weight, reps]] of squat.entries()) {
    const offset = monday - 7 * (squat.length - 1 - i);
    if (offset === 0) {
      continue;
    }
    const date = day(offset);
    const bench = i < 7 ? 145 : 155;
    await lifting.putExercise(date, "Back squat", "lb", [
      { weight: 135, reps: 8, warmUp: true },
      ...working(weight, reps),
    ]);
    await lifting.putExercise(date, "Bench press", "lb", [
      { weight: 95, reps: 8, warmUp: true },
      ...working(bench, [6 + Math.floor((i % 7) / 2), 6 + Math.floor((i % 7) / 3)]),
    ]);
    await lifting.putExercise(
      date,
      "Romanian deadlift",
      "lb",
      working(70, [8 + Math.floor(i / 4), 8 + Math.floor((i + 2) / 4)]),
    );
    await lifting.putExercise(date, "Pull-up", "lb", working(null, [6 + Math.floor(i / 4), 6]));
  }
}

async function writeJournal(vault: Vault): Promise<void> {
  const entries: [number, number, string][] = [
    [-1, 8, "Slept badly, but the run helped."],
    [-1, 21.5, "Long day. The review went fine."],
    [0, 7.9, "Gym felt heavy today. Only three sets of bench, which is less than last week."],
    [
      0,
      8.75,
      "Priya moved the review to Friday.\n\nThe migration isn't done, so today goes to that.",
    ],
  ];
  for (const [offset, hour, text] of entries) {
    await vault.appendJournal(new Date(at(offset, hour)), text);
  }
}

async function writeRecordings(vault: Vault): Promise<void> {
  const store = new RecordingStore(join(config.dataPath, "journal"));
  const journal = new JournalService(vault, () => new Date(), store);
  const spoken = async (id: string, hour: number, state: "done" | "failed", transcript = "") => {
    const startTime = new Date(at(0, hour)).toISOString();
    await store.addClip(day(0), id, "1.m4a", new Uint8Array([0]));
    await store.save({ day: day(0), id, state, startTime, lastClipTime: startTime, transcript });
    return new Date(startTime);
  };
  const said = await spoken(
    "demovoice",
    8.25,
    "done",
    "um so the the walk in was good and uh I think I needed it",
  );
  await journal.writeEntry(day(0), "demovoice", said, "The walk in was good. I think I needed it.");
  await spoken("demofailed", 9, "failed");
}

async function writeHabits(vault: Vault): Promise<void> {
  await Bun.write(
    join(config.vaultPath, "Habits.md"),
    `# Habits

- Meditate <!-- id:meditate -->
	- schedule: daily
	- colour: 8FE3C8
	- since: ${day(-251)}
- Lift <!-- id:lift -->
	- schedule: 3 a week
	- auto: lifting
	- colour: FFB77A
	- since: ${day(-251)}
- Steps <!-- id:steps -->
	- schedule: daily
	- auto: steps ≥ 8000
	- colour: C9A6FF
	- since: ${day(-251)}
- Lights out <!-- id:lights-out -->
	- schedule: Sun Mon Tue Wed Thu
	- auto: lights_out ≤ 23:30
	- colour: FF9FB8
	- since: ${day(-251)}
- Read <!-- id:read -->
	- schedule: daily
	- auto: reading_min ≥ 20
	- colour: 9CC8FF
	- since: ${day(-62)}
`,
  );
  for (let back = 1; back <= 251; back++) {
    const ids = demoTicks(back, today.subtract({ days: back }).dayOfWeek);
    if (ids.length > 0) {
      await vault.editHabitMarks(day(-back), () => ids);
    }
  }
  await vault.editHabitMarks(day(0), () => ["meditate"]);
}

function demoTicks(back: number, weekday: number): string[] {
  const roll = (salt: number) => ((back * 2654435761 + salt * 40503) % 1000) / 1000;
  const ticks: [string, boolean][] = [
    ["meditate", (back < 38 || back > 42) && roll(1) < 0.88],
    ["lift", [1, 3, 5].includes(weekday) ? roll(2) < 0.8 : weekday === 6 && roll(2) < 0.3],
    ["steps", roll(3) < 0.72],
    ["lights-out", back > 1 && roll(4) < ([5, 6].includes(weekday) ? 0.3 : 0.8)],
  ];
  return ticks.filter(([, done]) => done).map(([id]) => id);
}

function demoShelf(cache: ReadingCache): void {
  const shelf: [string, string, number][] = [
    ["The Salt Road", "Mira Okafor", 12],
    ["Small Engines", "Tom Lindqvist", 30],
    ["A Field Guide to Quiet", "Hana Sato", 51],
    ["North of the River", "Ines Duarte", 77],
    ["The Long Table", "Ravi Menon", 98],
    ["Glass Weather", "Lena Moreau", 120],
    ["Counting Birds", "Sam Achebe", 146],
    ["Paper Harbour", "Jonah Reyes", 171],
    ["The Orchard Year", "Priya Natarajan", 199],
    ["Low Tide", "Erik Solberg", 230],
    ["What the Map Left Out", "Ada Brennan", 262],
    ["Second Light", "Kofi Mensah", 290],
    ["Winter Accounts", "Clara Vogel", 318],
  ];
  shelf.forEach(([title, author, back], i) => {
    if (day(-back) >= `${today.year}-01-01`) {
      cache.putBook({
        id: i + 1,
        title,
        author,
        status: "finished",
        progress: 1,
        finished: day(-back),
      });
    }
  });
  cache.putBook({
    id: 100,
    title: "The Weight of Rivers",
    author: "Noor Haddad",
    status: "currently_reading",
    progress: 0.62,
    started: day(-9),
  });
  cache.putBook({
    id: 101,
    title: "Notes on Making",
    author: "Felix Grant",
    status: "currently_reading",
    progress: 0.18,
    started: day(-3),
  });
}

async function demoReadwise() {
  const cache = await ReadingCache.open(config.dataPath);
  for (let back = 0; back <= 400; back++) {
    const roll = ((back * 2654435761 + 5 * 40503) % 1000) / 1000;
    const read = back <= 62 ? back !== 12 && (back <= 11 || roll < 0.6) : roll < 0.45;
    const minutes = read ? 20 + Math.round(roll * 25) : Math.round(roll * 8);
    cache.setBooks(day(-back), (back === 0 ? 12 : minutes) * 60);
  }
  demoShelf(cache);
  cache.setGoal(today.year, 24);
  const account = {
    status: "ok" as const,
    lastSyncTime: now().toISOString(),
    createTime: now().toISOString(),
  };
  return { accounts: { get: () => account }, cache };
}

function demoShopping(): string {
  return `- [ ] Coffee beans

## Produce
- [ ] Bananas
- [ ] Spinach (2 bags)
- [ ] Lemons
- [x] Tomatoes

## Dairy
- [ ] Oat milk (2)
- [ ] Greek yogurt
- [x] Eggs

## Household
- [ ] Bin bags
`;
}

function demoPacking(): string {
  return `- [ ] Passport
- [ ] Charger
- [x] Adapter
- [ ] Sunglasses
`;
}

function tasks(): string[] {
  return [
    `- [x] Take vitamin D\n\t- due: ${day(0)} 09:00`,
    `- [ ] Leave for physio\n\t- due: ${day(0)} 17:05`,
    `- [ ] Call Mum\n\t- due: ${day(0)} 18:30`,
    `- [ ] Charge the strap\n\t- due: ${day(0)} 21:30`,
    `- [ ] Renew lease\n\t- due: ${day(-3)}`,
    `- [ ] Upload insurance receipt\n\t- due: ${day(0)}`,
    `- [ ] Order contact lenses\n\t- due: ${day(2)}`,
    `- [ ] Prep 1:1 notes\n\t- due: ${day(3)} 15:00`,
    `- [ ] Book December flights\n\t- due: ${day(5)}`,
    "- [ ] Fix bike brakes",
    "",
  ];
}

function at(offset: number, hour: number): number {
  const plainTime = { hour: Math.floor(hour), minute: Math.round((hour % 1) * 60) };
  return today.add({ days: offset }).toZonedDateTime({ timeZone: TIME_ZONE, plainTime })
    .epochMilliseconds;
}

type Spec = [number, number, number, string, Category, string?, string?];

async function demoCalendars() {
  const server = seedServer();
  const accounts = new CalendarAccounts(settings, now);
  const connect: ConnectCalDav = (account) =>
    new CalDavClient({ ...account, allowedDomains: ["icloud.com"] }, server.fetch);
  await new CalendarAccountService(accounts, connect).createCalendarAccount({
    calendarAccount: { username: server.username, password: server.password },
  });
  const cache = await EventCache.open(config.dataPath);
  const sync = new CalendarSync({
    accounts,
    cache,
    connect,
    feedFetch,
    timeZone: TIME_ZONE,
    now,
  });
  await sync.tick();
  sync.start(30_000);
  return { accounts, connect, cache, sync, feedFetch };
}

async function feedFetch(request: Request): Promise<Response> {
  if (new URL(request.url).host !== "calendar.example.com") {
    return new Response("The demo only fetches https://calendar.example.com/ links.", {
      status: 404,
    });
  }
  const events = [
    writeEvent({
      uid: "feed-1",
      title: "Quarterly planning",
      start: new Date(at(1, 14)),
      end: new Date(at(1, 15.5)),
      timeZone: TIME_ZONE,
      now: new Date(),
    }),
    writeEvent({
      uid: "feed-2",
      title: "All hands",
      start: new Date(at(3, 11)),
      end: new Date(at(3, 12)),
      timeZone: TIME_ZONE,
      now: new Date(),
    }),
  ];
  const vevents = events.map((ics) => /BEGIN:VEVENT[\s\S]*END:VEVENT\r\n/.exec(ics)?.[0] ?? "");
  const head = events[0]?.split("BEGIN:VEVENT")[0] ?? "";
  return new Response(
    `${head.replace("VERSION:2.0", "VERSION:2.0\r\nX-WR-CALNAME:Acme work")}${vevents.join("")}END:VCALENDAR\r\n`,
  );
}

function seedServer(): FakeCalDav {
  const server = new FakeCalDav([
    { id: "home", displayName: "Personal" },
    { id: "work", displayName: "Work" },
    { id: "fitness", displayName: "Fitness" },
    { id: "dinners", displayName: "Dinners with Alex", writable: false },
  ]);
  const specs: Spec[] = [
    [0, 8, 8.87, "Gym, lower body", "fitness", "Strain 5.1 · peak 158"],
    [0, 10, 10.25, "Standup", "work", "Video call", "https://meet.example.com/standup"],
    [0, 12.5, 13.25, "Lunch with Priya", "work", "Café on Albert St · ask about Lisbon"],
    [0, 14, 15, "Design review", "work", "Room 4B · Ana, Jordan, Sam K"],
    [0, 17.5, 18.25, "Physio", "fitness", "Northside Clinic · shoulder"],
    [1, 10, 10.25, "Standup", "work"],
    [1, 13, 14.5, "Focus block", "focus"],
    [1, 18, 19, "Climbing", "fitness"],
    [2, 7.5, 8.4, "Gym", "fitness"],
    [2, 16, 17, "Interview", "work"],
    [3, 16, 16.5, "1:1", "work"],
    [3, 19.5, 22, "Film night", "personal"],
    [4, 8, 9.5, "Long run", "fitness"],
    [5, 11, 13, "Brunch with family", "personal"],
    [6, 15, 16, "Planning", "work"],
    [-7, 17.5, 18.25, "Physio", "fitness"],
    [-14, 17.5, 18.25, "Physio", "fitness"],
    [-21, 17.5, 18.25, "Physio", "fitness"],
  ];
  specs.forEach(([offset, from, to, title, category, location, url], i) => {
    const ics = writeEvent({
      uid: `demo-${i}@dashboardify`,
      title,
      start: new Date(at(offset, from)),
      end: new Date(at(offset, to)),
      timeZone: TIME_ZONE,
      location,
      url,
      now: new Date(),
    });
    server.putEvent(CALENDAR_FOR[category], `demo-${i}.ics`, ics);
  });
  server.putEvent("dinners", "dinner.ics", dinnerAtDishoom());
  server.putEvent("home", "birthday.ics", allDay("birthday", "Mum's birthday", day(0), day(1)));
  server.putEvent("home", "lisbon.ics", allDay("lisbon", "Lisbon", day(4), day(7)));
  return server;
}

function dinnerAtDishoom(): string {
  return writeEvent({
    uid: "dinner",
    title: "Dinner with Sam",
    start: new Date(at(0, 19)),
    end: new Date(at(0, 21)),
    timeZone: TIME_ZONE,
    place: {
      name: "Dishoom",
      address: "7 Boundary Street, London",
      latitude: DISHOOM.lat,
      longitude: DISHOOM.lon,
    },
    now: new Date(),
  });
}

function allDay(uid: string, title: string, first: string, after: string): string {
  const compact = (date: string) => date.replaceAll("-", "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTAMP:20260101T000000Z",
    `DTSTART;VALUE=DATE:${compact(first)}`,
    `DTEND;VALUE=DATE:${compact(after)}`,
    `SUMMARY:${title}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

async function writeHealth(store: DerivedStore): Promise<void> {
  let seed = 7;
  const noise = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280 - 0.5;
  };
  for (let back = 380; back >= 0; back--) {
    const date = day(-back);
    const recent = back < 7 ? 1 : 0;
    const sofar = back === 0 ? 0.4 : 1;
    const wave = Math.sin(back / 40);
    const night = demoNight(date, TIME_ZONE, Math.round(420 + 40 * noise() * 2), noise);
    await store.write("nights", date, {
      date,
      ...night.row,
      sleep_score: 76 + 8 * noise() * 2 + 2 * wave,
      rhr_bpm: 50 + 2 * noise() * 2 + recent * 1.5,
      rmssd_ms: 58 + 7 * noise() * 2 - recent * 5,
      resp_rate_bpm: 14.5 + 0.4 * noise() * 2,
      skin_temp_c: 33.4 + 0.3 * noise() * 2 + recent * 0.1,
      stages_plausible: back === 3 ? 0 : 1,
    });
    await store.writeAll("stages", date, night.runs);
    await store.write("days", date, {
      date,
      recovery_pct: back === 0 ? 62 : 68 + 11 * noise() * 2 - recent * 10,
      strain: (11 + 3 * noise() * 2) * sofar,
      steps: (8500 + 2400 * noise() * 2) * sofar,
      zone2_min: (20 + 8 * noise() * 2) * sofar,
      zone3_min: (10 + 5 * noise() * 2) * sofar,
      zone4_min: 4 * sofar,
      zone5_min: 1 * sofar,
      worn_min: Math.round((900 + 40 * Math.sin(back / 3)) * sofar),
      kcal: Math.round((2450 + 220 * noise() * 2) * sofar),
      active_kcal: Math.round((520 + 180 * noise() * 2) * sofar),
      load_ratio: 1.05 + 0.18 * wave + 0.08 * noise() * 2 + recent * 0.2,
      vo2max: 47.5 + 1.2 * Math.sin(back / 90) + 0.3 * noise() * 2,
    });
  }
}
