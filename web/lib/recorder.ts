import type { ClipStore } from "./clip-store";
import type { Busy } from "./clip-upload";

const CHUNK_MS = 1000;
const STALL_MS = 4000;
const TRY_AGAIN_MS = 3000;
// why: the server takes clips up to 32 MiB
const CLIP_BYTES = 24 * 1024 * 1024;

export interface Media {
  open: () => Promise<MediaStream>;
  record: (stream: MediaStream) => MediaRecorder;
  visible: () => boolean;
  awake: () => Promise<{ release: () => Promise<void> } | null>;
  now: () => number;
}

export type Phase = "idle" | "starting" | "recording" | "paused";

interface Segment {
  clip: number;
  recorder: MediaRecorder;
  lastData: number;
  bytes: number;
  writes: Promise<unknown>;
}

interface Session {
  id: string;
  day: string;
  startTime: string;
  started: number;
  clips: number;
}

export class Recorder implements Busy {
  private session: Session | null = null;
  private current: Segment | null = null;
  private opening = false;
  private triedAt = 0;
  private open = new Set<string>();
  private lock: { release: () => Promise<void> } | null = null;

  constructor(
    private readonly media: Media,
    private readonly store: ClipStore,
    private readonly changed: () => void,
    private readonly closed: () => void,
  ) {}

  get phase(): Phase {
    if (!this.session) {
      return "idle";
    }
    if (this.current) {
      return "recording";
    }
    return this.opening ? "starting" : "paused";
  }

  get seconds(): number {
    return this.session ? Math.floor((this.media.now() - this.session.started) / 1000) : 0;
  }

  recording(id: string): boolean {
    return this.session?.id === id || [...this.open].some((key) => key.startsWith(`${id}/`));
  }

  clip(id: string, clip: number): boolean {
    return this.open.has(`${id}/${clip}`);
  }

  async start(id: string, day: string): Promise<boolean> {
    if (this.session) {
      return true;
    }
    const started = this.media.now();
    this.session = { id, day, startTime: new Date(started).toISOString(), started, clips: 0 };
    await this.resume();
    const micRefused = this.session?.clips === 0;
    if (micRefused) {
      this.stop();
      return false;
    }
    return true;
  }

  async resume(): Promise<void> {
    const session = this.session;
    if (!session || this.current || this.opening || !this.media.visible()) {
      return;
    }
    this.opening = true;
    this.triedAt = this.media.now();
    this.changed();
    try {
      const stream = await this.media.open();
      if (this.session === session) {
        this.begin(session, stream);
        this.lock = await this.media.awake();
      } else {
        release(stream);
      }
    } catch {
      // why: iOS can refuse the mic just after another app had it, so Continue stays offered
    } finally {
      this.opening = false;
      this.changed();
    }
  }

  interrupt(): void {
    const segment = this.current;
    if (!segment) {
      return;
    }
    this.current = null;
    if (segment.recorder.state !== "inactive") {
      segment.recorder.stop();
    }
    this.changed();
  }

  stop(): { id: string; day: string } | null {
    const ended = this.session;
    this.session = null;
    this.interrupt();
    this.lock?.release().catch(() => undefined);
    this.lock = null;
    this.changed();
    return ended && { id: ended.id, day: ended.day };
  }

  tick(): void {
    const segment = this.current;
    const now = this.media.now();
    if (segment && this.media.visible() && now - segment.lastData > STALL_MS) {
      this.interrupt();
      this.resume();
    } else if (!segment && now - this.triedAt >= TRY_AGAIN_MS) {
      this.resume();
    }
    this.changed();
  }

  private begin(session: Session, stream: MediaStream): void {
    session.clips += 1;
    const recorder = this.media.record(stream);
    const segment: Segment = {
      clip: session.clips,
      recorder,
      lastData: this.media.now(),
      bytes: 0,
      writes: Promise.resolve(),
    };
    const key = `${session.id}/${segment.clip}`;
    this.open.add(key);
    this.watch(segment, stream);
    recorder.ondataavailable = ({ data }) => this.keep(session, segment, data);
    recorder.onstop = async () => {
      release(stream);
      await segment.writes;
      this.open.delete(key);
      this.closed();
    };
    recorder.start(CHUNK_MS);
    this.current = segment;
  }

  private watch(segment: Segment, stream: MediaStream): void {
    const cut = () => {
      if (this.current === segment) {
        this.interrupt();
      }
    };
    for (const track of stream.getAudioTracks()) {
      // why: once iOS mutes the mic a recorder captures nothing more, though it says it records
      track.addEventListener("mute", cut);
      track.addEventListener("ended", cut);
    }
  }

  private keep(session: Session, segment: Segment, data: Blob): void {
    if (data.size === 0) {
      return;
    }
    segment.lastData = this.media.now();
    segment.bytes += data.size;
    const chunk = {
      recording: session.id,
      clip: segment.clip,
      seq: segment.bytes,
      day: session.day,
      startTime: session.startTime,
      data,
    };
    segment.writes = segment.writes.then(() => this.store.put(chunk));
    if (segment.bytes > CLIP_BYTES && this.current === segment) {
      this.interrupt();
      this.resume();
    }
  }
}

function release(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function clockLabel(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
