import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { defined } from "../../defined";
import { clipExtension, type Recording, type RecordingStore } from "../../journal/recording-store";
import { isIsoDate, localDate } from "../../vault/time";
import { ApiError, invalidArgument } from "./errors";
import type { JournalService } from "./journal";
import { paginate } from "./pagination";
import type { ApiRequests } from "./requests";

const MIME_TYPES: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
};

export interface Speech {
  enabled: boolean;
  wake(): void;
}

export class RecordingsService {
  constructor(
    private readonly store: RecordingStore,
    private readonly journal: JournalService,
    private readonly timeZone: string,
    private readonly now: () => Date,
    private readonly speech: Speech,
  ) {}

  uploadClip = async (request: ApiRequests["uploadClip"]) => {
    const { day, id } = recordingFrom(request.parent);
    const extension = clipExtension(request.mimeType);
    if (!extension) {
      invalidArgument("mime_type must be audio/mp4, audio/webm or audio/ogg");
    }
    return this.store.exclusive(day, id, async () => {
      const existing = await this.store.get(day, id);
      const clips = await this.store.clips(day, id);
      if (existing && clips.some((clip) => clip.number === request.number)) {
        return this.view(existing);
      }
      if (existing && existing.state !== "recording") {
        throw new ApiError(409, "the recording is finished", "aborted");
      }
      const recording = existing ?? this.fresh(day, id, request.startTime);
      const audio = Buffer.from(request.audio, "base64");
      await this.store.addClip(day, id, `${request.number}.${extension}`, audio);
      await this.store.save({ ...recording, lastClipTime: this.now().toISOString() });
      return this.view(recording);
    });
  };

  finishRecording = async (request: ApiRequests["finishRecording"]) => {
    const { day, id } = recordingFrom(request.name);
    return this.store.exclusive(day, id, async () => {
      const recording = await this.found(day, id);
      if (recording.state !== "recording") {
        return this.view(recording);
      }
      return this.queue(recording);
    });
  };

  retryRecording = async (request: ApiRequests["retryRecording"]) => {
    const { day, id } = recordingFrom(request.name);
    return this.store.exclusive(day, id, async () => {
      const recording = await this.found(day, id);
      return recording.state === "failed" ? this.queue(recording) : this.view(recording);
    });
  };

  listRecordings = async (request: ApiRequests["listRecordings"]) => {
    const day = /^days\/(\d{4}-\d{2}-\d{2})$/.exec(request.parent)?.[1];
    if (!(day && isIsoDate(day))) {
      invalidArgument("invalid day name");
    }
    const page = paginate(await this.store.list(defined(day)), request);
    return {
      recordings: await Promise.all(page.items.map((recording) => this.view(recording))),
      nextPageToken: page.nextPageToken,
      transcriptionEnabled: this.speech.enabled,
    };
  };

  getRecording = async (request: ApiRequests["getRecording"]) => {
    const { day, id } = recordingFrom(request.name);
    return this.view(await this.found(day, id));
  };

  readClip = async (request: ApiRequests["readClip"]) => {
    const { day, id } = recordingFrom(request.name);
    const number = Number(request.number);
    const clip = (await this.store.clips(day, id)).find((found) => found.number === number);
    if (!clip) {
      throw new ApiError(404, "clip not found", "not_found");
    }
    const audio = await readFile(this.store.clipPath(day, id, clip.file));
    return { audio: audio.toString("base64"), mimeType: MIME_TYPES[extname(clip.file)] };
  };

  deleteRecording = async (request: ApiRequests["deleteRecording"]) => {
    const { day, id } = recordingFrom(request.name);
    await this.store.exclusive(day, id, async () => {
      await this.found(day, id);
      await this.journal.removeEntry(day, id);
      await this.store.remove(day, id);
    });
    return {};
  };

  private fresh(day: string, id: string, startTime: string | undefined): Recording {
    const start = startTime ? new Date(startTime) : this.now();
    if (localDate(start, this.timeZone) !== day) {
      invalidArgument("start_time must fall in parent day");
    }
    const at = start.toISOString();
    return { day, id, state: "recording", startTime: at, lastClipTime: at };
  }

  private async queue(recording: Recording) {
    const queued = { ...recording, state: "transcribing" as const };
    await this.store.save(queued);
    this.speech.wake();
    return this.view(queued);
  }

  private async found(day: string, id: string): Promise<Recording> {
    const recording = await this.store.get(day, id);
    if (!recording) {
      throw new ApiError(404, "recording not found", "not_found");
    }
    return recording;
  }

  private async view(recording: Recording) {
    const clips = await this.store.clips(recording.day, recording.id);
    return {
      name: `days/${recording.day}/recordings/${recording.id}`,
      state: `STATE_${recording.state.toUpperCase()}`,
      startTime: recording.startTime,
      clips: clips.map((clip) => clip.number),
      transcript: recording.transcript ?? "",
    };
  }
}

function recordingFrom(name: string): { day: string; id: string } {
  const match = /^days\/(\d{4}-\d{2}-\d{2})\/recordings\/([a-z0-9]{6,32})$/.exec(name ?? "");
  if (!(match?.[1] && match[2] && isIsoDate(match[1]))) {
    invalidArgument("name must be days/{day}/recordings/{recording}");
  }
  return { day: defined(match?.[1]), id: defined(match?.[2]) };
}
