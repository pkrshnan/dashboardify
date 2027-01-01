import { randomBytes } from "node:crypto";
import { defined } from "../../defined";
import { type Entry, entryLines, journalEntries, replaceEntry } from "../../journal/entries";
import type { RecordingStore } from "../../journal/recording-store";
import { appendToSection, editNote, parseNote } from "../../vault/markdown";
import { shortHash } from "../../vault/task-store";
import { isIsoDate, localDate, localTime } from "../../vault/time";
import type { Vault } from "../../vault/vault";
import { emptyDay } from "./days";
import { ApiError, invalidArgument } from "./errors";
import { paginate } from "./pagination";
import type { ApiRequests } from "./requests";
import { requestedFields } from "./update-mask";

export class JournalService {
  constructor(
    private readonly vault: Vault,
    private readonly now: () => Date,
    private readonly recordings?: RecordingStore,
  ) {}

  listJournalEntries = async (request: ApiRequests["listJournalEntries"]) => {
    const day = dayFrom(request.parent);
    const note = await this.vault.readDaily(day);
    const views = journalEntries(note?.body ?? "").map((entry) => this.view(day, entry));
    const resultPage = paginate(views, request);
    return { journalEntries: resultPage.items, nextPageToken: resultPage.nextPageToken };
  };

  createJournalEntry = async (request: ApiRequests["createJournalEntry"]) => {
    const day = dayFrom(request.parent);
    const input = request.journalEntry;
    const at = journalTimestamp(input.entryTime, day, this.now(), this.vault.timeZone);
    const id = request.requestId ? shortHash(request.requestId) : randomBytes(3).toString("hex");
    await this.writeEntry(day, id, at, input.text);
    const note = await this.vault.readDaily(day);
    return this.view(day, defined(findById(note?.body ?? "", id)));
  };

  updateJournalEntry = async (request: ApiRequests["updateJournalEntry"]) => {
    const input = request.journalEntry;
    const { day, key } = entryFrom(input.name);
    requestedFields(request, input, ["text"]);
    const text = input.text ?? "";
    if (text.trim() === "") {
      invalidArgument("text must not be empty");
    }
    let updated: Entry | undefined;
    await this.change(day, key, request.etag, (body, entry) => {
      const id = entry.id ?? randomBytes(3).toString("hex");
      const next = replaceEntry(body, entry, entryLines(entry.time, id, text));
      updated = findById(next, id);
      return next;
    });
    return this.view(day, defined(updated));
  };

  deleteJournalEntry = async (request: ApiRequests["deleteJournalEntry"]) => {
    const { day, key } = entryFrom(request.name);
    await this.change(day, key, request.etag, (body, entry) => replaceEntry(body, entry, null));
    await this.recordings?.remove(day, key);
    return {};
  };

  async writeEntry(day: string, id: string, at: Date, text: string): Promise<void> {
    await this.vault.update(this.vault.dailyPath(day), (source) => {
      if (source !== null && findById(parseNote(source).body, id)) {
        return null;
      }
      return editNote(source, emptyDay(day), (note) => {
        const line = entryLines(localTime(at, this.vault.timeZone), id, text);
        note.body = appendToSection(note.body, "Journal", `${line}\n`);
        return note;
      });
    });
  }

  async rewriteEntry(day: string, id: string, from: string, to: string): Promise<void> {
    await this.editById(day, id, (body, entry) =>
      entry.text === from ? replaceEntry(body, entry, entryLines(entry.time, id, to)) : body,
    );
  }

  async removeEntry(day: string, id: string): Promise<void> {
    await this.editById(day, id, (body, entry) => replaceEntry(body, entry, null));
  }

  private async editById(
    day: string,
    id: string,
    edit: (body: string, entry: Entry) => string,
  ): Promise<void> {
    await this.vault.update(this.vault.dailyPath(day), (source) => {
      const note = source === null ? null : parseNote(source);
      const entry = note && findById(note.body, id);
      if (!entry) {
        return null;
      }
      return editNote(source, emptyDay(day), (current) => ({
        ...current,
        body: edit(current.body, entry),
      }));
    });
  }

  private async change(
    day: string,
    key: string,
    etag: string | undefined,
    edit: (body: string, entry: Entry) => string,
  ): Promise<void> {
    await this.vault.update(this.vault.dailyPath(day), (source) => {
      const note = source === null ? null : parseNote(source);
      const entry = note && journalEntries(note.body).find((found) => found.key === key);
      if (!entry) {
        throw new ApiError(404, "journal entry not found", "not_found");
      }
      if (etag && etagOf(entry) !== etag) {
        throw new ApiError(409, "stale etag", "aborted");
      }
      return editNote(source, emptyDay(day), (current) => ({
        ...current,
        body: edit(current.body, entry),
      }));
    });
  }

  private view(day: string, entry: Entry) {
    return {
      name: `days/${day}/journalEntries/${entry.key}`,
      text: entry.text,
      entryTime: Temporal.PlainDateTime.from(`${day}T${entry.time}`)
        .toZonedDateTime(this.vault.timeZone)
        .toInstant()
        .toString(),
      etag: etagOf(entry),
    };
  }
}

function findById(body: string, id: string): Entry | undefined {
  return journalEntries(body).find((entry) => entry.id === id);
}

function etagOf(entry: Entry): string {
  return shortHash(`${entry.time}\n${entry.text}`);
}

function dayFrom(name: string): string {
  const day = /^days\/(\d{4}-\d{2}-\d{2})$/.exec(name ?? "")?.[1];
  if (!(day && isIsoDate(day))) {
    invalidArgument("invalid day name");
  }
  return defined(day);
}

function entryFrom(name: string): { day: string; key: string } {
  const match = /^(days\/\d{4}-\d{2}-\d{2})\/journalEntries\/([A-Za-z0-9_-]+)$/.exec(name ?? "");
  if (!(match?.[1] && match[2])) {
    invalidArgument("name must be days/{day}/journalEntries/{journal_entry}");
  }
  return { day: dayFrom(defined(match?.[1])), key: defined(match?.[2]) };
}

function journalTimestamp(
  value: string | undefined,
  day: string,
  now: Date,
  timeZone: string,
): Date {
  const localTimestamp = `${day}T${localTime(now, timeZone)}`;
  const timestamp = value
    ? new Date(value)
    : new Date(
        Temporal.PlainDateTime.from(localTimestamp).toZonedDateTime(timeZone).epochMilliseconds,
      );
  if (Number.isNaN(timestamp.getTime()) || localDate(timestamp, timeZone) !== day) {
    invalidArgument("entry_time must fall in parent day");
  }
  return timestamp;
}
