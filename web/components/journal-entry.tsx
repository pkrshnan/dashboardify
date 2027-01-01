import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { JournalEntryView } from "../api";

export interface EntryActions {
  save: (entry: JournalEntryView, text: string) => Promise<boolean>;
  remove: (entry: JournalEntryView) => void;
}

export function Entry(props: {
  entry: JournalEntryView;
  time: string;
  actions: EntryActions;
  children?: ComponentChildren;
}) {
  const { entry, time, actions } = props;
  const [mode, setMode] = useState<"read" | "open" | "edit" | "confirm">("read");
  return (
    <li class="journal-entry">
      <time>{time}</time>
      {mode === "edit" ? (
        <Editor
          entry={entry}
          onSave={async (text) => {
            if (await actions.save(entry, text)) {
              setMode("read");
            }
          }}
          onCancel={() => setMode("read")}
        />
      ) : (
        <div>
          <button
            type="button"
            class="journal-text"
            aria-expanded={mode !== "read"}
            onClick={() => setMode(mode === "read" ? "open" : "read")}
          >
            {entry.text}
          </button>
          {props.children}
          {mode !== "read" && (
            <div class="journal-actions">
              <button type="button" class="pill-button small" onClick={() => setMode("edit")}>
                Edit
              </button>
              <button
                type="button"
                class="pill-button small danger"
                onClick={() => (mode === "confirm" ? actions.remove(entry) : setMode("confirm"))}
              >
                {mode === "confirm" ? "Delete for good?" : "Delete"}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Editor(props: {
  entry: JournalEntryView;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(props.entry.text);
  return (
    <div>
      <textarea
        class="journal-input"
        aria-label="Edit entry"
        rows={Math.max(3, text.split("\n").length)}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <div class="journal-actions">
        <button
          type="button"
          class="pill-button small primary"
          disabled={text.trim() === ""}
          onClick={() => props.onSave(text)}
        >
          Save
        </button>
        <button type="button" class="pill-button small" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
