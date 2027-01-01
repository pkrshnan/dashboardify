import { describe, expect, test } from "bun:test";
import { useApi } from "./helpers";

describe("journal API", () => {
  const api = useApi();

  test("journal retries return the original entry after another write", async () => {
    const path = "/v1/days/2026-11-03/journalEntries";

    const first = await api.call(`${path}?requestId=first`, "POST", { text: "first" });
    await api.call(path, "POST", { text: "second" });
    const retry = await api.call(`${path}?requestId=first`, "POST", { text: "first" });

    expect(retry.body).toEqual(first.body);
    expect((await api.call(path)).body.journalEntries).toHaveLength(2);
  });
});

describe("journal text", () => {
  const api = useApi();

  test("preserves multiline entries", async () => {
    const path = "/v1/days/2026-11-03/journalEntries";

    const created = await api.call(path, "POST", { text: "Hello\nworld" });
    const listed = await api.call(path);

    expect(created.status).toBe(200);
    expect(listed.body.journalEntries[0].text).toBe("Hello\nworld");
  });
});

describe("changing a journal entry", () => {
  const api = useApi();
  const path = "/v1/days/2026-11-03/journalEntries";

  test("saves the new text and keeps the time and name", async () => {
    const created = (await api.call(path, "POST", { text: "first" })).body;

    const updated = await api.call(`/v1/${created.name}`, "PATCH", { text: "one\n\ntwo" });

    expect(updated.body).toMatchObject({ name: created.name, text: "one\n\ntwo" });
    expect(updated.body.entryTime).toBe(created.entryTime);
    expect((await api.call(path)).body.journalEntries).toEqual([updated.body]);
  });

  test("refuses a stale etag", async () => {
    const created = (await api.call(path, "POST", { text: "first" })).body;
    await api.call(`/v1/${created.name}`, "PATCH", { text: "second" });

    const stale = await api.call(`/v1/${created.name}?etag=${created.etag}`, "DELETE");

    expect(stale.status).toBe(409);
  });

  test("removes the entry from the note", async () => {
    const created = (await api.call(path, "POST", { text: "private" })).body;

    const removed = await api.call(`/v1/${created.name}`, "DELETE");

    expect(removed.status).toBe(200);
    expect(await api.vaultFile("Daily/2026/2026-11-03.md")).not.toContain("private");
  });

  test("is 404 for an entry that isn't there", async () => {
    const missing = await api.call(`${path}/zzz999`, "PATCH", { text: "x" });

    expect(missing.status).toBe(404);
    expect(await Bun.file(`${api.dir}/vault/Daily/2026/2026-11-03.md`).exists()).toBe(false);
  });
});
