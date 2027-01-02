import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, waitFor, within } from "@testing-library/preact";
import { AppContext } from "../../web/modules/context";
import { journal } from "../../web/modules/journal";
import type { LoadedHome } from "../../web/modules/types";
import { useDom } from "./dom";

useDom();

const ENTRY = {
  name: "days/2026-11-03/journalEntries/abc123",
  text: "Gym felt heavy.",
  entryTime: "2026-11-03T07:55:00Z",
  etag: "e1",
};

let calls: { method: string; url: string; body: Record<string, unknown> | undefined }[];
let offline: boolean;
let recordings: Record<string, unknown>[];
let checkin: Record<string, unknown>;
let original: typeof fetch;

beforeEach(() => {
  calls = [];
  offline = false;
  recordings = [];
  checkin = {};
  original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (offline && method === "POST") {
      return new Response(JSON.stringify({ message: "unreachable" }), { status: 503 });
    }
    const answer = answerFor(url);
    return new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = original;
  localStorage.clear();
});

function answerFor(url: string): unknown {
  if (url.includes("checkin")) {
    return checkin;
  }
  if (url.includes("recordings")) {
    return { recordings, transcriptionEnabled: true };
  }
  return { journalEntries: [ENTRY] };
}

function show(minutes = 552) {
  const home = {
    view: { date: "2026-11-03", timeZone: "UTC" },
    now: { date: "2026-11-03", time: "09:12", minutes },
    load: () => Promise.resolve(),
  } as unknown as LoadedHome;
  const View = journal.view;
  return render(
    <AppContext.Provider value={{ token: "t", onUnauthorized: () => undefined, isPhone: true }}>
      <View route={{ path: "/journal", query: {} }} params={{}} home={home} />
    </AppContext.Provider>,
  );
}

const sent = (method: string) => calls.filter((call) => call.method === method);

describe("Journal page", () => {
  test("shows the day's entries with their times", async () => {
    const page = show();

    await page.findByText("Gym felt heavy.");

    expect(page.getByText("07:55")).toBeTruthy();
    expect(page.getByRole("heading", { level: 1 }).textContent).toBe("One entry today.");
  });

  test("saves the check-in", async () => {
    const page = show();

    const feel = await page.findByRole("group", { name: "Feel, 1 to 5" });
    fireEvent.click(within(feel).getByRole("button", { name: "4" }));
    fireEvent.click(page.getByRole("button", { name: "poor sleep" }));
    fireEvent.click(await page.findByRole("button", { name: "Save" }));

    await waitFor(() => expect(sent("PATCH")[0]?.body).toEqual({ feel: 4, tags: ["poor-sleep"] }));
    expect(await page.findByRole("button", { name: "Saved" })).toBeTruthy();
  });

  test("shows the saved check-in in the afternoon, and takes a tag back", async () => {
    checkin = { feel: 2, tags: ["sick"] };
    const page = show(15 * 60);

    await page.findByRole("button", { name: "Saved" });
    const tag = page.getByRole("button", { name: "sick" });
    expect(tag.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(tag);
    fireEvent.click(page.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(sent("PATCH")[0]?.body).toEqual({ feel: 2, tags: [] }));
    expect(sent("PATCH")[0]?.url).toContain("updateMask=feel,rpe,tags");
  });

  test("keeps the words when saving fails, and retries with the same id", async () => {
    offline = true;
    const page = show();
    const box = (await page.findByLabelText("New entry")) as HTMLTextAreaElement;

    fireEvent.input(box, { target: { value: "Long day." } });
    fireEvent.click(page.getByRole("button", { name: "Add" }));
    fireEvent.click(await page.findByRole("button", { name: "Retry" }));

    await waitFor(() => expect(sent("POST")).toHaveLength(2));
    expect(box.value).toBe("Long day.");
    expect(sent("POST")[1]?.url).toBe(sent("POST")[0]?.url as string);
  });

  test("offers the original words of a voice entry", async () => {
    recordings = [
      {
        name: "days/2026-11-03/recordings/abc123",
        state: "STATE_DONE",
        startTime: ENTRY.entryTime,
        clips: [1],
        transcript: "um the gym felt felt heavy",
      },
    ];
    const page = show();

    fireEvent.click(await page.findByRole("button", { name: "Show original" }));

    expect(page.getByText("um the gym felt felt heavy")).toBeTruthy();
  });

  test("retries a recording that couldn't be transcribed", async () => {
    recordings = [
      {
        name: "days/2026-11-03/recordings/def456",
        state: "STATE_FAILED",
        startTime: "2026-11-03T08:00:00Z",
        clips: [1],
      },
    ];
    const page = show();

    fireEvent.click(await page.findByRole("button", { name: "Retry" }));

    await waitFor(() =>
      expect(sent("POST")[0]?.url).toBe("/v1/days/2026-11-03/recordings/def456:retry"),
    );
  });

  test("asks before deleting", async () => {
    const page = show();

    fireEvent.click(await page.findByRole("button", { name: "Gym felt heavy." }));
    fireEvent.click(page.getByRole("button", { name: "Delete" }));
    fireEvent.click(page.getByRole("button", { name: "Delete for good?" }));

    await waitFor(() => expect(sent("DELETE")[0]?.url).toBe(`/v1/${ENTRY.name}?etag=e1`));
  });
});
