import { useState } from "preact/hooks";
import { randomKey } from "../api";

const DRAFT_KEY = "journal-draft";

interface Draft {
  day: string;
  text: string;
  requestId: string;
}

export function Composer(props: {
  day: string;
  add: (text: string, requestId: string) => Promise<boolean>;
  onRecord: (() => void) | undefined;
}) {
  const [draft, setDraft] = useState(() => readDraft(props.day));
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const change = (next: Draft) => {
    setDraft(next);
    writeDraft(next);
  };
  const send = async () => {
    if (busy || draft.text.trim() === "") {
      return;
    }
    setBusy(true);
    const saved = await props.add(draft.text, draft.requestId);
    setBusy(false);
    setFailed(!saved);
    if (saved) {
      change(emptyDraft(props.day));
    }
  };
  return (
    <div class="journal-composer">
      {failed && <p class="journal-failed">Not saved. Your words are kept here.</p>}
      <textarea
        class="journal-input"
        aria-label="New entry"
        placeholder="Write something…"
        rows={Math.min(8, draft.text.split("\n").length)}
        value={draft.text}
        onInput={(e) => change({ ...draft, text: e.currentTarget.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            send();
          }
        }}
      />
      {draft.text.trim() !== "" && (
        <button type="button" class="pill-button primary" disabled={busy} onClick={send}>
          {failed ? "Retry" : "Add"}
        </button>
      )}
      {props.onRecord && draft.text.trim() === "" && (
        <button type="button" class="record-button" aria-label="Record" onClick={props.onRecord}>
          <span />
        </button>
      )}
    </div>
  );
}

// why: the same requestId on a retry keeps the server from adding the entry twice
function emptyDraft(day: string): Draft {
  return { day, text: "", requestId: randomKey() };
}

function readDraft(day: string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null") as Draft | null;
    return saved?.day === day ? saved : emptyDraft(day);
  } catch {
    return emptyDraft(day);
  }
}

function writeDraft(draft: Draft): void {
  try {
    if (draft.text === "") {
      localStorage.removeItem(DRAFT_KEY);
    } else {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }
  } catch {
    // why: private mode refuses storage, so the draft lasts until the page closes
  }
}
