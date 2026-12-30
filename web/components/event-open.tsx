// Opening a calendar event: the panel for the address's `?event=`, so a reminder can open it too,
// and what makes a row or a stop open one. Shared by Today and Week.

import type { AgendaEvent } from "../../src/home/types";
import type { Token } from "../api";
import { setQuery } from "../lib/use-route";
import { EventPanel } from "./event-panel";

export function useEventPanel(
  token: Token,
  timeZone: string,
  load: () => Promise<void>,
  opened: string | undefined,
) {
  const open = (name: string | null) => setQuery({ event: name ?? "" });
  const panel = opened && (
    <EventPanel
      token={token}
      name={opened}
      timeZone={timeZone}
      onClose={() => open(null)}
      onChanged={load}
    />
  );
  return [panel, open] as const;
}

/** An event's name: a button when there is a calendar event to open. */
export function EventName(props: {
  event: AgendaEvent;
  onOpen: (event: string) => void;
  children: preact.ComponentChildren;
}) {
  const name = props.event.event;
  return name ? (
    <button type="button" class="event-name" onClick={() => props.onOpen(name)}>
      {props.children}
    </button>
  ) : (
    <span class="event-name">{props.children}</span>
  );
}
