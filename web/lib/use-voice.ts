import { useCallback, useEffect, useState } from "preact/hooks";
import { type ClipStore, deviceClips } from "./clip-store";
import { flush, type Server, type Unsent, unsent } from "./clip-upload";
import { type Media, Recorder } from "./recorder";

export interface Voice {
  supported: boolean;
  phase: Recorder["phase"];
  seconds: number;
  unsent: Unsent[];
  sent: number;
  refused: boolean;
  start: (day: string) => void;
  resume: () => void;
  stop: () => void;
  retry: () => void;
  discard: (recording: string) => void;
}

export function useVoice(server: Server): Voice {
  const [, render] = useState(0);
  const [waiting, setWaiting] = useState<Unsent[]>([]);
  const [sent, setSent] = useState(0);
  const [refused, setRefused] = useState(false);
  const [kit] = useState(() => {
    const store = deviceClips();
    const hooks = { closed: () => undefined as unknown };
    const recorder = new Recorder(
      browserMedia(),
      store,
      () => render((n) => n + 1),
      () => hooks.closed(),
    );
    return { store, recorder, hooks, queue: Promise.resolve() as Promise<unknown> };
  });
  const send = useSender(kit, server, setWaiting, setSent);
  kit.hooks.closed = () => send();
  useListeners(kit.recorder, send);
  return {
    supported: typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices,
    phase: kit.recorder.phase,
    seconds: kit.recorder.seconds,
    unsent: waiting,
    sent,
    refused,
    start: (day) => {
      setRefused(false);
      kit.recorder.start(recordingId(), day).then((started) => setRefused(!started));
    },
    resume: () => {
      kit.recorder.resume();
    },
    stop: () => send(kit.recorder.stop()),
    retry: () => send(),
    discard: (recording) => {
      kit.store.remove(recording).then(() => send());
    },
  };
}

function useSender(
  kit: { store: ClipStore; recorder: Recorder; queue: Promise<unknown> },
  server: Server,
  setWaiting: (waiting: Awaited<ReturnType<typeof unsent>>) => void,
  setSent: (next: (n: number) => number) => void,
) {
  const send = useCallback(
    (ended?: { id: string; day: string } | null) => {
      kit.queue = kit.queue.then(async () => {
        try {
          await flush(kit.store, server, kit.recorder);
          if (ended && !kit.recorder.recording(ended.id)) {
            await server.finish(ended.day, ended.id);
          }
        } catch {
          // why: what didn't send stays on the phone, listed with Retry
        }
        setWaiting(await unsent(kit.store, kit.recorder));
        setSent((n) => n + 1);
      });
    },
    [kit, server, setWaiting, setSent],
  );
  return send;
}

function useListeners(recorder: Recorder, send: () => void): void {
  useEffect(() => {
    send();
    const timer = setInterval(() => recorder.phase !== "idle" && recorder.tick(), 500);
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        recorder.interrupt();
      } else {
        recorder.resume();
        send();
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      recorder.stop();
    };
  }, [recorder, send]);
}

function browserMedia(): Media {
  return {
    open: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    record: (stream) => new MediaRecorder(stream),
    visible: () => document.visibilityState === "visible",
    awake: async () => {
      try {
        return (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
  };
}

function recordingId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
