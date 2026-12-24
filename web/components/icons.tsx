// Page icons for the sidebar and tab bar: 24-unit stroke drawings in the text colour, as on the
// design canvas (docs/navigation.md). Decorative: the page's name always sits beside or under one.

export type IconName =
  | "today"
  | "lists"
  | "habits"
  | "health"
  | "activity"
  | "lifting"
  | "guitar"
  | "settings"
  | "more";

const PATHS: Record<IconName, preact.JSX.Element> = {
  today: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  lists: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </>
  ),
  habits: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1.5" />
      <rect x="14" y="4" width="6" height="6" rx="1.5" />
      <rect x="4" y="14" width="6" height="6" rx="1.5" />
      <path d="M14.5 17.5l2 2 3.5-4" />
    </>
  ),
  health: (
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" />
  ),
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  lifting: <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />,
  guitar: (
    <>
      <path d="M12.5 8.5c-2-1-4 0-4.6 1.8-.4 1.2-1.2 1.5-2.4 1.9-2.6.9-3.2 4-1.2 6.1l1.4 1.4c2.1 2 5.2 1.4 6.1-1.2.4-1.2.7-2 1.9-2.4 1.8-.6 2.8-2.6 1.8-4.6z" />
      <circle cx="10.5" cy="13.5" r="1.5" />
      <path d="M14 10l6-6M18.5 3.5l2 2" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="19" cy="12" r="1.2" />
    </>
  ),
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
