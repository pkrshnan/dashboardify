import type { JSX, RefObject } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { TaskState } from "../../src/vault/tasks";
import {
  addListItems,
  cancelTask,
  capture,
  clearDoneItems,
  completeTask,
  createList,
  fetchList,
  fetchLists,
  type ListItemView,
  type ListView,
  moveListItem,
  randomKey,
  reopenTask,
  setListItemDone,
  type Token,
  Unauthorized,
} from "../api";
import { PageHead } from "../components/page-head";
import { Panel } from "../components/panel";
import { PickMenu } from "../components/pick-menu";
import { WontDo } from "../components/wont-do";
import {
  cancelledItems,
  doneItems,
  dropSections,
  edgeScroll,
  isOpen,
  leftLabel,
  openSections,
  type Section,
  sectionAt,
  sectionTitles,
  stepSection,
  TASKS_SLUG,
  taskList,
  withMove,
  withState,
  withTicks,
} from "../lib/lists";
import { countWord, tasksWords } from "../lib/page-words";
import { href } from "../lib/router";
import { navigate } from "../lib/use-route";
import { useApp } from "./context";
import type { LoadedHome, Module, PageProps } from "./types";

export const lists: Module = {
  id: "lists",
  title: "Lists",
  path: "/lists/:list?",
  key: "l",
  nav: { group: 2, phone: "tab" },
  needsHome: false,
  view: ListsPage,
};

function ListsPage({ params, home }: PageProps) {
  const { isPhone } = useApp();
  const { all, reload } = useAllLists();
  const tasks = home ? taskList(home.view) : null;
  const slug = params.list ?? (isPhone ? undefined : TASKS_SLUG);
  const open = slug === TASKS_SLUG ? tasks : all?.find((list) => list.slug === slug);
  const head = <PageHead name="Lists" title={listWords(open ?? tasks)} />;
  const screen = (back: boolean) =>
    slug === TASKS_SLUG ? (
      home && <TaskScreen home={home} back={back} />
    ) : (
      <ListScreen key={slug} slug={slug ?? ""} back={back} onChanged={reload} />
    );
  if (isPhone) {
    return (
      <main class="page lists phone">
        {head}
        {slug ? screen(true) : <ListIndex pinned={tasks} all={all} onCreated={reload} />}
      </main>
    );
  }
  return (
    <main class="page">
      {head}
      <div class="panels lists">
        <ListIndex pinned={tasks} all={all} current={slug} onCreated={reload} />
        {slug && screen(false)}
      </div>
    </main>
  );
}

function listWords(list: ListView | null): string {
  if (!list) {
    return "Lists";
  }
  if (list.slug === TASKS_SLUG) {
    return tasksWords(list.openCount);
  }
  return list.openCount === 0
    ? `${list.title}: all done.`
    : `${countWord(list.openCount)} left on ${list.title}.`;
}

