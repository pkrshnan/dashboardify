import type { Chunk, ClipStore } from "./clip-store";

export interface ClipUpload {
  number: number;
  audio: Blob;
  startTime: string;
}

export interface Server {
  upload: (day: string, recording: string, clip: ClipUpload) => Promise<void>;
  finish: (day: string, recording: string) => Promise<void>;
}

export interface Busy {
  recording: (id: string) => boolean;
  clip: (id: string, clip: number) => boolean;
}

export class Refused extends Error {}

export interface Unsent {
  recording: string;
  day: string;
  startTime: string;
}

export async function unsent(store: ClipStore, busy: Busy): Promise<Unsent[]> {
  const found = new Map<string, Unsent>();
  for (const { recording, day, startTime } of await store.all()) {
    if (!busy.recording(recording)) {
      found.set(recording, { recording, day, startTime });
    }
  }
  return [...found.values()];
}

export async function flush(store: ClipStore, server: Server, busy: Busy): Promise<void> {
  const sent = new Map<string, string>();
  for (const chunks of clipsOf(await store.all())) {
    const [first] = chunks;
    if (first && !busy.clip(first.recording, first.clip)) {
      await send(store, server, chunks);
      sent.set(first.recording, first.day);
    }
  }
  for (const [recording, day] of sent) {
    if (!busy.recording(recording)) {
      await server.finish(day, recording);
    }
  }
}

async function send(store: ClipStore, server: Server, chunks: Chunk[]): Promise<void> {
  const [{ recording, clip, day, startTime, data }] = chunks as [Chunk];
  const audio = new Blob(
    chunks.map((chunk) => chunk.data),
    { type: data.type || "audio/mp4" },
  );
  try {
    await server.upload(day, recording, { number: clip, audio, startTime });
  } catch (error) {
    if (!(error instanceof Refused)) {
      throw error;
    }
    // why: the server finishes an idle recording, so a late clip becomes one of its own
    const own = `${recording}x${clip}`;
    await server.upload(day, own, { number: 1, audio, startTime });
    await server.finish(day, own);
  }
  await store.remove(recording, clip);
}

function clipsOf(chunks: Chunk[]): Chunk[][] {
  const clips = new Map<string, Chunk[]>();
  for (const chunk of chunks) {
    const key = `${chunk.recording}/${chunk.clip}`;
    clips.set(key, [...(clips.get(key) ?? []), chunk]);
  }
  return [...clips.values()].map((clip) => clip.sort((a, b) => a.seq - b.seq));
}
