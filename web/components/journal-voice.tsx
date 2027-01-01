import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { type RecordingView, readClip } from "../api";
import { clockLabel } from "../lib/recorder";
import type { Voice } from "../lib/use-voice";

export function RecordingPanel({ voice }: { voice: Voice }) {
  const paused = voice.phase === "paused";
  return (
    <div class="journal-composer recording">
      <p class="record-time">{clockLabel(voice.seconds)}</p>
      {paused ? (
        <>
          <p class="journal-failed">Interrupted. What you said is saved.</p>
          <div class="journal-actions">
            <button type="button" class="pill-button primary" onClick={voice.resume}>
              Continue
            </button>
            <button type="button" class="pill-button" onClick={voice.stop}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <p class="muted">
            {voice.phase === "starting"
              ? "Waiting for the microphone…"
              : "Keep this open while you talk"}
          </p>
          <button type="button" class="record-button on" aria-label="Stop" onClick={voice.stop}>
            <span />
          </button>
        </>
      )}
    </div>
  );
}

export function VoiceControls(props: {
  token: string | null;
  voice: RecordingView;
  children?: ComponentChildren;
}) {
  const { voice } = props;
  const [urls, setUrls] = useState<string[]>([]);
  const [original, setOriginal] = useState(false);
  const [failed, setFailed] = useState(false);
  const play = async () => {
    try {
      const clips = await Promise.all(
        voice.clips.map((number) => readClip(props.token, voice.name, number)),
      );
      setUrls(clips.map((clip) => URL.createObjectURL(clip)));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <div class="journal-actions">
        <button type="button" class="pill-button small" onClick={play}>
          ▶ Play
        </button>
        {voice.transcript && (
          <button
            type="button"
            class="pill-button small"
            aria-expanded={original}
            onClick={() => setOriginal(!original)}
          >
            Show original
          </button>
        )}
        {props.children}
      </div>
      {failed && <p class="journal-failed">Couldn't load the audio.</p>}
      {urls.map((url) => (
        <audio key={url} class="journal-audio" controls src={url}>
          <track kind="captions" />
        </audio>
      ))}
      {original && <p class="journal-original">{voice.transcript}</p>}
    </>
  );
}

export function VoiceRow(props: {
  token: string | null;
  time: string;
  voice: RecordingView;
  retry: () => void;
  remove: () => void;
}) {
  const { voice } = props;
  const [confirming, setConfirming] = useState(false);
  const failed = voice.state === "failed";
  return (
    <li class="journal-entry">
      <time>{props.time}</time>
      <div>
        <p class={failed ? "journal-failed" : "muted"}>{stateWords(voice.state)}</p>
        {failed && (
          <VoiceControls token={props.token} voice={voice}>
            <button type="button" class="pill-button small" onClick={props.retry}>
              Retry
            </button>
            <button
              type="button"
              class="pill-button small danger"
              onClick={() => (confirming ? props.remove() : setConfirming(true))}
            >
              {confirming ? "Delete for good?" : "Delete"}
            </button>
          </VoiceControls>
        )}
      </div>
    </li>
  );
}

function stateWords(state: RecordingView["state"]): string {
  if (state === "failed") {
    return "Couldn't transcribe this.";
  }
  return state === "recording" ? "Recording…" : "Transcribing…";
}

export function UnsentRow(props: { time: string; retry: () => void; discard: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li class="journal-entry">
      <time>{props.time}</time>
      <div>
        <p class="journal-failed">Not sent yet. It's saved on this phone.</p>
        <div class="journal-actions">
          <button type="button" class="pill-button small" onClick={props.retry}>
            Retry
          </button>
          <button
            type="button"
            class="pill-button small danger"
            onClick={() => (confirming ? props.discard() : setConfirming(true))}
          >
            {confirming ? "Discard for good?" : "Discard"}
          </button>
        </div>
      </div>
    </li>
  );
}