function useAllLists() {
  const { token, onUnauthorized } = useApp();
  const [all, setAll] = useState<ListView[] | null>(null);
  const reload = useCallback(async () => {
    try {
      setAll(await fetchLists(token));
    } catch (error) {
      if (error instanceof Unauthorized) {
        onUnauthorized(error.setup);
      }
    }
  }, [token, onUnauthorized]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { all, reload };
}

function ListIndex(props: {
  pinned: ListView | null;
  all: ListView[] | null;
  current?: string;
  onCreated: () => void;
}) {
  const { pinned, all, current } = props;
  const link = (list: ListView) => (
    <a
      key={list.slug}
      href={href(`/lists/${list.slug}`)}
      aria-current={list.slug === current ? "page" : undefined}
    >
      <span class="ell">{list.title}</span>
      <span class="list-count">{list.openCount}</span>
    </a>
  );
  return (
    <Panel title="Your lists" class="list-index">
      <nav aria-label="Lists">
        {pinned && (
          <>
            {link(pinned)}
            <hr class="list-rule" />
          </>
        )}
        {all?.length === 0 && <p class="muted">No lists yet.</p>}
        {all?.filter((list) => list.slug !== TASKS_SLUG).map(link)}
      </nav>
      <NewList onCreated={props.onCreated} />
    </Panel>
  );
}

function NewList({ onCreated }: { onCreated: () => void }) {
  const { token } = useApp();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open) {
    return (
      <button type="button" class="soft-button" onClick={() => setOpen(true)}>
        New list
      </button>
    );
  }
  const submit = async (event: Event) => {
    event.preventDefault();
    const input = (event.currentTarget as HTMLFormElement).elements.namedItem("title");
    const title = (input as HTMLInputElement | null)?.value.trim() ?? "";
    try {
      const list = await createList(token, title);
      setOpen(false);
      onCreated();
      navigate(href(`/lists/${list.slug}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <form class="list-new-form" onSubmit={submit}>
      <input name="title" class="list-input" aria-label="New list's name" placeholder="Name" />
      {error && <p class="list-error">{error}</p>}
    </form>
  );
}

function ListScreen(props: { slug: string; back?: boolean; onChanged: () => void }) {
  const { token } = useApp();
  const { list, error, load } = useList(props.slug);
  const root = useRef<HTMLElement>(null);
  const changed = async () => {
    await load();
    props.onChanged();
  };
  const { ticked, tick } = useTicks(
    (item, state) => setListItemDone(token, item.name, state === "done"),
    changed,
  );
  const { moving, move } = useMove(token, changed);
  const { drag, start } = useItemDrag(root, move);
  if (error) {
    return <p class="list-error">{error}</p>;
  }
  if (!list) {
    return null;
  }
  const ticks = withTicks(list, ticked);
  const shown = moving ? withMove(ticks, moving.name, moving.to) : ticks;
  const titles = sectionTitles(list);
  const clear = async () => {
    await clearDoneItems(token, list.slug);
    await changed();
  };
  return (
    <ListBody
      list={shown}
      root={root}
      back={props.back}
      add={<AddItems slug={list.slug} title={list.title} sections={titles} onAdded={changed} />}
      onTick={tick}
      drag={drag}
      grip={titles.length > 0 ? { titles, start, move, root } : undefined}
      onClear={clear}
    />
  );
}

function TaskScreen(props: { home: LoadedHome; back: boolean }) {
  const { token } = useApp();
  const root = useRef<HTMLElement>(null);
  const [closedHere, setClosedHere] = useState(new Map<string, ListItemView>());
  const send = async (item: ListItemView, state: TaskState) => {
    await SEND[state](token, item.name);
    setClosedHere((kept) =>
      state === "open"
        ? withoutKey(kept, item.name)
        : new Map(kept).set(item.name, withState(item, state)),
    );
  };
  const { ticked, tick, mark } = useTicks(send, props.home.load);
  const list = withTicks(taskList(props.home.view, [...closedHere.values()]), ticked);
  return (
    <ListBody
      list={list}
      root={root}
      back={props.back}
      add={<AddTask onAdded={props.home.load} />}
      onTick={tick}
      onWontDo={(item) => mark(item, "cancelled")}
    />
  );
}

const SEND = { open: reopenTask, done: completeTask, cancelled: cancelTask };

function ListBody(props: {
  list: ListView;
  root: RefObject<HTMLElement>;
  back?: boolean;
  add: JSX.Element;
  onTick: (item: ListItemView, done: boolean) => void;
  onWontDo?: (item: ListItemView) => void;
  drag?: Drag | null;
  grip?: Grip;
  onClear?: () => Promise<void>;
}) {
  const { list, drag = null } = props;
  const open = openSections(list);
  const left = open.reduce((count, section) => count + section.items.length, 0);
  const done = doneItems(list);
  const cancelled = cancelledItems(list);
  return (
    <section ref={props.root} class="panel span-2 list" aria-label={list.title}>
      {props.back && (
        <a class="list-back" href={href("/lists")}>
          ‹ Lists
        </a>
      )}
      <header class="list-head">
        <h2>{list.title}</h2>
        <span class="list-left">{leftLabel(left)}</span>
        {list.path && <span class="list-path">{list.path}</span>}
      </header>
      {props.add}
      {(drag ? dropSections(list) : open).map((section) => (
        <OpenSection
          key={section.title}
          section={section}
          drag={drag}
          onTick={props.onTick}
          onWontDo={props.onWontDo}
          grip={props.grip}
        />
      ))}
      {drag && <DragGhost drag={drag} />}
      {done.length > 0 && (
        <ClosedItems title="Done" items={done} onTick={props.onTick} onClear={props.onClear} />
      )}
      {cancelled.length > 0 && (
        <ClosedItems title="Won't do" items={cancelled} onTick={props.onTick} />
      )}
    </section>
  );
}

function useMove(token: Token, changed: () => Promise<void>) {
  const [moving, setMoving] = useState<{ name: string; to: string } | null>(null);
  const move = async (item: ListItemView, to: string) => {
    setMoving({ name: item.name, to });
    try {
      await moveListItem(token, item.name, to);
      await changed();
    } finally {
      setMoving(null);
    }
  };
  return { moving, move };
}

function OpenSection(props: {
  section: Section;
  drag: Drag | null;
  onTick: (item: ListItemView, done: boolean) => void;
  onWontDo?: (item: ListItemView) => void;
  grip?: Grip;
}) {
  const { section, drag, grip } = props;
  const empty = section.items.length === 0;
  const lit = drag !== null && drag.over === section.title && drag.over !== drag.from;
  const step = (item: ListItemView, by: -1 | 1) => {
    const to = grip && stepSection(grip.titles, section.title, by);
    if (grip && to != null) {
      grip.move(item, to);
      // why: the row is drawn again under its new heading
      requestAnimationFrame(() => focusGrip(grip.root.current, item.name));
    }
  };
  return (
    <div data-section={section.title} class={`list-section${lit ? " drop" : ""}`}>
      {(section.title || empty) && <h3>{section.title || "No section"}</h3>}
      {empty && <div class="list-drop-space" />}
      {section.items.map((item) => (
        <ItemRow
          key={item.name}
          item={item}
          onTick={props.onTick}
          onWontDo={props.onWontDo}
          dragging={drag?.item.name === item.name}
          grip={
            grip && {
              onPointerDown: (event) => grip.start(event, item, section.title),
              onStep: (by) => step(item, by),
            }
          }
        />
      ))}
    </div>
  );
}

function DragGhost({ drag }: { drag: Drag }) {
  return (
    <div class="list-ghost" style={{ left: `${drag.x}px`, top: `${drag.y}px` }} aria-hidden="true">
      {drag.item.text}
    </div>
  );
}

function focusGrip(root: HTMLElement | null, name: string) {
  const grips = root?.querySelectorAll<HTMLElement>("[data-grip]") ?? [];
  [...grips].find((grip) => grip.dataset.grip === name)?.focus();
}

interface Grip {
  titles: string[];
  start: (event: PointerEvent, item: ListItemView, from: string) => void;
  move: (item: ListItemView, to: string) => void;
  root: RefObject<HTMLElement>;
}

interface Drag {
  item: ListItemView;
  from: string;
  over: string | null;
  x: number;
  y: number;
}

function useItemDrag(
  root: RefObject<HTMLElement>,
  onDrop: (item: ListItemView, section: string) => void,
) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const start = (event: PointerEvent, item: ListItemView, from: string) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture?.(event.pointerId);
    const origin = { x: event.clientX, y: event.clientY };
    let last = origin;
    let frame = 0;
    const show = () =>
      setDrag({ item, from, over: sectionUnder(root.current, last.y), x: last.x, y: last.y });
    const scroll = () => {
      const by = edgeScroll(last.y, window.innerHeight);
      if (by !== 0) {
        window.scrollBy(0, by);
        show();
      }
      frame = requestAnimationFrame(scroll);
    };
    follow(handle, {
      // why: a few pixels of wobble is still a tap
      begins: (e) => Math.hypot(e.clientX - origin.x, e.clientY - origin.y) >= 4,
      began: () => {
        frame = requestAnimationFrame(scroll);
      },
      moved: (e) => {
        last = { x: e.clientX, y: e.clientY };
        show();
      },
      ended: (dropped) => {
        cancelAnimationFrame(frame);
        setDrag(null);
        const to = dropped ? sectionUnder(root.current, last.y) : null;
        if (to !== null && to !== from) {
          onDrop(item, to);
        }
      },
    });
  };
  return { drag, start };
}

function follow(
  handle: HTMLElement,
  on: {
    begins: (event: PointerEvent) => boolean;
    began: () => void;
    moved: (event: PointerEvent) => void;
    ended: (dropped: boolean) => void;
  },
) {
  let live = false;
  const move = (event: PointerEvent) => {
    if (!live && on.begins(event)) {
      live = true;
      on.began();
    }
    if (live) {
      on.moved(event);
    }
  };
  const end = (event: PointerEvent) => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", end);
    if (live) {
      on.ended(event.type === "pointerup");
    }
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

function sectionUnder(root: HTMLElement | null, y: number): string | null {
  const boxes = [...(root?.querySelectorAll<HTMLElement>("[data-section]") ?? [])];
  return sectionAt(
    boxes.map((box) => {
      const { top, bottom } = box.getBoundingClientRect();
      return { title: box.dataset.section ?? "", top, bottom };
    }),
    y,
  );
}

function useList(slug: string) {
  const { token, onUnauthorized } = useApp();
  const [list, setList] = useState<ListView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setList(await fetchList(token, slug));
      setError(null);
    } catch (err) {
      if (err instanceof Unauthorized) {
        onUnauthorized(err.setup);
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [token, slug, onUnauthorized]);
  useEffect(() => {
    load();
  }, [load]);
  return { list, error, load };
}

function useTicks(
  sendState: (item: ListItemView, state: TaskState) => Promise<unknown>,
  load: () => Promise<void>,
) {
  const [ticked, setTicked] = useState(new Map<string, TaskState>());
  const queue = useRef(new Map<string, Promise<void>>());
  const mark = (item: ListItemView, state: TaskState) => {
    setTicked((t) => new Map(t).set(item.name, state));
    const send = () => sendState(item, state).then(() => undefined);
    const next = (queue.current.get(item.name) ?? Promise.resolve())
      .then(send, send)
      .then(load, load)
      .then(() => {
        if (queue.current.get(item.name) === next) {
          queue.current.delete(item.name);
          setTicked((t) => withoutKey(t, item.name));
        }
      });
    queue.current.set(item.name, next);
  };
  const tick = (item: ListItemView, done: boolean) => mark(item, done ? "done" : "open");
  return { ticked, tick, mark };
}

function withoutKey<T>(map: Map<string, T>, key: string): Map<string, T> {
  const left = new Map(map);
  left.delete(key);
  return left;
}

// why: a heading can't hold a line break, so no section has this name
const NEW_SECTION = "\nnew";

function useAddItems(slug: string, onAdded: () => Promise<void>, focusBox: () => void) {
  const { token } = useApp();
  const [text, setText] = useState("");
  const [section, setSection] = useState("");
  const [newSection, setNewSection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const target = section === NEW_SECTION ? newSection.trim() : section;
  const submit = async (event: Event) => {
    event.preventDefault();
    if (text.trim() === "") {
      focusBox();
      return;
    }
    if (section === NEW_SECTION && target === "") {
      setError("Name the new section first.");
      return;
    }
    try {
      await addListItems(token, slug, text, target);
      setText("");
      setError(null);
      setSection(target);
      setNewSection("");
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return { text, setText, section, setSection, newSection, setNewSection, target, error, submit };
}

function AddItems(props: {
  slug: string;
  title: string;
  sections: string[];
  onAdded: () => Promise<void>;
}) {
  const { isPhone } = useApp();
  const box = useRef<HTMLInputElement>(null);
  const add = useAddItems(props.slug, props.onAdded, () => box.current?.focus());
  const { text, setText, section, setSection, newSection, setNewSection, target, error } = add;
  const into = target || props.title;
  return (
    <form class="list-add" onSubmit={add.submit}>
      <div class="list-add-row">
        <input
          ref={box}
          class="list-input"
          aria-label={`Add to ${props.title}`}
          placeholder={isPhone ? `Add to ${into}` : `Add to ${into}. Commas add several`}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <SectionPick sections={props.sections} value={section} onChange={setSection} />
        <AddButton />
      </div>
      {section === NEW_SECTION && (
        <input
          // biome-ignore lint/a11y/noAutofocus: picking "New section…" is asking to type its name.
          autoFocus
          class="list-input list-new-section"
          aria-label="New section's name"
          placeholder="New section's name, such as Produce"
          value={newSection}
          onInput={(e) => setNewSection(e.currentTarget.value)}
        />
      )}
      {error && <p class="list-error">{error}</p>}
    </form>
  );
}

function AddTask({ onAdded }: { onAdded: () => Promise<void> }) {
  const { token, isPhone } = useApp();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(randomKey());
  const submit = async (event: Event) => {
    event.preventDefault();
    if (text.trim() === "") {
      return;
    }
    try {
      await capture(token, { text, requestId: requestId.current, kind: "reminder" });
      requestId.current = randomKey();
      setText("");
      setError(null);
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <form class="list-add" onSubmit={submit}>
      <div class="list-add-row">
        <input
          class="list-input"
          aria-label="Add to Tasks"
          placeholder={isPhone ? "Add a task" : "Add a task, such as call mum fri"}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <AddButton />
      </div>
      {error && <p class="list-error">{error}</p>}
    </form>
  );
}

function AddButton() {
  return (
    <button type="submit" class="main-button">
      Add
    </button>
  );
}

function SectionPick(props: {
  sections: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <PickMenu
      label="Section"
      value={props.value}
      shown={props.value === NEW_SECTION ? "New section" : undefined}
      choices={[
        { value: "", label: "No section" },
        ...props.sections.map((title) => ({ value: title, label: title })),
        { value: NEW_SECTION, label: "New section…", apart: true, handsOff: true },
      ]}
      onChange={props.onChange}
    />
  );
}

function ItemRow(props: {
  item: ListItemView;
  onTick: (item: ListItemView, done: boolean) => void;
  onWontDo?: (item: ListItemView) => void;
  dragging?: boolean;
  grip?: { onPointerDown: (event: PointerEvent) => void; onStep: (by: -1 | 1) => void };
}) {
  const { item, onTick, onWontDo, grip } = props;
  const closed = !isOpen(item);
  const row = (
    <button
      type="button"
      class={`list-item${item.done ? " done" : ""}${item.cancelled ? " cancelled" : ""}`}
      aria-pressed={closed}
      onClick={() => onTick(item, !closed)}
    >
      <span class="ring" aria-hidden="true" />
      <span class="list-text">{item.text}</span>
      {item.note && (
        <span class={`list-note${/^\d+d late$/.test(item.note) ? " late" : ""}`}>{item.note}</span>
      )}
    </button>
  );
  return (
    <div class={`list-row${props.dragging ? " dragging" : ""}`}>
      {grip && (
        <button
          type="button"
          class="list-grip"
          data-grip={item.name}
          aria-label={`Move ${item.text}`}
          aria-keyshortcuts="ArrowUp ArrowDown"
          onPointerDown={grip.onPointerDown}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              grip.onStep(event.key === "ArrowUp" ? -1 : 1);
            }
          }}
        >
          <svg viewBox="0 0 12 16" width="12" height="16" aria-hidden="true">
            <circle cx="4" cy="3" r="1.3" />
            <circle cx="8" cy="3" r="1.3" />
            <circle cx="4" cy="8" r="1.3" />
            <circle cx="8" cy="8" r="1.3" />
            <circle cx="4" cy="13" r="1.3" />
            <circle cx="8" cy="13" r="1.3" />
          </svg>
        </button>
      )}
      {onWontDo ? (
        <WontDo text={item.text} onWontDo={() => onWontDo(item)}>
          {row}
        </WontDo>
      ) : (
        row
      )}
    </div>
  );
}

function ClosedItems(props: {
  title: string;
  items: ListItemView[];
  onTick: (item: ListItemView, done: boolean) => void;
  onClear?: () => Promise<void>;
}) {
  return (
    <div class="list-done">
      <div class="list-done-head">
        <span class="muted">
          {props.title} · {props.items.length}
        </span>
        {props.onClear && (
          <button type="button" class="list-clear" onClick={props.onClear}>
            Clear done items
          </button>
        )}
      </div>
      {props.items.map((item) => (
        <ItemRow key={item.name} item={item} onTick={props.onTick} />
      ))}
    </div>
  );
}
