import { useState } from "preact/hooks";
import type { CheckinView } from "../api";
import { CHECKIN_TAGS, tagOf } from "../lib/journal";
import { Panel } from "./panel";

export function Checkin(props: { saved: CheckinView; onSave: (checkin: CheckinView) => void }) {
  const { saved } = props;
  const [feel, setFeel] = useState(saved.feel);
  const [rpe, setRpe] = useState(saved.rpe);
  const [tags, setTags] = useState(saved.tags ?? []);
  const changed = feel !== saved.feel || rpe !== saved.rpe || !sameTags(tags, saved.tags ?? []);
  return (
    <Panel title="How do you feel?" class="checkin">
      <Scale label="Feel, 1 to 5" from={1} to={5} value={feel} onPick={setFeel} />
      <p class="muted">Effort, 0 to 10</p>
      <Scale label="Effort, 0 to 10" from={0} to={10} value={rpe} onPick={setRpe} />
      <Tags chosen={tags} onChange={setTags} />
      <div class="journal-actions">
        <button
          type="button"
          class="pill-button primary"
          disabled={!changed || feel === undefined}
          onClick={() => props.onSave({ feel, rpe, tags })}
        >
          {saved.feel !== undefined && !changed ? "Saved" : "Save"}
        </button>
      </div>
    </Panel>
  );
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag) => b.includes(tag));
}

function Scale(props: {
  label: string;
  from: number;
  to: number;
  value: number | undefined;
  onPick: (value: number) => void;
}) {
  const values = Array.from({ length: props.to - props.from + 1 }, (_, i) => props.from + i);
  return (
    <fieldset class="segmented journal-scale" aria-label={props.label}>
      {values.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === props.value}
          onClick={() => props.onPick(value)}
        >
          {value}
        </button>
      ))}
    </fieldset>
  );
}

function Tags(props: { chosen: string[]; onChange: (tags: string[]) => void }) {
  const [added, setAdded] = useState("");
  const { chosen, onChange } = props;
  const all = [...new Set([...CHECKIN_TAGS, ...chosen])];
  const toggle = (tag: string) =>
    onChange(chosen.includes(tag) ? chosen.filter((t) => t !== tag) : [...chosen, tag]);
  const add = (event: Event) => {
    event.preventDefault();
    const tag = tagOf(added);
    if (tag && !chosen.includes(tag)) {
      onChange([...chosen, tag]);
    }
    setAdded("");
  };
  return (
    <form class="journal-tags" onSubmit={add}>
      {all.map((tag) => (
        <button
          key={tag}
          type="button"
          class="journal-tag"
          aria-pressed={chosen.includes(tag)}
          onClick={() => toggle(tag)}
        >
          {tag.replace(/-/g, " ")}
        </button>
      ))}
      <input
        class="journal-tag"
        aria-label="Add a tag"
        placeholder="+ Add"
        value={added}
        onInput={(e) => setAdded(e.currentTarget.value)}
      />
    </form>
  );
}
